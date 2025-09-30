const express = require('express');
const router = express.Router();
const db = require('../db');
const { body, validationResult } = require('express-validator');

router.get('/', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT v.*, c.nome as cliente_nome,
        (SELECT COUNT(*) FROM venda_itens WHERE venda_id = v.id) as total_itens,
        (SELECT COUNT(*) FROM venda_passageiros WHERE venda_id = v.id) as total_passageiros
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

    const historico = await db.query(`
      SELECT * FROM venda_status_historico
      WHERE venda_id = $1
      ORDER BY created_at DESC
    `, [req.params.id]);

    res.json({
      ...venda.rows[0],
      itens: itens.rows,
      passageiros: passageiros.rows,
      pagamentos: pagamentos.rows,
      historico: historico.rows
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

const calcularTotaisVenda = (itens, descontoPercentual = 0, descontoValor = 0, feeAgencia = 0) => {
  let subtotal = 0;
  let totalCusto = 0;
  let totalVenda = 0;
  
  itens.forEach(item => {
    const quantidade = item.quantidade || 1;
    const custoUnitario = parseFloat(item.custo_unitario) || 0;
    const precoVendaUnitario = parseFloat(item.preco_venda_unitario) || 0;
    
    totalCusto += custoUnitario * quantidade;
    subtotal += precoVendaUnitario * quantidade;
  });

  let descontoTotal = parseFloat(descontoValor) || 0;
  if (descontoPercentual > 0) {
    descontoTotal = subtotal * (parseFloat(descontoPercentual) / 100);
  }

  const feeAgenciaValor = parseFloat(feeAgencia) || 0;
  totalVenda = subtotal - descontoTotal + feeAgenciaValor;

  const markupValor = subtotal - totalCusto;
  const markupPercentual = totalCusto > 0 ? (markupValor / totalCusto * 100) : 0;

  return {
    subtotal: parseFloat(subtotal.toFixed(2)),
    totalCusto: parseFloat(totalCusto.toFixed(2)),
    markup_valor: parseFloat(markupValor.toFixed(2)),
    markup_percentual: parseFloat(markupPercentual.toFixed(2)),
    desconto_valor: parseFloat(descontoTotal.toFixed(2)),
    fee_agencia: parseFloat(feeAgenciaValor.toFixed(2)),
    total_venda: parseFloat(totalVenda.toFixed(2))
  };
};

router.post('/', [
  body('cliente_id').isInt().withMessage('Cliente é obrigatório'),
  body('tipo').notEmpty().withMessage('Tipo de viagem é obrigatório'),
  body('itens').isArray({ min: 1 }).withMessage('Pelo menos um item é necessário')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { 
      cliente_id, tipo, data_viagem, itens, passageiros, observacoes,
      desconto_percentual, desconto_valor, fee_agencia 
    } = req.body;
    
    const numeroVenda = `VND-${Date.now()}`;
    
    const totais = calcularTotaisVenda(itens, desconto_percentual, desconto_valor, fee_agencia);

    const vendaResult = await client.query(
      `INSERT INTO vendas (
        numero_venda, cliente_id, tipo, data_viagem, 
        subtotal, total_custo, markup_valor, markup_percentual,
        desconto_percentual, desconto_valor, fee_agencia, total_venda, 
        observacoes, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
      [
        numeroVenda, cliente_id, tipo, data_viagem,
        totais.subtotal, totais.totalCusto, totais.markup_valor, totais.markup_percentual,
        desconto_percentual || 0, totais.desconto_valor, totais.fee_agencia, totais.total_venda,
        observacoes, 'cotacao'
      ]
    );

    const vendaId = vendaResult.rows[0].id;

    await client.query(
      `INSERT INTO venda_status_historico (venda_id, status_novo, observacao, usuario)
       VALUES ($1, $2, $3, $4)`,
      [vendaId, 'cotacao', 'Venda criada', 'sistema']
    );

    if (itens && itens.length > 0) {
      for (const item of itens) {
        const quantidade = item.quantidade || 1;
        const custoUnitario = parseFloat(item.custo_unitario) || 0;
        const precoVendaUnitario = parseFloat(item.preco_venda_unitario) || 0;
        const totalCustoItem = custoUnitario * quantidade;
        const totalVendaItem = precoVendaUnitario * quantidade;
        const margemPercentual = custoUnitario > 0 ? ((precoVendaUnitario - custoUnitario) / custoUnitario * 100) : 0;

        await client.query(
          `INSERT INTO venda_itens (
            venda_id, tipo_servico, descricao, fornecedor_id, quantidade, 
            custo_unitario, margem_percentual, preco_venda_unitario, 
            total_custo, total_venda, comissao_fornecedor
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            vendaId, item.tipo_servico, item.descricao, item.fornecedor_id, quantidade,
            custoUnitario, margemPercentual.toFixed(2), precoVendaUnitario,
            totalCustoItem, totalVendaItem, item.comissao || 0
          ]
        );

        if (item.fornecedor_id) {
          await client.query(
            `INSERT INTO contas_pagar (venda_id, fornecedor_id, valor, descricao, data_vencimento)
             VALUES ($1, $2, $3, $4, $5)`,
            [vendaId, item.fornecedor_id, totalCustoItem, `${item.tipo_servico} - ${item.descricao}`, data_viagem]
          );
        }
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

router.put('/:id/status', [
  body('status').isIn(['cotacao', 'pedido', 'confirmado', 'cancelado', 'finalizado'])
    .withMessage('Status inválido')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { status, observacao, usuario } = req.body;
    
    const vendaAtual = await client.query('SELECT status FROM vendas WHERE id = $1', [req.params.id]);
    
    if (vendaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const statusAnterior = vendaAtual.rows[0].status;

    const result = await client.query(
      'UPDATE vendas SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
      [status, req.params.id]
    );

    await client.query(
      `INSERT INTO venda_status_historico (venda_id, status_anterior, status_novo, observacao, usuario)
       VALUES ($1, $2, $3, $4, $5)`,
      [req.params.id, statusAnterior, status, observacao || null, usuario || 'sistema']
    );

    if (status === 'confirmado' && statusAnterior !== 'confirmado') {
      const contasExistentes = await client.query(
        'SELECT id FROM contas_receber WHERE venda_id = $1',
        [req.params.id]
      );

      if (contasExistentes.rows.length === 0) {
        const parcelas = await client.query(`
          SELECT p.id, p.valor, p.data_vencimento
          FROM parcelas p
          INNER JOIN venda_pagamentos vp ON p.venda_pagamento_id = vp.id
          WHERE vp.venda_id = $1
        `, [req.params.id]);

        if (parcelas.rows.length > 0) {
          for (const parcela of parcelas.rows) {
            await client.query(
              `INSERT INTO contas_receber (venda_id, parcela_id, valor, data_vencimento, status)
               VALUES ($1, $2, $3, $4, $5)`,
              [req.params.id, parcela.id, parcela.valor, parcela.data_vencimento, 'pendente']
            );
          }
        } else {
          const venda = await client.query('SELECT total_venda, data_viagem FROM vendas WHERE id = $1', [req.params.id]);
          await client.query(
            `INSERT INTO contas_receber (venda_id, valor, data_vencimento, status)
             VALUES ($1, $2, $3, $4)`,
            [req.params.id, venda.rows[0].total_venda, venda.rows[0].data_viagem, 'pendente']
          );
        }
      }
    }

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.put('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { desconto_percentual, desconto_valor, fee_agencia, observacoes } = req.body;

    const itens = await client.query('SELECT * FROM venda_itens WHERE venda_id = $1', [req.params.id]);
    
    const totais = calcularTotaisVenda(itens.rows, desconto_percentual, desconto_valor, fee_agencia);

    const result = await client.query(
      `UPDATE vendas SET 
        subtotal = $1, total_custo = $2, markup_valor = $3, markup_percentual = $4,
        desconto_percentual = $5, desconto_valor = $6, fee_agencia = $7,
        total_venda = $8, observacoes = $9, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $10 RETURNING *`,
      [
        totais.subtotal, totais.totalCusto, totais.markup_valor, totais.markup_percentual,
        desconto_percentual || 0, totais.desconto_valor, totais.fee_agencia,
        totais.total_venda, observacoes, req.params.id
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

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
