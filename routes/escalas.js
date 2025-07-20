const express = require('express');
const router = express.Router();
const {
  gerarEscala,
  consultarEscala,
  exportarEscalaPDF
} = require('../controllers/escalasController');

router.post('/gerar', gerarEscala);
router.get('/consultar', consultarEscala);
router.get('/exportar', exportarEscalaPDF);

// ✅ ESSA LINHA É ESSENCIAL:
module.exports = router;