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
        nivel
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
    
    const receitasMap = {};
    receitasResult.rows.forEach(r => {
      receitasMap[r.categoria_id] = parseFloat(r.total) || 0;
    });
    
    const despesasMap = {};
    despesasResult.rows.forEach(d => {
      despesasMap[d.categoria_id] = parseFloat(d.total) || 0;
    });
    
    function calcularValorCategoria(categoria, categorias) {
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
      return {
        ...cat,
        valor: valor
      };
    });
    
    const receitas = categoriasComValor.filter(c => c.tipo === 'receita');
    const despesas = categoriasComValor.filter(c => c.tipo === 'despesa');
    
    const totalReceitas = receitas
      .filter(r => !r.categoria_pai_id)
      .reduce((sum, r) => sum + r.valor, 0);
    
    const totalDespesas = despesas
      .filter(d => !d.categoria_pai_id)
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
