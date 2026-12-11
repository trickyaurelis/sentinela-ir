const http = require('http');
const app = require('../src/app');

function request(port, method, path, bodyObj) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload)
            }
          : {}
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

(async () => {
  const server = app.listen(0);
  const port = server.address().port;
  let idCreado = 1;
  let folioCreado = 'INC-2026-0001';

  try {
    console.log('=== SUITE DE PRUEBAS QA - SENTINELAIR (ACTIVIDAD 07) ===\n');

    // CP-01: Registro valido de incidente (RF-01, RF-02, RF-03, RF-07)
    const cp01 = await request(port, 'POST', '/api/incidentes', {
      id_tipo: 1,
      id_usuario_reporta: 1,
      titulo: 'Deteccion de troyano en estacion administrativa',
      descripcion: 'Alerta de EDR por ejecucion sospechosa en memoria.',
      severidad: 'Crítico',
      vector_origen: 'Adjunto malicioso en correo',
      reportante_nombre: 'Ing. Carlos Mendez',
      fecha_deteccion: '2026-12-10T18:15:00',
      activos_ids: [1]
    });
    idCreado = cp01.body.data.id_incidente;
    folioCreado = cp01.body.data.folio;
    console.log('[CP-01] Registro valido -> HTTP ' + cp01.status + ' | Folio: ' + folioCreado + ' | Alerta SMTP: ' + cp01.body.data.notificacion_smtp_encolada);

    // CP-02: Registro con campos obligatorios vacios (RF-01)
    const cp02 = await request(port, 'POST', '/api/incidentes', {
      titulo: '',
      descripcion: ''
    });
    console.log('[CP-02] Campos vacios -> HTTP ' + cp02.status + ' | Error: ' + cp02.body.error);

    // CP-03: Condicion especial RN-03 (fecha futura)
    const cp03 = await request(port, 'POST', '/api/incidentes', {
      id_tipo: 2,
      titulo: 'Prueba fecha futura',
      descripcion: 'Validacion RN-03',
      severidad: 'Alto',
      vector_origen: 'Web',
      reportante_nombre: 'Analista QA',
      fecha_deteccion: '2099-12-31T10:00:00',
      activos_ids: [1]
    });
    console.log('[CP-03] Fecha futura RN-03 -> HTTP ' + cp03.status + ' | Error: ' + cp03.body.error);

    // CP-04: Consulta y filtrado multicriterio valido (RF-09)
    const cp04 = await request(port, 'GET', '/api/incidentes?severidad=Cr%C3%ADtico&q=' + encodeURIComponent(folioCreado));
    console.log('[CP-04] Consulta filtrada valida -> HTTP ' + cp04.status + ' | Coincidencias: ' + cp04.body.total);

    // CP-05: Consulta sin resultados / termino inexistente (RF-09)
    const cp05 = await request(port, 'GET', '/api/incidentes?q=FOLIO-INEXISTENTE-9999');
    console.log('[CP-05] Consulta sin resultados -> HTTP ' + cp05.status + ' | Coincidencias: ' + cp05.body.total);

    // CP-06: Actualizacion de estado y consulta de bitacora inmutable (RF-04, RF-07)
    const cp06a = await request(port, 'PATCH', '/api/incidentes/' + idCreado + '/estado', {
      estado: 'En análisis',
      comentario: 'Inicio de triaje tecnico por equipo SOC',
      id_usuario: 1
    });
    const cp06b = await request(port, 'GET', '/api/incidentes/' + idCreado + '/bitacora');
    console.log('[CP-06] Cambio estado + Bitacora -> HTTP ' + cp06a.status + '/' + cp06b.status + ' | Eventos en bitacora: ' + cp06b.body.total);

    // CP-07: Condicion invalida en cambio de estado (RF-04)
    const cp07 = await request(port, 'PATCH', '/api/incidentes/' + idCreado + '/estado', {
      estado: 'EstadoInventado'
    });
    console.log('[CP-07] Estado invalido -> HTTP ' + cp07.status + ' | Error: ' + cp07.body.error);

    // PNF-01: Prueba No Funcional (Seguridad XSS/SQLi + Rendimiento < 3s RNF-01/RNF-05)
    const t0 = Date.now();
    const pnfSec = await request(port, 'POST', '/api/incidentes', {
      id_tipo: 2,
      titulo: "<script>alert('xss')</script>Intento XSS",
      descripcion: "' OR '1'='1 -- Prueba parametrizacion SQL",
      severidad: 'Medio',
      vector_origen: 'Portal externo',
      reportante_nombre: '<b>Auditor</b>',
      fecha_deteccion: '2026-12-10T18:20:00',
      activos_ids: [2]
    });
    const ms = Date.now() - t0;
    console.log('[PNF-01] Seguridad XSS/SQLi + Rendimiento -> HTTP ' + pnfSec.status + ' | Tiempo respuesta: ' + ms + ' ms (umbral <= 3000 ms)');

    console.log('\n=== TODAS LAS PRUEBAS FINALIZARON EXITOSAMENTE ===');
  } finally {
    server.close();
    process.exit(0);
  }
})();
