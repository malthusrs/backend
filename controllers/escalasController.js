const { pool } = require('../db');
const { getUserIdByName, getAlaIdByName } = require('../utils/escalas');
const express = require('express');
const router = express.Router();
const escalasController = require('../controllers/escalasController');

exports.gerarEscala = async (req, res) => {
  try {
    const { inicio, dias = 30, alas } = req.body;
    const ordemAlas = ['Alfa', 'Bravo', 'Charlie', 'Delta'];

    // Validar estrutura das alas
    for (const ala of ordemAlas) {
      if (!alas[ala] || !Array.isArray(alas[ala]) || alas[ala].length === 0) {
        throw new Error(`A ala ${ala} precisa ter pelo menos um bombeiro`);
      }
    }

    // Obter IDs para cada bombeiro de cada ala
    const ids = {};
    await Promise.all(
      ordemAlas.map(async (nome) => {
        const alaId = await getAlaIdByName(nome);
        if (!alaId) throw new Error(`Ala inválida: ${nome}`);

        const bombeirosIds = await Promise.all(
          alas[nome].map(async (bombeiro) => {
            const bombeiroId = await getUserIdByName(bombeiro);
            if (!bombeiroId) throw new Error(`Bombeiro inválido: ${bombeiro} na ala ${nome}`);
            return bombeiroId;
          })
        );

        ids[nome] = { alaId, bombeirosIds };
      })
    );

    let dataInicio = inicio ? new Date(inicio) : new Date();
    if (!inicio) {
      const { rows } = await pool.query(`SELECT MAX(data) as ultima FROM escalas`);
      if (rows[0].ultima) {
        dataInicio = new Date(rows[0].ultima);
        dataInicio.setDate(dataInicio.getDate() + 1);
      }
    }

    let indexInicial = 0;
    if (!inicio) {
      const { rows } = await pool.query(
        `SELECT a.nome AS ala_nome
         FROM escalas e
         JOIN alas a ON e.ala_id = a.id
         WHERE e.data = (SELECT MAX(data) FROM escalas)`
      );
      const idx = ordemAlas.indexOf(rows[0]?.ala_nome);
      if (idx >= 0) indexInicial = (idx + 1) % 4;
    }

    const insertValues = [];
    for (let i = 0; i < dias; i++) {
      const dia = new Date(dataInicio);
      dia.setDate(dia.getDate() + i);
      
      // Determina qual ala trabalha neste dia
      const alaNome = ordemAlas[(indexInicial + i) % 4];
      const { alaId, bombeirosIds } = ids[alaNome];
      
      // Para cada dia, seleciona todos os bombeiros daquela ala
      for (const bombeiroId of bombeirosIds) {
        insertValues.push([dia.toISOString().split('T')[0], alaId, bombeiroId, 'original']);
      }
    }

    const valuesFlat = insertValues.flat();
    const placeholders = insertValues.map((_, i) =>
      `($${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4})`
    ).join(', ');

    const insertQuery = `INSERT INTO escalas (data, ala_id, bombeiro_id, origem) VALUES ${placeholders}`;
    await pool.query(insertQuery, valuesFlat);

    return res.json({
      status: 'sucesso',
      mensagem: `Escala de ${dias} dias gerada com sucesso.`,
      inicio: dataInicio.toISOString().split('T')[0]
    });

  } catch (err) {
    console.error('[ERRO ESCALA]', err.message);
    return res.status(500).json({ erro: 'Erro ao gerar escala.' });
  }
};

exports.consultarEscala = async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT 
        e.data, 
        a.nome AS ala, 
        u.nome AS bombeiro,
        e.origem
      FROM escalas e
      JOIN alas a ON e.ala_id = a.id
      JOIN usuarios u ON e.bombeiro_id = u.id
      ORDER BY e.data ASC
    `);

    return res.json({ escala: rows });

  } catch (err) {
    console.error('[ERRO CONSULTA ESCALA]', err.message);
    return res.status(500).json({ erro: 'Erro ao consultar a escala.' });
  }
};

exports.exportarEscalaPDF = async (req, res) => {
  try {
    const PDFDocument = require('pdfkit-table');
    const doc = new PDFDocument({ margin: 30, size: 'A4' });

    // Buscar dados da escala agrupados por data
    const { rows } = await pool.query(`
      SELECT 
        e.data,
        a.nome AS ala,
        STRING_AGG(u.nome, ', ' ORDER BY u.nome) AS bombeiros
      FROM escalas e
      JOIN alas a ON e.ala_id = a.id
      JOIN usuarios u ON e.bombeiro_id = u.id
      GROUP BY e.data, a.nome
      ORDER BY e.data ASC
    `);

    // Agrupar por data
    const escalaPorData = rows.reduce((acc, row) => {
      const data = new Date(row.data).toLocaleDateString('pt-BR');
      if (!acc[data]) {
        acc[data] = [];
      }
      acc[data].push(row);
      return acc;
    }, {});

    // Configurar título
    doc
      .fontSize(16)
      .text('Escala de Bombeiros', { align: 'center' })
      .moveDown();

    // Para cada data
    for (const [data, escala] of Object.entries(escalaPorData)) {
      // Adicionar data
      doc
        .fontSize(12)
        .text(`Data: ${data}`, { underline: true })
        .moveDown(0.5);

      // Preparar dados da tabela
      const tableData = {
        headers: ['Ala', 'Bombeiros'],
        rows: escala.map(row => [
          row.ala,
          row.bombeiros
        ])
      };

      // Desenhar tabela
      await doc.table(tableData, {
        prepareHeader: () => doc.fontSize(10),
        prepareRow: () => doc.fontSize(10),
        width: 550,
        columnsSize: [100, 450]
      });

      // Espaço entre tabelas
      doc.moveDown();
    }

    // Stream do PDF
    let buffers = [];
    doc.on('data', buffers.push.bind(buffers));
    doc.on('end', () => {
      const pdfData = Buffer.concat(buffers);
      res
        .writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename=escala.pdf',
          'Content-Length': pdfData.length
        })
        .end(pdfData);
    });

    doc.end();

  } catch (err) {
    console.error('[ERRO PDF]', err);
    return res.status(500).json({ erro: 'Erro ao gerar PDF.' });
  }
};


