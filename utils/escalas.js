const { pool } = require('../db');

exports.getUserIdByName = async (nome) => {
 const { rows } = await pool.query('SELECT id FROM usuarios WHERE nome = $1', [nome]);
  return rows[0]?.id;
};


exports.getAlaIdByName = async (nome) => {
  const { rows } = await pool.query('SELECT id FROM alas WHERE nome = $1', [nome]);
  return rows[0]?.id;
};

