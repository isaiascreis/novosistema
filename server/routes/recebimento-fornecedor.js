const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

/**
 * 💰 ENDPOINT: Recebimento Fornecedor x Agência
 * Registra valores a receber de fornecedores em contas_receber
 */
router.post('/', requireAuth, async (req, res) => {
  let client;
  
  try {
    const {
      venda_id,
      fornecedor_id,
      categoria_id,
      valor,
      data_vencimento,
      descricao,
      observacao
    } = req.body;

    console.log('📥 [RECEBIMENTO FORNECEDOR] Dados recebidos:', {
      venda_id,
      fornecedor_id,
      categoria_id,
      valor,
      data_vencimento
    });

    if (!venda_id) {
      return res.status(400).json({ error: 'ID da venda é obrigatório' });
    }

    if (!fornecedor_id) {
      return res.status(400).json({ error: 'Fornecedor é obrigatório' });
    }

    if (!categoria_id) {
      return res.status(400).json({ error: 'Categoria é obrigatória' });
    }

    if (!valor || parseFloat(valor) <= 0) {
      return res.status(400).json({ error: 'Valor deve ser maior que zero' });
    }

    if (!data_vencimento) {
      return res.status(400).json({ error: 'Data de vencimento é obrigatória' });
    }

    if (!descricao) {
      return res.status(400).json({ error: 'Descrição é obrigatória' });
    }

    client = await db.pool.connect();
    await client.query('BEGIN');

    const vendaCheck = await client.query(
      'SELECT id FROM vendas WHERE id = $1',
      [venda_id]
    );

    if (vendaCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const fornecedorCheck = await client.query(
      `SELECT vi.id 
       FROM venda_itens vi 
       WHERE vi.venda_id = $1 AND vi.fornecedor_id = $2 
       LIMIT 1`,
      [venda_id, fornecedor_id]
    );

    if (fornecedorCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ 
        error: 'Fornecedor não está vinculado a nenhum item desta venda' 
      });
    }

    const categoriaCheck = await client.query(
      'SELECT id, tipo FROM categorias_plano_contas WHERE id = $1 AND ativo = true',
      [categoria_id]
    );

    if (categoriaCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Categoria não encontrada ou inativa' });
    }

    if (categoriaCheck.rows[0].tipo !== 'receita') {
      await client.query('ROLLBACK');
      return res.status(400).json({ 
        error: 'Categoria deve ser do tipo RECEITA (não despesa)' 
      });
    }

    const result = await client.query(`
      INSERT INTO contas_receber (
        venda_id,
        fornecedor_id,
        categoria_id,
        valor,
        saldo_em_aberto,
        data_vencimento,
        descricao,
        observacao,
        status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pendente')
      RETURNING *
    `, [
      venda_id,
      fornecedor_id,
      categoria_id,
      parseFloat(valor),
      parseFloat(valor),
      data_vencimento,
      descricao,
      observacao || null
    ]);

    await client.query('COMMIT');

    console.log('✅ [RECEBIMENTO FORNECEDOR] Registrado com sucesso. ID:', result.rows[0].id);

    res.status(201).json({
      success: true,
      message: 'Recebimento registrado com sucesso',
      lancamento: result.rows[0]
    });

  } catch (error) {
    if (client) {
      await client.query('ROLLBACK');
    }
    console.error('❌ [RECEBIMENTO FORNECEDOR] Erro:', error);
    res.status(500).json({ error: error.message });
  } finally {
    if (client) {
      client.release();
    }
  }
});

module.exports = router;
