const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const { ativas } = req.query;
    
    let query = 'SELECT * FROM metas';
    const params = [];
    
    if (ativas === 'true') {
      query += ' WHERE ativa = true';
    }
    
    query += ' ORDER BY data_inicio DESC';
    
    const result = await db.pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar metas:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/ativas-com-progresso', async (req, res) => {
  try {
    const metasResult = await db.pool.query(`
      SELECT * FROM metas 
      WHERE ativa = true 
      AND CURRENT_DATE BETWEEN data_inicio AND data_fim
      ORDER BY data_inicio DESC
    `);
    
    const metas = metasResult.rows;
    
    for (let meta of metas) {
      let valorAtual = 0;
      
      if (meta.tipo === 'vendas') {
        const result = await db.pool.query(`
          SELECT COALESCE(SUM(total_venda), 0) as total
          FROM vendas
          WHERE data_venda BETWEEN $1 AND $2
          AND status != 'cancelada'
        `, [meta.data_inicio, meta.data_fim]);
        valorAtual = parseFloat(result.rows[0].total);
      } else if (meta.tipo === 'lucro') {
        const result = await db.pool.query(`
          SELECT COALESCE(SUM(total_venda - COALESCE(total_custo, 0)), 0) as total
          FROM vendas
          WHERE data_venda BETWEEN $1 AND $2
          AND status != 'cancelada'
        `, [meta.data_inicio, meta.data_fim]);
        valorAtual = parseFloat(result.rows[0].total);
      } else if (meta.tipo === 'reservas') {
        const result = await db.pool.query(`
          SELECT COUNT(*) as total
          FROM vendas
          WHERE data_venda BETWEEN $1 AND $2
          AND status != 'cancelada'
        `, [meta.data_inicio, meta.data_fim]);
        valorAtual = parseInt(result.rows[0].total);
      }
      
      meta.valor_atual = valorAtual;
      meta.percentual = meta.valor_alvo > 0 ? (valorAtual / parseFloat(meta.valor_alvo)) * 100 : 0;
      meta.atingida = valorAtual >= parseFloat(meta.valor_alvo);
      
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

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.pool.query('SELECT * FROM metas WHERE id = $1', [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Meta não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao buscar meta:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/', [
  body('titulo').notEmpty().withMessage('Título é obrigatório'),
  body('tipo').isIn(['vendas', 'lucro', 'reservas']).withMessage('Tipo inválido'),
  body('periodo').isIn(['semanal', 'mensal', 'personalizado']).withMessage('Período inválido'),
  body('data_inicio').notEmpty().withMessage('Data de início é obrigatória'),
  body('data_fim').notEmpty().withMessage('Data de fim é obrigatória'),
  body('valor_alvo').isFloat({ min: 0 }).withMessage('Valor alvo inválido'),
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
      dobra_comissao,
      dobra_valor_minimo,
      bonus_fixo,
      bonus_valor,
      bonus_valor_minimo,
      premiacao_folga,
      premiacao_folga_descricao
    } = req.body;

    const result = await db.pool.query(
      `INSERT INTO metas (
        titulo, tipo, periodo, data_inicio, data_fim, valor_alvo, ativa,
        dobra_comissao, dobra_valor_minimo,
        bonus_fixo, bonus_valor, bonus_valor_minimo,
        premiacao_folga, premiacao_folga_descricao
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *`,
      [
        titulo, tipo, periodo, data_inicio, data_fim, valor_alvo, ativa !== false,
        dobra_comissao || false, dobra_valor_minimo || null,
        bonus_fixo || false, bonus_valor || null, bonus_valor_minimo || null,
        premiacao_folga || false, premiacao_folga_descricao || null
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao criar meta:', error);
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', async (req, res) => {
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
      dobra_comissao,
      dobra_valor_minimo,
      bonus_fixo,
      bonus_valor,
      bonus_valor_minimo,
      premiacao_folga,
      premiacao_folga_descricao
    } = req.body;

    const result = await db.pool.query(
      `UPDATE metas SET
        titulo = $1,
        tipo = $2,
        periodo = $3,
        data_inicio = $4,
        data_fim = $5,
        valor_alvo = $6,
        ativa = $7,
        dobra_comissao = $8,
        dobra_valor_minimo = $9,
        bonus_fixo = $10,
        bonus_valor = $11,
        bonus_valor_minimo = $12,
        premiacao_folga = $13,
        premiacao_folga_descricao = $14,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $15
      RETURNING *`,
      [
        titulo, tipo, periodo, data_inicio, data_fim, valor_alvo, ativa,
        dobra_comissao, dobra_valor_minimo,
        bonus_fixo, bonus_valor, bonus_valor_minimo,
        premiacao_folga, premiacao_folga_descricao,
        id
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Meta não encontrada' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao atualizar meta:', error);
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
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

module.exports = router;
