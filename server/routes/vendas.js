const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT v.*, c.nome as cliente_nome
      FROM vendas v
      LEFT JOIN clientes c ON v.cliente_id = c.id
      ORDER BY v.id DESC
    `);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const venda = await db.query(`
      SELECT v.*, c.nome as cliente_nome, c.email as cliente_email
      FROM vendas v
      LEFT JOIN clientes c ON v.cliente_id = c.id
      WHERE v.id = $1
    `, [req.params.id]);

    if (venda.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const itens = await db.query(`
      SELECT vi.*, f.nome as fornecedor_nome
      FROM venda_itens vi
      LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
      WHERE vi.venda_id = $1
    `, [req.params.id]);

    const passageiros = await db.query(`
      SELECT p.*
      FROM passageiros p
      INNER JOIN venda_passageiros vp ON p.id = vp.passageiro_id
      WHERE vp.venda_id = $1
    `, [req.params.id]);

    const pagamentos = await db.query(`
      SELECT vp.*, fp.nome as forma_pagamento_nome
      FROM venda_pagamentos vp
      LEFT JOIN formas_pagamento fp ON vp.forma_pagamento_id = fp.id
      WHERE vp.venda_id = $1
    `, [req.params.id]);

    res.json({
      ...venda.rows[0],
      itens: itens.rows,
      passageiros: passageiros.rows,
      pagamentos: pagamentos.rows
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { cliente_id, tipo, data_viagem, itens, passageiros, observacoes } = req.body;
    
    const numeroVenda = `VND-${Date.now()}`;
    
    let totalCusto = 0;
    let totalVenda = 0;
    
    if (itens && itens.length > 0) {
      itens.forEach(item => {
        totalCusto += (parseFloat(item.custo_unitario) || 0) * (item.quantidade || 1);
        totalVenda += (parseFloat(item.preco_venda_unitario) || 0) * (item.quantidade || 1);
      });
    }

    const markupPercentual = totalCusto > 0 ? ((totalVenda - totalCusto) / totalCusto * 100).toFixed(2) : 0;

    const vendaResult = await client.query(
      `INSERT INTO vendas (numero_venda, cliente_id, tipo, data_viagem, total_custo, total_venda, markup_percentual, observacoes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [numeroVenda, cliente_id, tipo, data_viagem, totalCusto, totalVenda, markupPercentual, observacoes]
    );

    const vendaId = vendaResult.rows[0].id;

    if (itens && itens.length > 0) {
      for (const item of itens) {
        await client.query(
          `INSERT INTO venda_itens (venda_id, tipo_servico, descricao, fornecedor_id, quantidade, custo_unitario, preco_venda_unitario, comissao)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [vendaId, item.tipo_servico, item.descricao, item.fornecedor_id, item.quantidade, item.custo_unitario, item.preco_venda_unitario, item.comissao || 0]
        );
      }
    }

    if (passageiros && passageiros.length > 0) {
      for (const passageiroId of passageiros) {
        await client.query(
          'INSERT INTO venda_passageiros (venda_id, passageiro_id) VALUES ($1, $2)',
          [vendaId, passageiroId]
        );
      }
    }

    await client.query('COMMIT');

    const vendaCompleta = await client.query('SELECT * FROM vendas WHERE id = $1', [vendaId]);
    res.status(201).json(vendaCompleta.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.put('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const result = await db.query(
      'UPDATE vendas SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
      [status, req.params.id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { desconto, observacoes } = req.body;
    const result = await db.query(
      'UPDATE vendas SET desconto = $1, observacoes = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 RETURNING *',
      [desconto, observacoes, req.params.id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
