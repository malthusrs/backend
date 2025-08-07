const express = require('express');
require('dotenv').config();
const PDFDocument = require('pdfkit');
const { createTable } = require('pdfkit-table');

const app = express();
app.use(express.json());

const escalasRouter = require('./routes/escalas');
app.use('/escalas', escalasRouter);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});

module.exports = { PDFDocument, createTable };
