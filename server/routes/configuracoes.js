const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM configuracoes_empresa ORDER BY id DESC LIMIT 1');
    if (result.rows.length === 0) {
      return res.json({
        id: null,
        razao_social: '',
        cnpj: '',
        telefone: '',
        telefone_suporte: '',
        email: '',
        endereco: '',
        logomarca_url: '',
        website: '',
        politica_privacidade: '',
        nome_dpo: '',
        email_dpo: ''
      });
    }
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/', async (req, res) => {
  try {
    const { razao_social, cnpj, telefone, telefone_suporte, email, endereco, logomarca_url, website, politica_privacidade, nome_dpo, email_dpo } = req.body;
    
    const existing = await db.query('SELECT id FROM configuracoes_empresa LIMIT 1');
    
    let result;
    if (existing.rows.length === 0) {
      result = await db.query(
        `INSERT INTO configuracoes_empresa 
          (razao_social, cnpj, telefone, telefone_suporte, email, endereco, logomarca_url, website, politica_privacidade, nome_dpo, email_dpo) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [razao_social, cnpj, telefone, telefone_suporte, email, endereco, logomarca_url, website, politica_privacidade, nome_dpo, email_dpo]
      );
    } else {
      result = await db.query(
        `UPDATE configuracoes_empresa 
         SET razao_social = $1, cnpj = $2, telefone = $3, telefone_suporte = $4, 
             email = $5, endereco = $6, logomarca_url = $7, website = $8,
             politica_privacidade = $9, nome_dpo = $10, email_dpo = $11,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $12 RETURNING *`,
        [razao_social, cnpj, telefone, telefone_suporte, email, endereco, logomarca_url, website, politica_privacidade, nome_dpo, email_dpo, existing.rows[0].id]
      );
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
