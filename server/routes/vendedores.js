const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM vendedores WHERE ativo = true ORDER BY nome');
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { nome, email, telefone, comissao_percentual } = req.body;
    const result = await db.query(
      'INSERT INTO vendedores (nome, email, telefone, comissao_percentual) VALUES ($1, $2, $3, $4) RETURNING *',
      [nome, email, telefone, comissao_percentual || 0]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
