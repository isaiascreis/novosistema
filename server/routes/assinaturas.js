const express = require('express');
const router = express.Router();
const db = require('../db');
const crypto = require('crypto');
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;
const PDFDocument = require('pdfkit');

const requireAuth = (req, res, next) => {
  if (!req.session || !req.session.usuarioId) {
    return res.status(401).json({ error: 'Não autenticado' });
  }
  console.log('🔐 [ASSINATURAS AUTH] Session:', {
    usuarioId: req.session.usuarioId,
    usuarioCargo: req.session.usuarioCargo,
    cargo: req.session.cargo,
    allKeys: Object.keys(req.session)
  });
  req.usuarioId = req.session.usuarioId;
  req.usuarioCargo = req.session.usuarioCargo;
  next();
};

const requireDiretor = (req, res, next) => {
  console.log('🔐 [REQUIRE DIRETOR] Verificando permissão. Cargo:', req.usuarioCargo, 'Tipo:', typeof req.usuarioCargo);
  if (!req.usuarioCargo || req.usuarioCargo.toLowerCase() !== 'diretor') {
    console.error('❌ [REQUIRE DIRETOR] Acesso negado. Cargo fornecido:', req.usuarioCargo);
    return res.status(403).json({ error: 'Acesso restrito a diretores' });
  }
  console.log('✅ [REQUIRE DIRETOR] Acesso permitido!');
  next();
};

const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../../uploads/assinaturas');
    await fs.mkdir(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|pdf/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error('Apenas imagens (JPG, PNG) e PDF são permitidos'));
    }
  }
});

function gerarToken() {
  return crypto.randomBytes(32).toString('hex');
}

function gerarHash(data) {
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

function formatarCamposEspecificos(item) {
  if (!item.campos_especificos) return '';
  
  const campos = item.campos_especificos;
  let detalhes = '';
  
  switch(item.tipo_servico) {
    case 'aereo':
      if (campos.cia_aerea) detalhes += `\n   Cia Aérea: ${campos.cia_aerea}`;
      if (campos.localizador_pnr) detalhes += `\n   Localizador: ${campos.localizador_pnr}`;
      if (campos.voos && campos.voos.length > 0) {
        detalhes += `\n   Voos:`;
        campos.voos.forEach((voo, idx) => {
          detalhes += `\n     ${idx + 1}. ${voo.origem || ''} → ${voo.destino || ''} - Voo ${voo.numero_voo || 'N/A'}`;
          if (voo.data_partida) {
            const dataPartida = new Date(voo.data_partida);
            detalhes += ` (${dataPartida.toLocaleString('pt-BR')})`;
          }
        });
      }
      break;
    case 'hotel':
      if (campos.nome_hotel) detalhes += `\n   Hotel: ${campos.nome_hotel}`;
      if (campos.cidade_uf) detalhes += `\n   Cidade/UF: ${campos.cidade_uf}`;
      if (campos.data_checkin) {
        const checkin = new Date(campos.data_checkin);
        detalhes += `\n   Check-in: ${checkin.toLocaleDateString('pt-BR')}`;
      }
      if (campos.data_checkout) {
        const checkout = new Date(campos.data_checkout);
        detalhes += `\n   Check-out: ${checkout.toLocaleDateString('pt-BR')}`;
      }
      break;
  }
  
  return detalhes;
}

async function gerarESalvarPDFAssinado(vendaId, assinaturaData) {
  try {
    const vendaResult = await db.pool.query(`
      SELECT v.*, p.nome as cliente_nome, p.cpf_cnpj as cliente_cpf, p.email as cliente_email, p.telefone as cliente_telefone, u.nome as vendedor_nome
      FROM vendas v
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN usuarios u ON v.vendedor_id = u.id
      WHERE v.id = $1
    `, [vendaId]);
    
    if (vendaResult.rows.length === 0) {
      throw new Error('Venda não encontrada');
    }
    
    const venda = vendaResult.rows[0];
    
    const itensResult = await db.pool.query(`
      SELECT vi.*, f.nome as fornecedor_nome
      FROM venda_itens vi
      LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
      WHERE vi.venda_id = $1
      ORDER BY vi.id
    `, [vendaId]);
    
    const pdfDir = path.join(__dirname, '../../uploads/contratos_assinados');
    await fs.mkdir(pdfDir, { recursive: true });
    
    const fileName = `contrato-${venda.numero_venda}-${Date.now()}.pdf`;
    const relativePath = `uploads/contratos_assinados/${fileName}`;
    const absolutePath = path.join(__dirname, '../../', relativePath);
    
    return new Promise((resolve, reject) => {
      const chunks = [];
      const doc = new PDFDocument({ margin: 50 });
      
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', async () => {
        try {
          const pdfBuffer = Buffer.concat(chunks);
          
          const fsSync = require('fs');
          fsSync.writeFileSync(absolutePath, pdfBuffer);
          
          const pdfHash = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
          
          console.log(`✅ PDF salvo: ${relativePath}, Hash: ${pdfHash}`);
          
          resolve({ pdfPath: relativePath, pdfHash });
        } catch (error) {
          console.error('Erro ao salvar PDF:', error);
          reject(error);
        }
      });
      doc.on('error', (err) => {
        console.error('Erro ao gerar PDF:', err);
        reject(err);
      });
      
      doc.fontSize(20).fillColor('#2563eb').text('CONTRATO DE PRESTAÇÃO DE SERVIÇOS', { align: 'center' });
      doc.moveDown();
      
      doc.fontSize(12).fillColor('#000000');
      doc.text(`Número: ${venda.numero_venda}`);
      doc.text(`Data: ${new Date().toLocaleDateString('pt-BR')}`);
      doc.text(`Status: ${venda.status}`);
      doc.moveDown();
      
      doc.fontSize(14).fillColor('#2563eb').text('Dados do Cliente:', { underline: true });
      doc.fontSize(12).fillColor('#000000');
      doc.text(`Nome: ${venda.cliente_nome || 'N/A'}`);
      doc.text(`Email: ${venda.cliente_email || 'N/A'}`);
      doc.text(`Telefone: ${venda.cliente_telefone || 'N/A'}`);
      doc.moveDown();
      
      doc.fontSize(14).fillColor('#2563eb').text('Itens da Venda:', { underline: true });
      doc.moveDown(0.5);
      
      itensResult.rows.forEach((item, index) => {
        doc.fillColor('#2563eb').fontSize(12).text(`${index + 1}. ${item.tipo_servico.toUpperCase()} - ${item.descricao || 'N/A'}`);
        doc.fillColor('#000000').fontSize(10).text(`   Fornecedor: ${item.fornecedor_nome || 'N/A'}`);
        doc.text(`   Quantidade: ${item.quantidade} | Custo Unit.: R$ ${parseFloat(item.custo_unitario || 0).toFixed(2)}`);
        doc.text(`   Preço Venda Unit.: R$ ${parseFloat(item.preco_venda_unitario || 0).toFixed(2)}`);
        
        const detalhesEspecificos = formatarCamposEspecificos(item);
        if (detalhesEspecificos) {
          doc.fillColor('#666666').fontSize(9).text(detalhesEspecificos);
        }
        
        doc.moveDown(0.5);
      });
      
      doc.moveDown();
      doc.fontSize(14).fillColor('#2563eb').text('Resumo Financeiro:', { underline: true });
      doc.fontSize(12).fillColor('#000000');
      doc.text(`Total Custo: R$ ${parseFloat(venda.total_custo || 0).toFixed(2)}`);
      doc.text(`Total Venda: R$ ${parseFloat(venda.total_venda || 0).toFixed(2)}`);
      doc.text(`Markup: ${parseFloat(venda.markup_percentual || 0).toFixed(2)}%`);
      doc.text(`Desconto: R$ ${parseFloat(venda.desconto || 0).toFixed(2)}`);
      
      const valorFinal = parseFloat(venda.total_venda || 0) - parseFloat(venda.desconto || 0);
      doc.fillColor('#f97316').fontSize(14).text(`Valor Final: R$ ${valorFinal.toFixed(2)}`, { underline: true });
      
      if (venda.observacoes) {
        doc.moveDown();
        doc.fillColor('#2563eb').fontSize(12).text('Observações:');
        doc.fillColor('#000000').fontSize(10).text(venda.observacoes);
      }
      
      doc.moveDown(2);
      
      doc.fontSize(14).fillColor('#2563eb').text('ASSINATURAS DIGITAIS', { align: 'center' });
      doc.moveDown();
      
      if (assinaturaData.assinatura_cliente) {
        doc.fontSize(12).fillColor('#000000').text('Assinatura do Cliente:', { underline: true });
        try {
          const imgBuffer = Buffer.from(assinaturaData.assinatura_cliente.split(',')[1], 'base64');
          doc.image(imgBuffer, { width: 200, height: 80 });
        } catch (e) {
          doc.text('(Assinatura digital registrada)');
        }
        
        if (assinaturaData.data_assinatura_cliente) {
          doc.fontSize(10).text(`Data: ${new Date(assinaturaData.data_assinatura_cliente).toLocaleString('pt-BR')}`);
        }
        
        if (assinaturaData.metadados_cliente) {
          const meta = assinaturaData.metadados_cliente;
          if (meta.ip) doc.text(`IP: ${meta.ip}`);
          if (meta.geolocalizacao_cliente) {
            const geo = meta.geolocalizacao_cliente;
            doc.text(`Localização (informada): Lat ${geo.latitude}, Long ${geo.longitude}`);
          }
        }
        doc.moveDown(2);
      }
      
      if (assinaturaData.assinatura_diretor) {
        doc.fontSize(12).fillColor('#000000').text('Assinatura do Diretor:', { underline: true });
        try {
          const imgBuffer = Buffer.from(assinaturaData.assinatura_diretor.split(',')[1], 'base64');
          doc.image(imgBuffer, { width: 200, height: 80 });
        } catch (e) {
          doc.text('(Assinatura digital registrada)');
        }
        
        if (assinaturaData.data_assinatura_diretor) {
          doc.fontSize(10).text(`Data: ${new Date(assinaturaData.data_assinatura_diretor).toLocaleString('pt-BR')}`);
        }
        
        if (assinaturaData.metadados_diretor) {
          const meta = assinaturaData.metadados_diretor;
          if (meta.ip) doc.text(`IP: ${meta.ip}`);
        }
        doc.moveDown(2);
      }
      
      doc.addPage();
      doc.fontSize(16).fillColor('#2563eb').text('DOCUMENTOS DE IDENTIFICAÇÃO', { align: 'center' });
      doc.moveDown();
      doc.fontSize(10).fillColor('#64748b').text('Documentos enviados pelo cliente para validação da assinatura eletrônica', { align: 'center' });
      doc.moveDown(2);
      
      const fsSync = require('fs');
      
      if (assinaturaData.documento_rg_frente) {
        try {
          const rgFrentePath = path.join(__dirname, '../../uploads/assinaturas', assinaturaData.documento_rg_frente);
          if (fsSync.existsSync(rgFrentePath)) {
            doc.fontSize(12).fillColor('#2563eb').text('RG - Frente:', { underline: true });
            doc.moveDown(0.5);
            doc.image(rgFrentePath, { fit: [400, 250], align: 'center' });
            doc.moveDown(1.5);
          } else {
            console.warn(`⚠️ RG frente não encontrado: ${rgFrentePath}`);
          }
        } catch (e) {
          console.error('❌ Erro ao adicionar RG frente:', e);
        }
      }
      
      if (assinaturaData.documento_rg_verso) {
        try {
          const rgVersoPath = path.join(__dirname, '../../uploads/assinaturas', assinaturaData.documento_rg_verso);
          if (fsSync.existsSync(rgVersoPath)) {
            doc.fontSize(12).fillColor('#2563eb').text('RG - Verso:', { underline: true });
            doc.moveDown(0.5);
            doc.image(rgVersoPath, { fit: [400, 250], align: 'center' });
            doc.moveDown(1.5);
          } else {
            console.warn(`⚠️ RG verso não encontrado: ${rgVersoPath}`);
          }
        } catch (e) {
          console.error('❌ Erro ao adicionar RG verso:', e);
        }
      }
      
      if (assinaturaData.documento_cnh_frente) {
        try {
          const cnhPath = path.join(__dirname, '../../uploads/assinaturas', assinaturaData.documento_cnh_frente);
          if (fsSync.existsSync(cnhPath)) {
            doc.fontSize(12).fillColor('#2563eb').text('CNH:', { underline: true });
            doc.moveDown(0.5);
            doc.image(cnhPath, { fit: [400, 250], align: 'center' });
            doc.moveDown(1.5);
          } else {
            console.warn(`⚠️ CNH não encontrada: ${cnhPath}`);
          }
        } catch (e) {
          console.error('❌ Erro ao adicionar CNH:', e);
        }
      }
      
      if (assinaturaData.documento_selfie) {
        try {
          const selfiePath = path.join(__dirname, '../../uploads/assinaturas', assinaturaData.documento_selfie);
          if (fsSync.existsSync(selfiePath)) {
            doc.fontSize(12).fillColor('#2563eb').text('Selfie do Cliente:', { underline: true });
            doc.moveDown(0.5);
            doc.image(selfiePath, { fit: [250, 300], align: 'center' });
            doc.moveDown(1.5);
          } else {
            console.warn(`⚠️ Selfie não encontrada: ${selfiePath}`);
          }
        } catch (e) {
          console.error('❌ Erro ao adicionar selfie:', e);
        }
      }
      
      doc.addPage();
      doc.fontSize(14).fillColor('#2563eb').text('VALIDAÇÃO DIGITAL - Lei nº 14.063/2020', { align: 'center' });
      doc.moveDown();
      
      doc.fontSize(10).fillColor('#000000');
      doc.text('Este documento foi assinado digitalmente conforme a Lei nº 14.063/2020, que regulamenta');
      doc.text('o uso de assinaturas eletrônicas avançadas em documentos públicos e privados.');
      doc.moveDown();
      
      doc.fontSize(10);
      doc.text('Os seguintes elementos garantem a autenticidade e integridade deste documento:');
      doc.text('• Assinatura eletrônica avançada do cliente e do diretor');
      doc.text('• Registro de data e hora (timestamp) das assinaturas');
      doc.text('• Registro de IP do signatário (capturado server-side)');
      doc.text('• Geolocalização do cliente (quando disponível)');
      doc.text('• Documentos de identificação do cliente (RG/CNH) e selfie');
      doc.text('• Hash criptográfico SHA-256 do documento PDF completo');
      doc.moveDown();
      
      doc.fontSize(9).fillColor('#64748b');
      doc.text('O hash SHA-256 deste PDF está armazenado no banco de dados.');
      doc.text('A integridade pode ser verificada recalculando o hash do arquivo PDF e comparando.');
      
      doc.end();
    });
  } catch (error) {
    console.error('Erro ao gerar PDF assinado:', error);
    throw error;
  }
}

router.post('/contratos/:vendaId/iniciar-assinatura', requireAuth, async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const { vendaId } = req.params;
    
    await client.query('BEGIN');
    
    const vendaResult = await client.query(
      'SELECT * FROM vendas WHERE id = $1',
      [vendaId]
    );
    
    if (vendaResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Venda não encontrada' });
    }
    
    const assinaturaExistente = await client.query(
      'SELECT * FROM assinaturas_contratos WHERE venda_id = $1 AND status != $2',
      [vendaId, 'cancelado']
    );
    
    if (assinaturaExistente.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ 
        error: 'Já existe um processo de assinatura ativo para este contrato',
        assinatura: assinaturaExistente.rows[0]
      });
    }
    
    const tokenCliente = gerarToken();
    const tokenDiretor = gerarToken();
    const expiraEm = new Date();
    expiraEm.setDate(expiraEm.getDate() + 7);
    
    const result = await client.query(`
      INSERT INTO assinaturas_contratos (
        venda_id, token_cliente, token_diretor, expira_em, status
      ) VALUES ($1, $2, $3, $4, 'pendente')
      RETURNING *
    `, [vendaId, tokenCliente, tokenDiretor, expiraEm]);
    
    await client.query('COMMIT');
    
    const baseUrl = process.env.REPL_SLUG 
      ? `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`
      : 'http://localhost:5000';
    
    res.json({
      success: true,
      assinatura: result.rows[0],
      linkCliente: `${baseUrl}/assinatura-cliente.html?token=${tokenCliente}`,
      linkDiretor: `${baseUrl}/assinatura-diretor.html?token=${tokenDiretor}`
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao iniciar assinatura:', error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.get('/assinaturas/por-token/:token', async (req, res) => {
  try {
    const { token } = req.params;
    
    const result = await db.pool.query(`
      SELECT a.*, v.numero_venda, v.total_venda, p.nome as cliente_nome
      FROM assinaturas_contratos a
      INNER JOIN vendas v ON a.venda_id = v.id
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      WHERE (a.token_cliente = $1 OR a.token_diretor = $2)
      AND a.expira_em > NOW()
    `, [token, token]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Token inválido ou expirado' });
    }
    
    const assinatura = result.rows[0];
    const tipoToken = assinatura.token_cliente === token ? 'cliente' : 'diretor';
    
    res.json({
      ...assinatura,
      tipo_token: tipoToken
    });
    
  } catch (error) {
    console.error('Erro ao buscar assinatura:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/assinaturas/cliente/:token', upload.fields([
  { name: 'rg_frente', maxCount: 1 },
  { name: 'rg_verso', maxCount: 1 },
  { name: 'cnh_frente', maxCount: 1 },
  { name: 'selfie', maxCount: 1 }
]), async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const { token } = req.params;
    const { assinatura, metadados } = req.body;
    
    await client.query('BEGIN');
    
    const assinaturaResult = await client.query(`
      SELECT * FROM assinaturas_contratos 
      WHERE token_cliente = $1 AND expira_em > NOW()
    `, [token]);
    
    if (assinaturaResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Token inválido ou expirado' });
    }
    
    const assinaturaData = assinaturaResult.rows[0];
    
    if (assinaturaData.status === 'completo') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Este contrato já foi assinado' });
    }
    
    const clientMetadata = metadados ? JSON.parse(metadados) : {};
    
    const metadadosCliente = {
      ip: req.ip || req.headers['x-forwarded-for'] || req.connection.remoteAddress,
      user_agent: req.headers['user-agent'],
      timestamp: new Date().toISOString(),
      geolocalizacao_cliente: clientMetadata.geolocalizacao || null,
      navegador: clientMetadata.navegador || null
    };
    
    const updateData = {
      assinatura_cliente: assinatura,
      metadados_cliente: metadadosCliente,
      data_assinatura_cliente: new Date(),
      status: assinaturaData.assinatura_diretor ? 'completo' : 'cliente_assinado'
    };
    
    if (req.files) {
      if (req.files.rg_frente) updateData.documento_rg_frente = req.files.rg_frente[0].filename;
      if (req.files.rg_verso) updateData.documento_rg_verso = req.files.rg_verso[0].filename;
      if (req.files.cnh_frente) updateData.documento_cnh_frente = req.files.cnh_frente[0].filename;
      if (req.files.selfie) updateData.documento_selfie = req.files.selfie[0].filename;
    }
    
    const fields = Object.keys(updateData);
    const values = Object.values(updateData);
    const setClause = fields.map((field, idx) => `${field} = $${idx + 1}`).join(', ');
    
    await client.query(`
      UPDATE assinaturas_contratos 
      SET ${setClause}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $${fields.length + 1}
    `, [...values, assinaturaData.id]);
    
    await client.query('COMMIT');
    
    const io = req.app.get('io');
    if (io && updateData.status === 'cliente_assinado') {
      io.emit('contrato_cliente_assinado', {
        vendaId: assinaturaData.venda_id,
        mensagem: `Cliente assinou o contrato da venda #${assinaturaData.venda_id}`,
        timestamp: new Date()
      });
    }
    
    res.json({
      success: true,
      message: 'Assinatura do cliente registrada com sucesso',
      status: updateData.status
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao processar assinatura do cliente:', error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.post('/assinaturas/diretor/:token', requireAuth, requireDiretor, async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const { token } = req.params;
    const { assinatura } = req.body;
    
    await client.query('BEGIN');
    
    const assinaturaResult = await client.query(`
      SELECT * FROM assinaturas_contratos 
      WHERE token_diretor = $1 AND expira_em > NOW()
    `, [token]);
    
    if (assinaturaResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Token inválido ou expirado' });
    }
    
    const assinaturaData = assinaturaResult.rows[0];
    
    if (assinaturaData.status === 'completo') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Este contrato já foi assinado' });
    }
    
    const metadadosDiretor = {
      ip: req.ip || req.headers['x-forwarded-for'] || req.connection.remoteAddress,
      user_agent: req.headers['user-agent'],
      timestamp: new Date().toISOString(),
      usuario_id: req.usuarioId,
      cargo: 'diretor'
    };
    
    const novoStatus = assinaturaData.assinatura_cliente ? 'completo' : 'diretor_assinado';
    
    const hashData = {
      venda_id: assinaturaData.venda_id,
      assinatura_cliente: assinaturaData.assinatura_cliente,
      assinatura_diretor: assinatura,
      metadados_cliente: assinaturaData.metadados_cliente,
      metadados_diretor: metadadosDiretor,
      data_assinatura_cliente: assinaturaData.data_assinatura_cliente,
      data_assinatura_diretor: new Date().toISOString(),
      documentos: {
        rg_frente: assinaturaData.documento_rg_frente,
        rg_verso: assinaturaData.documento_rg_verso,
        cnh_frente: assinaturaData.documento_cnh_frente,
        selfie: assinaturaData.documento_selfie
      }
    };
    const hashDocumento = gerarHash(hashData);
    
    await client.query(`
      UPDATE assinaturas_contratos 
      SET assinatura_diretor = $1,
          metadados_diretor = $2,
          data_assinatura_diretor = $3,
          diretor_id = $4,
          status = $5,
          hash_documento = $6,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $7
    `, [
      assinatura,
      metadadosDiretor,
      new Date(),
      req.usuarioId,
      novoStatus,
      hashDocumento,
      assinaturaData.id
    ]);
    
    await client.query('COMMIT');
    
    if (novoStatus === 'completo') {
      const assinaturaCompletaResult = await db.pool.query(`
        SELECT * FROM assinaturas_contratos WHERE id = $1
      `, [assinaturaData.id]);
      
      const assinaturaCompleta = assinaturaCompletaResult.rows[0];
      
      try {
        const { pdfPath, pdfHash } = await gerarESalvarPDFAssinado(assinaturaData.venda_id, assinaturaCompleta);
        
        await db.pool.query(`
          UPDATE assinaturas_contratos 
          SET pdf_path = $1, pdf_hash = $2, updated_at = CURRENT_TIMESTAMP
          WHERE id = $3
        `, [pdfPath, pdfHash, assinaturaData.id]);
        
        console.log(`✅ PDF assinado salvo com sucesso. Path: ${pdfPath}, Hash: ${pdfHash}`);
      } catch (pdfError) {
        console.error('⚠️ Erro ao gerar PDF assinado:', pdfError);
      }
      
      const vendaResult = await db.pool.query(`
        SELECT v.id, v.vendedor_id, u.nome as vendedor_nome
        FROM vendas v
        LEFT JOIN usuarios u ON v.vendedor_id = u.id
        WHERE v.id = $1
      `, [assinaturaData.venda_id]);
      
      const io = req.app.get('io');
      if (io && vendaResult.rows.length > 0) {
        io.emit('contrato_completo', {
          vendaId: assinaturaData.venda_id,
          vendedorId: vendaResult.rows[0].vendedor_id,
          mensagem: `Contrato da venda #${assinaturaData.venda_id} foi assinado pelo diretor e está pronto para download`,
          timestamp: new Date()
        });
      }
    }
    
    res.json({
      success: true,
      message: 'Assinatura do diretor registrada com sucesso',
      status: novoStatus,
      hash: hashDocumento
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao processar assinatura do diretor:', error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.get('/contratos/:vendaId/status-assinatura', requireAuth, async (req, res) => {
  try {
    const { vendaId } = req.params;
    
    const result = await db.pool.query(`
      SELECT a.*, u.nome as diretor_nome
      FROM assinaturas_contratos a
      LEFT JOIN usuarios u ON a.diretor_id = u.id
      WHERE a.venda_id = $1
      ORDER BY a.created_at DESC
      LIMIT 1
    `, [vendaId]);
    
    if (result.rows.length === 0) {
      return res.json({ existe: false });
    }
    
    res.json({
      existe: true,
      ...result.rows[0]
    });
    
  } catch (error) {
    console.error('Erro ao buscar status da assinatura:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/contratos-pendentes', requireAuth, requireDiretor, async (req, res) => {
  console.log('🔍 [CONTRATOS PENDENTES] Endpoint chamado. Usuário:', req.usuarioId, 'Cargo:', req.usuarioCargo);
  try {
    const result = await db.pool.query(`
      SELECT a.*, 
             v.numero_venda, 
             v.total_venda,
             p.nome as cliente_nome,
             u.nome as vendedor_nome
      FROM assinaturas_contratos a
      INNER JOIN vendas v ON a.venda_id = v.id
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN usuarios u ON v.vendedor_id = u.id
      WHERE a.status = 'cliente_assinado'
      ORDER BY a.data_assinatura_cliente DESC
    `);
    
    res.json(result.rows);
    
  } catch (error) {
    console.error('Erro ao buscar contratos pendentes:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/contratos/:vendaId/download-assinado', requireAuth, async (req, res) => {
  try {
    const { vendaId } = req.params;
    const cargo = req.usuarioCargo?.toLowerCase() || '';
    
    const assinaturaResult = await db.pool.query(`
      SELECT * FROM assinaturas_contratos WHERE venda_id = $1
      ORDER BY created_at DESC LIMIT 1
    `, [vendaId]);
    
    if (assinaturaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Nenhuma assinatura encontrada para este contrato' });
    }
    
    const assinatura = assinaturaResult.rows[0];
    
    if (assinatura.status !== 'completo') {
      if (cargo !== 'diretor') {
        return res.status(403).json({ 
          error: 'Contrato ainda não está completamente assinado. Aguarde ambas as assinaturas.' 
        });
      }
    }
    
    if (!assinatura.pdf_path || !assinatura.pdf_hash) {
      console.error(`❌ PDF não foi gerado para venda ${vendaId}. Status: ${assinatura.status}`);
      return res.status(500).json({ 
        error: 'PDF assinado não foi gerado. Contate o administrador do sistema.' 
      });
    }
    
    const pdfAbsolutePath = path.join(__dirname, '../../', assinatura.pdf_path);
    const fsSync = require('fs');
    
    if (!fsSync.existsSync(pdfAbsolutePath)) {
      console.error(`❌ Arquivo PDF não encontrado: ${pdfAbsolutePath}`);
      return res.status(500).json({ 
        error: 'Arquivo PDF não encontrado no servidor. Contate o administrador do sistema.' 
      });
    }
    
    const pdfBuffer = fsSync.readFileSync(pdfAbsolutePath);
    const currentHash = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
    
    if (currentHash !== assinatura.pdf_hash) {
      console.error(`❌ FALHA DE INTEGRIDADE! Hash do PDF não confere.`);
      console.error(`   Esperado: ${assinatura.pdf_hash}`);
      console.error(`   Atual: ${currentHash}`);
      console.error(`   Arquivo: ${pdfAbsolutePath}`);
      return res.status(409).json({ 
        error: 'Falha de integridade: o documento foi alterado. Download bloqueado por segurança.' 
      });
    }
    
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=contrato-assinado-${vendaId}.pdf`);
    res.send(pdfBuffer);
    
  } catch (error) {
    console.error('Erro ao baixar PDF assinado:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
