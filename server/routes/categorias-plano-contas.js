const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const result = await db.pool.query(`
      SELECT 
        c.*,
        cp.descricao as categoria_pai_descricao,
        (SELECT COUNT(*) FROM categorias_plano_contas WHERE categoria_pai_id = c.id) as total_subcategorias
      FROM categorias_plano_contas c
      LEFT JOIN categorias_plano_contas cp ON c.categoria_pai_id = cp.id
      WHERE c.ativo = true
      ORDER BY c.codigo
    `);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.pool.query(
      `SELECT 
        c.*,
        cp.descricao as categoria_pai_descricao
      FROM categorias_plano_contas c
      LEFT JOIN categorias_plano_contas cp ON c.categoria_pai_id = cp.id
      WHERE c.id = $1`,
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Categoria não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

async function gerarProximoCodigo(categoria_pai_id, tipo) {
  if (!categoria_pai_id) {
    const result = await db.pool.query(
      `SELECT codigo FROM categorias_plano_contas 
       WHERE categoria_pai_id IS NULL
       AND codigo NOT LIKE '%.%'
       ORDER BY CAST(codigo AS INTEGER) DESC LIMIT 1`,
      []
    );
    
    if (result.rows.length === 0) {
      return '01';
    }
    
    const ultimoCodigo = result.rows[0].codigo;
    const numero = parseInt(ultimoCodigo) + 1;
    return numero.toString().padStart(2, '0');
  } else {
    const paiResult = await db.pool.query(
      'SELECT codigo FROM categorias_plano_contas WHERE id = $1',
      [categoria_pai_id]
    );
    
    if (paiResult.rows.length === 0) {
      throw new Error('Categoria pai não encontrada');
    }
    
    const codigoPai = paiResult.rows[0].codigo;
    
    const result = await db.pool.query(
      `SELECT codigo FROM categorias_plano_contas 
       WHERE categoria_pai_id = $1
       ORDER BY codigo DESC LIMIT 1`,
      [categoria_pai_id]
    );
    
    if (result.rows.length === 0) {
      return `${codigoPai}.01`;
    }
    
    const ultimoCodigo = result.rows[0].codigo;
    const partes = ultimoCodigo.split('.');
    const ultimoNumero = parseInt(partes[partes.length - 1]) + 1;
    partes[partes.length - 1] = ultimoNumero.toString().padStart(2, '0');
    return partes.join('.');
  }
}

router.post('/', [
  body('descricao').notEmpty().withMessage('Descrição é obrigatória'),
  body('tipo').isIn(['receita', 'despesa']).withMessage('Tipo deve ser receita ou despesa')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const maxRetries = 5;
  let tentativa = 0;
  
  while (tentativa < maxRetries) {
    try {
      const { descricao, tipo, categoria_pai_id, repasse } = req.body;
      
      const codigo = await gerarProximoCodigo(categoria_pai_id || null, tipo);
      
      let nivel = 1;
      if (categoria_pai_id) {
        const paiResult = await db.pool.query(
          'SELECT nivel FROM categorias_plano_contas WHERE id = $1',
          [categoria_pai_id]
        );
        if (paiResult.rows.length > 0) {
          nivel = paiResult.rows[0].nivel + 1;
        }
      }

      const result = await db.pool.query(
        `INSERT INTO categorias_plano_contas 
          (codigo, descricao, tipo, categoria_pai_id, nivel, repasse) 
        VALUES ($1, $2, $3, $4, $5, $6) 
        RETURNING *`,
        [codigo, descricao, tipo, categoria_pai_id || null, nivel, repasse || false]
      );

      return res.status(201).json(result.rows[0]);
    } catch (error) {
      if (error.code === '23505') {
        tentativa++;
        if (tentativa >= maxRetries) {
          return res.status(400).json({ error: 'Erro ao gerar código único. Tente novamente.' });
        }
        await new Promise(resolve => setTimeout(resolve, 50 * tentativa));
        continue;
      }
      return res.status(500).json({ error: error.message });
    }
  }
});

router.put('/:id', [
  body('descricao').notEmpty().withMessage('Descrição é obrigatória'),
  body('tipo').isIn(['receita', 'despesa']).withMessage('Tipo deve ser receita ou despesa')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    const { descricao, tipo, categoria_pai_id, repasse } = req.body;
    
    const categoriaAtual = await client.query(
      'SELECT codigo FROM categorias_plano_contas WHERE id = $1',
      [id]
    );
    
    if (categoriaAtual.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Categoria não encontrada' });
    }
    
    const codigo = categoriaAtual.rows[0].codigo;
    
    if (categoria_pai_id) {
      const idNum = parseInt(id);
      const categoriaPaiIdNum = parseInt(categoria_pai_id);
      
      if (idNum === categoriaPaiIdNum) {
        await client.query('ROLLBACK');
        return res.status(400).json({ 
          error: 'Uma categoria não pode ser pai de si mesma' 
        });
      }
      
      async function isDescendente(categoriaId, possivelDescendenteId) {
        if (parseInt(categoriaId) === parseInt(possivelDescendenteId)) {
          return true;
        }
        const filhos = await client.query(
          'SELECT id FROM categorias_plano_contas WHERE categoria_pai_id = $1',
          [categoriaId]
        );
        for (const filho of filhos.rows) {
          if (await isDescendente(filho.id, possivelDescendenteId)) {
            return true;
          }
        }
        return false;
      }
      
      if (await isDescendente(id, categoria_pai_id)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ 
          error: 'Não é possível mover uma categoria para dentro de uma de suas subcategorias' 
        });
      }
    }
    
    let nivel = 1;
    if (categoria_pai_id) {
      const paiResult = await client.query(
        'SELECT nivel FROM categorias_plano_contas WHERE id = $1',
        [categoria_pai_id]
      );
      if (paiResult.rows.length > 0) {
        nivel = paiResult.rows[0].nivel + 1;
      }
    }

    const result = await client.query(
      `UPDATE categorias_plano_contas 
      SET codigo = $1, descricao = $2, tipo = $3, categoria_pai_id = $4, nivel = $5, repasse = $6, updated_at = CURRENT_TIMESTAMP
      WHERE id = $7 
      RETURNING *`,
      [codigo, descricao, tipo, categoria_pai_id || null, nivel, repasse || false, id]
    );

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Categoria não encontrada' });
    }

    async function atualizarNiveisFilhos(categoriaId, nivelPai) {
      const filhos = await client.query(
        'SELECT id FROM categorias_plano_contas WHERE categoria_pai_id = $1',
        [categoriaId]
      );
      
      for (const filho of filhos.rows) {
        const novoNivel = nivelPai + 1;
        await client.query(
          'UPDATE categorias_plano_contas SET nivel = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
          [novoNivel, filho.id]
        );
        await atualizarNiveisFilhos(filho.id, novoNivel);
      }
    }

    await atualizarNiveisFilhos(id, nivel);

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') {
      return res.status(400).json({ error: 'Código já existe' });
    }
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const subcategorias = await db.pool.query(
      'SELECT COUNT(*) as total FROM categorias_plano_contas WHERE categoria_pai_id = $1',
      [id]
    );
    
    if (parseInt(subcategorias.rows[0].total) > 0) {
      return res.status(400).json({ 
        error: 'Não é possível excluir uma categoria que possui subcategorias' 
      });
    }

    const result = await db.pool.query(
      'UPDATE categorias_plano_contas SET ativo = false WHERE id = $1 RETURNING *',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Categoria não encontrada' });
    }

    res.json({ message: 'Categoria desativada com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/tipo/:tipo', async (req, res) => {
  try {
    const { tipo } = req.params;
    const result = await db.pool.query(
      `SELECT * FROM categorias_plano_contas 
       WHERE tipo = $1 AND ativo = true 
       ORDER BY codigo`,
      [tipo]
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
