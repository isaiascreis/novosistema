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
    const { nome, cpf, rg, data_nascimento, passaporte } = req.body;
    const result = await db.query(
      'INSERT INTO passageiros (nome, cpf, rg, data_nascimento, passaporte) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [nome, cpf, rg, data_nascimento, passaporte]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
