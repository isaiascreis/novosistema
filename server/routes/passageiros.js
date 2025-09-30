const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM passageiros ORDER BY id DESC');
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { nome, cpf, rg, passaporte, data_nascimento, email, telefone, preferencias } = req.body;
    const result = await db.query(
      'INSERT INTO passageiros (nome, cpf, rg, passaporte, data_nascimento, email, telefone, preferencias) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *',
      [nome, cpf, rg, passaporte, data_nascimento, email, telefone, preferencias]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
