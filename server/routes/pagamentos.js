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
      `INSERT INTO venda_pagamentos (venda_id, forma_pagamento_id, tipo, numero_parcelas, valor_total, data_primeiro_vencimento, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [venda_id, forma_pagamento_id, 'recebimento', numero_parcelas, valor_total, data_primeiro_vencimento, 'pendente']
    );

    const pagamentoId = pagamentoResult.rows[0].id;
    const valorParcela = (parseFloat(valor_total) / numero_parcelas).toFixed(2);

    for (let i = 0; i < numero_parcelas; i++) {
      const dataVencimento = new Date(data_primeiro_vencimento);
      dataVencimento.setMonth(dataVencimento.getMonth() + i);

      await client.query(
        `INSERT INTO parcelas (venda_pagamento_id, venda_id, numero_parcela, tipo, valor_liquido, data_vencimento, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [pagamentoId, venda_id, i + 1, 'recebimento', valorParcela, dataVencimento, 'pendente']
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

router.patch('/parcelas/:id/pagamento', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { id } = req.params;
    const {
      data_pagamento,
      forma_pagamento,
      conta_caixa,
      pix_chave,
      pix_e2e,
      pix_banco,
      cartao_bandeira,
      cartao_nsu,
      cartao_mdr_percentual,
      cartao_mdr_valor,
      cartao_parcelas,
      cartao_liquidacao_dias,
      cartao_gateway,
      boleto_carteira,
      boleto_linha_digitavel,
      boleto_nosso_numero,
      boleto_tarifa,
      boleto_status,
      comprovante_path,
      observacoes
    } = req.body;

    const parcelaAtual = await client.query('SELECT * FROM parcelas WHERE id = $1', [id]);
    if (parcelaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Parcela não encontrada' });
    }

    const updateFields = ['updated_at = CURRENT_TIMESTAMP'];
    const params = [id];
    let paramCount = 2;

    if (data_pagamento) {
      updateFields.push(`data_pagamento = $${paramCount}`);
      params.push(data_pagamento);
      paramCount++;
    }

    if (forma_pagamento) {
      updateFields.push(`forma_pagamento = $${paramCount}`);
      params.push(forma_pagamento);
      paramCount++;
    }

    if (conta_caixa) {
      updateFields.push(`conta_caixa = $${paramCount}`);
      params.push(conta_caixa);
      paramCount++;
    }

    if (pix_chave) {
      updateFields.push(`pix_chave = $${paramCount}`);
      params.push(pix_chave);
      paramCount++;
    }

    if (pix_e2e) {
      updateFields.push(`pix_e2e = $${paramCount}`);
      params.push(pix_e2e);
      paramCount++;
    }

    if (pix_banco) {
      updateFields.push(`pix_banco = $${paramCount}`);
      params.push(pix_banco);
      paramCount++;
    }

    if (cartao_bandeira) {
      updateFields.push(`cartao_bandeira = $${paramCount}`);
      params.push(cartao_bandeira);
      paramCount++;
    }

    if (cartao_nsu) {
      updateFields.push(`cartao_nsu = $${paramCount}`);
      params.push(cartao_nsu);
      paramCount++;
    }

    if (!Number.isNaN(parseFloat(cartao_mdr_percentual))) {
      updateFields.push(`cartao_mdr_percentual = $${paramCount}`);
      params.push(cartao_mdr_percentual);
      paramCount++;
    }

    if (!Number.isNaN(parseFloat(cartao_mdr_valor))) {
      updateFields.push(`cartao_mdr_valor = $${paramCount}`);
      params.push(cartao_mdr_valor);
      paramCount++;
    }

    if (cartao_parcelas) {
      updateFields.push(`cartao_parcelas = $${paramCount}`);
      params.push(cartao_parcelas);
      paramCount++;
    }

    if (cartao_liquidacao_dias) {
      updateFields.push(`cartao_liquidacao_dias = $${paramCount}`);
      params.push(cartao_liquidacao_dias);
      paramCount++;
    }

    if (cartao_gateway) {
      updateFields.push(`cartao_gateway = $${paramCount}`);
      params.push(cartao_gateway);
      paramCount++;
    }

    if (boleto_carteira) {
      updateFields.push(`boleto_carteira = $${paramCount}`);
      params.push(boleto_carteira);
      paramCount++;
    }

    if (boleto_linha_digitavel) {
      updateFields.push(`boleto_linha_digitavel = $${paramCount}`);
      params.push(boleto_linha_digitavel);
      paramCount++;
    }

    if (boleto_nosso_numero) {
      updateFields.push(`boleto_nosso_numero = $${paramCount}`);
      params.push(boleto_nosso_numero);
      paramCount++;
    }

    if (!Number.isNaN(parseFloat(boleto_tarifa))) {
      updateFields.push(`boleto_tarifa = $${paramCount}`);
      params.push(boleto_tarifa);
      paramCount++;
    }

    if (boleto_status) {
      updateFields.push(`boleto_status = $${paramCount}`);
      params.push(boleto_status);
      paramCount++;
    }

    if (comprovante_path) {
      updateFields.push(`comprovante_path = $${paramCount}`);
      updateFields.push(`comprovante_anexado = true`);
      params.push(comprovante_path);
      paramCount++;
    }

    if (observacoes) {
      updateFields.push(`observacoes = $${paramCount}`);
      params.push(observacoes);
      paramCount++;
    }

    updateFields.push(`status = $${paramCount}`);
    params.push(data_pagamento ? 'pago' : 'pendente');
    paramCount++;

    const query = `UPDATE parcelas SET ${updateFields.join(', ')} WHERE id = $1 RETURNING *`;
    const result = await client.query(query, params);

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

module.exports = router;
