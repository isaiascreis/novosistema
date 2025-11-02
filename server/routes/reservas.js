const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

// GET /api/reservas/calendario - Listar reservas por status (partindo, viagem, retornando)
router.get('/calendario', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.usuarioId;
    const usuarioCargo = req.usuarioCargo;
    const { filtro = 'partindo', vendedor_id, cliente_id, destino } = req.query;

    // Parâmetros da query preparada
    const params = [];
    let paramIndex = 1;

    // Controle hierárquico de acesso
    let filtroUsuario = '';
    if (usuarioCargo === 'vendedor') {
      params.push(usuarioId);
      filtroUsuario = ` AND v.vendedor_id = $${paramIndex++}`;
    } else if (usuarioCargo === 'supervisor') {
      // Supervisores veem sua equipe
      const equipeQuery = await db.query(
        'SELECT id FROM usuarios WHERE supervisor_id = $1 OR id = $1',
        [usuarioId]
      );
      const idsEquipe = equipeQuery.rows.map(u => u.id);
      
      // Validar lista não vazia
      if (idsEquipe.length === 0) {
        return res.json({
          success: true,
          filtro: filtro,
          total: 0,
          reservas: []
        });
      }
      
      // Criar placeholders para IN clause
      const placeholders = [];
      for (const id of idsEquipe) {
        params.push(id);
        placeholders.push(`$${paramIndex}`);
        paramIndex++;
      }
      
      filtroUsuario = ` AND v.vendedor_id IN (${placeholders.join(',')})`;
    }
    // Diretores veem tudo

    // Filtros adicionais com parâmetros preparados
    let filtrosExtras = '';
    if (vendedor_id) {
      params.push(parseInt(vendedor_id));
      filtrosExtras += ` AND v.vendedor_id = $${paramIndex++}`;
    }
    if (cliente_id) {
      params.push(parseInt(cliente_id));
      filtrosExtras += ` AND v.cliente_id = $${paramIndex++}`;
    }
    if (destino) {
      params.push(`%${destino}%`);
      filtrosExtras += ` AND (vi.campos_especificos::text ILIKE $${paramIndex++})`;
    }

    let queryCondicao = '';
    let tituloStatus = '';
    
    switch(filtro) {
      case 'partindo':
        // Partindo em breve (próximos 2 dias)
        queryCondicao = `
          AND (
            (vi.tipo_servico = 'hotel' AND 
             (vi.campos_especificos->>'data_checkin')::date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '2 days')
            OR
            (vi.tipo_servico = 'aereo' AND 
             (vi.campos_especificos->'voos'->0->>'data')::date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '2 days')
            OR
            (vi.tipo_servico IN ('transfer') AND
             (vi.campos_especificos->>'data_servico')::date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '2 days')
            OR
            (vi.tipo_servico = 'ingresso' AND
             (vi.campos_especificos->>'data_ingresso')::date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '2 days')
          )
        `;
        tituloStatus = 'Partindo em Breve';
        break;
      
      case 'viagem':
        // Em viagem (já partiu mas ainda não voltou)
        queryCondicao = `
          AND (
            (vi.tipo_servico = 'hotel' AND 
             (vi.campos_especificos->>'data_checkin')::date <= CURRENT_DATE AND
             (vi.campos_especificos->>'data_checkout')::date >= CURRENT_DATE)
            OR
            (vi.tipo_servico = 'aereo' AND 
             (vi.campos_especificos->'voos'->0->>'data')::date < CURRENT_DATE AND
             COALESCE(
               (vi.campos_especificos->'voos'->(jsonb_array_length(vi.campos_especificos->'voos')-1)->>'data')::date, 
               (vi.campos_especificos->'voos'->0->>'data')::date + INTERVAL '7 days'
             ) >= CURRENT_DATE)
          )
        `;
        tituloStatus = 'Em Viagem';
        break;
      
      case 'retornando':
        // Retornando em breve (próximos 2 dias)
        queryCondicao = `
          AND (
            (vi.tipo_servico = 'hotel' AND 
             (vi.campos_especificos->>'data_checkout')::date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '2 days')
            OR
            (vi.tipo_servico = 'aereo' AND 
             COALESCE(
               (vi.campos_especificos->'voos'->(jsonb_array_length(vi.campos_especificos->'voos')-1)->>'data')::date,
               (vi.campos_especificos->'voos'->0->>'data')::date
             ) BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '2 days')
          )
        `;
        tituloStatus = 'Retornando em Breve';
        break;
    }

    const query = `
      SELECT DISTINCT
        v.id AS venda_id,
        v.numero_venda,
        v.pagante_id AS cliente_id,
        p.nome AS cliente_nome,
        p.telefone AS cliente_telefone,
        v.vendedor_id,
        u.nome AS vendedor_nome,
        v.data_venda,
        v.status AS venda_status,
        jsonb_agg(
          jsonb_build_object(
            'item_id', vi.id,
            'tipo_servico', vi.tipo_servico,
            'descricao', vi.descricao,
            'campos_especificos', vi.campos_especificos,
            'data_inicio', CASE
              WHEN vi.tipo_servico = 'hotel' THEN (vi.campos_especificos->>'data_checkin')::date
              WHEN vi.tipo_servico = 'aereo' THEN (vi.campos_especificos->'voos'->0->>'data')::date
              WHEN vi.tipo_servico = 'transfer' THEN (vi.campos_especificos->>'data_servico')::date
              WHEN vi.tipo_servico = 'ingresso' THEN (vi.campos_especificos->>'data_ingresso')::date
            END,
            'data_fim', CASE
              WHEN vi.tipo_servico = 'hotel' THEN (vi.campos_especificos->>'data_checkout')::date
              WHEN vi.tipo_servico = 'aereo' THEN COALESCE(
                (vi.campos_especificos->'voos'->(jsonb_array_length(vi.campos_especificos->'voos')-1)->>'data')::date,
                (vi.campos_especificos->'voos'->0->>'data')::date
              )
            END
          )
        ) AS itens,
        (
          SELECT COUNT(*)
          FROM tarefas_reserva tr
          WHERE tr.venda_id = v.id AND tr.status = 'pendente'
        ) AS tarefas_pendentes,
        (
          SELECT COUNT(*)
          FROM tarefas_reserva tr
          WHERE tr.venda_id = v.id 
            AND tr.status = 'pendente'
            AND tr.data_vencimento <= CURRENT_DATE
        ) AS tarefas_urgentes
      FROM vendas v
      JOIN pessoas p ON v.pagante_id = p.id
      JOIN usuarios u ON v.vendedor_id = u.id
      JOIN venda_itens vi ON vi.venda_id = v.id
      WHERE 1=1
        ${filtroUsuario}
        ${filtrosExtras}
        ${queryCondicao}
      GROUP BY v.id, p.nome, p.telefone, u.nome
      ORDER BY v.data_venda DESC
    `;

    const result = await db.query(query, params);

    res.json({
      success: true,
      filtro: tituloStatus,
      total: result.rows.length,
      reservas: result.rows
    });

  } catch (error) {
    console.error('Erro ao buscar calendário de reservas:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Erro ao buscar reservas',
      error: error.message 
    });
  }
});

// GET /api/reservas/:vendaId/tarefas - Listar tarefas de uma reserva
router.get('/:vendaId/tarefas', requireAuth, async (req, res) => {
  try {
    const { vendaId } = req.params;

    const query = `
      SELECT 
        tr.*,
        (tr.status = 'concluida') AS concluida,
        u_criado.nome AS criado_por_nome,
        u_responsavel.nome AS responsavel_nome,
        u_concluido.nome AS concluido_por_nome
      FROM tarefas_reserva tr
      LEFT JOIN usuarios u_criado ON tr.criado_por_id = u_criado.id
      LEFT JOIN usuarios u_responsavel ON tr.responsavel_id = u_responsavel.id
      LEFT JOIN usuarios u_concluido ON tr.concluido_por_id = u_concluido.id
      WHERE tr.venda_id = $1
      ORDER BY 
        CASE WHEN tr.status = 'pendente' THEN 0 ELSE 1 END,
        tr.data_vencimento ASC
    `;

    const result = await db.query(query, [vendaId]);

    res.json({
      success: true,
      tarefas: result.rows
    });

  } catch (error) {
    console.error('Erro ao buscar tarefas:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Erro ao buscar tarefas',
      error: error.message 
    });
  }
});

// POST /api/reservas/tarefas - Criar nova tarefa
router.post('/tarefas', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.usuarioId;
    const {
      venda_id,
      item_venda_id,
      tipo,
      titulo,
      descricao,
      data_vencimento,
      responsavel_id,
      auto_calcular_prazo
    } = req.body;

    let dataVencimentoFinal = data_vencimento;

    // Se auto_calcular_prazo for true ou não houver data_vencimento, calcular automaticamente
    if (auto_calcular_prazo || !data_vencimento) {
      const hoje = new Date();
      const amanha = new Date(hoje);
      amanha.setDate(amanha.getDate() + 1);
      
      // Calcular data de vencimento baseado no tipo
      switch(tipo) {
        case 'checkin-antecipado':
          const doisDias = new Date(hoje);
          doisDias.setDate(doisDias.getDate() + 2);
          dataVencimentoFinal = doisDias.toISOString().split('T')[0];
          break;
        case 'enviar-cartinha':
        case 'enviar-vouchers':
          const seteDias = new Date(hoje);
          seteDias.setDate(seteDias.getDate() + 7);
          dataVencimentoFinal = seteDias.toISOString().split('T')[0];
          break;
        case 'confirmar-transfers':
          const tresDias = new Date(hoje);
          tresDias.setDate(tresDias.getDate() + 3);
          dataVencimentoFinal = tresDias.toISOString().split('T')[0];
          break;
        case 'followup-pos-viagem':
          const quinzeDias = new Date(hoje);
          quinzeDias.setDate(quinzeDias.getDate() + 15);
          dataVencimentoFinal = quinzeDias.toISOString().split('T')[0];
          break;
        case 'tarefa-urgente':
          dataVencimentoFinal = hoje.toISOString().split('T')[0];
          break;
        default:
          // Prazo padrão: amanhã
          dataVencimentoFinal = amanha.toISOString().split('T')[0];
      }
    }

    // Se não foi especificado responsável, buscar o vendedor da venda
    let responsavelFinal = responsavel_id;
    
    if (!responsavelFinal && venda_id) {
      const vendaQuery = await db.query(
        'SELECT vendedor_id FROM vendas WHERE id = $1',
        [venda_id]
      );
      
      if (vendaQuery.rows.length > 0 && vendaQuery.rows[0].vendedor_id) {
        responsavelFinal = vendaQuery.rows[0].vendedor_id;
      } else {
        responsavelFinal = usuarioId;
      }
    } else if (!responsavelFinal) {
      responsavelFinal = usuarioId;
    }

    const query = `
      INSERT INTO tarefas_reserva (
        venda_id, item_venda_id, tipo, titulo, descricao, 
        data_vencimento, responsavel_id, criado_por_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `;

    const result = await db.query(query, [
      venda_id,
      item_venda_id,
      tipo,
      titulo,
      descricao,
      dataVencimentoFinal,
      responsavelFinal,
      usuarioId
    ]);

    res.json({
      success: true,
      message: 'Tarefa criada com sucesso',
      tarefa: result.rows[0]
    });

  } catch (error) {
    console.error('Erro ao criar tarefa:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Erro ao criar tarefa',
      error: error.message 
    });
  }
});

// PUT /api/reservas/tarefas/:id - Atualizar tarefa
router.put('/tarefas/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { titulo, descricao, data_vencimento, responsavel_id, status } = req.body;

    const query = `
      UPDATE tarefas_reserva
      SET 
        titulo = COALESCE($1, titulo),
        descricao = COALESCE($2, descricao),
        data_vencimento = COALESCE($3, data_vencimento),
        responsavel_id = COALESCE($4, responsavel_id),
        status = COALESCE($5, status)
      WHERE id = $6
      RETURNING *
    `;

    const result = await db.query(query, [
      titulo,
      descricao,
      data_vencimento,
      responsavel_id,
      status,
      id
    ]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Tarefa não encontrada'
      });
    }

    res.json({
      success: true,
      message: 'Tarefa atualizada com sucesso',
      tarefa: result.rows[0]
    });

  } catch (error) {
    console.error('Erro ao atualizar tarefa:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Erro ao atualizar tarefa',
      error: error.message 
    });
  }
});

// PUT /api/reservas/tarefas/:id/concluir - Marcar tarefa como concluída ou reabrir
router.put('/tarefas/:id/concluir', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { concluida } = req.body;
    const usuarioId = req.usuarioId;

    let query, params;
    
    if (concluida) {
      query = `
        UPDATE tarefas_reserva
        SET 
          status = 'concluida',
          concluido_em = NOW(),
          concluido_por_id = $1
        WHERE id = $2
        RETURNING *
      `;
      params = [usuarioId, id];
    } else {
      query = `
        UPDATE tarefas_reserva
        SET 
          status = 'pendente',
          concluido_em = NULL,
          concluido_por_id = NULL
        WHERE id = $1
        RETURNING *
      `;
      params = [id];
    }

    const result = await db.query(query, params);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Tarefa não encontrada'
      });
    }

    res.json({
      success: true,
      message: concluida ? 'Tarefa concluída com sucesso' : 'Tarefa reaberta com sucesso',
      tarefa: result.rows[0]
    });

  } catch (error) {
    console.error('Erro ao atualizar tarefa:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Erro ao atualizar tarefa',
      error: error.message 
    });
  }
});

// DELETE /api/reservas/tarefas/:id - Excluir tarefa (apenas diretor e supervisor)
router.delete('/tarefas/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const usuarioCargo = (req.usuarioCargo || '').toLowerCase();

    // Verificar permissão
    if (!['diretor', 'supervisor'].includes(usuarioCargo)) {
      return res.status(403).json({
        success: false,
        message: 'Apenas diretores e supervisores podem excluir tarefas'
      });
    }

    const result = await db.query(
      'DELETE FROM tarefas_reserva WHERE id = $1 RETURNING *',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Tarefa não encontrada'
      });
    }

    res.json({
      success: true,
      message: 'Tarefa excluída com sucesso'
    });

  } catch (error) {
    console.error('Erro ao excluir tarefa:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Erro ao excluir tarefa',
      error: error.message 
    });
  }
});

// GET /api/reservas/tarefas/urgentes - Contar tarefas urgentes
router.get('/tarefas/urgentes', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.usuarioId;
    const usuarioCargo = req.usuarioCargo;
    
    // Parâmetros da query preparada
    const params = [];
    let paramIndex = 1;
    
    // Controle hierárquico de acesso
    let filtroUsuario = '';
    if (usuarioCargo === 'vendedor') {
      params.push(usuarioId);
      filtroUsuario = ` AND v.vendedor_id = $${paramIndex++}`;
    } else if (usuarioCargo === 'supervisor') {
      // Supervisores veem tarefas da sua equipe
      const equipeQuery = await db.query(
        'SELECT id FROM usuarios WHERE supervisor_id = $1 OR id = $1',
        [usuarioId]
      );
      const idsEquipe = equipeQuery.rows.map(u => u.id);
      
      // Validar lista não vazia
      if (idsEquipe.length === 0) {
        return res.json({
          success: true,
          count: 0
        });
      }
      
      // Criar placeholders para IN clause
      const placeholders = [];
      for (const id of idsEquipe) {
        params.push(id);
        placeholders.push(`$${paramIndex}`);
        paramIndex++;
      }
      
      filtroUsuario = ` AND v.vendedor_id IN (${placeholders.join(',')})`;
    }
    // Diretores veem tudo

    const query = `
      SELECT COUNT(*) as count
      FROM tarefas_reserva tr
      JOIN vendas v ON tr.venda_id = v.id
      WHERE tr.status = 'pendente'
        AND tr.data_vencimento <= CURRENT_DATE
        ${filtroUsuario}
    `;

    const result = await db.query(query, params);

    res.json({
      success: true,
      count: parseInt(result.rows[0].count)
    });

  } catch (error) {
    console.error('Erro ao contar tarefas urgentes:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Erro ao contar tarefas urgentes',
      error: error.message 
    });
  }
});

module.exports = router;
