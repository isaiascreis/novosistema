const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/relatorio', async (req, res) => {
  try {
    const { vendedor_ids, data_inicio, data_fim, status } = req.query;
    
    let query = `
      SELECT 
        c.id,
        c.vendedor_id,
        c.venda_id,
        c.valor AS valor_comissao,
        c.percentual,
        c.data_pagamento,
        c.liquidado,
        c.observacoes,
        c.created_at,
        v.numero_venda,
        v.total_venda AS valor_venda,
        v.data_venda,
        v.status AS status_venda,
        u.nome AS vendedor_nome
      FROM comissoes c
      INNER JOIN vendas v ON c.venda_id = v.id
      INNER JOIN usuarios u ON c.vendedor_id = u.id
      WHERE 1=1
    `;
    
    const params = [];
    let paramCount = 1;
    
    if (vendedor_ids && vendedor_ids.length > 0) {
      const ids = Array.isArray(vendedor_ids) ? vendedor_ids : vendedor_ids.split(',');
      query += ` AND c.vendedor_id = ANY($${paramCount}::int[])`;
      params.push(ids);
      paramCount++;
    }
    
    if (data_inicio) {
      query += ` AND v.data_venda >= $${paramCount}`;
      params.push(data_inicio);
      paramCount++;
    }
    
    if (data_fim) {
      query += ` AND v.data_venda <= $${paramCount}`;
      params.push(data_fim);
      paramCount++;
    }
    
    if (status) {
      if (status === 'liquidado') {
        query += ` AND c.liquidado = true`;
      } else if (status === 'em_aberto') {
        query += ` AND c.liquidado = false AND v.status != 'cancelada'`;
      } else if (status === 'cancelado') {
        query += ` AND v.status = 'cancelada'`;
      } else if (status === 'prejuizo') {
        query += ` AND (v.total_venda < 0 OR (c.liquidado = true AND v.status = 'cancelada'))`;
      }
    }
    
    query += ' ORDER BY v.data_venda DESC, c.created_at DESC';
    
    const result = await db.query(query, params);
    
    const comissoes = result.rows.map(row => {
      let statusComissao = 'em_aberto';
      
      if (row.status_venda === 'cancelada') {
        statusComissao = 'cancelado';
      } else if (row.liquidado) {
        statusComissao = 'liquidado';
      } else if (parseFloat(row.valor_venda) < 0 || (row.liquidado && row.status_venda === 'cancelada')) {
        statusComissao = 'prejuizo';
      }
      
      return {
        ...row,
        status_comissao: statusComissao
      };
    });
    
    const resumo = {
      total_pagas: 0,
      total_em_aberto: 0,
      total_cancelado: 0,
      total_prejuizo: 0
    };
    
    comissoes.forEach(c => {
      const valor = parseFloat(c.valor_comissao || 0);
      
      switch(c.status_comissao) {
        case 'liquidado':
          resumo.total_pagas += valor;
          break;
        case 'em_aberto':
          resumo.total_em_aberto += valor;
          break;
        case 'cancelado':
          resumo.total_cancelado += valor;
          break;
        case 'prejuizo':
          resumo.total_prejuizo += valor;
          break;
      }
    });
    
    res.json({
      comissoes,
      resumo
    });
  } catch (error) {
    console.error('Erro ao buscar comissões:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/liquidar/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { data_pagamento, observacoes } = req.body;
    
    const result = await db.query(
      `UPDATE comissoes 
       SET liquidado = true, 
           data_pagamento = $1,
           observacoes = COALESCE($2, observacoes)
       WHERE id = $3 
       RETURNING *`,
      [data_pagamento || new Date(), observacoes, id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Comissão não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao liquidar comissão:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
