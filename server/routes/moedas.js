const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM moedas ORDER BY is_base DESC, codigo');
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { codigo, nome, simbolo, taxa_conversao, is_base } = req.body;
    const result = await db.query(
      'INSERT INTO moedas (codigo, nome, simbolo, taxa_conversao, is_base) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [codigo, nome, simbolo, taxa_conversao || 1, is_base || false]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { codigo, nome, simbolo, taxa_conversao, is_base } = req.body;
    const result = await db.query(
      'UPDATE moedas SET codigo = $1, nome = $2, simbolo = $3, taxa_conversao = $4, is_base = $5 WHERE id = $6 RETURNING *',
      [codigo, nome, simbolo, taxa_conversao, is_base, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Moeda não encontrada' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await db.query('DELETE FROM moedas WHERE id = $1', [id]);
    res.json({ message: 'Moeda excluída com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/converter', async (req, res) => {
  try {
    const { valor, moeda_origem_id, moeda_destino_id } = req.body;
    
    const moedaOrigem = await db.query('SELECT taxa_conversao FROM moedas WHERE id = $1', [moeda_origem_id]);
    const moedaDestino = await db.query('SELECT taxa_conversao FROM moedas WHERE id = $1', [moeda_destino_id]);
    
    if (moedaOrigem.rows.length === 0 || moedaDestino.rows.length === 0) {
      return res.status(404).json({ error: 'Moeda não encontrada' });
    }
    
    const valorEmMoedaBase = parseFloat(valor) / moedaOrigem.rows[0].taxa_conversao;
    const valorConvertido = valorEmMoedaBase * moedaDestino.rows[0].taxa_conversao;
    
    res.json({ 
      valor_original: parseFloat(valor),
      valor_convertido: parseFloat(valorConvertido.toFixed(2)),
      taxa_origem: parseFloat(moedaOrigem.rows[0].taxa_conversao),
      taxa_destino: parseFloat(moedaDestino.rows[0].taxa_conversao)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
