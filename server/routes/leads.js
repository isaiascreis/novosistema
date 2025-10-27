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

// POST - Criar lead da Black Friday (sem autenticação - público)
router.post('/blackfriday', [
  body('nome').notEmpty().trim().withMessage('Nome é obrigatório'),
  body('email').isEmail().normalizeEmail().withMessage('Email inválido'),
  body('whatsapp').notEmpty().trim().withMessage('WhatsApp é obrigatório')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { nome, email, whatsapp } = req.body;
    const ipAddress = req.headers['x-forwarded-for'] || req.connection.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const result = await db.pool.query(
      `INSERT INTO leads_blackfriday (nome, email, whatsapp, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [nome, email, whatsapp, ipAddress, userAgent]
    );

    res.status(201).json({ 
      success: true,
      message: 'Cadastro realizado com sucesso!',
      lead: result.rows[0]
    });
  } catch (error) {
    console.error('Erro ao criar lead Black Friday:', error);
    res.status(500).json({ error: 'Erro ao processar sua solicitação. Tente novamente.' });
  }
});

module.exports = router;
