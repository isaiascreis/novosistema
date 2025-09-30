const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM fornecedores ORDER BY id DESC');
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { nome, tipo, contato, comissao_padrao } = req.body;
    const result = await db.query(
      'INSERT INTO fornecedores (nome, tipo, contato, comissao_padrao) VALUES ($1, $2, $3, $4) RETURNING *',
      [nome, tipo, contato, comissao_padrao]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
