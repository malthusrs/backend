const express = require('express');
require('dotenv').config();

const app = express();
app.use(express.json());

const escalasRouter = require('./routes/escalas');
const trocasRouter = require('./routes/trocas');

app.use('/escalas', escalasRouter);
app.use('/trocas', trocasRouter);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});
