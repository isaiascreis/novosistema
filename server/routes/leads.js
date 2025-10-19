const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const db = require('../db');

// POST - Criar novo lead (sem autenticação - público)
router.post('/', [
  body('nome').notEmpty().trim().withMessage('Nome é obrigatório'),
  body('email').isEmail().normalizeEmail().withMessage('Email inválido'),
  body('telefone').notEmpty().trim().withMessage('Telefone é obrigatório'),
  body('agencia').optional().trim(),
  body('mensagem').optional().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { nome, email, telefone, agencia, mensagem } = req.body;

    const result = await db.pool.query(
      `INSERT INTO leads (nome, email, telefone, agencia, mensagem)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [nome, email, telefone, agencia || null, mensagem || null]
    );

    res.status(201).json({ 
      success: true,
      message: 'Lead registrado com sucesso!',
      lead: result.rows[0]
    });
  } catch (error) {
    console.error('Erro ao criar lead:', error);
    res.status(500).json({ error: 'Erro ao processar sua solicitação. Tente novamente.' });
  }
});

module.exports = router;
