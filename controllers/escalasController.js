const { pool } = require('../db');
const { getUserIdByName, getAlaIdByName } = require('../utils/escalas');

exports.gerarEscala = async (req, res) => {
  try {
    const { inicio, dias = 30, alas } = req.body;
    const ordemAlas = ['Alfa', 'Bravo', 'Charlie', 'Delta'];

    const ids = {};
    await Promise.all(
      ordemAlas.map(async (nome) => {
        const [alaId, bombeiroId] = await Promise.all([
          getAlaIdByName(nome),
          getUserIdByName(alas[nome])
        ]);
        if (!alaId || !bombeiroId) throw new Error(`Ala ou bombeiro inválido: ${nome}`);
        ids[nome] = { alaId, bombeiroId };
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
      const alaNome = ordemAlas[(indexInicial + i) % 4];
      const { alaId, bombeiroId } = ids[alaNome];
      insertValues.push([dia.toISOString().split('T')[0], alaId, bombeiroId, 'original']);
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

const PDFDocument = require('pdfkit');


exports.exportarEscalaPDF = async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT 
        e.data, 
        a.nome AS ala, 
        u.nome AS bombeiro
      FROM escalas e
      JOIN alas a ON e.ala_id = a.id
      JOIN usuarios u ON e.bombeiro_id = u.id
      ORDER BY e.data ASC
    `);

    const doc = new PDFDocument({ margin: 40 });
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

    // Título
    doc.fontSize(16).font('Helvetica-Bold').text('Escala de Serviço - Corpo de Bombeiros', {
      align: 'center',
    });
    doc.moveDown(1.5);

    // Cabeçalho da Tabela
    const tableTop = doc.y;
    const columnWidths = { data: 100, ala: 150, bombeiro: 250 };

    // Desenha o cabeçalho
    doc
      .fontSize(12)
      .font('Helvetica-Bold')
      .text('Data', 50, tableTop)
      .text('Ala', 150, tableTop)
      .text('Bombeiro', 300, tableTop);

    // Linha abaixo do cabeçalho
    doc.moveTo(40, tableTop + 18).lineTo(550, tableTop + 18).stroke();

    // Linhas da tabela
    let y = tableTop + 25;
    doc.font('Helvetica').fontSize(11);

    rows.forEach((linha, index) => {
      const dataFormatada = new Date(linha.data).toLocaleDateString('pt-BR');

      doc.text(dataFormatada, 50, y);
      doc.text(linha.ala, 150, y);
      doc.text(linha.bombeiro, 300, y);

      // Desenha linhas horizontais
      doc.moveTo(40, y + 15).lineTo(550, y + 15).stroke();

      y += 20;

      // Quebra de página se necessário
      if (y > 750) {
        doc.addPage();
        y = 50;
      }
    });

    // Bordas verticais da tabela (simples para visual)
    doc.moveTo(40, tableTop - 5).lineTo(40, y).stroke(); // Esquerda
    doc.moveTo(140, tableTop - 5).lineTo(140, y).stroke(); // Entre Data e Ala
    doc.moveTo(290, tableTop - 5).lineTo(290, y).stroke(); // Entre Ala e Bombeiro
    doc.moveTo(550, tableTop - 5).lineTo(550, y).stroke(); // Direita

    doc.end();

  } catch (err) {
    console.error('[ERRO PDF]', err.message);
    return res.status(500).json({ erro: 'Erro ao exportar a escala.' });
  }
};


