const { pool } = require('../db');

// Utilitário: retorna ID do usuário a partir do nome
async function getUserIdByName(nome) {
  const res = await pool.query('SELECT id FROM usuarios WHERE nome = $1', [nome]);
  return res.rows[0]?.id;
}

// Verifica se há sobreposição de plantão
async function verificaConflitoData(data, substitutoId) {
  const res = await pool.query(
    'SELECT * FROM escalas WHERE data = $1 AND bombeiro_id = $2',
    [data, substitutoId]
  );
  return res.rowCount > 0;
}

// Verifica plantões consecutivos (72h máx)
async function verificaExcessoConsecutivo(data, substitutoId) {
  const res = await pool.query(
    `SELECT data FROM escalas
     WHERE bombeiro_id = $1
     AND data BETWEEN $2::date - INTERVAL '3 days' AND $2::date + INTERVAL '3 days'
     ORDER BY data`,
    [substitutoId, data]
  );

  const datas = res.rows.map(r => new Date(r.data).getTime());
  const novaData = new Date(data).getTime();

  // Adiciona a nova data e ordena
  datas.push(novaData);
  datas.sort();

  let consecutivos = 1;
  for (let i = 1; i < datas.length; i++) {
    const diffDias = (datas[i] - datas[i - 1]) / (1000 * 60 * 60 * 24);
    if (diffDias === 1) {
      consecutivos++;
      if (consecutivos > 3) return true;
    } else {
      consecutivos = 1;
    }
  }

  return false;
}

// Verifica intervalo sem trabalhar
async function verificaIntervaloSemTrabalhar(data, substitutoId) {
  const res = await pool.query(
    `SELECT MAX(data) AS ultima_data
     FROM escalas
     WHERE bombeiro_id = $1 AND data < $2`,
    [substitutoId, data]
  );

  const ultima = res.rows[0]?.ultima_data;
  if (!ultima) return false;

  const diasSemTrabalho = (new Date(data) - new Date(ultima)) / (1000 * 60 * 60 * 24);
  return diasSemTrabalho > 10;
}

// Controlador principal
exports.registrarTroca = async (req, res) => {
  const { data, ala, original, substituto } = req.body;

  try {
    const substitutoId = await getUserIdByName(substituto);
    const originalId = await getUserIdByName(original);

    if (!substitutoId || !originalId) {
      return res.status(400).json({ erro: 'Militar não encontrado.' });
    }

    if (await verificaConflitoData(data, substitutoId)) {
      return res.status(400).json({ erro: 'Conflito: substituto já escalado nesse dia.' });
    }

    if (await verificaExcessoConsecutivo(data, substitutoId)) {
      return res.status(400).json({ erro: 'Conflito: limite de 72h consecutivas excedido.' });
    }

    if (await verificaIntervaloSemTrabalhar(data, substitutoId)) {
      return res.status(400).json({ erro: 'Conflito: mais de 10 dias sem plantão.' });
    }

    // Recupera ala_id
    const alaRes = await pool.query('SELECT id FROM alas WHERE nome = $1', [ala]);
    const alaId = alaRes.rows[0]?.id;

    // Registra troca
    await pool.query(
      `INSERT INTO trocas (data, ala_id, original_id, substituto_id, validada)
       VALUES ($1, $2, $3, $4, $5)`,
      [data, alaId, originalId, substitutoId, true]
    );

    // Atualiza escala com substituto
    await pool.query(
      `UPDATE escalas SET bombeiro_id = $1, origem = 'troca'
       WHERE data = $2 AND ala_id = $3`,
      [substitutoId, data, alaId]
    );

    return res.json({ status: 'sucesso', mensagem: 'Troca registrada com sucesso.' });

  } catch (err) {
    console.error(err);
    return res.status(500).json({ erro: 'Erro interno do servidor.' });
  }
};
