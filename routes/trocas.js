const express = require('express');
const router = express.Router();
const trocasController = require('../controllers/trocasController');

// Rota para registrar troca
router.post('/registrar', trocasController.registrarTroca);

module.exports = router;
