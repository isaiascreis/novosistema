const express = require('express');
const router = express.Router();
const db = require('../db');
const PDFDocument = require('pdfkit');

router.post('/gerar/:tipo', async (req, res) => {
  try {
    const { tipo } = req.params;
    const { venda_id } = req.body;

    const venda = await db.query(`
      SELECT v.*, c.nome as cliente_nome, c.email as cliente_email, c.telefone as cliente_telefone
      FROM vendas v
      LEFT JOIN clientes c ON v.cliente_id = c.id
      WHERE v.id = $1
    `, [venda_id]);

    if (venda.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const itens = await db.query(`
      SELECT vi.*, f.nome as fornecedor_nome
      FROM venda_itens vi
      LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
      WHERE vi.venda_id = $1
    `, [venda_id]);

    const vendaData = venda.rows[0];
    const doc = new PDFDocument();

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=${tipo}-${vendaData.numero_venda}.pdf`);

    doc.pipe(res);

    doc.fontSize(20).text(`${tipo.toUpperCase()}`, { align: 'center' });
    doc.moveDown();
    doc.fontSize(12).text(`Número: ${vendaData.numero_venda}`);
    doc.text(`Data: ${new Date().toLocaleDateString('pt-BR')}`);
    doc.text(`Status: ${vendaData.status}`);
    doc.moveDown();

    doc.fontSize(14).text('Dados do Cliente:', { underline: true });
    doc.fontSize(12).text(`Nome: ${vendaData.cliente_nome || 'N/A'}`);
    doc.text(`Email: ${vendaData.cliente_email || 'N/A'}`);
    doc.text(`Telefone: ${vendaData.cliente_telefone || 'N/A'}`);
    doc.moveDown();

    doc.fontSize(14).text('Itens da Venda:', { underline: true });
    doc.moveDown(0.5);

    itens.rows.forEach((item, index) => {
      doc.fontSize(12).text(`${index + 1}. ${item.tipo_servico} - ${item.descricao || 'N/A'}`);
      doc.fontSize(10).text(`   Fornecedor: ${item.fornecedor_nome || 'N/A'}`);
      doc.text(`   Quantidade: ${item.quantidade} | Custo Unit.: R$ ${parseFloat(item.custo_unitario || 0).toFixed(2)}`);
      doc.text(`   Preço Venda Unit.: R$ ${parseFloat(item.preco_venda_unitario || 0).toFixed(2)}`);
      doc.moveDown(0.5);
    });

    doc.moveDown();
    doc.fontSize(14).text('Resumo Financeiro:', { underline: true });
    doc.fontSize(12).text(`Total Custo: R$ ${parseFloat(vendaData.total_custo || 0).toFixed(2)}`);
    doc.text(`Total Venda: R$ ${parseFloat(vendaData.total_venda || 0).toFixed(2)}`);
    doc.text(`Markup: ${parseFloat(vendaData.markup_percentual || 0).toFixed(2)}%`);
    doc.text(`Desconto: R$ ${parseFloat(vendaData.desconto || 0).toFixed(2)}`);
    
    const valorFinal = parseFloat(vendaData.total_venda || 0) - parseFloat(vendaData.desconto || 0);
    doc.fontSize(14).text(`Valor Final: R$ ${valorFinal.toFixed(2)}`, { underline: true });

    if (vendaData.observacoes) {
      doc.moveDown();
      doc.fontSize(12).text('Observações:');
      doc.fontSize(10).text(vendaData.observacoes);
    }

    doc.end();

    await db.query(
      'INSERT INTO documentos (venda_id, tipo) VALUES ($1, $2)',
      [venda_id, tipo]
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
