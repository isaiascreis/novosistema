const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const { 
      periodo = 'mes', 
      dataInicio, 
      dataFim, 
      tipoData = 'vencimento',
      statusAberto = 'false',
      statusLiquidado = 'true'
    } = req.query;
    
    const campoDataReceber = tipoData === 'liquidacao' ? 'data_recebimento' : 'data_vencimento';
    const campoDataPagar = tipoData === 'liquidacao' ? 'data_pagamento' : 'data_vencimento';
    
    let whereClauseReceber = '';
    let whereClausePagar = '';
    let params = [];
    
    if (periodo === 'mes') {
      whereClauseReceber = `AND EXTRACT(MONTH FROM ${campoDataReceber}) = EXTRACT(MONTH FROM CURRENT_DATE) 
                            AND EXTRACT(YEAR FROM ${campoDataReceber}) = EXTRACT(YEAR FROM CURRENT_DATE)`;
      whereClausePagar = `AND EXTRACT(MONTH FROM ${campoDataPagar}) = EXTRACT(MONTH FROM CURRENT_DATE) 
                          AND EXTRACT(YEAR FROM ${campoDataPagar}) = EXTRACT(YEAR FROM CURRENT_DATE)`;
    } else if (periodo === 'ano') {
      whereClauseReceber = `AND EXTRACT(YEAR FROM ${campoDataReceber}) = EXTRACT(YEAR FROM CURRENT_DATE)`;
      whereClausePagar = `AND EXTRACT(YEAR FROM ${campoDataPagar}) = EXTRACT(YEAR FROM CURRENT_DATE)`;
    } else if (periodo === 'personalizado' && dataInicio && dataFim) {
      whereClauseReceber = `AND ${campoDataReceber} BETWEEN $1 AND $2`;
      whereClausePagar = `AND ${campoDataPagar} BETWEEN $1 AND $2`;
      params = [dataInicio, dataFim];
    }
    
    const statusList = [];
    if (statusAberto === 'true') statusList.push("'pendente'", "'parcial'");
    if (statusLiquidado === 'true') statusList.push("'liquidado'", "'recebido'", "'pago'");
    
    const statusFilter = statusList.length > 0 ? 
      `AND status IN (${statusList.join(',')})` : 
      'AND 1=0';
    
    const categoriasResult = await db.pool.query(`
      SELECT 
        id,
        codigo,
        descricao,
        tipo,
        categoria_pai_id,
        nivel,
        repasse
      FROM categorias_plano_contas
      WHERE ativo = true
      ORDER BY codigo
    `);
    
    const receitasResult = await db.pool.query(`
      SELECT 
        categoria_id,
        SUM(valor) as total
      FROM contas_receber
      WHERE (tipo IS NULL OR tipo != 'informativo')
        ${statusFilter}
        ${whereClauseReceber}
      GROUP BY categoria_id
    `, params);
    
    const despesasResult = await db.pool.query(`
      SELECT 
        categoria_id,
        SUM(valor) as total
      FROM contas_pagar
      WHERE 1=1
        ${statusFilter}
        ${whereClausePagar}
      GROUP BY categoria_id
    `, params);
    
    const statusFilterReceber = statusList.length > 0 ? 
      `AND cr.status IN (${statusList.join(',')})` : 
      'AND 1=0';
    
    const statusFilterPagar = statusList.length > 0 ? 
      `AND cp.status IN (${statusList.join(',')})` : 
      'AND 1=0';
    
    const lancamentosReceitasResult = await db.pool.query(`
      SELECT 
        cr.id,
        cr.categoria_id,
        cr.descricao,
        cr.valor,
        cr.data_vencimento,
        cr.data_recebimento,
        cr.status,
        p.nome as pessoa_nome,
        v.numero_venda as venda_codigo
      FROM contas_receber cr
      LEFT JOIN pessoas p ON cr.pessoa_id = p.id
      LEFT JOIN vendas v ON cr.venda_id = v.id
      WHERE (cr.tipo IS NULL OR cr.tipo != 'informativo')
        ${statusFilterReceber}
        ${whereClauseReceber}
      ORDER BY cr.data_vencimento
    `, params);
    
    const lancamentosDespesasResult = await db.pool.query(`
      SELECT 
        cp.id,
        cp.categoria_id,
        cp.descricao,
        cp.valor,
        cp.data_vencimento,
        cp.data_pagamento,
        cp.status,
        f.nome as fornecedor_nome,
        v.numero_venda as venda_codigo
      FROM contas_pagar cp
      LEFT JOIN pessoas f ON cp.fornecedor_id = f.id
      LEFT JOIN vendas v ON cp.venda_id = v.id
      WHERE 1=1
        ${statusFilterPagar}
        ${whereClausePagar}
      ORDER BY cp.data_vencimento
    `, params);
    
    const receitasMap = {};
    const lancamentosReceitasMap = {};
    receitasResult.rows.forEach(r => {
      receitasMap[r.categoria_id] = parseFloat(r.total) || 0;
    });
    lancamentosReceitasResult.rows.forEach(l => {
      if (!lancamentosReceitasMap[l.categoria_id]) {
        lancamentosReceitasMap[l.categoria_id] = [];
      }
      lancamentosReceitasMap[l.categoria_id].push(l);
    });
    
    const despesasMap = {};
    const lancamentosDespesasMap = {};
    despesasResult.rows.forEach(d => {
      despesasMap[d.categoria_id] = parseFloat(d.total) || 0;
    });
    lancamentosDespesasResult.rows.forEach(l => {
      if (!lancamentosDespesasMap[l.categoria_id]) {
        lancamentosDespesasMap[l.categoria_id] = [];
      }
      lancamentosDespesasMap[l.categoria_id].push(l);
    });
    
    function calcularValorCategoria(categoria, categorias) {
      if (categoria.repasse) {
        return 0;
      }
      
      let valor = 0;
      
      if (categoria.tipo === 'receita') {
        valor = receitasMap[categoria.id] || 0;
      } else {
        valor = despesasMap[categoria.id] || 0;
      }
      
      const filhas = categorias.filter(c => c.categoria_pai_id === categoria.id);
      filhas.forEach(filha => {
        valor += calcularValorCategoria(filha, categorias);
      });
      
      return valor;
    }
    
    const categoriasComValor = categoriasResult.rows.map(cat => {
      const valor = calcularValorCategoria(cat, categoriasResult.rows);
      const lancamentos = cat.tipo === 'receita' ? 
        (lancamentosReceitasMap[cat.id] || []) : 
        (lancamentosDespesasMap[cat.id] || []);
      
      return {
        ...cat,
        valor: valor,
        lancamentos: lancamentos
      };
    });
    
    const receitas = categoriasComValor.filter(c => c.tipo === 'receita');
    const despesas = categoriasComValor.filter(c => c.tipo === 'despesa');
    
    const totalReceitas = receitas
      .filter(r => !r.categoria_pai_id && !r.repasse)
      .reduce((sum, r) => sum + r.valor, 0);
    
    const totalDespesas = despesas
      .filter(d => !d.categoria_pai_id && !d.repasse)
      .reduce((sum, d) => sum + d.valor, 0);
    
    const lucroLiquido = totalReceitas - totalDespesas;
    
    res.json({
      periodo,
      receitas,
      despesas,
      totais: {
        receitas: totalReceitas,
        despesas: totalDespesas,
        lucroLiquido
      }
    });
  } catch (error) {
    console.error('Erro ao gerar DRE:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
