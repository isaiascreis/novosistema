const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT * FROM usuarios WHERE ativo = true ORDER BY nome'
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query(
      'SELECT * FROM usuarios WHERE id = $1',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', [
  body('nome').notEmpty().withMessage('Nome é obrigatório'),
  body('cargo').isIn(['vendedor', 'supervisor', 'gerente', 'diretor', 'analista', 'assistente', 'outro']).withMessage('Cargo inválido'),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { nome, cargo, email, telefone, cpf, comissao_percentual } = req.body;
    
    const result = await db.query(
      `INSERT INTO usuarios (nome, cargo, email, telefone, cpf, comissao_percentual) 
       VALUES ($1, $2, $3, $4, $5, $6) 
       RETURNING *`,
      [nome, cargo, email || null, telefone || null, cpf || null, comissao_percentual || 0]
    );
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', [
  body('nome').optional().notEmpty().withMessage('Nome não pode ser vazio'),
  body('cargo').optional().isIn(['vendedor', 'supervisor', 'gerente', 'diretor', 'analista', 'assistente', 'outro']).withMessage('Cargo inválido'),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { nome, cargo, email, telefone, cpf, comissao_percentual, ativo } = req.body;
    
    const result = await db.query(
      `UPDATE usuarios 
       SET nome = COALESCE($1, nome),
           cargo = COALESCE($2, cargo),
           email = COALESCE($3, email),
           telefone = COALESCE($4, telefone),
           cpf = COALESCE($5, cpf),
           comissao_percentual = COALESCE($6, comissao_percentual),
           ativo = COALESCE($7, ativo),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $8
       RETURNING *`,
      [nome, cargo, email, telefone, cpf, comissao_percentual, ativo, id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.query(
      'UPDATE usuarios SET ativo = false WHERE id = $1 RETURNING *',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }
    
    res.json({ message: 'Usuário desativado com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
