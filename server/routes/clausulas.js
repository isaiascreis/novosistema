const express = require('express');
const { body, validationResult, query } = require('express-validator');
const pool = require('../db');

const router = express.Router();

router.get('/', [
  query('tipo').optional().isIn(['contrato', 'voucher'])
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    let query = 'SELECT * FROM clausulas WHERE 1=1';
    const params = [];

    if (req.query.tipo) {
      params.push(req.query.tipo);
      query += ` AND tipo_documento = $${params.length}`;
    }

    query += ' ORDER BY topico, created_at DESC';

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao listar cláusulas:', error);
    res.status(500).json({ error: 'Erro ao listar cláusulas' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM clausulas WHERE id = $1', [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Cláusula não encontrada' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao buscar cláusula:', error);
    res.status(500).json({ error: 'Erro ao buscar cláusula' });
  }
});

router.post('/', [
  body('tipo_documento').notEmpty().isIn(['contrato', 'voucher']).withMessage('Tipo de documento deve ser "contrato" ou "voucher"'),
  body('topico').notEmpty().isLength({ min: 3 }).withMessage('Tópico deve ter no mínimo 3 caracteres'),
  body('texto').notEmpty().isLength({ min: 10 }).withMessage('Texto deve ter no mínimo 10 caracteres'),
  body('ativo').optional().isBoolean()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { tipo_documento, topico, texto, ativo = true } = req.body;

    const result = await pool.query(
      `INSERT INTO clausulas (tipo_documento, topico, texto, ativo, created_at, updated_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING *`,
      [tipo_documento, topico, texto, ativo]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao criar cláusula:', error);
    res.status(500).json({ error: 'Erro ao criar cláusula' });
  }
});

router.put('/:id', [
  body('tipo_documento').optional().isIn(['contrato', 'voucher']),
  body('topico').optional().isLength({ min: 3 }),
  body('texto').optional().isLength({ min: 10 }),
  body('ativo').optional().isBoolean()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { tipo_documento, topico, texto, ativo } = req.body;

    const checkResult = await pool.query('SELECT * FROM clausulas WHERE id = $1', [id]);
    if (checkResult.rows.length === 0) {
      return res.status(404).json({ error: 'Cláusula não encontrada' });
    }

    const updates = [];
    const params = [];
    let paramCount = 1;

    if (tipo_documento !== undefined) {
      updates.push(`tipo_documento = $${paramCount}`);
      params.push(tipo_documento);
      paramCount++;
    }
    if (topico !== undefined) {
      updates.push(`topico = $${paramCount}`);
      params.push(topico);
      paramCount++;
    }
    if (texto !== undefined) {
      updates.push(`texto = $${paramCount}`);
      params.push(texto);
      paramCount++;
    }
    if (ativo !== undefined) {
      updates.push(`ativo = $${paramCount}`);
      params.push(ativo);
      paramCount++;
    }

    updates.push(`updated_at = CURRENT_TIMESTAMP`);
    params.push(id);

    const result = await pool.query(
      `UPDATE clausulas SET ${updates.join(', ')} WHERE id = $${paramCount} RETURNING *`,
      params
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao atualizar cláusula:', error);
    res.status(500).json({ error: 'Erro ao atualizar cláusula' });
  }
});

router.patch('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { ativo } = req.body;

    const result = await pool.query(
      'UPDATE clausulas SET ativo = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
      [ativo, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Cláusula não encontrada' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao atualizar status da cláusula:', error);
    res.status(500).json({ error: 'Erro ao atualizar status da cláusula' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query('DELETE FROM clausulas WHERE id = $1 RETURNING *', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Cláusula não encontrada' });
    }

    res.json({ message: 'Cláusula excluída com sucesso', clausula: result.rows[0] });
  } catch (error) {
    console.error('Erro ao excluir cláusula:', error);
    res.status(500).json({ error: 'Erro ao excluir cláusula' });
  }
});

module.exports = router;
