const express = require('express');
const router = express.Router();
const { registrarTroca } = require('../controllers/trocasController');

router.post('/registrar', registrarTroca);

module.exports = router;
