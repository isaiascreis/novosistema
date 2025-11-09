const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

router.get('/', requireAuth, async (req, res) => {
  try {
    const { ativas } = req.query;
    
    let query = `
      SELECT m.*, 
        COALESCE(
          json_agg(
            json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
          ) FILTER (WHERE u.id IS NOT NULL), '[]'
        ) as participantes
      FROM metas m
      LEFT JOIN meta_participantes mp ON m.id = mp.meta_id
      LEFT JOIN usuarios u ON mp.usuario_id = u.id
    `;
    
    if (ativas === 'true') {
      query += ' WHERE m.ativa = true';
    }
    
    query += ' GROUP BY m.id ORDER BY m.data_inicio DESC';
    
    const result = await db.pool.query(query);
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar metas:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/ativas-com-progresso', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.usuarioId;
    const usuarioCargo = req.usuarioCargo ? req.usuarioCargo.toLowerCase() : '';
    
    let query = `
      SELECT m.*, 
        COALESCE(
          json_agg(
            json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
          ) FILTER (WHERE u.id IS NOT NULL), '[]'
        ) as participantes
      FROM metas m
      LEFT JOIN meta_participantes mp ON m.id = mp.meta_id
      LEFT JOIN usuarios u ON mp.usuario_id = u.id
      WHERE m.ativa = true 
      AND CURRENT_DATE BETWEEN m.data_inicio AND m.data_fim
    `;
    
    if (usuarioCargo !== 'diretor') {
      query += `
        AND m.id IN (
          SELECT meta_id FROM meta_participantes WHERE usuario_id = $1
        )
      `;
    }
    
    query += ' GROUP BY m.id ORDER BY m.data_inicio DESC';
    
    const params = usuarioCargo !== 'diretor' ? [usuarioId] : [];
    const metasResult = await db.pool.query(query, params);
    
    const metas = metasResult.rows;
    
    for (let meta of metas) {
      let valorAtual = 0;
      let numParticipantesAtingiram = 0;
      
      if (meta.modalidade === 'conjunta') {
        // META CONJUNTA: Somar todos os participantes
        let filtroVendedores = '';
        if (meta.participantes && meta.participantes.length > 0) {
          const participantesIds = meta.participantes.map(p => p.id).join(',');
          filtroVendedores = `AND vendedor_id IN (${participantesIds})`;
        }
        
        if (meta.tipo === 'vendas') {
          const result = await db.pool.query(`
            SELECT COALESCE(SUM(total_venda), 0) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            ${filtroVendedores}
          `, [meta.data_inicio, meta.data_fim]);
          valorAtual = parseFloat(result.rows[0].total);
        } else if (meta.tipo === 'lucro') {
          const result = await db.pool.query(`
            SELECT COALESCE(SUM(total_venda - COALESCE(total_custo, 0)), 0) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            ${filtroVendedores}
          `, [meta.data_inicio, meta.data_fim]);
          valorAtual = parseFloat(result.rows[0].total);
        } else if (meta.tipo === 'reservas') {
          const result = await db.pool.query(`
            SELECT COUNT(*) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            ${filtroVendedores}
          `, [meta.data_inicio, meta.data_fim]);
          valorAtual = parseInt(result.rows[0].total);
        }
      } else {
        // META INDIVIDUAL: Calcular MELHOR participante (líder)
        let melhorValor = 0;
        
        for (let participante of meta.participantes) {
          let valorParticipante = 0;
          
          if (meta.tipo === 'vendas') {
            const result = await db.pool.query(`
              SELECT COALESCE(SUM(total_venda), 0) as total
              FROM vendas
              WHERE data_venda BETWEEN $1 AND $2
              AND status != 'cancelada'
              AND auditada = true
              AND vendedor_id = $3
            `, [meta.data_inicio, meta.data_fim, participante.id]);
            valorParticipante = parseFloat(result.rows[0].total);
          } else if (meta.tipo === 'lucro') {
            const result = await db.pool.query(`
              SELECT COALESCE(SUM(total_venda - COALESCE(total_custo, 0)), 0) as total
              FROM vendas
              WHERE data_venda BETWEEN $1 AND $2
              AND status != 'cancelada'
              AND auditada = true
              AND vendedor_id = $3
            `, [meta.data_inicio, meta.data_fim, participante.id]);
            valorParticipante = parseFloat(result.rows[0].total);
          } else if (meta.tipo === 'reservas') {
            const result = await db.pool.query(`
              SELECT COUNT(*) as total
              FROM vendas
              WHERE data_venda BETWEEN $1 AND $2
              AND status != 'cancelada'
              AND auditada = true
              AND vendedor_id = $3
            `, [meta.data_inicio, meta.data_fim, participante.id]);
            valorParticipante = parseInt(result.rows[0].total);
          }
          
          if (valorParticipante > melhorValor) {
            melhorValor = valorParticipante;
          }
          
          if (valorParticipante >= parseFloat(meta.valor_alvo)) {
            numParticipantesAtingiram++;
          }
        }
        
        valorAtual = melhorValor;
      }
      
      meta.valor_atual = valorAtual;
      meta.percentual = meta.valor_alvo > 0 ? (valorAtual / parseFloat(meta.valor_alvo)) * 100 : 0;
      
      if (meta.modalidade === 'conjunta') {
        meta.atingida = valorAtual >= parseFloat(meta.valor_alvo);
      } else {
        // Individual: atingida se pelo menos 1 participante atingiu
        meta.atingida = numParticipantesAtingiram > 0;
        meta.num_participantes_atingiram = numParticipantesAtingiram;
        meta.total_participantes = meta.participantes.length;
      }
      
      if (meta.dobra_comissao && meta.dobra_valor_minimo) {
        meta.dobra_ativa = valorAtual >= parseFloat(meta.dobra_valor_minimo);
      } else {
        meta.dobra_ativa = false;
      }
      
      if (meta.bonus_fixo && meta.bonus_valor_minimo) {
        meta.bonus_conquistado = valorAtual >= parseFloat(meta.bonus_valor_minimo);
      } else {
        meta.bonus_conquistado = false;
      }
    }
    
    res.json(metas);
  } catch (error) {
    console.error('Erro ao buscar metas com progresso:', error);
    res.status(500).json({ error: error.message });
  }
});

// Endpoint para dashboard de diretores - Visão consolidada de todas as metas e participantes (DEVE vir antes de /:id)
router.get('/dashboard-diretor', requireAuth, async (req, res) => {
  try {
    const usuarioCargo = req.usuarioCargo ? req.usuarioCargo.toLowerCase() : '';
    
    // Apenas diretores podem acessar este dashboard
    if (usuarioCargo !== 'diretor') {
      return res.status(403).json({ error: 'Acesso negado. Apenas diretores podem acessar este dashboard.' });
    }
    
    console.log(`📊 [DASHBOARD DIRETOR] Buscando todas as metas ativas com progresso detalhado`);
    
    // Buscar todas as metas ativas no período atual
    const metasResult = await db.pool.query(`
      SELECT m.*, 
        COALESCE(
          json_agg(
            json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
          ) FILTER (WHERE u.id IS NOT NULL), '[]'
        ) as participantes
      FROM metas m
      LEFT JOIN meta_participantes mp ON m.id = mp.meta_id
      LEFT JOIN usuarios u ON mp.usuario_id = u.id
      WHERE m.ativa = true 
      AND CURRENT_DATE BETWEEN m.data_inicio AND m.data_fim
      GROUP BY m.id 
      ORDER BY m.data_inicio DESC
    `);
    
    const metas = metasResult.rows;
    console.log(`📊 [DASHBOARD DIRETOR] Encontradas ${metas.length} metas ativas`);
    
    // Para cada meta, calcular o progresso detalhado de cada participante
    for (let meta of metas) {
      const progressoParticipantes = [];
      const valorAlvo = parseFloat(meta.valor_alvo);
      
      for (let participante of meta.participantes) {
        let valorAtual = 0;
        
        // Calcular valor atual do participante baseado no tipo de meta
        if (meta.tipo === 'vendas') {
          const result = await db.pool.query(`
            SELECT COALESCE(SUM(total_venda), 0) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            AND vendedor_id = $3
          `, [meta.data_inicio, meta.data_fim, participante.id]);
          valorAtual = parseFloat(result.rows[0].total);
        } else if (meta.tipo === 'lucro') {
          const result = await db.pool.query(`
            SELECT COALESCE(SUM(total_venda - COALESCE(total_custo, 0)), 0) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            AND vendedor_id = $3
          `, [meta.data_inicio, meta.data_fim, participante.id]);
          valorAtual = parseFloat(result.rows[0].total);
        } else if (meta.tipo === 'reservas') {
          const result = await db.pool.query(`
            SELECT COUNT(*) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            AND vendedor_id = $3
          `, [meta.data_inicio, meta.data_fim, participante.id]);
          valorAtual = parseInt(result.rows[0].total);
        }
        
        const percentual = valorAlvo > 0 ? (valorAtual / valorAlvo) * 100 : 0;
        const atingiuMeta = valorAtual >= valorAlvo;
        const faltaParaMeta = Math.max(0, valorAlvo - valorAtual);
        
        // Calcular status de bonificações
        const bonificacoes = {
          comissao_dobrada: {
            habilitada: meta.dobra_comissao || false,
            valor_minimo: meta.dobra_valor_minimo ? parseFloat(meta.dobra_valor_minimo) : null,
            ativa: false,
            falta: 0
          },
          bonus_dinheiro: {
            habilitado: meta.bonus_fixo ? true : false,
            valor_bonus: meta.bonus_fixo ? parseFloat(meta.bonus_fixo) : null,
            valor_minimo: meta.bonus_valor_minimo ? parseFloat(meta.bonus_valor_minimo) : null,
            conquistado: false,
            falta: 0
          },
          ferias: {
            habilitadas: meta.ferias || false,
            conquistadas: false
          }
        };
        
        // Comissão dobrada
        if (bonificacoes.comissao_dobrada.habilitada && bonificacoes.comissao_dobrada.valor_minimo) {
          bonificacoes.comissao_dobrada.ativa = valorAtual >= bonificacoes.comissao_dobrada.valor_minimo;
          bonificacoes.comissao_dobrada.falta = Math.max(0, bonificacoes.comissao_dobrada.valor_minimo - valorAtual);
        }
        
        // Bônus em dinheiro
        if (bonificacoes.bonus_dinheiro.habilitado && bonificacoes.bonus_dinheiro.valor_minimo) {
          bonificacoes.bonus_dinheiro.conquistado = valorAtual >= bonificacoes.bonus_dinheiro.valor_minimo;
          bonificacoes.bonus_dinheiro.falta = Math.max(0, bonificacoes.bonus_dinheiro.valor_minimo - valorAtual);
        }
        
        // Férias
        if (bonificacoes.ferias.habilitadas) {
          bonificacoes.ferias.conquistadas = atingiuMeta;
        }
        
        progressoParticipantes.push({
          usuario_id: participante.id,
          nome: participante.nome,
          cargo: participante.cargo,
          valor_atual: valorAtual,
          valor_alvo: valorAlvo,
          percentual: percentual,
          atingiu_meta: atingiuMeta,
          falta_para_meta: faltaParaMeta,
          bonificacoes: bonificacoes
        });
      }
      
      // Ordenar por valor_atual decrescente (ranking)
      progressoParticipantes.sort((a, b) => b.valor_atual - a.valor_atual);
      
      // Adicionar informação consolidada na meta
      meta.progresso_participantes = progressoParticipantes;
      
      // Calcular estatísticas gerais da meta
      if (meta.modalidade === 'conjunta') {
        const valorTotal = progressoParticipantes.reduce((sum, p) => sum + p.valor_atual, 0);
        meta.valor_total_equipe = valorTotal;
        meta.percentual_equipe = valorAlvo > 0 ? (valorTotal / valorAlvo) * 100 : 0;
        meta.atingida_equipe = valorTotal >= valorAlvo;
      } else {
        const participantesAtingiram = progressoParticipantes.filter(p => p.atingiu_meta).length;
        meta.num_participantes_atingiram = participantesAtingiram;
        meta.total_participantes = progressoParticipantes.length;
      }
    }
    
    console.log(`✅ [DASHBOARD DIRETOR] Retornando ${metas.length} metas com progresso detalhado`);
    res.json(metas);
  } catch (error) {
    console.error('❌ [DASHBOARD DIRETOR] Erro ao buscar dashboard:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.pool.query(`
      SELECT m.*, 
        COALESCE(
          json_agg(
            json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
          ) FILTER (WHERE u.id IS NOT NULL), '[]'
        ) as participantes
      FROM metas m
      LEFT JOIN meta_participantes mp ON m.id = mp.meta_id
      LEFT JOIN usuarios u ON mp.usuario_id = u.id
      WHERE m.id = $1
      GROUP BY m.id
    `, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Meta não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao buscar meta:', error);
    res.status(500).json({ error: error.message });
  }
});

// Endpoint para buscar progresso individual ou conjunto
router.get('/:id/progresso', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const metaResult = await db.pool.query(`
      SELECT m.*, 
        COALESCE(
          json_agg(
            json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
          ) FILTER (WHERE u.id IS NOT NULL), '[]'
        ) as participantes
      FROM metas m
      LEFT JOIN meta_participantes mp ON m.id = mp.meta_id
      LEFT JOIN usuarios u ON mp.usuario_id = u.id
      WHERE m.id = $1
      GROUP BY m.id
    `, [id]);
    
    if (metaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Meta não encontrada' });
    }
    
    const meta = metaResult.rows[0];
    const ranking = [];
    
    if (meta.modalidade === 'individual') {
      // Meta individual: calcular progresso por participante
      for (let participante of meta.participantes) {
        let valorAtual = 0;
        
        if (meta.tipo === 'vendas') {
          const result = await db.pool.query(`
            SELECT COALESCE(SUM(total_venda), 0) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            AND vendedor_id = $3
          `, [meta.data_inicio, meta.data_fim, participante.id]);
          valorAtual = parseFloat(result.rows[0].total);
        } else if (meta.tipo === 'lucro') {
          const result = await db.pool.query(`
            SELECT COALESCE(SUM(total_venda - COALESCE(total_custo, 0)), 0) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            AND vendedor_id = $3
          `, [meta.data_inicio, meta.data_fim, participante.id]);
          valorAtual = parseFloat(result.rows[0].total);
        } else if (meta.tipo === 'reservas') {
          const result = await db.pool.query(`
            SELECT COUNT(*) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            AND vendedor_id = $3
          `, [meta.data_inicio, meta.data_fim, participante.id]);
          valorAtual = parseInt(result.rows[0].total);
        }
        
        const percentual = meta.valor_alvo > 0 ? (valorAtual / parseFloat(meta.valor_alvo)) * 100 : 0;
        const atingiu = valorAtual >= parseFloat(meta.valor_alvo);
        
        ranking.push({
          usuario_id: participante.id,
          nome: participante.nome,
          cargo: participante.cargo,
          valor_atual: valorAtual,
          valor_alvo: parseFloat(meta.valor_alvo),
          percentual: percentual,
          atingiu: atingiu
        });
      }
      
      // Ordenar por valor_atual decrescente
      ranking.sort((a, b) => b.valor_atual - a.valor_atual);
      
    } else {
      // Meta conjunta: somar valores de todos os participantes
      let valorTotal = 0;
      const participantesIds = meta.participantes.map(p => p.id);
      
      if (participantesIds.length > 0) {
        if (meta.tipo === 'vendas') {
          const result = await db.pool.query(`
            SELECT COALESCE(SUM(total_venda), 0) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            AND vendedor_id = ANY($3)
          `, [meta.data_inicio, meta.data_fim, participantesIds]);
          valorTotal = parseFloat(result.rows[0].total);
        } else if (meta.tipo === 'lucro') {
          const result = await db.pool.query(`
            SELECT COALESCE(SUM(total_venda - COALESCE(total_custo, 0)), 0) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            AND vendedor_id = ANY($3)
          `, [meta.data_inicio, meta.data_fim, participantesIds]);
          valorTotal = parseFloat(result.rows[0].total);
        } else if (meta.tipo === 'reservas') {
          const result = await db.pool.query(`
            SELECT COUNT(*) as total
            FROM vendas
            WHERE data_venda BETWEEN $1 AND $2
            AND status != 'cancelada'
            AND auditada = true
            AND vendedor_id = ANY($3)
          `, [meta.data_inicio, meta.data_fim, participantesIds]);
          valorTotal = parseInt(result.rows[0].total);
        }
      }
      
      const percentual = meta.valor_alvo > 0 ? (valorTotal / parseFloat(meta.valor_alvo)) * 100 : 0;
      const atingiu = valorTotal >= parseFloat(meta.valor_alvo);
      
      ranking.push({
        tipo: 'equipe',
        participantes: meta.participantes,
        valor_atual: valorTotal,
        valor_alvo: parseFloat(meta.valor_alvo),
        percentual: percentual,
        atingiu: atingiu
      });
    }
    
    res.json({
      meta: meta,
      ranking: ranking
    });
  } catch (error) {
    console.error('Erro ao buscar progresso da meta:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/', requireAuth, [
  body('titulo').notEmpty().withMessage('Título é obrigatório'),
  body('tipo').isIn(['vendas', 'lucro', 'reservas']).withMessage('Tipo inválido'),
  body('periodo').isIn(['semanal', 'mensal', 'personalizado']).withMessage('Período inválido'),
  body('data_inicio').notEmpty().withMessage('Data de início é obrigatória'),
  body('data_fim').notEmpty().withMessage('Data de fim é obrigatória'),
  body('valor_alvo').isFloat({ min: 0 }).withMessage('Valor alvo inválido'),
  body('modalidade').isIn(['individual', 'conjunta']).withMessage('Modalidade inválida'),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const {
      titulo,
      tipo,
      periodo,
      data_inicio,
      data_fim,
      valor_alvo,
      ativa,
      modalidade,
      participantes,
      dobra_comissao,
      dobra_valor_minimo,
      bonus_fixo,
      bonus_valor,
      bonus_valor_minimo,
      premiacao_folga,
      premiacao_folga_descricao
    } = req.body;

    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      
      const result = await client.query(
        `INSERT INTO metas (
          titulo, tipo, periodo, data_inicio, data_fim, valor_alvo, ativa, modalidade,
          dobra_comissao, dobra_valor_minimo,
          bonus_fixo, bonus_valor, bonus_valor_minimo,
          premiacao_folga, premiacao_folga_descricao
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
        RETURNING *`,
        [
          titulo, tipo, periodo, data_inicio, data_fim, valor_alvo, ativa !== false, modalidade || 'individual',
          dobra_comissao || false, dobra_valor_minimo || null,
          bonus_fixo || false, bonus_valor || null, bonus_valor_minimo || null,
          premiacao_folga || false, premiacao_folga_descricao || null
        ]
      );
      
      const metaId = result.rows[0].id;
      
      // Inserir participantes
      if (participantes && participantes.length > 0) {
        for (let usuarioId of participantes) {
          await client.query(
            'INSERT INTO meta_participantes (meta_id, usuario_id) VALUES ($1, $2)',
            [metaId, usuarioId]
          );
        }
      }
      
      await client.query('COMMIT');
      
      // Buscar meta completa com participantes
      const metaCompleta = await db.pool.query(`
        SELECT m.*, 
          COALESCE(
            json_agg(
              json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
            ) FILTER (WHERE u.id IS NOT NULL), '[]'
          ) as participantes
        FROM metas m
        LEFT JOIN meta_participantes mp ON m.id = mp.meta_id
        LEFT JOIN usuarios u ON mp.usuario_id = u.id
        WHERE m.id = $1
        GROUP BY m.id
      `, [metaId]);
      
      res.status(201).json(metaCompleta.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Erro ao criar meta:', error);
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const {
      titulo,
      tipo,
      periodo,
      data_inicio,
      data_fim,
      valor_alvo,
      ativa,
      modalidade,
      participantes,
      dobra_comissao,
      dobra_valor_minimo,
      bonus_fixo,
      bonus_valor,
      bonus_valor_minimo,
      premiacao_folga,
      premiacao_folga_descricao
    } = req.body;

    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      
      const result = await client.query(
        `UPDATE metas SET
          titulo = $1,
          tipo = $2,
          periodo = $3,
          data_inicio = $4,
          data_fim = $5,
          valor_alvo = $6,
          ativa = $7,
          modalidade = $8,
          dobra_comissao = $9,
          dobra_valor_minimo = $10,
          bonus_fixo = $11,
          bonus_valor = $12,
          bonus_valor_minimo = $13,
          premiacao_folga = $14,
          premiacao_folga_descricao = $15,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $16
        RETURNING *`,
        [
          titulo, tipo, periodo, data_inicio, data_fim, valor_alvo, ativa, modalidade || 'individual',
          dobra_comissao, dobra_valor_minimo,
          bonus_fixo, bonus_valor, bonus_valor_minimo,
          premiacao_folga, premiacao_folga_descricao,
          id
        ]
      );

      if (result.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Meta não encontrada' });
      }
      
      // Atualizar participantes: deletar antigos e inserir novos
      await client.query('DELETE FROM meta_participantes WHERE meta_id = $1', [id]);
      
      if (participantes && participantes.length > 0) {
        for (let usuarioId of participantes) {
          await client.query(
            'INSERT INTO meta_participantes (meta_id, usuario_id) VALUES ($1, $2)',
            [id, usuarioId]
          );
        }
      }
      
      await client.query('COMMIT');
      
      // Buscar meta completa com participantes
      const metaCompleta = await db.pool.query(`
        SELECT m.*, 
          COALESCE(
            json_agg(
              json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
            ) FILTER (WHERE u.id IS NOT NULL), '[]'
          ) as participantes
        FROM metas m
        LEFT JOIN meta_participantes mp ON m.id = mp.meta_id
        LEFT JOIN usuarios u ON mp.usuario_id = u.id
        WHERE m.id = $1
        GROUP BY m.id
      `, [id]);

      res.json(metaCompleta.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Erro ao atualizar meta:', error);
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.pool.query('DELETE FROM metas WHERE id = $1 RETURNING *', [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Meta não encontrada' });
    }
    
    res.json({ message: 'Meta excluída com sucesso' });
  } catch (error) {
    console.error('Erro ao excluir meta:', error);
    res.status(500).json({ error: error.message });
  }
});

// Endpoint para buscar o progresso individual do usuário logado
router.get('/meu-progresso/individual', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.usuarioId;
    
    console.log(`📊 [MEU PROGRESSO] Buscando progresso individual do usuário ID: ${usuarioId}`);
    
    // Buscar metas ativas onde o usuário é participante
    const query = `
      SELECT m.*, 
        COALESCE(
          json_agg(
            json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
          ) FILTER (WHERE u.id IS NOT NULL), '[]'
        ) as participantes
      FROM metas m
      INNER JOIN meta_participantes mp ON m.id = mp.meta_id
      LEFT JOIN meta_participantes mp2 ON m.id = mp2.meta_id
      LEFT JOIN usuarios u ON mp2.usuario_id = u.id
      WHERE m.ativa = true 
      AND CURRENT_DATE BETWEEN m.data_inicio AND m.data_fim
      AND mp.usuario_id = $1
      GROUP BY m.id 
      ORDER BY m.data_inicio DESC
    `;
    
    const metasResult = await db.pool.query(query, [usuarioId]);
    const metas = metasResult.rows;
    
    console.log(`📊 [MEU PROGRESSO] Encontradas ${metas.length} metas ativas para o usuário`);
    
    // Para cada meta, calcular o progresso individual do usuário logado
    for (let meta of metas) {
      let valorUsuario = 0;
      
      if (meta.tipo === 'vendas') {
        const result = await db.pool.query(`
          SELECT COALESCE(SUM(total_venda), 0) as total
          FROM vendas
          WHERE data_venda BETWEEN $1 AND $2
          AND status != 'cancelada'
          AND auditada = true
          AND vendedor_id = $3
        `, [meta.data_inicio, meta.data_fim, usuarioId]);
        valorUsuario = parseFloat(result.rows[0].total);
      } else if (meta.tipo === 'lucro') {
        const result = await db.pool.query(`
          SELECT COALESCE(SUM(total_venda - COALESCE(total_custo, 0)), 0) as total
          FROM vendas
          WHERE data_venda BETWEEN $1 AND $2
          AND status != 'cancelada'
          AND auditada = true
          AND vendedor_id = $3
        `, [meta.data_inicio, meta.data_fim, usuarioId]);
        valorUsuario = parseFloat(result.rows[0].total);
      } else if (meta.tipo === 'reservas') {
        const result = await db.pool.query(`
          SELECT COUNT(*) as total
          FROM vendas
          WHERE data_venda BETWEEN $1 AND $2
          AND status != 'cancelada'
          AND auditada = true
          AND vendedor_id = $3
        `, [meta.data_inicio, meta.data_fim, usuarioId]);
        valorUsuario = parseInt(result.rows[0].total);
      }
      
      console.log(`📊 [MEU PROGRESSO] Meta "${meta.titulo}" - Valor do usuário: R$ ${valorUsuario}`);
      
      // Atribuir valores específicos do usuário
      meta.valor_atual = valorUsuario;
      meta.valor_alvo_individual = parseFloat(meta.valor_alvo);
      meta.percentual = meta.valor_alvo > 0 ? (valorUsuario / parseFloat(meta.valor_alvo)) * 100 : 0;
      meta.atingida = valorUsuario >= parseFloat(meta.valor_alvo);
      
      // Calcular prêmios baseados no progresso individual
      if (meta.dobra_comissao && meta.dobra_valor_minimo) {
        meta.dobra_ativa = valorUsuario >= parseFloat(meta.dobra_valor_minimo);
      } else {
        meta.dobra_ativa = false;
      }
      
      if (meta.bonus_fixo && meta.bonus_valor_minimo) {
        meta.bonus_conquistado = valorUsuario >= parseFloat(meta.bonus_valor_minimo);
      } else {
        meta.bonus_conquistado = false;
      }
    }
    
    console.log(`✅ [MEU PROGRESSO] Retornando ${metas.length} metas com progresso individual`);
    res.json(metas);
  } catch (error) {
    console.error('❌ [MEU PROGRESSO] Erro ao buscar progresso individual:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:metaId/vendedor/:vendedorId/vendas', requireAuth, async (req, res) => {
  try {
    const { metaId, vendedorId } = req.params;
    
    const metaResult = await db.pool.query(
      'SELECT * FROM metas WHERE id = $1',
      [metaId]
    );
    
    if (metaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Meta não encontrada' });
    }
    
    const meta = metaResult.rows[0];
    
    const vendasQuery = `
      SELECT 
        v.id,
        v.numero_venda,
        v.data_venda,
        v.total_venda,
        COALESCE(
          (SELECT SUM(valor_liquido) 
           FROM parcelas 
           WHERE venda_id = v.id AND status = 'liquidado'),
          0
        ) as total_recebido,
        v.total_venda - COALESCE(
          (SELECT SUM(valor_liquido) 
           FROM parcelas 
           WHERE venda_id = v.id AND status = 'liquidado'),
          0
        ) as saldo_devedor,
        v.status,
        v.data_viagem,
        v.data_inicio_viagem,
        v.data_fim_viagem,
        c.nome as cliente_nome,
        c.cpf_cnpj as cliente_cpf,
        u.nome as vendedor_nome,
        (
          SELECT COALESCE(
            vi.campos_especificos->>'destino',
            vi.campos_especificos->>'cidade_destino',
            ''
          )
          FROM venda_itens vi
          WHERE vi.venda_id = v.id
          AND (vi.campos_especificos->>'destino' IS NOT NULL OR vi.campos_especificos->>'cidade_destino' IS NOT NULL)
          LIMIT 1
        ) as destino
      FROM vendas v
      LEFT JOIN pessoas c ON v.pagante_id = c.id
      LEFT JOIN usuarios u ON v.vendedor_id = u.id
      WHERE v.vendedor_id = $1
        AND v.data_venda BETWEEN $2 AND $3
        AND v.status != 'cancelada'
        AND v.auditada = true
      ORDER BY v.data_venda DESC, v.numero_venda DESC
    `;
    
    const vendasResult = await db.pool.query(vendasQuery, [
      vendedorId,
      meta.data_inicio,
      meta.data_fim
    ]);
    
    const totalVendas = vendasResult.rows.reduce((sum, v) => sum + parseFloat(v.total_venda || 0), 0);
    const totalRecebido = vendasResult.rows.reduce((sum, v) => sum + parseFloat(v.total_recebido || 0), 0);
    
    let valorPrincipal = 0;
    if (meta.tipo === 'vendas') {
      valorPrincipal = totalVendas;
    } else if (meta.tipo === 'recebimentos') {
      valorPrincipal = totalRecebido;
    } else if (meta.tipo === 'reservas') {
      valorPrincipal = vendasResult.rows.length;
    }
    
    res.json({
      vendas: vendasResult.rows,
      meta: {
        id: meta.id,
        titulo: meta.titulo,
        tipo: meta.tipo,
        data_inicio: meta.data_inicio,
        data_fim: meta.data_fim,
        valor_alvo: meta.valor_alvo
      },
      totalizadores: {
        quantidade: vendasResult.rows.length,
        valor_total_vendas: totalVendas,
        valor_total_recebido: totalRecebido,
        valor_principal: valorPrincipal
      }
    });
  } catch (error) {
    console.error('Erro ao buscar vendas da meta:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
