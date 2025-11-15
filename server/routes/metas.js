const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

router.get('/', requireAuth, async (req, res) => {
  try {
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
      GROUP BY m.id
      ORDER BY m.created_at DESC
    `);
    
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar metas:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/minhas', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.usuarioId;
    const usuarioCargo = req.session.usuarioCargo || req.usuario?.cargo;
    
    let query;
    let queryParams;
    
    if (usuarioCargo === 'diretor') {
      query = `
        SELECT m.*, 
          COALESCE(
            json_agg(
              json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
            ) FILTER (WHERE u.id IS NOT NULL), '[]'
          ) as participantes,
          CASE 
            WHEN CURRENT_DATE BETWEEN m.data_inicio AND m.data_fim THEN 'em_andamento'
            WHEN CURRENT_DATE > m.data_fim THEN 'encerrada'
            ELSE 'futura'
          END as status_periodo
        FROM metas m
        LEFT JOIN meta_participantes mp ON m.id = mp.meta_id
        LEFT JOIN usuarios u ON mp.usuario_id = u.id
        WHERE m.ativa = true
        GROUP BY m.id
        ORDER BY m.data_inicio DESC
      `;
      queryParams = [];
    } else {
      query = `
        SELECT m.*, 
          COALESCE(
            json_agg(
              json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
            ) FILTER (WHERE u.id IS NOT NULL), '[]'
          ) as participantes,
          CASE 
            WHEN CURRENT_DATE BETWEEN m.data_inicio AND m.data_fim THEN 'em_andamento'
            WHEN CURRENT_DATE > m.data_fim THEN 'encerrada'
            ELSE 'futura'
          END as status_periodo
        FROM metas m
        INNER JOIN meta_participantes mp ON m.id = mp.meta_id
        LEFT JOIN meta_participantes mp_all ON m.id = mp_all.meta_id
        LEFT JOIN usuarios u ON mp_all.usuario_id = u.id
        WHERE mp.usuario_id = $1 AND m.ativa = true
        GROUP BY m.id
        ORDER BY m.data_inicio DESC
      `;
      queryParams = [usuarioId];
    }
    
    const result = await db.pool.query(query, queryParams);
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar minhas metas:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/meu-progresso/individual', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.usuarioId;
    const usuarioCargo = req.session.usuarioCargo || req.usuario?.cargo;
    const metaIdFiltro = req.query.meta_id;
    const incluirTodas = req.query.incluir_todas === 'true';
    
    console.log(`📊 [MEU PROGRESSO] Buscando progresso individual do usuário ID: ${usuarioId} (${usuarioCargo})`, metaIdFiltro ? `Meta ID: ${metaIdFiltro}` : '(meta atual)', incluirTodas ? '[TODAS VENDAS]' : '[SÓ AUDITADAS]');
    
    let query;
    let queryParams;
    
    const isDiretor = usuarioCargo === 'diretor';
    
    if (metaIdFiltro) {
      if (isDiretor) {
        query = `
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
        `;
        queryParams = [metaIdFiltro];
      } else {
        query = `
          SELECT m.*, 
            COALESCE(
              json_agg(
                json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
              ) FILTER (WHERE u.id IS NOT NULL), '[]'
            ) as participantes
          FROM metas m
          INNER JOIN meta_participantes mp ON m.id = mp.meta_id
          LEFT JOIN meta_participantes mp_all ON m.id = mp_all.meta_id
          LEFT JOIN usuarios u ON mp_all.usuario_id = u.id
          WHERE m.id = $1 AND mp.usuario_id = $2
          GROUP BY m.id
        `;
        queryParams = [metaIdFiltro, usuarioId];
      }
    } else {
      if (isDiretor) {
        query = `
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
          ORDER BY m.created_at DESC
          LIMIT 1
        `;
        queryParams = [];
      } else {
        query = `
          SELECT m.*, 
            COALESCE(
              json_agg(
                json_build_object('id', u.id, 'nome', u.nome, 'cargo', u.cargo)
              ) FILTER (WHERE u.id IS NOT NULL), '[]'
            ) as participantes
          FROM metas m
          INNER JOIN meta_participantes mp ON m.id = mp.meta_id
          LEFT JOIN meta_participantes mp_all ON m.id = mp_all.meta_id
          LEFT JOIN usuarios u ON mp_all.usuario_id = u.id
          WHERE m.ativa = true 
            AND mp.usuario_id = $1
            AND CURRENT_DATE BETWEEN m.data_inicio AND m.data_fim
          GROUP BY m.id
          ORDER BY m.created_at DESC
          LIMIT 1
        `;
        queryParams = [usuarioId];
      }
    }
    
    const metasResult = await db.pool.query(query, queryParams);
    
    if (metasResult.rows.length === 0) {
      console.log(`📊 [MEU PROGRESSO] Nenhuma meta encontrada para usuário ID: ${usuarioId}`);
      return res.json([]);
    }
    
    const meta = metasResult.rows[0];
    
    const vendasQuery = `
      SELECT 
        v.id,
        v.total_venda,
        (v.total_venda - COALESCE(v.total_custo, 0)) as lucro_bruto,
        (v.total_venda - COALESCE(v.total_custo, 0) - COALESCE(tc.total_taxas, 0)) as lucro,
        v.data_venda,
        v.status,
        v.vendedor_id,
        v.auditada,
        EXISTS(SELECT 1 FROM venda_comissoes vc WHERE vc.venda_id = v.id) as comissoes_registradas,
        (EXISTS(SELECT 1 FROM contas_receber cr WHERE cr.venda_id = v.id) OR 
         EXISTS(SELECT 1 FROM contas_pagar cp WHERE cp.venda_id = v.id)) as financeiro_lancado,
        u.nome as vendedor_nome,
        p.nome as cliente_nome,
        COALESCE(tc.total_taxas, 0) as taxa_cartao
      FROM vendas v
      LEFT JOIN usuarios u ON v.vendedor_id = u.id
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(valor_taxa), 0) AS total_taxas
        FROM taxas_cartao
        WHERE venda_id = v.id
      ) tc ON true
      WHERE v.vendedor_id = $1
        AND v.data_venda >= $2
        AND v.data_venda <= $3
        AND v.status != 'cancelada'
      ORDER BY v.data_venda DESC
    `;
    
    const vendas = await db.pool.query(vendasQuery, [
      usuarioId,
      meta.data_inicio,
      meta.data_fim
    ]);
    
    const vendasArray = vendas.rows;
    const vendasAuditadas = vendasArray.filter(v => v.auditada === true);
    
    console.log(`📊 [PROGRESSO META] Tipo: ${meta.tipo} | Total vendas: ${vendasArray.length} | Auditadas: ${vendasAuditadas.length}`);
    
    // SEMPRE usar vendas auditadas para cálculo de metas/bônus
    let valorAtual = 0;
    if (meta.tipo === 'vendas') {
      valorAtual = vendasAuditadas.reduce((sum, v) => sum + parseFloat(v.total_venda || 0), 0);
    } else if (meta.tipo === 'lucro') {
      valorAtual = vendasAuditadas.reduce((sum, v) => {
        const lucro = parseFloat(v.lucro || 0);
        console.log(`  💰 Venda #${v.id} - Cliente: ${v.cliente_nome || 'N/A'} - Lucro: R$ ${lucro.toFixed(2)} (Bruto: ${parseFloat(v.lucro_bruto || 0).toFixed(2)} - Taxa: ${parseFloat(v.taxa_cartao || 0).toFixed(2)})`);
        return sum + lucro;
      }, 0);
    } else if (meta.tipo === 'reservas') {
      valorAtual = vendasAuditadas.length;
    }
    
    console.log(`📊 [PROGRESSO META] Valor total calculado: R$ ${valorAtual.toFixed(2)} | Meta: R$ ${parseFloat(meta.valor_alvo).toFixed(2)}`);
    
    const valorAlvo = parseFloat(meta.valor_alvo);
    const percentual = valorAlvo > 0 ? (valorAtual / valorAlvo) * 100 : 0;
    const atingida = valorAtual >= valorAlvo;
    
    const dobra_ativa = meta.dobra_comissao && valorAtual >= parseFloat(meta.dobra_valor_minimo || 0);
    const bonus_conquistado = meta.bonus_fixo && valorAtual >= parseFloat(meta.bonus_valor_minimo || 0);
    
    let bonusEscalonadosComStatus = [];
    if (meta.bonus_escalonados) {
      try {
        const bonusArray = typeof meta.bonus_escalonados === 'string' 
          ? JSON.parse(meta.bonus_escalonados)
          : meta.bonus_escalonados;
        
        if (Array.isArray(bonusArray) && bonusArray.length > 0) {
          bonusEscalonadosComStatus = bonusArray.map(bonus => ({
            valor_minimo: bonus.valor_minimo,
            bonus: bonus.bonus,
            conquistado: valorAtual >= bonus.valor_minimo,
            falta: Math.max(0, bonus.valor_minimo - valorAtual)
          }));
        }
      } catch (e) {
        console.error('Erro ao processar bonus_escalonados:', e);
      }
    }
    
    const vendasParaExibir = incluirTodas ? vendasArray : vendasAuditadas;
    
    const metaComProgresso = {
      ...meta,
      valor_atual: valorAtual,
      percentual: percentual,
      atingida: atingida,
      dobra_ativa: dobra_ativa,
      bonus_conquistado: bonus_conquistado,
      bonus_escalonados: bonusEscalonadosComStatus,
      vendas: vendasParaExibir.map(v => ({
        id: v.id,
        data_venda: v.data_venda,
        total_venda: parseFloat(v.total_venda || 0),
        lucro_bruto: parseFloat(v.lucro_bruto || 0),
        lucro: parseFloat(v.lucro || 0),
        taxa_cartao: parseFloat(v.taxa_cartao || 0),
        auditada: v.auditada,
        comissoes_registradas: v.comissoes_registradas,
        financeiro_lancado: v.financeiro_lancado,
        vendedor_nome: v.vendedor_nome,
        cliente_nome: v.cliente_nome || 'Cliente não identificado'
      }))
    };
    
    res.json([metaComProgresso]);
  } catch (error) {
    console.error('📊 [MEU PROGRESSO] Erro:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/dashboard/diretor', requireAuth, async (req, res) => {
  try {
    const metaIdFiltro = req.query.meta_id;
    
    let query;
    let queryParams = [];
    
    if (metaIdFiltro) {
      query = `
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
      `;
      queryParams = [metaIdFiltro];
    } else {
      query = `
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
        GROUP BY m.id
        ORDER BY m.created_at DESC
      `;
    }
    
    const metasResult = await db.pool.query(query, queryParams);
    
    const metasComProgresso = await Promise.all(metasResult.rows.map(async (meta) => {
      const participantesIds = meta.participantes.map(p => p.id);
      
      if (participantesIds.length === 0) {
        return {
          ...meta,
          progresso_participantes: []
        };
      }
      
      const progressoParticipantes = await Promise.all(participantesIds.map(async (usuarioId) => {
        const vendasQuery = `
          SELECT 
            v.id,
            v.total_venda,
            (v.total_venda - COALESCE(v.total_custo, 0)) as lucro,
            v.data_venda,
            v.status,
            v.auditada,
            EXISTS(SELECT 1 FROM venda_comissoes vc WHERE vc.venda_id = v.id) as comissoes_registradas,
            (EXISTS(SELECT 1 FROM contas_receber cr WHERE cr.venda_id = v.id) OR 
             EXISTS(SELECT 1 FROM contas_pagar cp WHERE cp.venda_id = v.id)) as financeiro_lancado
          FROM vendas v
          WHERE v.vendedor_id = $1
            AND v.data_venda >= $2
            AND v.data_venda <= $3
            AND v.status != 'cancelada'
        `;
        
        const vendas = await db.pool.query(vendasQuery, [
          usuarioId,
          meta.data_inicio,
          meta.data_fim
        ]);
        
        const vendasArray = vendas.rows;
        const vendasAuditadas = vendasArray.filter(v => 
          v.auditada === true && 
          v.comissoes_registradas === true && 
          v.financeiro_lancado === true
        );
        
        let valorAtual = 0;
        if (meta.tipo === 'vendas') {
          valorAtual = vendasAuditadas.reduce((sum, v) => sum + parseFloat(v.total_venda || 0), 0);
        } else if (meta.tipo === 'lucro') {
          valorAtual = vendasAuditadas.reduce((sum, v) => sum + parseFloat(v.lucro || 0), 0);
        } else if (meta.tipo === 'reservas') {
          valorAtual = vendasAuditadas.length;
        }
        
        const participante = meta.participantes.find(p => p.id === usuarioId);
        const valorAlvo = parseFloat(meta.valor_alvo);
        const percentual = valorAlvo > 0 ? (valorAtual / valorAlvo) * 100 : 0;
        const atingiu_meta = valorAtual >= valorAlvo;
        
        return {
          usuario_id: usuarioId,
          nome: participante?.nome || 'Desconhecido',
          cargo: participante?.cargo || 'N/A',
          valor_atual: valorAtual,
          valor_alvo: valorAlvo,
          percentual: percentual,
          atingiu_meta: atingiu_meta,
          falta_para_meta: Math.max(0, valorAlvo - valorAtual),
          bonificacoes: {
            comissao_dobrada: {
              habilitada: meta.dobra_comissao || false,
              valor_minimo: meta.dobra_valor_minimo,
              ativa: meta.dobra_comissao && valorAtual >= parseFloat(meta.dobra_valor_minimo || 0),
              falta: meta.dobra_comissao ? Math.max(0, parseFloat(meta.dobra_valor_minimo || 0) - valorAtual) : null
            },
            bonus_fixo: {
              habilitado: meta.bonus_fixo || false,
              valor: meta.bonus_valor,
              valor_minimo: meta.bonus_valor_minimo,
              conquistado: meta.bonus_fixo && valorAtual >= parseFloat(meta.bonus_valor_minimo || 0),
              falta: meta.bonus_fixo ? Math.max(0, parseFloat(meta.bonus_valor_minimo || 0) - valorAtual) : null
            },
            premiacao_folga: {
              habilitada: meta.premiacao_folga || false,
              descricao: meta.premiacao_folga_descricao,
              conquistada: (meta.premiacao_folga || false) && atingiu_meta
            }
          }
        };
      }));
      
      let metaRetorno = {
        ...meta,
        progresso_participantes: progressoParticipantes.sort((a, b) => b.valor_atual - a.valor_atual)
      };
      
      if (meta.modalidade === 'conjunta') {
        const valorTotalEquipe = progressoParticipantes.reduce((sum, p) => sum + parseFloat(p.valor_atual || 0), 0);
        const valorAlvo = parseFloat(meta.valor_alvo);
        const percentualEquipe = valorAlvo > 0 ? (valorTotalEquipe / valorAlvo) * 100 : 0;
        
        metaRetorno = {
          ...metaRetorno,
          valor_total_equipe: valorTotalEquipe,
          percentual_equipe: percentualEquipe
        };
      }
      
      return metaRetorno;
    }));
    
    res.json(metasComProgresso);
  } catch (error) {
    console.error('Erro ao buscar progresso da meta:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    console.log(`🔍 [GET META] Buscando meta ID: ${id}`);
    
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
    
    console.log(`📊 [GET META] Resultado da query - Rows: ${result.rows.length}`);
    
    if (result.rows.length === 0) {
      console.log(`❌ [GET META] Meta não encontrada - ID: ${id}`);
      return res.status(404).json({ error: 'Meta não encontrada' });
    }
    
    console.log(`✅ [GET META] Meta encontrada:`, JSON.stringify(result.rows[0], null, 2));
    res.json(result.rows[0]);
  } catch (error) {
    console.error('❌ [GET META] Erro ao buscar meta:', error);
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
      bonus_escalonados,
      regras,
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
          bonus_escalonados, regras,
          premiacao_folga, premiacao_folga_descricao
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
        RETURNING *`,
        [
          titulo, tipo, periodo, data_inicio, data_fim, valor_alvo, ativa !== false, modalidade || 'individual',
          dobra_comissao || false, dobra_valor_minimo || null,
          bonus_fixo || false, bonus_valor || null, bonus_valor_minimo || null,
          JSON.stringify(bonus_escalonados || []), regras || [],
          premiacao_folga || false, premiacao_folga_descricao || null
        ]
      );
      
      const metaId = result.rows[0].id;
      
      if (participantes && participantes.length > 0) {
        for (let usuarioId of participantes) {
          await client.query(
            'INSERT INTO meta_participantes (meta_id, usuario_id) VALUES ($1, $2)',
            [metaId, usuarioId]
          );
        }
      }
      
      await client.query('COMMIT');
      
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
      bonus_escalonados,
      regras,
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
          bonus_escalonados = $14,
          regras = $15,
          premiacao_folga = $16,
          premiacao_folga_descricao = $17,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $18
        RETURNING *`,
        [
          titulo, tipo, periodo, data_inicio, data_fim, valor_alvo, ativa, modalidade || 'individual',
          dobra_comissao, dobra_valor_minimo,
          bonus_fixo, bonus_valor, bonus_valor_minimo,
          JSON.stringify(bonus_escalonados || []), regras || [],
          premiacao_folga, premiacao_folga_descricao,
          id
        ]
      );

      if (result.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Meta não encontrada' });
      }
      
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

