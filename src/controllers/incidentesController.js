const pool = require('../config/db');

const SEVERIDADES_VALIDAS = ['Crítico', 'Alto', 'Medio', 'Bajo'];
const ESTADOS_VALIDOS = ['Nuevo', 'En análisis', 'En contención', 'En erradicación', 'En recuperación', 'Cerrado'];

function sanitizarTexto(valor) {
  if (typeof valor !== 'string') return '';
  return valor.replace(/<[^>]*>/g, '').trim();
}

// FUNCIONALIDAD 1 (CU-02 / RF-01, RF-02, RF-03, RF-07, RF-08): Registro de incidente
async function registrarIncidente(req, res) {
  const {
    id_tipo,
    id_usuario_reporta = 1,
    titulo,
    descripcion,
    severidad,
    vector_origen,
    reportante_nombre,
    fecha_deteccion,
    activos_ids
  } = req.body || {};

  const tituloLimpio = sanitizarTexto(titulo);
  const descLimpia = sanitizarTexto(descripcion);
  const vectorLimpio = sanitizarTexto(vector_origen);
  const reportanteLimpio = sanitizarTexto(reportante_nombre);
  const sevFinal = sanitizarTexto(severidad);

  if (!id_tipo || !tituloLimpio || !descLimpia || !sevFinal || !vectorLimpio || !reportanteLimpio || !fecha_deteccion) {
    return res.status(400).json({
      ok: false,
      error: 'Todos los campos obligatorios deben completarse (RF-01).'
    });
  }

  if (!SEVERIDADES_VALIDAS.includes(sevFinal)) {
    return res.status(400).json({
      ok: false,
      error: 'Nivel de severidad no permitido (RF-03).'
    });
  }

  const fechaDet = new Date(fecha_deteccion);
  if (Number.isNaN(fechaDet.getTime()) || fechaDet.getTime() > Date.now()) {
    return res.status(400).json({
      ok: false,
      error: 'Violacion RN-03: La fecha de deteccion no puede ser posterior a la fecha/hora actual.'
    });
  }

  const listaActivos = Array.isArray(activos_ids)
    ? [...new Set(activos_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];

  if (listaActivos.length === 0) {
    return res.status(400).json({
      ok: false,
      error: 'Debe asociar al menos un activo tecnologico afectado.'
    });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [tipos] = await conn.execute(
      'SELECT id_tipo, activo FROM tipo_incidente WHERE id_tipo = ? LIMIT 1',
      [Number(id_tipo)]
    );
    if (tipos.length === 0 || !tipos[0].activo) {
      await conn.rollback();
      return res.status(400).json({
        ok: false,
        error: 'El tipo de incidente seleccionado no existe o esta inactivo (RF-02).'
      });
    }

    const anio = new Date().getFullYear();
    const [ult] = await conn.execute(
      'SELECT COUNT(*) AS total FROM incidente WHERE YEAR(creado_en) = ? FOR UPDATE',
      [anio]
    );
    const consecutivo = String((ult[0].total || 0) + 1).padStart(4, '0');
    const folio = 'INC-' + anio + '-' + consecutivo;

    const [insRes] = await conn.execute(
      `INSERT INTO incidente
        (folio, id_tipo, id_usuario_reporta, titulo, descripcion, severidad, estado, vector_origen, reportante_nombre, fecha_deteccion)
       VALUES (?, ?, ?, ?, ?, ?, 'Nuevo', ?, ?, ?)`,
      [
        folio,
        Number(id_tipo),
        Number(id_usuario_reporta),
        tituloLimpio,
        descLimpia,
        sevFinal,
        vectorLimpio,
        reportanteLimpio,
        fechaDet
      ]
    );

    const idIncidente = insRes.insertId;

    for (const idAct of listaActivos) {
      await conn.execute(
        'INSERT INTO incidente_activo (id_incidente, id_activo) VALUES (?, ?)',
        [idIncidente, idAct]
      );
    }

    await conn.execute(
      `INSERT INTO bitacora_auditoria (id_incidente, id_usuario, tipo_evento, descripcion_accion, valor_nuevo)
       VALUES (?, ?, 'CREACION', ?, 'Nuevo')`,
      [idIncidente, Number(id_usuario_reporta), 'Incidente registrado con folio ' + folio + ' y severidad ' + sevFinal]
    );

    let alertaEncolada = false;
    if (sevFinal === 'Crítico' || sevFinal === 'Alto') {
      const asunto = '[ALERTA ' + sevFinal.toUpperCase() + '] ' + folio + ': ' + tituloLimpio;
      await conn.execute(
        `INSERT INTO notificacion_correo (id_incidente, id_usuario_destinatario, evento_disparador, asunto, estado_envio)
         VALUES (?, ?, 'CREACION_CRITICA_ALTA', ?, 'PENDIENTE')`,
        [idIncidente, Number(id_usuario_reporta), asunto]
      );
      alertaEncolada = true;
    }

    await conn.commit();
    return res.status(201).json({
      ok: true,
      data: {
        id_incidente: idIncidente,
        folio,
        estado: 'Nuevo',
        notificacion_smtp_encolada: alertaEncolada
      }
    });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({
        ok: false,
        error: 'Alguno de los activos o el usuario reportante no existe en la base de datos.'
      });
    }
    console.error('Error al registrar incidente:', err);
    return res.status(500).json({ ok: false, error: 'Error interno al registrar el incidente.' });
  } finally {
    conn.release();
  }
}

// FUNCIONALIDAD 2 (CU-07 / RF-09 / P-05): Consulta y filtrado multicriterio de incidentes
async function listarIncidentes(req, res) {
  const severidad = sanitizarTexto(req.query.severidad || '');
  const estado = sanitizarTexto(req.query.estado || '');
  const q = sanitizarTexto(req.query.q || '');

  if (severidad && !SEVERIDADES_VALIDAS.includes(severidad)) {
    return res.status(400).json({ ok: false, error: 'Filtro de severidad invalido (RF-09).' });
  }
  if (estado && !ESTADOS_VALIDOS.includes(estado)) {
    return res.status(400).json({ ok: false, error: 'Filtro de estado invalido (RF-09).' });
  }

  const condiciones = [];
  const params = [];

  if (severidad) {
    condiciones.push('i.severidad = ?');
    params.push(severidad);
  }
  if (estado) {
    condiciones.push('i.estado = ?');
    params.push(estado);
  }
  if (q) {
    condiciones.push('(i.folio LIKE ? OR i.titulo LIKE ? OR i.reportante_nombre LIKE ?)');
    const likeVal = '%' + q + '%';
    params.push(likeVal, likeVal, likeVal);
  }

  const whereSql = condiciones.length > 0 ? 'WHERE ' + condiciones.join(' AND ') : '';

  try {
    const [rows] = await pool.execute(
      `SELECT i.id_incidente, i.folio, i.titulo, i.severidad, i.estado, i.vector_origen,
              i.reportante_nombre, i.fecha_deteccion, t.nombre_tipo AS tipo_incidente
       FROM incidente i
       INNER JOIN tipo_incidente t ON t.id_tipo = i.id_tipo
       ${whereSql}
       ORDER BY i.id_incidente DESC`,
      params
    );
    return res.status(200).json({
      ok: true,
      total: rows.length,
      data: rows
    });
  } catch (err) {
    console.error('Error al consultar incidentes:', err);
    return res.status(500).json({ ok: false, error: 'Error interno al consultar los incidentes.' });
  }
}

// FUNCIONALIDAD 3A (CU-03 / RF-04, RF-07 / P-02): Actualizacion de estado con bitacora inmutable
async function actualizarEstadoIncidente(req, res) {
  const idIncidente = Number(req.params.id);
  const nuevoEstado = sanitizarTexto((req.body && req.body.estado) || '');
  const comentario = sanitizarTexto((req.body && req.body.comentario) || 'Cambio de fase operativa');
  const idUsuario = Number((req.body && req.body.id_usuario) || 1);

  if (!Number.isInteger(idIncidente) || idIncidente <= 0) {
    return res.status(400).json({ ok: false, error: 'ID de incidente invalido.' });
  }
  if (!ESTADOS_VALIDOS.includes(nuevoEstado)) {
    return res.status(400).json({ ok: false, error: 'Estado de ciclo de vida no permitido (RF-04).' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [actuales] = await conn.execute(
      'SELECT id_incidente, folio, estado FROM incidente WHERE id_incidente = ? FOR UPDATE',
      [idIncidente]
    );
    if (actuales.length === 0) {
      await conn.rollback();
      return res.status(404).json({ ok: false, error: 'Incidente no encontrado.' });
    }

    const estadoAnterior = actuales[0].estado;
    await conn.execute('UPDATE incidente SET estado = ? WHERE id_incidente = ?', [nuevoEstado, idIncidente]);

    await conn.execute(
      `INSERT INTO bitacora_auditoria (id_incidente, id_usuario, tipo_evento, descripcion_accion, valor_anterior, valor_nuevo)
       VALUES (?, ?, 'CAMBIO_ESTADO', ?, ?, ?)`,
      [idIncidente, idUsuario, comentario, estadoAnterior, nuevoEstado]
    );

    await conn.commit();
    return res.status(200).json({
      ok: true,
      data: {
        id_incidente: idIncidente,
        folio: actuales[0].folio,
        estado_anterior: estadoAnterior,
        estado_nuevo: nuevoEstado
      }
    });
  } catch (err) {
    await conn.rollback();
    console.error('Error al actualizar estado:', err);
    return res.status(500).json({ ok: false, error: 'Error interno al actualizar estado del incidente.' });
  } finally {
    conn.release();
  }
}

// FUNCIONALIDAD 3B (CU-06 / RF-07 / P-02): Consulta de bitacora inmutable de auditoria
async function obtenerBitacoraIncidente(req, res) {
  const idIncidente = Number(req.params.id);
  if (!Number.isInteger(idIncidente) || idIncidente <= 0) {
    return res.status(400).json({ ok: false, error: 'ID de incidente invalido.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT id_bitacora, id_incidente, id_usuario, tipo_evento, descripcion_accion,
              valor_anterior, valor_nuevo, fecha_evento
       FROM bitacora_auditoria
       WHERE id_incidente = ?
       ORDER BY id_bitacora ASC`,
      [idIncidente]
    );
    if (rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'No existen registros de bitacora para el incidente indicado.' });
    }
    return res.status(200).json({ ok: true, total: rows.length, data: rows });
  } catch (err) {
    console.error('Error al obtener bitacora:', err);
    return res.status(500).json({ ok: false, error: 'Error interno al consultar la bitacora.' });
  }
}

module.exports = {
  registrarIncidente,
  listarIncidentes,
  actualizarEstadoIncidente,
  obtenerBitacoraIncidente
};
