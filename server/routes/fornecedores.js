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

router.post('/', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { nome, contato, comissao_padrao, tipos_servico, comissoes_especificas } = req.body;
    
    if (!tipos_servico || tipos_servico.length === 0) {
      return res.status(400).json({ error: 'Selecione ao menos um tipo de serviço' });
    }
    
    const fornecedorResult = await client.query(
      'INSERT INTO fornecedores (nome, contato, comissao_padrao) VALUES ($1, $2, $3) RETURNING *',
      [nome, contato, comissao_padrao || 0]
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

module.exports = router;
