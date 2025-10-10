const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const { periodo = 'mes', dataInicio, dataFim } = req.query;
    
    let whereClause = '';
    let params = [];
    
    if (periodo === 'mes') {
      whereClause = `AND EXTRACT(MONTH FROM data_vencimento) = EXTRACT(MONTH FROM CURRENT_DATE) 
                     AND EXTRACT(YEAR FROM data_vencimento) = EXTRACT(YEAR FROM CURRENT_DATE)`;
    } else if (periodo === 'ano') {
      whereClause = `AND EXTRACT(YEAR FROM data_vencimento) = EXTRACT(YEAR FROM CURRENT_DATE)`;
    } else if (periodo === 'personalizado' && dataInicio && dataFim) {
      whereClause = `AND data_vencimento BETWEEN $1 AND $2`;
      params = [dataInicio, dataFim];
    }
    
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
      WHERE status = 'liquidado' 
        AND (tipo IS NULL OR tipo != 'informativo')
        ${whereClause}
      GROUP BY categoria_id
    `, params);
    
    const despesasResult = await db.pool.query(`
      SELECT 
        categoria_id,
        SUM(valor) as total
      FROM contas_pagar
      WHERE status = 'liquidado' ${whereClause}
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
