const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const { tipo, nome, cpf, telefone } = req.query;
    
    const whereClauses = [];
    const params = [];
    let paramCount = 0;
    
    if (nome) {
      paramCount++;
      params.push(`%${nome}%`);
      whereClauses.push(`p.nome ILIKE $${paramCount}`);
    }
    
    if (cpf) {
      paramCount++;
      params.push(`%${cpf}%`);
      whereClauses.push(`REGEXP_REPLACE(p.cpf_cnpj, '[^0-9]', '', 'g') ILIKE $${paramCount}`);
    }
    
    if (telefone) {
      paramCount++;
      params.push(`%${telefone}%`);
      whereClauses.push(`REGEXP_REPLACE(p.telefone, '[^0-9]', '', 'g') ILIKE $${paramCount}`);
    }
    
    const whereClause = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    
    let query = `
      SELECT DISTINCT p.*,
        ARRAY_AGG(DISTINCT vp.papel) FILTER (WHERE vp.papel IS NOT NULL) as papeis
      FROM pessoas p
      LEFT JOIN venda_pessoas vp ON p.id = vp.pessoa_id
      ${whereClause}
      GROUP BY p.id
    `;
    
    if (tipo === 'pagantes') {
      query += ` HAVING 'pagante' = ANY(ARRAY_AGG(DISTINCT vp.papel)) OR 'pagante_passageiro' = ANY(ARRAY_AGG(DISTINCT vp.papel))`;
    } else if (tipo === 'passageiros') {
      query += ` HAVING 'passageiro' = ANY(ARRAY_AGG(DISTINCT vp.papel)) OR 'pagante_passageiro' = ANY(ARRAY_AGG(DISTINCT vp.papel))`;
    } else if (tipo === 'corporativo') {
      query += ` HAVING p.is_corporativo = true`;
    }
    
    query += ` ORDER BY p.id DESC`;
    
    const result = await db.query(query, params);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT p.*,
        ARRAY_AGG(DISTINCT vp.papel) FILTER (WHERE vp.papel IS NOT NULL) as papeis
      FROM pessoas p
      LEFT JOIN venda_pessoas vp ON p.id = vp.pessoa_id
      WHERE p.id = $1
      GROUP BY p.id
    `, [req.params.id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pessoa não encontrada' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const {
      nome,
      cpf_cnpj,
      data_nascimento,
      sexo,
      email,
      telefone,
      endereco,
      passaporte_numero,
      passaporte_validade,
      passaporte_pais,
      vistos,
      rg,
      preferencias_bagagem,
      preferencias_assento,
      preferencias_alimentacao,
      preferencias_assistencia,
      programas_fidelidade,
      is_corporativo,
      razao_social,
      cnpj_empresa,
      contrato,
      aprovadores,
      observacoes
    } = req.body;
    
    const result = await db.query(
      `INSERT INTO pessoas (
        nome, cpf_cnpj, data_nascimento, sexo, email, telefone, endereco,
        passaporte_numero, passaporte_validade, passaporte_pais, vistos, rg,
        preferencias_bagagem, preferencias_assento, preferencias_alimentacao, preferencias_assistencia,
        programas_fidelidade,
        is_corporativo, razao_social, cnpj_empresa, contrato, aprovadores,
        observacoes
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23
      ) RETURNING *`,
      [
        nome, cpf_cnpj, data_nascimento, sexo, email, telefone, endereco,
        passaporte_numero, passaporte_validade, passaporte_pais, vistos, rg,
        preferencias_bagagem, preferencias_assento, preferencias_alimentacao, preferencias_assistencia,
        JSON.stringify(programas_fidelidade || []),
        is_corporativo || false, razao_social, cnpj_empresa, contrato, aprovadores,
        observacoes
      ]
    );
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const {
      nome,
      cpf_cnpj,
      data_nascimento,
      sexo,
      email,
      telefone,
      endereco,
      passaporte_numero,
      passaporte_validade,
      passaporte_pais,
      vistos,
      rg,
      preferencias_bagagem,
      preferencias_assento,
      preferencias_alimentacao,
      preferencias_assistencia,
      programas_fidelidade,
      is_corporativo,
      razao_social,
      cnpj_empresa,
      contrato,
      aprovadores,
      observacoes
    } = req.body;
    
    const result = await db.query(
      `UPDATE pessoas SET
        nome = $1, cpf_cnpj = $2, data_nascimento = $3, sexo = $4, email = $5, telefone = $6, endereco = $7,
        passaporte_numero = $8, passaporte_validade = $9, passaporte_pais = $10, vistos = $11, rg = $12,
        preferencias_bagagem = $13, preferencias_assento = $14, preferencias_alimentacao = $15, preferencias_assistencia = $16,
        programas_fidelidade = $17,
        is_corporativo = $18, razao_social = $19, cnpj_empresa = $20, contrato = $21, aprovadores = $22,
        observacoes = $23,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $24 RETURNING *`,
      [
        nome, cpf_cnpj, data_nascimento, sexo, email, telefone, endereco,
        passaporte_numero, passaporte_validade, passaporte_pais, vistos, rg,
        preferencias_bagagem, preferencias_assento, preferencias_alimentacao, preferencias_assistencia,
        JSON.stringify(programas_fidelidade || []),
        is_corporativo || false, razao_social, cnpj_empresa, contrato, aprovadores,
        observacoes,
        req.params.id
      ]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pessoa não encontrada' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await db.query('DELETE FROM pessoas WHERE id = $1 RETURNING *', [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pessoa não encontrada' });
    }
    res.json({ message: 'Pessoa excluída com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
