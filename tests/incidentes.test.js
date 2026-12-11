const assert = require('assert');
const http = require('http');
const app = require('../src/app');

function postJSON(port, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: '/api/incidentes',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(raw) }));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

(async () => {
  const server = app.listen(0);
  const port = server.address().port;
  try {
    const r2 = await postJSON(port, { titulo: '' });
    assert.strictEqual(r2.status, 400);
    console.log('OK Prueba 2 (Campos vacios): HTTP 400 ->', r2.body.error);

    const r3 = await postJSON(port, {
      id_tipo: 2,
      id_usuario_reporta: 1,
      titulo: 'Prueba fecha futura',
      descripcion: 'Intento con fecha posterior al servidor',
      severidad: 'Alto',
      vector_origen: 'Correo',
      reportante_nombre: 'Analista QA',
      fecha_deteccion: '2099-12-31T10:00:00',
      activos_ids: [1]
    });
    assert.strictEqual(r3.status, 400);
    console.log('OK Prueba 3 (Fecha futura RN-03): HTTP 400 ->', r3.body.error);
  } finally {
    server.close();
  }
})();
