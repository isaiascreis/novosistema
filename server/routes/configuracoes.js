const express = require('express');
const router = express.Router();
const db = require('../db');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { requireAuth } = require('../middleware/auth');

// Configurar multer para upload de imagens
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../../client/public/uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${file.originalname}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif|svg/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (extname && mimetype) {
      cb(null, true);
    } else {
      cb(new Error('Apenas imagens são permitidas'));
    }
  }
});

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

// Salvar configurações WhatsApp
router.post('/config-whatsapp', requireAuth, async (req, res) => {
  try {
    const { atribuicao_automatica } = req.body;
    
    await db.query(
      `INSERT INTO config_sistema (chave, valor, descricao, updated_at) 
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (chave) 
       DO UPDATE SET valor = $2, updated_at = NOW()`,
      [
        'whatsapp_atribuicao_automatica', 
        atribuicao_automatica ? 'true' : 'false',
        'Atribuir automaticamente conversas ao atendente que envia a primeira mensagem'
      ]
    );
    
    res.json({ success: true });
  } catch (error) {
    console.error('Erro ao salvar configuração WhatsApp:', error);
    res.status(500).json({ error: error.message });
  }
});

// Buscar configurações WhatsApp
router.get('/config-whatsapp', requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      "SELECT valor FROM config_sistema WHERE chave = 'whatsapp_atribuicao_automatica'"
    );
    
    const atribuicaoAutomatica = result.rows.length > 0 && result.rows[0].valor === 'true';
    
    res.json({ 
      atribuicao_automatica: atribuicaoAutomatica
    });
  } catch (error) {
    console.error('Erro ao buscar configuração WhatsApp:', error);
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

// POST: Upload de imagens para personalização
router.post('/upload-image', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhuma imagem enviada' });
    }

    const imageUrl = `/uploads/${req.file.filename}`;
    const { tipo } = req.body;

    // Salvar a URL da imagem no config_sistema
    await db.query(
      `INSERT INTO config_sistema (chave, valor, descricao, updated_at) 
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (chave) 
       DO UPDATE SET valor = $2, updated_at = NOW()`,
      [tipo === 'logomarca' ? 'company-logo' : 'login-background', imageUrl, `URL da imagem de ${tipo}`]
    );

    res.json({ success: true, url: imageUrl });
  } catch (error) {
    console.error('Erro ao fazer upload:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST: Salvar configurações da empresa
router.post('/empresa', async (req, res) => {
  try {
    const { razaoSocial, cnpj, telefone, telefoneSuporte, email, website, endereco, logomarca, politicaPrivacidade, nomeDpo, emailDpo } = req.body;
    
    const existing = await db.query('SELECT id FROM configuracoes_empresa LIMIT 1');
    
    let result;
    if (existing.rows.length === 0) {
      result = await db.query(
        `INSERT INTO configuracoes_empresa 
          (razao_social, cnpj, telefone, telefone_suporte, email, endereco, logomarca_url, website, politica_privacidade, nome_dpo, email_dpo) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [razaoSocial, cnpj, telefone, telefoneSuporte, email, endereco, logomarca, website, politicaPrivacidade, nomeDpo, emailDpo]
      );
    } else {
      result = await db.query(
        `UPDATE configuracoes_empresa 
         SET razao_social = $1, cnpj = $2, telefone = $3, telefone_suporte = $4, 
             email = $5, endereco = $6, logomarca_url = $7, website = $8,
             politica_privacidade = $9, nome_dpo = $10, email_dpo = $11,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $12 RETURNING *`,
        [razaoSocial, cnpj, telefone, telefoneSuporte, email, endereco, logomarca, website, politicaPrivacidade, nomeDpo, emailDpo, existing.rows[0].id]
      );
    }
    
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    console.error('Erro ao salvar configurações:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET: Buscar configuração específica do sistema
router.get('/:chave', async (req, res) => {
  try {
    const { chave } = req.params;
    
    const result = await db.query(
      'SELECT * FROM config_sistema WHERE chave = $1',
      [chave]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Configuração não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao buscar configuração:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
