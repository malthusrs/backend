const express = require('express');
const router = express.Router();
const escalasController = require('../controllers/escalasController');

// Rota para gerar escala
router.post('/gerar', escalasController.gerarEscala);

// Rota para consultar escala
router.get('/', escalasController.consultarEscala);

// Rota para exportar PDF
router.get('/pdf', escalasController.exportarEscalaPDF);

module.exports = router;