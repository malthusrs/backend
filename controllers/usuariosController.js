const { pool } = require('../db');

exports.adicionarUsuario = async (req, res) => {
  try {
    console.log('Body recebido:', req.body);
    const { nomes } = req.body;
    
    if (!nomes) {
      return res.status(400).json({ 
        erro: 'O campo nomes é obrigatório' 
      });
    }

    if (!Array.isArray(nomes)) {
      return res.status(400).json({ 
        erro: 'O campo nomes deve ser um array' 
      });
    }

    if (nomes.length === 0) {
      return res.status(400).json({ 
        erro: 'O array de nomes não pode estar vazio' 
      });
    }

    // Validar cada nome
    const nomesInvalidos = nomes.filter(nome => !nome || typeof nome !== 'string' || nome.trim() === '');
    if (nomesInvalidos.length > 0) {
      return res.status(400).json({ 
        erro: 'Todos os nomes devem ser strings não vazias',
        nomesInvalidos 
      });
    }

    console.log('Iniciando inserção de usuários...');
    const promises = nomes.map(async nome => {
      try {
        const result = await pool.query(
          'INSERT INTO usuarios (nome) VALUES ($1) RETURNING id, nome',
          [nome.trim()]
        );
        console.log(`Usuário inserido com sucesso:`, result.rows[0]);
        return result;
      } catch (err) {
        console.error(`Erro ao inserir usuário ${nome}:`, err);
        throw err;
      }
    });

    const results = await Promise.all(promises);
    const usuarios = results.map(result => result.rows[0]);

    console.log('Usuários inseridos com sucesso:', usuarios);
    return res.status(201).json({
      status: 'sucesso',
      usuarios: usuarios
    });
  } catch (err) {
    console.error('[ERRO USUARIO]', err);
    return res.status(500).json({ 
      erro: 'Erro ao adicionar usuários.',
      detalhes: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};