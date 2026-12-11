const express = require('express');
const router = express.Router();
const {
  registrarIncidente,
  listarIncidentes,
  actualizarEstadoIncidente,
  obtenerBitacoraIncidente
} = require('../controllers/incidentesController');

router.post('/incidentes', registrarIncidente);
router.get('/incidentes', listarIncidentes);
router.patch('/incidentes/:id/estado', actualizarEstadoIncidente);
router.get('/incidentes/:id/bitacora', obtenerBitacoraIncidente);

module.exports = router;
