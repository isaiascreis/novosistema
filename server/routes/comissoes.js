const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

router.get('/relatorio', requireAuth, async (req, res) => {
  try {
    const { vendedor_ids, data_inicio, data_fim, status } = req.query;
    const usuarioLogado = req.usuario;
    const cargoNorm = usuarioLogado.cargo ? usuarioLogado.cargo.toLowerCase() : '';
    
    let query = `
      SELECT 
        vc.id,
        vc.usuario_id AS vendedor_id,
        vc.venda_id,
        vc.valor_calculado AS valor_comissao,
        vc.valor_percentual AS percentual,
        cp.data_pagamento,
        cp.valor AS valor_total_comissao,
        cp.saldo_em_aberto,
        (COALESCE(cp.valor, 0) - COALESCE(cp.saldo_em_aberto, 0)) AS valor_pago,
        CASE 
          WHEN cp.status = 'liquidado' THEN true 
          WHEN cp.saldo_em_aberto IS NOT NULL AND cp.saldo_em_aberto <= 0 THEN true
          ELSE false 
        END AS liquidado,
        COALESCE(vc.observacoes, cp.observacao) AS observacoes,
        vc.created_at,
        v.numero_venda,
        v.total_venda AS valor_venda,
        COALESCE(v.data_venda, cp.data_vencimento) AS data_venda,
        v.status AS status_venda,
        u.nome AS vendedor_nome,
        u.cargo AS vendedor_cargo,
        CASE WHEN vc.venda_id IS NULL THEN true ELSE false END AS is_comissao_avulsa
      FROM venda_comissoes vc
      LEFT JOIN vendas v ON vc.venda_id = v.id
      INNER JOIN usuarios u ON vc.usuario_id = u.id
      LEFT JOIN contas_pagar cp ON cp.id = vc.conta_pagar_id
      WHERE 1=1
    `;
    
    const params = [];
    let paramCount = 1;
    
    // Filtro automático por cargo
    if (cargoNorm === 'vendedor') {
      // Vendedor vê apenas suas próprias comissões
      query += ` AND vc.usuario_id = $${paramCount}`;
      params.push(usuarioLogado.id);
      paramCount++;
    } else if (cargoNorm === 'supervisor') {
      // Supervisor vê suas comissões + comissões dos vendedores subordinados
      query += ` AND vc.usuario_id IN (
        SELECT id FROM usuarios 
        WHERE supervisor_id = $${paramCount} OR id = $${paramCount}
      )`;
      params.push(usuarioLogado.id);
      paramCount++;
    }
    // Diretores veem tudo (sem filtro adicional)
    
    if (vendedor_ids && vendedor_ids.length > 0) {
      const ids = Array.isArray(vendedor_ids) ? vendedor_ids : vendedor_ids.split(',');
      query += ` AND vc.usuario_id = ANY($${paramCount}::int[])`;
      params.push(ids);
      paramCount++;
    }
    
    if (data_inicio) {
      query += ` AND COALESCE(v.data_venda, cp.data_vencimento) >= $${paramCount}`;
      params.push(data_inicio);
      paramCount++;
    }
    
    if (data_fim) {
      query += ` AND COALESCE(v.data_venda, cp.data_vencimento) <= $${paramCount}`;
      params.push(data_fim);
      paramCount++;
    }
    
    if (status) {
      if (status === 'prejuizo') {
        query += ` AND (v.total_venda < 0 OR (cp.status = 'liquidado' AND v.status = 'cancelada'))`;
      } else if (status === 'liquidado') {
        query += ` AND cp.status = 'liquidado' AND (vc.venda_id IS NULL OR (v.total_venda >= 0 AND v.status != 'cancelada'))`;
      } else if (status === 'cancelado') {
        query += ` AND v.status = 'cancelada' AND NOT (cp.status = 'liquidado' AND v.status = 'cancelada') AND v.total_venda >= 0`;
      } else if (status === 'em_aberto') {
        query += ` AND (cp.status IS NULL OR cp.status = 'em_aberto') AND (vc.venda_id IS NULL OR (v.status != 'cancelada' AND v.total_venda >= 0))`;
      }
    }
    
    query += ' ORDER BY COALESCE(v.data_venda, cp.data_vencimento) DESC, vc.created_at DESC';
    
    const result = await db.query(query, params);
    
    const comissoes = result.rows.map(row => {
      let statusComissao = 'em_aberto';
      
      if (parseFloat(row.valor_venda) < 0 || (row.liquidado && row.status_venda === 'cancelada')) {
        statusComissao = 'prejuizo';
      } else if (row.status_venda === 'cancelada') {
        statusComissao = 'cancelado';
      } else if (row.liquidado) {
        statusComissao = 'liquidado';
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
    
    const comissaoResult = await db.query(
      'SELECT * FROM venda_comissoes WHERE id = $1',
      [id]
    );
    
    if (comissaoResult.rows.length === 0) {
      return res.status(404).json({ error: 'Comissão não encontrada' });
    }
    
    const comissao = comissaoResult.rows[0];
    
    if (comissao.conta_pagar_id) {
      await db.query(
        `UPDATE contas_pagar 
         SET status = 'liquidado', 
             data_pagamento = $1,
             observacao = COALESCE($2, observacao)
         WHERE id = $3`,
        [data_pagamento || new Date(), observacoes, comissao.conta_pagar_id]
      );
    }
    
    await db.query(
      `UPDATE venda_comissoes 
       SET observacoes = COALESCE($1, observacoes)
       WHERE id = $2`,
      [observacoes, id]
    );
    
    res.json({ success: true, message: 'Comissão liquidada com sucesso' });
  } catch (error) {
    console.error('Erro ao liquidar comissão:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/avulsa', async (req, res) => {
  try {
    const { 
      vendedor_id, 
      tipo, 
      valor_comissao, 
      data_referencia, 
      observacoes, 
      status_pagamento,
      data_pagamento 
    } = req.body;
    
    // Validações
    if (!vendedor_id || !tipo || !valor_comissao || !data_referencia || !observacoes) {
      return res.status(400).json({ 
        error: 'Campos obrigatórios faltando: vendedor, tipo, valor, data e descrição' 
      });
    }
    
    if (valor_comissao <= 0) {
      return res.status(400).json({ error: 'Valor da comissão deve ser maior que zero' });
    }
    
    // Verificar se o vendedor existe
    const vendedorResult = await db.query(
      'SELECT id, nome, cargo FROM usuarios WHERE id = $1',
      [vendedor_id]
    );
    
    if (vendedorResult.rows.length === 0) {
      return res.status(404).json({ error: 'Vendedor não encontrado' });
    }
    
    const vendedor = vendedorResult.rows[0];
    
    // Iniciar transação
    await db.query('BEGIN');
    
    try {
      // Criar conta a pagar para a comissão
      const tipoBeneficiario = vendedor.cargo?.toLowerCase() === 'supervisor' ? 'supervisor' : 'vendedor';
      const tipoDescricao = tipo === 'premiacao' ? '🏆 Premiação' : 
                           tipo === 'bonus' ? '🎁 Bônus' : 
                           '💰 Comissão';
      
      const descricaoCompleta = `${tipoDescricao} AVULSA - ${observacoes}`;
      
      const contaPagarResult = await db.query(
        `INSERT INTO contas_pagar (
          usuario_id, descricao, valor, data_vencimento, 
          status, data_pagamento, tipo_origem, observacao
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id`,
        [
          vendedor_id,
          descricaoCompleta,
          valor_comissao,
          data_referencia,
          status_pagamento === 'Pago' ? 'liquidado' : 'em_aberto',
          data_pagamento || null,
          'agencia_vendedor',
          observacoes
        ]
      );
      
      const contaPagarId = contaPagarResult.rows[0].id;
      
      // Criar registro na tabela venda_comissoes com venda_id = NULL (indica comissão avulsa)
      await db.query(
        `INSERT INTO venda_comissoes (
          venda_id, usuario_id, tipo_beneficiario, tipo_valor,
          valor_fixo, valor_calculado, conta_pagar_id, observacoes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          null, // venda_id NULL indica comissão avulsa
          vendedor_id,
          tipoBeneficiario,
          'fixo',
          valor_comissao,
          valor_comissao,
          contaPagarId,
          observacoes
        ]
      );
      
      await db.query('COMMIT');
      
      res.json({ 
        success: true, 
        message: 'Comissão/Premiação avulsa cadastrada com sucesso',
        conta_pagar_id: contaPagarId
      });
      
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    }
    
  } catch (error) {
    console.error('Erro ao criar comissão avulsa:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
