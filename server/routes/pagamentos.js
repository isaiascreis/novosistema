const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/formas', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM formas_pagamento ORDER BY id');
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { venda_id, forma_pagamento_id, numero_parcelas, valor_total, data_primeiro_vencimento } = req.body;

    const pagamentoResult = await client.query(
      `INSERT INTO venda_pagamentos (venda_id, forma_pagamento_id, numero_parcelas, valor_total, data_primeiro_vencimento)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [venda_id, forma_pagamento_id, numero_parcelas, valor_total, data_primeiro_vencimento]
    );

    const pagamentoId = pagamentoResult.rows[0].id;
    const valorParcela = (parseFloat(valor_total) / numero_parcelas).toFixed(2);

    for (let i = 0; i < numero_parcelas; i++) {
      const dataVencimento = new Date(data_primeiro_vencimento);
      dataVencimento.setMonth(dataVencimento.getMonth() + i);

      await client.query(
        `INSERT INTO parcelas (venda_pagamento_id, numero_parcela, valor, data_vencimento)
         VALUES ($1, $2, $3, $4)`,
        [pagamentoId, i + 1, valorParcela, dataVencimento]
      );
    }

    await client.query('COMMIT');
    res.status(201).json(pagamentoResult.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.get('/venda/:vendaId', async (req, res) => {
  try {
    const pagamentos = await db.query(`
      SELECT vp.*, fp.nome as forma_pagamento_nome
      FROM venda_pagamentos vp
      LEFT JOIN formas_pagamento fp ON vp.forma_pagamento_id = fp.id
      WHERE vp.venda_id = $1
    `, [req.params.vendaId]);

    const parcelas = await db.query(`
      SELECT p.*
      FROM parcelas p
      INNER JOIN venda_pagamentos vp ON p.venda_pagamento_id = vp.id
      WHERE vp.venda_id = $1
      ORDER BY p.data_vencimento
    `, [req.params.vendaId]);

    res.json({
      pagamentos: pagamentos.rows,
      parcelas: parcelas.rows
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
