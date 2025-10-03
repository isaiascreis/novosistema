const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;
const db = require('../db');

const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../../uploads/vendas');
    await fs.mkdir(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, `venda-${req.params.vendaId || 'temp'}-${uniqueSuffix}${ext}`);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif|pdf|doc|docx|xls|xlsx|txt|zip|rar/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error('Tipo de arquivo não permitido'));
    }
  }
});

router.get('/vendas/:vendaId/anexos', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT a.*, u.nome as uploaded_by_nome
      FROM venda_anexos a
      LEFT JOIN usuarios u ON a.uploaded_by = u.id
      WHERE a.venda_id = $1
      ORDER BY a.created_at DESC
    `, [req.params.vendaId]);
    
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/vendas/:vendaId/anexos', upload.single('arquivo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo enviado' });
    }

    const { visibilidade, observacoes } = req.body;

    if (!visibilidade || !['interno', 'cliente'].includes(visibilidade)) {
      await fs.unlink(req.file.path);
      return res.status(400).json({ error: 'Visibilidade inválida. Use "interno" ou "cliente"' });
    }

    const result = await db.query(`
      INSERT INTO venda_anexos (
        venda_id, nome_arquivo, nome_original, caminho_arquivo, 
        tamanho_bytes, tipo_mime, visibilidade, observacoes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `, [
      req.params.vendaId,
      req.file.filename,
      req.file.originalname,
      req.file.path,
      req.file.size,
      req.file.mimetype,
      visibilidade,
      observacoes || null
    ]);

    res.json(result.rows[0]);
  } catch (error) {
    if (req.file) {
      await fs.unlink(req.file.path).catch(() => {});
    }
    res.status(500).json({ error: error.message });
  }
});

router.get('/vendas/:vendaId/anexos/:anexoId/download', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT * FROM venda_anexos WHERE id = $1 AND venda_id = $2',
      [req.params.anexoId, req.params.vendaId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Anexo não encontrado' });
    }

    const anexo = result.rows[0];
    res.download(anexo.caminho_arquivo, anexo.nome_original);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/vendas/:vendaId/anexos/:anexoId', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT * FROM venda_anexos WHERE id = $1 AND venda_id = $2',
      [req.params.anexoId, req.params.vendaId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Anexo não encontrado' });
    }

    const anexo = result.rows[0];

    await fs.unlink(anexo.caminho_arquivo).catch(() => {});

    await db.query('DELETE FROM venda_anexos WHERE id = $1', [req.params.anexoId]);

    res.json({ message: 'Anexo excluído com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
