const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM canais_venda WHERE ativo = true ORDER BY nome');
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { nome, tipo } = req.body;
    const result = await db.query(
      'INSERT INTO canais_venda (nome, tipo) VALUES ($1, $2) RETURNING *',
      [nome, tipo || 'digital']
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { nome, tipo } = req.body;
    const result = await db.query(
      'UPDATE canais_venda SET nome = $1, tipo = $2 WHERE id = $3 RETURNING *',
      [nome, tipo, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Canal não encontrado' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await db.query('UPDATE canais_venda SET ativo = false WHERE id = $1', [id]);
    res.json({ message: 'Canal desativado com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
