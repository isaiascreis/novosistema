const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { aplicarFiltroHierarquicoAND } = require('../middleware/permissions');

router.get('/evolucao-mensal', requireAuth, async (req, res) => {
  try {
    const { mes, ano, scope } = req.query;
    const { id: usuarioId, cargo } = req.usuario;
    
    const today = new Date();
    const targetMonth = mes ? parseInt(mes) : today.getMonth() + 1;
    const targetYear = ano ? parseInt(ano) : today.getFullYear();
    
    const lastDay = new Date(targetYear, targetMonth, 0).getDate();
    
    const cargoNorm = cargo ? cargo.toLowerCase() : '';
    
    let filtroUsuario = '';
    let params = [targetMonth, targetYear, lastDay];
    
    if (scope === 'own' && (cargoNorm === 'vendedor' || cargoNorm === 'supervisor')) {
      filtroUsuario = 'AND v.vendedor_id = $4';
      params.push(usuarioId);
    } else {
      const hierFilter = aplicarFiltroHierarquicoAND(cargo, usuarioId, 'v', 4);
      filtroUsuario = hierFilter.filtro;
      params = params.concat(hierFilter.params);
    }
    
    const result = await db.query(`
      WITH dias AS (
        SELECT generate_series(1, $3) AS dia
      ),
      vendas_diarias AS (
        SELECT 
          EXTRACT(DAY FROM v.data_venda)::integer AS dia,
          COALESCE(SUM(v.markup_valor), 0) AS lucro_bruto,
          COALESCE(SUM(tc.total_taxas), 0) AS total_taxas
        FROM vendas v
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(valor_taxa), 0) AS total_taxas
          FROM taxas_cartao
          WHERE venda_id = v.id
        ) tc ON true
        WHERE 
          EXTRACT(MONTH FROM v.data_venda) = $1
          AND EXTRACT(YEAR FROM v.data_venda) = $2
          AND v.status != 'cancelada'
          ${filtroUsuario}
        GROUP BY EXTRACT(DAY FROM v.data_venda)
      )
      SELECT 
        d.dia,
        COALESCE(vd.lucro_bruto, 0) AS lucro_bruto,
        COALESCE(vd.total_taxas, 0) AS total_taxas,
        COALESCE(vd.lucro_bruto, 0) - COALESCE(vd.total_taxas, 0) AS lucro_liquido
      FROM dias d
      LEFT JOIN vendas_diarias vd ON vd.dia = d.dia
      ORDER BY d.dia
    `, params);
    
    const totalLucroLiquido = result.rows.reduce((sum, row) => sum + parseFloat(row.lucro_liquido), 0);
    const totalLucroBruto = result.rows.reduce((sum, row) => sum + parseFloat(row.lucro_bruto), 0);
    const totalTaxas = result.rows.reduce((sum, row) => sum + parseFloat(row.total_taxas), 0);
    
    res.json({
      mes: targetMonth,
      ano: targetYear,
      dias: result.rows.map(row => ({
        dia: row.dia,
        lucro_bruto: parseFloat(row.lucro_bruto),
        total_taxas: parseFloat(row.total_taxas),
        lucro_liquido: parseFloat(row.lucro_liquido)
      })),
      totais: {
        lucro_bruto: totalLucroBruto,
        total_taxas: totalTaxas,
        lucro_liquido: totalLucroLiquido
      }
    });
  } catch (error) {
    console.error('Erro ao buscar evolução mensal:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/ranking-vendedores-mes', requireAuth, async (req, res) => {
  try {
    const { mes, ano, scope } = req.query;
    const { id: usuarioId, cargo } = req.usuario;
    
    const today = new Date();
    const targetMonth = mes ? parseInt(mes) : today.getMonth() + 1;
    const targetYear = ano ? parseInt(ano) : today.getFullYear();
    
    const cargoNorm = cargo ? cargo.toLowerCase() : '';
    
    let filtroUsuario = '';
    let params = [targetMonth, targetYear];
    
    if (scope === 'own' && (cargoNorm === 'vendedor' || cargoNorm === 'supervisor')) {
      filtroUsuario = 'AND u.id = $3';
      params.push(usuarioId);
    } else {
      const hierFilter = aplicarFiltroHierarquicoAND(cargo, usuarioId, 'v', 3);
      if (hierFilter.filtro) {
        filtroUsuario = hierFilter.filtro.replace('v.vendedor_id', 'u.id');
      }
      params = params.concat(hierFilter.params);
    }
    
    const result = await db.query(`
      SELECT 
        u.id,
        u.nome,
        COUNT(DISTINCT v.id) AS total_vendas,
        COALESCE(SUM(v.total_venda), 0) AS valor_total,
        COALESCE(SUM(v.markup_valor), 0) AS lucro_bruto,
        COALESCE(SUM(tc.total_taxas), 0) AS total_taxas,
        COALESCE(SUM(v.markup_valor), 0) - COALESCE(SUM(tc.total_taxas), 0) AS lucro_liquido
      FROM usuarios u
      LEFT JOIN vendas v ON v.vendedor_id = u.id 
        AND EXTRACT(MONTH FROM v.data_venda) = $1
        AND EXTRACT(YEAR FROM v.data_venda) = $2
        AND v.status != 'cancelada'
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(valor_taxa), 0) AS total_taxas
        FROM taxas_cartao
        WHERE venda_id = v.id
      ) tc ON true
      WHERE u.ativo = true
      ${filtroUsuario}
      GROUP BY u.id, u.nome
      HAVING COUNT(DISTINCT v.id) > 0
      ORDER BY lucro_liquido DESC
    `, params);
    
    res.json({
      mes: targetMonth,
      ano: targetYear,
      vendedores: result.rows.map(row => ({
        id: row.id,
        nome: row.nome,
        total_vendas: parseInt(row.total_vendas),
        valor_total: parseFloat(row.valor_total),
        lucro_bruto: parseFloat(row.lucro_bruto),
        total_taxas: parseFloat(row.total_taxas),
        lucro_liquido: parseFloat(row.lucro_liquido)
      }))
    });
  } catch (error) {
    console.error('Erro ao buscar ranking de vendedores:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/lucro-por-vendedor', requireAuth, async (req, res) => {
  try {
    const { dataInicio, dataFim, scope } = req.query;
    const { id: usuarioId, cargo } = req.usuario;
    
    const cargoNorm = cargo ? cargo.toLowerCase() : '';
    
    let filtroUsuario = '';
    let params = [];
    let paramIndex = 1;
    
    if (dataInicio && dataFim) {
      params.push(dataInicio, dataFim);
      paramIndex = 3;
    }
    
    if (scope === 'own' && (cargoNorm === 'vendedor' || cargoNorm === 'supervisor')) {
      filtroUsuario = `AND u.id = $${paramIndex}`;
      params.push(usuarioId);
    } else {
      const hierFilter = aplicarFiltroHierarquicoAND(cargo, usuarioId, 'v', paramIndex);
      if (hierFilter.filtro) {
        filtroUsuario = hierFilter.filtro.replace('v.vendedor_id', 'u.id');
      }
      params = params.concat(hierFilter.params);
    }
    
    const dateFilter = dataInicio && dataFim 
      ? 'AND v.data_venda >= $1 AND v.data_venda <= $2'
      : '';
    
    const result = await db.query(`
      SELECT 
        u.id,
        u.nome,
        u.cargo,
        COUNT(DISTINCT v.id) AS total_vendas,
        COALESCE(SUM(v.markup_valor), 0) AS lucro_bruto,
        COALESCE(SUM(tc.total_taxas), 0) AS total_taxas,
        COALESCE(SUM(v.markup_valor), 0) - COALESCE(SUM(tc.total_taxas), 0) AS lucro_liquido
      FROM usuarios u
      LEFT JOIN vendas v ON v.vendedor_id = u.id 
        AND v.status != 'cancelada'
        ${dateFilter}
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(valor_taxa), 0) AS total_taxas
        FROM taxas_cartao
        WHERE venda_id = v.id
      ) tc ON true
      WHERE u.ativo = true
      ${filtroUsuario}
      GROUP BY u.id, u.nome, u.cargo
      HAVING COUNT(DISTINCT v.id) > 0
      ORDER BY lucro_liquido DESC
    `, params);
    
    const lucroTotal = result.rows.reduce((sum, row) => sum + parseFloat(row.lucro_liquido), 0);
    
    const vendedores = result.rows.map(row => {
      const lucroLiquido = parseFloat(row.lucro_liquido);
      const percentual = lucroTotal > 0 ? (lucroLiquido / lucroTotal) * 100 : 0;
      
      return {
        id: row.id,
        nome: row.nome,
        cargo: row.cargo,
        total_vendas: parseInt(row.total_vendas),
        lucro_bruto: parseFloat(row.lucro_bruto),
        total_taxas: parseFloat(row.total_taxas),
        lucro_liquido: lucroLiquido,
        percentual: percentual
      };
    });
    
    res.json({
      lucro_total: lucroTotal,
      vendedores: vendedores,
      periodo: {
        data_inicio: dataInicio || null,
        data_fim: dataFim || null
      }
    });
  } catch (error) {
    console.error('Erro ao buscar lucro por vendedor:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
