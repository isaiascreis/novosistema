const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/politica-privacidade', async (req, res) => {
  try {
    const result = await db.query('SELECT politica_privacidade, razao_social, cnpj, email, endereco, nome_dpo, email_dpo FROM configuracoes_empresa ORDER BY id DESC LIMIT 1');
    
    if (result.rows.length === 0 || !result.rows[0].politica_privacidade) {
      return res.json({
        politica_privacidade: '',
        razao_social: '',
        cnpj: '',
        email: '',
        endereco: '',
        nome_dpo: '',
        email_dpo: ''
      });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
