const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

router.get('/', requireAuth, async (req, res) => {
  try {
    const result = await db.pool.query(`
      SELECT 
        tc.*,
        c.descricao as categoria_descricao
      FROM taxas_cartao tc
      LEFT JOIN categorias_plano_contas c ON tc.categoria_despesa_id = c.id
      WHERE tc.ativo = true
      ORDER BY tc.tipo, tc.nome
    `);
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar taxas de cartão:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.pool.query(`
      SELECT 
        tc.*,
        c.descricao as categoria_descricao
      FROM taxas_cartao tc
      LEFT JOIN categorias_plano_contas c ON tc.categoria_despesa_id = c.id
      WHERE tc.id = $1
    `, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Taxa de cartão não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao buscar taxa de cartão:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/', requireAuth, async (req, res) => {
  try {
    const { nome, tipo, percentual, categoria_despesa_id } = req.body;
    
    if (!nome || !tipo || !percentual) {
      return res.status(400).json({ error: 'Nome, tipo e percentual são obrigatórios' });
    }
    
    if (!['debito', 'credito'].includes(tipo)) {
      return res.status(400).json({ error: 'Tipo deve ser "debito" ou "credito"' });
    }
    
    const result = await db.pool.query(`
      INSERT INTO taxas_cartao (nome, tipo, percentual, categoria_despesa_id)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `, [nome, tipo, percentual, categoria_despesa_id || null]);
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao criar taxa de cartão:', error);
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { nome, tipo, percentual, categoria_despesa_id } = req.body;
    
    if (!nome || !tipo || !percentual) {
      return res.status(400).json({ error: 'Nome, tipo e percentual são obrigatórios' });
    }
    
    if (!['debito', 'credito'].includes(tipo)) {
      return res.status(400).json({ error: 'Tipo deve ser "debito" ou "credito"' });
    }
    
    const result = await db.pool.query(`
      UPDATE taxas_cartao 
      SET nome = $1, tipo = $2, percentual = $3, categoria_despesa_id = $4, updated_at = CURRENT_TIMESTAMP
      WHERE id = $5
      RETURNING *
    `, [nome, tipo, percentual, categoria_despesa_id || null, id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Taxa de cartão não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao atualizar taxa de cartão:', error);
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    await db.pool.query('UPDATE taxas_cartao SET ativo = false WHERE id = $1', [id]);
    
    res.json({ message: 'Taxa de cartão desativada com sucesso' });
  } catch (error) {
    console.error('Erro ao desativar taxa de cartão:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
