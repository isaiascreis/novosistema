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
        cr.id,
        cr.descricao,
        cr.valor,
        cr.data_vencimento,
        cr.data_recebimento as data_pagamento,
        cr.venda_id,
        v.numero_venda as venda_numero,
        cr.pagamento_metadata as dados_pagamento,
        cr.conciliado
      FROM contas_receber cr
      LEFT JOIN vendas v ON cr.venda_id = v.id
      ${whereClauseReceitas.replace('conta_bancaria_id', 'cr.conta_bancaria_id').replace('status', 'cr.status').replace('data_recebimento', 'cr.data_recebimento')}
      ORDER BY cr.data_recebimento, cr.id`,
      paramsReceitas
    );
    
    const despesas = await db.pool.query(
      `SELECT 
        'despesa' as tipo,
        cp.id,
        cp.descricao,
        cp.valor,
        cp.data_vencimento,
        cp.data_pagamento,
        cp.venda_id,
        v.numero_venda as venda_numero,
        cp.pagamento_metadata as dados_pagamento,
        cp.conciliado
      FROM contas_pagar cp
      LEFT JOIN vendas v ON cp.venda_id = v.id
      ${whereClauseDespesas.replace('conta_bancaria_id', 'cp.conta_bancaria_id').replace('status', 'cp.status').replace('data_pagamento', 'cp.data_pagamento')}
      ORDER BY cp.data_pagamento, cp.id`,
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

router.patch('/lancamento/conciliar', async (req, res) => {
  try {
    const { tipo, id } = req.body;
    
    if (!tipo || !id) {
      return res.status(400).json({ error: 'Tipo e ID são obrigatórios' });
    }
    
    const tabela = tipo === 'receita' ? 'contas_receber' : 'contas_pagar';
    
    const result = await db.pool.query(
      `UPDATE ${tabela} SET conciliado = true WHERE id = $1 RETURNING *`,
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Lançamento não encontrado' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/lancamento/desconciliar', async (req, res) => {
  try {
    const { tipo, id } = req.body;
    
    if (!tipo || !id) {
      return res.status(400).json({ error: 'Tipo e ID são obrigatórios' });
    }
    
    const tabela = tipo === 'receita' ? 'contas_receber' : 'contas_pagar';
    
    const result = await db.pool.query(
      `UPDATE ${tabela} SET conciliado = false WHERE id = $1 RETURNING *`,
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Lançamento não encontrado' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
