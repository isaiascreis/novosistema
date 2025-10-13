const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const argon2 = require('argon2');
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
  body('cargo').notEmpty().isIn(['Vendedor', 'Supervisor', 'Diretor']).withMessage('Cargo principal inválido'),
], async (req, res) => {
  const client = await db.pool.connect();
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    await client.query('BEGIN');

    const { nome, cargo, cargos, email, telefone, cpf, supervisor_id, senha } = req.body;
    
    let senhaHash = null;
    if (senha) {
      senhaHash = await argon2.hash(senha);
    }
    
    const result = await client.query(
      `INSERT INTO usuarios (nome, cargo, email, telefone, cpf, comissao_percentual, supervisor_id, senha_hash) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) 
       RETURNING *`,
      [nome, cargo.toLowerCase(), email || null, telefone || null, cpf || null, 0, supervisor_id || null, senhaHash]
    );
    
    const usuario = result.rows[0];
    
    for (let cargoItem of cargos) {
      await client.query(
        `INSERT INTO usuario_cargos (usuario_id, cargo, comissao_percentual) 
         VALUES ($1, $2, $3)
         ON CONFLICT (usuario_id, cargo) DO NOTHING`,
        [usuario.id, cargoItem.cargo.toLowerCase(), cargoItem.comissao_percentual || 0]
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
  body('cargo').optional().isIn(['Vendedor', 'Supervisor', 'Diretor']).withMessage('Cargo inválido'),
], async (req, res) => {
  const client = await db.pool.connect();
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    await client.query('BEGIN');

    const { id } = req.params;
    const { nome, cargo, cargos, email, telefone, cpf, ativo, supervisor_id } = req.body;
    
    let updateData = { nome, cargo, email, telefone, cpf, ativo, supervisor_id };
    
    const result = await client.query(
      `UPDATE usuarios 
       SET nome = COALESCE($1, nome),
           cargo = COALESCE($2, cargo),
           email = COALESCE($3, email),
           telefone = COALESCE($4, telefone),
           cpf = COALESCE($5, cpf),
           ativo = COALESCE($6, ativo),
           supervisor_id = COALESCE($7, supervisor_id),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $8
       RETURNING *`,
      [updateData.nome, updateData.cargo ? updateData.cargo.toLowerCase() : null, updateData.email, updateData.telefone, updateData.cpf, updateData.ativo, supervisor_id, id]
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
          [id, cargoItem.cargo.toLowerCase(), cargoItem.comissao_percentual || 0]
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
