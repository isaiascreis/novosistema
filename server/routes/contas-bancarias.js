const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const result = await db.pool.query(`
      SELECT 
        cb.*,
        cb.saldo_inicial +
        COALESCE((
          SELECT SUM(cr.valor) 
          FROM contas_receber cr 
          WHERE cr.conta_bancaria_id = cb.id AND cr.status = 'liquidado'
        ), 0) -
        COALESCE((
          SELECT SUM(cp.valor) 
          FROM contas_pagar cp 
          WHERE cp.conta_bancaria_id = cb.id AND cp.status = 'liquidado'
        ), 0) as saldo_atual
      FROM contas_bancarias cb
      WHERE cb.ativo = true
      ORDER BY cb.nome
    `);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.pool.query(
      `SELECT 
        cb.*,
        cb.saldo_inicial +
        COALESCE((
          SELECT SUM(cr.valor) 
          FROM contas_receber cr 
          WHERE cr.conta_bancaria_id = cb.id AND cr.status = 'liquidado'
        ), 0) -
        COALESCE((
          SELECT SUM(cp.valor) 
          FROM contas_pagar cp 
          WHERE cp.conta_bancaria_id = cb.id AND cp.status = 'liquidado'
        ), 0) as saldo_atual
      FROM contas_bancarias cb
      WHERE cb.id = $1`,
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Conta bancária não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/extrato', async (req, res) => {
  try {
    const { id } = req.params;
    const { data_inicio, data_fim } = req.query;
    
    const conta = await db.pool.query(
      'SELECT * FROM contas_bancarias WHERE id = $1',
      [id]
    );
    
    if (conta.rows.length === 0) {
      return res.status(404).json({ error: 'Conta bancária não encontrada' });
    }
    
    let whereClauseReceitas = 'WHERE conta_bancaria_id = $1 AND status = $2';
    let whereClauseDespesas = 'WHERE conta_bancaria_id = $1 AND status = $2';
    let paramsReceitas = [id, 'liquidado'];
    let paramsDespesas = [id, 'liquidado'];
    
    if (data_inicio && data_fim) {
      whereClauseReceitas += ' AND data_recebimento BETWEEN $3 AND $4';
      whereClauseDespesas += ' AND data_pagamento BETWEEN $3 AND $4';
      paramsReceitas.push(data_inicio, data_fim);
      paramsDespesas.push(data_inicio, data_fim);
    }
    
    const receitas = await db.pool.query(
      `SELECT 
        'receita' as tipo,
        id,
        descricao,
        valor,
        data_vencimento,
        data_recebimento as data_pagamento,
        venda_id,
        pagamento_metadata as dados_pagamento
      FROM contas_receber
      ${whereClauseReceitas}
      ORDER BY data_recebimento, id`,
      paramsReceitas
    );
    
    const despesas = await db.pool.query(
      `SELECT 
        'despesa' as tipo,
        id,
        descricao,
        valor,
        data_vencimento,
        data_pagamento,
        venda_id,
        pagamento_metadata as dados_pagamento
      FROM contas_pagar
      ${whereClauseDespesas}
      ORDER BY data_pagamento, id`,
      paramsDespesas
    );
    
    const movimentacoes = [...receitas.rows, ...despesas.rows]
      .sort((a, b) => new Date(a.data_pagamento) - new Date(b.data_pagamento));
    
    let saldo = parseFloat(conta.rows[0].saldo_inicial);
    const extrato = [];
    let dataAtual = null;
    let receitasDia = 0;
    let despesasDia = 0;
    
    movimentacoes.forEach(mov => {
      const dataMov = mov.data_pagamento.toISOString().split('T')[0];
      
      if (dataAtual && dataAtual !== dataMov) {
        extrato.push({
          tipo: 'resumo_dia',
          data: dataAtual,
          receitas_dia: receitasDia,
          despesas_dia: despesasDia,
          saldo_dia: saldo
        });
        receitasDia = 0;
        despesasDia = 0;
      }
      
      dataAtual = dataMov;
      
      if (mov.tipo === 'receita') {
        saldo += parseFloat(mov.valor);
        receitasDia += parseFloat(mov.valor);
      } else {
        saldo -= parseFloat(mov.valor);
        despesasDia += parseFloat(mov.valor);
      }
      
      extrato.push({
        ...mov,
        saldo_apos: saldo
      });
    });
    
    if (dataAtual) {
      extrato.push({
        tipo: 'resumo_dia',
        data: dataAtual,
        receitas_dia: receitasDia,
        despesas_dia: despesasDia,
        saldo_dia: saldo
      });
    }
    
    res.json({
      conta: conta.rows[0],
      saldo_inicial: conta.rows[0].saldo_inicial,
      saldo_atual: saldo,
      movimentacoes: extrato
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', [
  body('nome').notEmpty().withMessage('Nome é obrigatório'),
  body('tipo').optional().isIn(['corrente', 'poupanca', 'investimento']),
  body('saldo_inicial').optional().isNumeric()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const { nome, banco, agencia, conta, tipo, saldo_inicial } = req.body;
    
    const result = await db.pool.query(
      `INSERT INTO contas_bancarias (nome, banco, agencia, conta, tipo, saldo_inicial) 
       VALUES ($1, $2, $3, $4, $5, $6) 
       RETURNING *`,
      [nome, banco || null, agencia || null, conta || null, tipo || 'corrente', saldo_inicial || 0]
    );
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { nome, banco, agencia, conta, tipo, saldo_inicial, ativo } = req.body;
    
    const result = await db.pool.query(
      `UPDATE contas_bancarias 
       SET nome = COALESCE($1, nome),
           banco = COALESCE($2, banco),
           agencia = COALESCE($3, agencia),
           conta = COALESCE($4, conta),
           tipo = COALESCE($5, tipo),
           saldo_inicial = COALESCE($6, saldo_inicial),
           ativo = COALESCE($7, ativo),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $8
       RETURNING *`,
      [nome, banco, agencia, conta, tipo, saldo_inicial, ativo, id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Conta bancária não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    await db.pool.query(
      'UPDATE contas_bancarias SET ativo = false WHERE id = $1',
      [id]
    );
    
    res.json({ message: 'Conta bancária desativada com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
