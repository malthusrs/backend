const { pool } = require('../db');
const { getUserIdByName, getAlaIdByName } = require('../utils/escalas');
const express = require('express');
const router = express.Router();
const escalasController = require('../controllers/escalasController');
const { underline } = require('pdfkit');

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
    const doc = new PDFDocument({ 
      margin: 30, 
      size: 'A4',
      bufferPages: true // Permite controle melhor das páginas
    });

    // Configurar título principal - sempre no topo
    doc
      .fontSize(20)
      .fillColor('black')
      .text('Escala de Bombeiros', {
        align: 'center',
        lineGap: 20
      }, )
      .moveDown(2);

    // Atualizada query da escala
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

    // Atualizada query das trocas
    const { rows: trocas } = await pool.query(`
      SELECT 
        t.data,
        u1.nome as bombeiro_original,
        u2.nome as bombeiro_substituto,
        a.nome as ala
      FROM trocas t
      JOIN usuarios u1 ON t.original_id = u1.id
      JOIN usuarios u2 ON t.substituto_id = u2.id
      JOIN alas a ON t.ala_id = a.id
      WHERE t.validada = true
      ORDER BY t.data ASC
    `);

    // Agrupar trocas por data
    const trocasPorData = trocas.reduce((acc, troca) => {
      const data = new Date(troca.data).toLocaleDateString('pt-BR');
      if (!acc[data]) {
        acc[data] = [];
      }
      acc[data].push(troca);
      return acc;
    }, {});

    // Agrupar por data
    const escalaPorData = rows.reduce((acc, row) => {
      const data = new Date(row.data).toLocaleDateString('pt-BR');
      if (!acc[data]) {
        acc[data] = [];
      }
      acc[data].push(row);
      return acc;
    }, {});

    // Para cada data
    for (const [data, escala] of Object.entries(escalaPorData)) {
      // Verifica se precisa de nova página
      if (doc.y > 700) {
        doc.addPage();
        // Adiciona título em cada nova página
        doc
          .fontSize(20)
          .fillColor('black')
          .text('Escala de Bombeiros', {
            align: 'center',
            lineGap: 20
          })
          .moveDown(2);
      }

      // Adicionar data
      doc
        .fontSize(12)
        .fillColor('black')
        .text(`Data: ${data}`, { underline: true })
        .moveDown(0.5);

      // Tabela da escala
      const tableData = {
        headers: ['Ala', 'Bombeiros'],
        rows: escala.map(row => [
          row.ala,
          row.bombeiros
        ])
      };

      await doc.table(tableData, {
        prepareHeader: () => doc.fontSize(10).fillColor('black'),
        prepareRow: () => doc.fontSize(10).fillColor('black'),
        width: 550,
        columnsSize: [100, 450]
      });

      // Se houver trocas nesta data
      if (trocasPorData[data] && trocasPorData[data].length > 0) {
        doc.moveDown(0.5);
        
        const trocasTableData = {
          headers: ['Trocas do dia'],
          rows: trocasPorData[data].map(troca => [
            `${troca.bombeiro_substituto} para ${troca.bombeiro_original}`
          ])
        };

        await doc.table(trocasTableData, {
          prepareHeader: () => doc.fontSize(10).fillColor('black'),
          prepareRow: () => doc.fontSize(10).fillColor('black'),
          width: 550,
          columnsSize: [550]
        });
      }

      doc.moveDown(1.5); // Aumenta espaço entre dias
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


