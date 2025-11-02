const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const fornecedoresResult = await db.query('SELECT * FROM fornecedores ORDER BY id DESC');
    
    const fornecedoresComServicos = await Promise.all(
      fornecedoresResult.rows.map(async (fornecedor) => {
        const servicosResult = await db.query(
          'SELECT tipo_servico, comissao_especifica FROM fornecedor_servicos WHERE fornecedor_id = $1',
          [fornecedor.id]
        );
        return {
          ...fornecedor,
          servicos: servicosResult.rows
        };
      })
    );
    
    res.json(fornecedoresComServicos);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const fornecedorResult = await db.query('SELECT * FROM fornecedores WHERE id = $1', [id]);
    
    if (fornecedorResult.rows.length === 0) {
      return res.status(404).json({ error: 'Fornecedor não encontrado' });
    }
    
    const fornecedor = fornecedorResult.rows[0];
    const servicosResult = await db.query(
      'SELECT tipo_servico, comissao_especifica FROM fornecedor_servicos WHERE fornecedor_id = $1',
      [id]
    );
    
    res.json({
      ...fornecedor,
      servicos: servicosResult.rows
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { nome, contato, comissao_padrao, tipos_servico, comissoes_especificas, exige_contrato } = req.body;
    
    if (!tipos_servico || tipos_servico.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Selecione ao menos um tipo de serviço' });
    }
    
    const fornecedorResult = await client.query(
      'INSERT INTO fornecedores (nome, contato, comissao_padrao, exige_contrato) VALUES ($1, $2, $3, $4) RETURNING *',
      [nome, contato, comissao_padrao || 0, exige_contrato !== false]
    );
    
    const fornecedor = fornecedorResult.rows[0];
    
    for (const tipoServico of tipos_servico) {
      const comissaoEspecifica = comissoes_especificas?.find(c => c.tipo_servico === tipoServico);
      await client.query(
        'INSERT INTO fornecedor_servicos (fornecedor_id, tipo_servico, comissao_especifica) VALUES ($1, $2, $3)',
        [fornecedor.id, tipoServico, comissaoEspecifica?.comissao || null]
      );
    }
    
    await client.query('COMMIT');
    
    const servicosResult = await db.query(
      'SELECT * FROM fornecedor_servicos WHERE fornecedor_id = $1',
      [fornecedor.id]
    );
    
    res.status(201).json({
      ...fornecedor,
      servicos: servicosResult.rows
    });
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.put('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    const { nome, contato, comissao_padrao, tipos_servico, comissoes_especificas, exige_contrato } = req.body;
    
    if (!tipos_servico || tipos_servico.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Selecione ao menos um tipo de serviço' });
    }
    
    const fornecedorResult = await client.query(
      'UPDATE fornecedores SET nome = $1, contato = $2, comissao_padrao = $3, exige_contrato = $4 WHERE id = $5 RETURNING *',
      [nome, contato, comissao_padrao || 0, exige_contrato !== false, id]
    );
    
    if (fornecedorResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Fornecedor não encontrado' });
    }
    
    await client.query('DELETE FROM fornecedor_servicos WHERE fornecedor_id = $1', [id]);
    
    for (const tipoServico of tipos_servico) {
      const comissaoEspecifica = comissoes_especificas?.find(c => c.tipo_servico === tipoServico);
      await client.query(
        'INSERT INTO fornecedor_servicos (fornecedor_id, tipo_servico, comissao_especifica) VALUES ($1, $2, $3)',
        [id, tipoServico, comissaoEspecifica?.comissao || null]
      );
    }
    
    await client.query('COMMIT');
    
    const fornecedor = fornecedorResult.rows[0];
    const servicosResult = await db.query(
      'SELECT * FROM fornecedor_servicos WHERE fornecedor_id = $1',
      [id]
    );
    
    res.json({
      ...fornecedor,
      servicos: servicosResult.rows
    });
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.delete('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    
    await client.query('DELETE FROM fornecedor_servicos WHERE fornecedor_id = $1', [id]);
    
    const result = await client.query('DELETE FROM fornecedores WHERE id = $1 RETURNING *', [id]);
    
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Fornecedor não encontrado' });
    }
    
    await client.query('COMMIT');
    res.json({ message: 'Fornecedor excluído com sucesso' });
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

module.exports = router;
