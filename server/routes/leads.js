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

// POST - Registrar pageview (visita à página - sem autenticação - público)
router.post('/blackfriday/pageview', async (req, res) => {
  try {
    const ipAddress = req.headers['x-forwarded-for'] || req.connection.remoteAddress;
    const userAgent = req.headers['user-agent'];

    await db.pool.query(
      `INSERT INTO leads_blackfriday_pageviews (ip_address, user_agent)
       VALUES ($1, $2)`,
      [ipAddress, userAgent]
    );

    res.status(201).json({ success: true });
  } catch (error) {
    console.error('Erro ao registrar pageview Black Friday:', error);
    res.status(500).json({ error: 'Erro ao registrar pageview' });
  }
});

// POST - Registrar clique no botão flutuante (sem autenticação - público)
router.post('/blackfriday/click', async (req, res) => {
  try {
    const ipAddress = req.headers['x-forwarded-for'] || req.connection.remoteAddress;
    const userAgent = req.headers['user-agent'];

    await db.pool.query(
      `INSERT INTO leads_blackfriday_clicks (ip_address, user_agent)
       VALUES ($1, $2)`,
      [ipAddress, userAgent]
    );

    res.status(201).json({ success: true });
  } catch (error) {
    console.error('Erro ao registrar clique Black Friday:', error);
    res.status(500).json({ error: 'Erro ao registrar clique' });
  }
});

// GET - Listar todos os leads da Black Friday (apenas diretores)
router.get('/blackfriday/list', async (req, res) => {
  try {
    // Verificar se usuário está autenticado e é diretor
    if (!req.session || !req.session.usuarioId) {
      return res.status(401).json({ error: 'Não autenticado' });
    }

    const userResult = await db.pool.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [req.session.usuarioId]
    );

    if (!userResult.rows[0] || userResult.rows[0].cargo.toLowerCase() !== 'diretor') {
      return res.status(403).json({ error: 'Acesso negado. Apenas diretores.' });
    }

    // Buscar todos os leads
    const leadsResult = await db.pool.query(
      `SELECT id, nome, email, whatsapp, ip_address, user_agent, data_cadastro as created_at
       FROM leads_blackfriday
       ORDER BY data_cadastro DESC`
    );

    // Buscar total de cliques
    const clicksResult = await db.pool.query(
      'SELECT COUNT(*) as total FROM leads_blackfriday_clicks'
    );

    // Buscar total de pageviews (visitantes)
    const pageviewsResult = await db.pool.query(
      'SELECT COUNT(*) as total FROM leads_blackfriday_pageviews'
    );

    res.json({
      success: true,
      leads: leadsResult.rows,
      totalLeads: leadsResult.rows.length,
      totalClicks: parseInt(clicksResult.rows[0].total),
      totalPageviews: parseInt(pageviewsResult.rows[0].total)
    });
  } catch (error) {
    console.error('Erro ao listar leads Black Friday:', error);
    res.status(500).json({ error: 'Erro ao buscar leads' });
  }
});

module.exports = router;
