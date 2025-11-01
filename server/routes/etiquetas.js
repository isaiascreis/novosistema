const express = require('express');
const router = express.Router();
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

// GET /api/etiquetas - Listar todas as etiquetas (todos os usuários autenticados)
router.get('/', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        e.*,
        u.nome as created_by_nome
      FROM etiquetas e
      LEFT JOIN usuarios u ON e.created_by = u.id
      WHERE e.ativo = true
      ORDER BY e.nome ASC
    `);
    
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao listar etiquetas:', error);
    res.status(500).json({ error: 'Erro ao listar etiquetas' });
  }
});

// POST /api/etiquetas - Criar nova etiqueta (apenas diretores)
router.post('/', requireAuth, async (req, res) => {
  // Verificar se usuário é diretor
  if (req.usuarioCargo && req.usuarioCargo.toLowerCase() !== 'diretor') {
    return res.status(403).json({ error: 'Apenas diretores podem criar etiquetas' });
  }
  
  const { nome, cor, icone } = req.body;
  
  if (!nome || !cor) {
    return res.status(400).json({ error: 'Nome e cor são obrigatórios' });
  }
  
  try {
    const result = await pool.query(`
      INSERT INTO etiquetas (nome, cor, icone, created_by)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `, [nome, cor, icone || null, req.session.usuarioId]);
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao criar etiqueta:', error);
    res.status(500).json({ error: 'Erro ao criar etiqueta' });
  }
});

// PUT /api/etiquetas/:id - Atualizar etiqueta (apenas diretores)
router.put('/:id', requireAuth, async (req, res) => {
  // Verificar se usuário é diretor
  if (req.usuarioCargo && req.usuarioCargo.toLowerCase() !== 'diretor') {
    return res.status(403).json({ error: 'Apenas diretores podem editar etiquetas' });
  }
  
  const { id } = req.params;
  const { nome, cor, icone, ativo } = req.body;
  
  try {
    const result = await pool.query(`
      UPDATE etiquetas
      SET 
        nome = COALESCE($1, nome),
        cor = COALESCE($2, cor),
        icone = COALESCE($3, icone),
        ativo = COALESCE($4, ativo),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $5
      RETURNING *
    `, [nome, cor, icone, ativo, id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Etiqueta não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao atualizar etiqueta:', error);
    res.status(500).json({ error: 'Erro ao atualizar etiqueta' });
  }
});

// DELETE /api/etiquetas/:id - Excluir etiqueta (apenas diretores)
router.delete('/:id', requireAuth, async (req, res) => {
  // Verificar se usuário é diretor
  if (req.usuarioCargo && req.usuarioCargo.toLowerCase() !== 'diretor') {
    return res.status(403).json({ error: 'Apenas diretores podem excluir etiquetas' });
  }
  
  const { id } = req.params;
  
  try {
    // Soft delete - apenas marca como inativo
    const result = await pool.query(`
      UPDATE etiquetas
      SET ativo = false, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *
    `, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Etiqueta não encontrada' });
    }
    
    res.json({ message: 'Etiqueta excluída com sucesso' });
  } catch (error) {
    console.error('Erro ao excluir etiqueta:', error);
    res.status(500).json({ error: 'Erro ao excluir etiqueta' });
  }
});

// GET /api/etiquetas/estatisticas - Estatísticas de etiquetas por conversa
router.get('/estatisticas', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        e.id,
        e.nome,
        e.cor,
        e.icone,
        COUNT(ce.id) as total_conversas,
        COUNT(CASE WHEN c.status = 'ativa' THEN 1 END) as conversas_ativas,
        COUNT(CASE WHEN c.status = 'resolvida' THEN 1 END) as conversas_resolvidas
      FROM etiquetas e
      LEFT JOIN conversa_etiquetas ce ON e.id = ce.etiqueta_id
      LEFT JOIN conversas c ON ce.conversa_id = c.id
      WHERE e.ativo = true
      GROUP BY e.id, e.nome, e.cor, e.icone
      ORDER BY total_conversas DESC, e.nome ASC
    `);
    
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar estatísticas de etiquetas:', error);
    res.status(500).json({ error: 'Erro ao buscar estatísticas' });
  }
});

module.exports = router;
