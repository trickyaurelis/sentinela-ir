const express = require('express');
const router = express.Router();
const { registrarIncidente } = require('../controllers/incidentesController');

router.post('/incidentes', registrarIncidente);

module.exports = router;
