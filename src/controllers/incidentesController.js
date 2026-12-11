const pool = require('../config/db');

const SEVERIDADES_VALIDAS = ['Crítico', 'Alto', 'Medio', 'Bajo'];

function sanitizarTexto(valor) {
  if (typeof valor !== 'string') return '';
  return valor.replace(/[<>]/g, '').trim();
}

async function registrarIncidente(req, res) {
  const {
    id_tipo,
    id_usuario_reporta,
    titulo,
    descripcion,
    severidad,
    vector_origen,
    reportante_nombre,
    fecha_deteccion,
    activos_ids
  } = req.body;

  const tituloLimpio = sanitizarTexto(titulo);
  const descLimpia = sanitizarTexto(descripcion);
  const vectorLimpio = sanitizarTexto(vector_origen);
  const reportanteLimpio = sanitizarTexto(reportante_nombre);

  if (!id_tipo || !id_usuario_reporta || !tituloLimpio || !descLimpia || !vectorLimpio || !reportanteLimpio || !fecha_deteccion) {
    return res.status(400).json({
      ok: false,
      error: 'Todos los campos obligatorios deben completarse (RF-01).'
    });
  }

  const sevFinal = severidad || 'Medio';
  if (!SEVERIDADES_VALIDAS.includes(sevFinal)) {
    return res.status(400).json({
      ok: false,
      error: 'Nivel de severidad invalido. Valores permitidos: Critico, Alto, Medio, Bajo.'
    });
  }

  const fechaDet = new Date(fecha_deteccion);
  if (Number.isNaN(fechaDet.getTime()) || fechaDet.getTime() > Date.now()) {
    return res.status(400).json({
      ok: false,
      error: 'Violacion RN-03: La fecha de deteccion no puede ser posterior a la fecha/hora actual.'
    });
  }

  const listaActivos = Array.isArray(activos_ids) ? [...new Set(activos_ids.map(Number).filter(n => n > 0))] : [];
  if (listaActivos.length === 0) {
    return res.status(400).json({
      ok: false,
      error: 'Debe seleccionar al menos un activo tecnologico afectado.'
    });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [tipos] = await conn.execute(
      'SELECT id_tipo, nombre_tipo FROM tipo_incidente WHERE id_tipo = ? AND activo = 1',
      [id_tipo]
    );
    if (tipos.length === 0) {
      await conn.rollback();
      return res.status(400).json({
        ok: false,
        error: 'El tipo de incidente seleccionado no existe o esta inactivo en el catalogo (RF-02).'
      });
    }

    const anio = new Date().getFullYear();
    const [ult] = await conn.execute(
      'SELECT COUNT(*) AS total FROM incidente WHERE YEAR(creado_en) = ? FOR UPDATE',
      [anio]
    );
    const consecutivo = String((ult[0].total || 0) + 1).padStart(4, '0');
    const folio = 'INC-' + anio + '-' + consecutivo;

    const sqlInsertIncidente = [
      'INSERT INTO incidente',
      '(folio, id_tipo, id_usuario_reporta, titulo, descripcion, severidad, estado, vector_origen, reportante_nombre, fecha_deteccion)',
      'VALUES (?, ?, ?, ?, ?, ?, \'Nuevo\', ?, ?, ?)'
    ].join(' ');

    const [insRes] = await conn.execute(
      sqlInsertIncidente,
      [folio, id_tipo, id_usuario_reporta, tituloLimpio, descLimpia, sevFinal, vectorLimpio, reportanteLimpio, fechaDet]
    );
    const idIncidente = insRes.insertId;

    for (const idAct of listaActivos) {
      await conn.execute(
        'INSERT INTO incidente_activo (id_incidente, id_activo) VALUES (?, ?)',
        [idIncidente, idAct]
      );
    }

    const sqlBitacora = [
      'INSERT INTO bitacora_auditoria',
      '(id_incidente, id_usuario, tipo_evento, descripcion_accion, valor_anterior, valor_nuevo)',
      'VALUES (?, ?, \'CREACION\', ?, NULL, \'Nuevo\')'
    ].join(' ');

    await conn.execute(
      sqlBitacora,
      [idIncidente, id_usuario_reporta, 'Incidente registrado con folio ' + folio + ' y severidad ' + sevFinal + '.']
    );

    let notificacionEncolada = false;
    if (sevFinal === 'Crítico' || sevFinal === 'Alto') {
      const sqlNotif = [
        'INSERT INTO notificacion_correo',
        '(id_incidente, id_usuario_destinatario, evento_disparador, asunto, estado_envio)',
        'VALUES (?, ?, \'CREACION_CRITICA_ALTA\', ?, \'PENDIENTE\')'
      ].join(' ');

      await conn.execute(
        sqlNotif,
        [idIncidente, id_usuario_reporta, '[ALERTA ' + sevFinal.toUpperCase() + '] Nuevo incidente ' + folio + ': ' + tituloLimpio]
      );
      notificacionEncolada = true;
    }

    await conn.commit();
    return res.status(201).json({
      ok: true,
      mensaje: 'Incidente registrado correctamente.',
      data: {
        id_incidente: idIncidente,
        folio,
        estado: 'Nuevo',
        severidad: sevFinal,
        activos_vinculados: listaActivos.length,
        notificacion_smtp_encolada: notificacionEncolada
      }
    });
  } catch (err) {
    await conn.rollback();
    return res.status(500).json({
      ok: false,
      error: 'Error interno al registrar el incidente.',
      detalle: err.message
    });
  } finally {
    conn.release();
  }
}

module.exports = { registrarIncidente };
