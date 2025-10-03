const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const usuarios = await db.query(
      'SELECT * FROM usuarios WHERE ativo = true ORDER BY nome'
    );
    
    for (let usuario of usuarios.rows) {
      try {
        const cargos = await db.query(
          'SELECT cargo, comissao_percentual FROM usuario_cargos WHERE usuario_id = $1 ORDER BY cargo',
          [usuario.id]
        );
        usuario.cargos = cargos.rows;
      } catch (error) {
        usuario.cargos = usuario.cargo ? [{ cargo: usuario.cargo, comissao_percentual: usuario.comissao_percentual }] : [];
      }
    }
    
    res.json(usuarios.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query(
      'SELECT * FROM usuarios WHERE id = $1',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }
    
    const usuario = result.rows[0];
    try {
      const cargos = await db.query(
        'SELECT cargo, comissao_percentual FROM usuario_cargos WHERE usuario_id = $1 ORDER BY cargo',
        [id]
      );
      usuario.cargos = cargos.rows;
    } catch (error) {
      usuario.cargos = usuario.cargo ? [{ cargo: usuario.cargo, comissao_percentual: usuario.comissao_percentual }] : [];
    }
    
    res.json(usuario);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', [
  body('nome').notEmpty().withMessage('Nome é obrigatório'),
  body('cargo').optional().isIn(['vendedor', 'supervisor', 'diretor']).withMessage('Cargo principal inválido'),
  body('cargos').isArray({ min: 1 }).withMessage('Pelo menos um cargo deve ser selecionado'),
  body('cargos.*.cargo').isIn(['vendedor', 'supervisor', 'diretor']).withMessage('Cargo inválido'),
], async (req, res) => {
  const client = await db.pool.connect();
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    await client.query('BEGIN');

    const { nome, cargos, email, telefone, cpf } = req.body;
    
    const cargoPrincipal = cargos[0].cargo;
    const comissaoPrincipal = cargos[0].comissao_percentual || 0;
    
    const result = await client.query(
      `INSERT INTO usuarios (nome, cargo, email, telefone, cpf, comissao_percentual) 
       VALUES ($1, $2, $3, $4, $5, $6) 
       RETURNING *`,
      [nome, cargoPrincipal, email || null, telefone || null, cpf || null, comissaoPrincipal]
    );
    
    const usuario = result.rows[0];
    
    for (let cargoItem of cargos) {
      await client.query(
        `INSERT INTO usuario_cargos (usuario_id, cargo, comissao_percentual) 
         VALUES ($1, $2, $3)
         ON CONFLICT (usuario_id, cargo) DO NOTHING`,
        [usuario.id, cargoItem.cargo, cargoItem.comissao_percentual || 0]
      );
    }
    
    const cargosResult = await client.query(
      'SELECT cargo, comissao_percentual FROM usuario_cargos WHERE usuario_id = $1 ORDER BY cargo',
      [usuario.id]
    );
    usuario.cargos = cargosResult.rows;
    
    await client.query('COMMIT');
    res.status(201).json(usuario);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.put('/:id', [
  body('nome').optional().notEmpty().withMessage('Nome não pode ser vazio'),
  body('cargos').optional().isArray({ min: 1 }).withMessage('Se fornecido, cargos deve ter pelo menos um item'),
  body('cargos.*.cargo').isIn(['vendedor', 'supervisor', 'diretor']).withMessage('Cargo inválido'),
], async (req, res) => {
  const client = await db.pool.connect();
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    await client.query('BEGIN');

    const { id } = req.params;
    const { nome, cargos, email, telefone, cpf, ativo } = req.body;
    
    let updateData = { nome, email, telefone, cpf, ativo };
    
    if (cargos && cargos.length > 0) {
      updateData.cargo = cargos[0].cargo;
      updateData.comissao_percentual = cargos[0].comissao_percentual || 0;
    }
    
    const result = await client.query(
      `UPDATE usuarios 
       SET nome = COALESCE($1, nome),
           cargo = COALESCE($2, cargo),
           email = COALESCE($3, email),
           telefone = COALESCE($4, telefone),
           cpf = COALESCE($5, cpf),
           comissao_percentual = COALESCE($6, comissao_percentual),
           ativo = COALESCE($7, ativo),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $8
       RETURNING *`,
      [updateData.nome, updateData.cargo, updateData.email, updateData.telefone, updateData.cpf, updateData.comissao_percentual, updateData.ativo, id]
    );
    
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }
    
    const usuario = result.rows[0];
    
    if (cargos && cargos.length > 0) {
      await client.query('DELETE FROM usuario_cargos WHERE usuario_id = $1', [id]);
      
      for (let cargoItem of cargos) {
        await client.query(
          `INSERT INTO usuario_cargos (usuario_id, cargo, comissao_percentual) 
           VALUES ($1, $2, $3)
           ON CONFLICT (usuario_id, cargo) DO UPDATE 
           SET comissao_percentual = $3`,
          [id, cargoItem.cargo, cargoItem.comissao_percentual || 0]
        );
      }
    }
    
    const cargosResult = await client.query(
      'SELECT cargo, comissao_percentual FROM usuario_cargos WHERE usuario_id = $1 ORDER BY cargo',
      [id]
    );
    usuario.cargos = cargosResult.rows;
    
    await client.query('COMMIT');
    res.json(usuario);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.query(
      'UPDATE usuarios SET ativo = false WHERE id = $1 RETURNING *',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }
    
    res.json({ message: 'Usuário desativado com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
