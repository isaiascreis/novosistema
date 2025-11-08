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
    case 'aluguel-carro':
      if (campos.locadora) detalhes += `\n   Locadora: ${campos.locadora}`;
      if (campos.categoria_veiculo) detalhes += `\n   Categoria: ${campos.categoria_veiculo}`;
      if (campos.modelo_veiculo) detalhes += `\n   Modelo: ${campos.modelo_veiculo}`;
      if (campos.localizador_carro) detalhes += `\n   Localizador: ${campos.localizador_carro}`;
      if (campos.local_retirada || campos.data_retirada) {
        detalhes += `\n   Retirada: `;
        if (campos.local_retirada) detalhes += campos.local_retirada;
        if (campos.data_retirada) {
          const dataRetirada = new Date(campos.data_retirada);
          detalhes += (campos.local_retirada ? ' - ' : '') + dataRetirada.toLocaleString('pt-BR');
        }
      }
      if (campos.local_devolucao || campos.data_devolucao) {
        detalhes += `\n   Devolução: `;
        if (campos.local_devolucao) detalhes += campos.local_devolucao;
        if (campos.data_devolucao) {
          const dataDevolucao = new Date(campos.data_devolucao);
          detalhes += (campos.local_devolucao ? ' - ' : '') + dataDevolucao.toLocaleString('pt-BR');
        }
      }
      if (campos.diarias_carro) detalhes += `\n   Diárias: ${campos.diarias_carro}`;
      if (campos.protecao_carro) detalhes += `\n   Proteção: ${campos.protecao_carro}`;
      if (campos.politica_combustivel) detalhes += `\n   Combustível: ${campos.politica_combustivel}`;
      if (campos.km_carro) detalhes += `\n   Quilometragem: ${campos.km_carro}`;
      if (campos.adicionais_carro) detalhes += `\n   Adicionais: ${campos.adicionais_carro}`;
      if (campos.obs_carro) detalhes += `\n   Observações: ${campos.obs_carro}`;
      break;
      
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
      if (campos.franquia_mao || campos.franquia_porao) {
        detalhes += `\n   Franquia de Bagagem:`;
        if (campos.franquia_mao) detalhes += `\n     • Bagagem de Mão: ${campos.franquia_mao}`;
        if (campos.franquia_porao) detalhes += `\n     • Bagagem de Porão: ${campos.franquia_porao}`;
      }
      if (campos.assentos_ssr) detalhes += `\n   Assentos/SSR: ${campos.assentos_ssr}`;
      if (campos.tarifa_base) detalhes += `\n   Tarifa Base: R$ ${campos.tarifa_base}`;
      if (campos.taxas_aereo) detalhes += `\n   Taxas: R$ ${campos.taxas_aereo}`;
      if (campos.servicos_emd) detalhes += `\n   Serviços EMD: ${campos.servicos_emd}`;
      if (campos.politicas_aereo) detalhes += `\n   Políticas: ${campos.politicas_aereo}`;
      if (campos.obs_passageiro) detalhes += `\n   Observações: ${campos.obs_passageiro}`;
      if (campos.classe_tarifa) detalhes += `\n   Classe: ${campos.classe_tarifa}`;
      break;
      
    case 'hotel':
      if (campos.nome_hotel) detalhes += `\n   Hotel: ${campos.nome_hotel}`;
      if (campos.cidade_uf) detalhes += `\n   Cidade/UF: ${campos.cidade_uf}`;
      if (campos.localizador_hotel) detalhes += `\n   Localizador: ${campos.localizador_hotel}`;
      if (campos.categoria) detalhes += `\n   Categoria: ${campos.categoria}`;
      if (campos.data_checkin) {
        const checkin = new Date(campos.data_checkin);
        detalhes += `\n   Check-in: ${checkin.toLocaleDateString('pt-BR')}`;
      }
      if (campos.data_checkout) {
        const checkout = new Date(campos.data_checkout);
        detalhes += `\n   Check-out: ${checkout.toLocaleDateString('pt-BR')}`;
      }
      if (campos.noites) detalhes += `\n   Noites: ${campos.noites}`;
      if (campos.regime_hospedagem) detalhes += `\n   Regime: ${campos.regime_hospedagem}`;
      if (campos.tipo_apto) detalhes += `\n   Tipo Apartamento: ${campos.tipo_apto}`;
      if (campos.qtd_apartamentos) detalhes += `\n   Qtd Apartamentos: ${campos.qtd_apartamentos}`;
      if (campos.rooming_list) detalhes += `\n   Rooming: ${campos.rooming_list}`;
      if (campos.cama_extra) detalhes += `\n   Cama Extra: ${campos.cama_extra}`;
      if (campos.berco) detalhes += `\n   Berço: ${campos.berco}`;
      if (campos.politica_hotel) detalhes += `\n   Política: ${campos.politica_hotel}`;
      if (campos.taxas_hotel) detalhes += `\n   Taxas: ${campos.taxas_hotel}`;
      if (campos.inclusoes_hotel) detalhes += `\n   Inclusões: ${campos.inclusoes_hotel}`;
      if (campos.obs_passageiro) detalhes += `\n   Observações: ${campos.obs_passageiro}`;
      break;
      
    case 'transfer':
      if (campos.tipo_terrestre) detalhes += `\n   Tipo: ${campos.tipo_terrestre}`;
      if (campos.origem) detalhes += `\n   Origem: ${campos.origem}`;
      if (campos.destino) detalhes += `\n   Destino: ${campos.destino}`;
      if (campos.data_servico || campos.hora_servico) {
        detalhes += `\n   Data/Hora: `;
        if (campos.data_servico) {
          const dataServico = new Date(campos.data_servico);
          detalhes += dataServico.toLocaleDateString('pt-BR');
        }
        if (campos.hora_servico) {
          detalhes += (campos.data_servico ? ' ' : '') + campos.hora_servico;
        }
      }
      break;
      
    case 'ingresso':
      if (campos.tipo_ingresso) detalhes += `\n   Tipo: ${campos.tipo_ingresso}`;
      if (campos.local_experiencia) detalhes += `\n   Local: ${campos.local_experiencia}`;
      if (campos.data_ingresso) {
        const dataIngresso = new Date(campos.data_ingresso);
        detalhes += `\n   Data: ${dataIngresso.toLocaleDateString('pt-BR')}`;
      }
      break;
      
    case 'seguro':
      if (campos.tipo_seguro) detalhes += `\n   Tipo: ${campos.tipo_seguro}`;
      if (campos.cobertura) detalhes += `\n   Cobertura: ${campos.cobertura}`;
      break;
      
    case 'pacote':
      if (campos.descricao_pacote) detalhes += `\n   Descrição: ${campos.descricao_pacote}`;
      break;
      
    case 'taxa':
      if (campos.tipo_taxa) detalhes += `\n   Tipo: ${campos.tipo_taxa}`;
      break;
  }
  
  return detalhes;
}

async function gerarESalvarPDFAssinado(vendaId, assinaturaData) {
  try {
    const venda = await db.pool.query(`
      SELECT v.*, 
        p.nome as pagante_nome, 
        p.cpf_cnpj as pagante_cpf_cnpj, 
        p.email as pagante_email, 
        p.telefone as pagante_telefone,
        p.endereco as pagante_endereco,
        p.data_nascimento as pagante_data_nascimento,
        vend.nome as vendedor_nome
      FROM vendas v
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN usuarios vend ON v.vendedor_id = vend.id
      WHERE v.id = $1
    `, [vendaId]);

    if (venda.rows.length === 0) {
      throw new Error('Venda não encontrada');
    }

    const itens = await db.pool.query(`
      SELECT vi.*, f.nome as fornecedor_nome
      FROM venda_itens vi
      LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
      WHERE vi.venda_id = $1
      ORDER BY vi.id
    `, [vendaId]);

    const passageirosVenda = await db.pool.query(`
      SELECT p.*, vp.papel
      FROM pessoas p
      INNER JOIN venda_pessoas vp ON p.id = vp.pessoa_id
      WHERE vp.venda_id = $1 AND vp.papel IN ('passageiro', 'pagante_passageiro')
      ORDER BY p.nome
    `, [vendaId]);

    const passageirosIdsSet = new Set();
    passageirosVenda.rows.forEach(p => passageirosIdsSet.add(p.id));
    
    itens.rows.forEach(item => {
      const passageirosVinculados = item.passageiros_vinculados || [];
      passageirosVinculados.forEach(id => passageirosIdsSet.add(id));
    });

    const passageirosIds = Array.from(passageirosIdsSet);
    
    let passageirosCompletos = [];
    if (passageirosIds.length > 0) {
      const result = await db.pool.query(`
        SELECT * FROM pessoas 
        WHERE id = ANY($1)
        ORDER BY nome
      `, [passageirosIds]);
      passageirosCompletos = result.rows;
    }

    const passageirosComDocumento = passageirosCompletos.map(p => {
      let documento_tipo = null;
      let documento_numero = null;
      
      if (p.passaporte_numero) {
        documento_tipo = 'Passaporte';
        documento_numero = p.passaporte_numero;
      } else if (p.rg) {
        documento_tipo = 'RG';
        documento_numero = p.rg;
      } else if (p.cpf_cnpj) {
        documento_tipo = p.cpf_cnpj.length > 14 ? 'CNPJ' : 'CPF';
        documento_numero = p.cpf_cnpj;
      }
      
      return {
        ...p,
        documento_tipo,
        documento_numero
      };
    });

    const clausulas = await db.pool.query(`
      SELECT * FROM clausulas 
      WHERE tipo_documento = 'contrato' AND ativo = true
      ORDER BY created_at ASC, id ASC
    `);
    
    const vendaData = venda.rows[0];
    
    const pdfDir = path.join(__dirname, '../../uploads/contratos_assinados');
    await fs.mkdir(pdfDir, { recursive: true });
    
    const fileName = `contrato-${vendaData.id}-${Date.now()}.pdf`;
    const relativePath = `uploads/contratos_assinados/${fileName}`;
    const absolutePath = path.join(__dirname, '../../', relativePath);
    
    return new Promise((resolve, reject) => {
      const chunks = [];
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', async () => {
        try {
          const pdfBuffer = Buffer.concat(chunks);
          
          const fsSync = require('fs');
          fsSync.writeFileSync(absolutePath, pdfBuffer);
          
          const pdfHash = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
          
          console.log(`✅ PDF assinado salvo: ${relativePath}, Hash: ${pdfHash}`);
          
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
      
      const mondialRed = '#C41E3A';
      const mondialDarkRed = '#8B0000';
      const lightGray = '#F5F5F5';

      const logoPath = path.join(__dirname, '../../client/public/logo-mondial.png');
      try {
        doc.image(logoPath, 50, 45, { width: 120 });
      } catch (err) {
        console.log('Logo não encontrado:', err.message);
      }

      doc.fontSize(16).fillColor(mondialRed).font('Helvetica-Bold').text('Mondial Turismo', 350, 50, { align: 'right' });
      doc.font('Helvetica');
      doc.fontSize(9).fillColor('#000').text('Mondial Turismo - CNPJ: 31191812000195', 350, 68, { align: 'right' });
      doc.text('xxxx', 350, 80, { align: 'right' });
      doc.text('Telefone: 64992489263', 350, 92, { align: 'right' });
      doc.text('E-mail: contato@mondialturismo.com.br', 350, 104, { align: 'right' });
      
      doc.moveDown(3);
      doc.strokeColor(mondialRed).lineWidth(1.5).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(1);

      doc.fontSize(18).fillColor(mondialRed).font('Helvetica-Bold').text('CONTRATO DE VIAGEM', { align: 'center' });
      doc.font('Helvetica');
      doc.moveDown(0.5);
      doc.fontSize(10).fillColor('#666').text(`Contrato Nº ${vendaData.numero_venda || vendaData.id}`, { align: 'center' });
      doc.text(`Data: ${new Date(vendaData.data_criacao).toLocaleDateString('pt-BR')}`, { align: 'center' });
      
      doc.moveDown(1.5);
      doc.strokeColor(mondialRed).lineWidth(1.5).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(1);

      doc.fontSize(13).fillColor(mondialRed).font('Helvetica-Bold').text('DADOS DO CLIENTE', { underline: false });
      doc.font('Helvetica');
      doc.moveDown(0.8);
      
      let clientDataY = doc.y;
      doc.fontSize(10).fillColor('#000').font('Helvetica-Bold').text('Nome:', 50, clientDataY, { width: 90, continued: false });
      const nomeHeight = doc.heightOfString(vendaData.pagante_nome || '-', { width: 200 });
      doc.font('Helvetica').text(vendaData.pagante_nome || '-', 100, clientDataY, { width: 200, continued: false });
      
      doc.font('Helvetica-Bold').text('CPF/CNPJ:', 310, clientDataY, { width: 70, continued: false });
      const cpfHeight = doc.heightOfString(vendaData.pagante_cpf_cnpj || '-', { width: 160 });
      doc.font('Helvetica').text(vendaData.pagante_cpf_cnpj || '-', 385, clientDataY, { width: 160, continued: false });
      
      clientDataY += Math.max(nomeHeight, cpfHeight, 12) + 3;
      doc.font('Helvetica-Bold').text('E-mail:', 50, clientDataY, { width: 90, continued: false });
      const emailHeight = doc.heightOfString(vendaData.pagante_email || '-', { width: 200 });
      doc.font('Helvetica').text(vendaData.pagante_email || '-', 100, clientDataY, { width: 200, continued: false });
      
      doc.font('Helvetica-Bold').text('Telefone:', 310, clientDataY, { width: 70, continued: false });
      const telefoneHeight = doc.heightOfString(vendaData.pagante_telefone || '-', { width: 160 });
      doc.font('Helvetica').text(vendaData.pagante_telefone || '-', 385, clientDataY, { width: 160, continued: false });
      
      clientDataY += Math.max(emailHeight, telefoneHeight, 12) + 3;
      doc.font('Helvetica-Bold').text('Endereço:', 50, clientDataY, { width: 90, continued: false });
      const enderecoHeight = doc.heightOfString(vendaData.pagante_endereco || '-', { width: 445 });
      doc.font('Helvetica').text(vendaData.pagante_endereco || '-', 100, clientDataY, { width: 445, continued: false });
      
      doc.y = clientDataY + enderecoHeight + 5;
      doc.moveDown(1);
      
      doc.fontSize(13).fillColor(mondialRed).font('Helvetica-Bold').text('PASSAGEIROS', { underline: false });
      doc.font('Helvetica');
      doc.moveDown(0.8);

      if (passageirosComDocumento.length === 0) {
        doc.fontSize(10).fillColor('#666').text('Nenhum passageiro cadastrado nesta venda', { align: 'center' });
      } else {
        const tableTop = doc.y;
        const colWidths = [140, 100, 60, 120];
        const headers = ['Nome', 'Data Nascimento', 'Idade', 'Documento'];
        
        doc.fontSize(9).fillColor('#000').font('Helvetica-Bold');
        headers.forEach((header, i) => {
          const x = 50 + colWidths.slice(0, i).reduce((a, b) => a + b, 0);
          doc.text(header, x, tableTop, { width: colWidths[i], align: i === 0 ? 'left' : 'center' });
        });
        
        doc.font('Helvetica');
        let currentY = tableTop + 15;
        
        passageirosComDocumento.forEach(p => {
          const dataNasc = p.data_nascimento ? new Date(p.data_nascimento).toLocaleDateString('pt-BR') : '-';
          const idade = p.data_nascimento ? Math.floor((new Date() - new Date(p.data_nascimento)) / (365.25 * 24 * 60 * 60 * 1000)) : '-';
          const documento = p.documento_tipo && p.documento_numero ? `${p.documento_tipo}: ${p.documento_numero}` : '-';
          
          doc.fontSize(8).fillColor('#000');
          doc.text(p.nome || '-', 50, currentY, { width: colWidths[0] });
          doc.text(dataNasc, 50 + colWidths[0], currentY, { width: colWidths[1], align: 'center' });
          doc.text(String(idade), 50 + colWidths[0] + colWidths[1], currentY, { width: colWidths[2], align: 'center' });
          doc.text(documento, 50 + colWidths[0] + colWidths[1] + colWidths[2], currentY, { width: colWidths[3], align: 'left' });
          
          currentY += 15;
        });
        
        doc.y = currentY;
      }

      doc.moveDown(1.5);
      doc.fontSize(14).fillColor(mondialRed).text('SERVIÇOS CONTRATADOS', { underline: true });
      doc.moveDown(1);

      function desenharCartaoEmbarque(doc, item, passageirosList, yPos) {
        const campos = item.campos_especificos || {};
        
        const primeiroVoo = (campos.voos && campos.voos.length > 0) ? campos.voos[0] : {};
        const origem = primeiroVoo.origem || campos.origem || 'N/A';
        const destino = primeiroVoo.destino || campos.destino || 'N/A';
        const dataPartida = primeiroVoo.data_partida || campos.data_partida || campos.data_ida;
        const horario = primeiroVoo.hora_partida || campos.horario || (dataPartida ? new Date(dataPartida).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'N/A');
        const localizador = campos.localizador_pnr || campos.localizador || campos.codigo_localizador || 'N/A';
        const voo = primeiroVoo.numero_voo || primeiroVoo.voo || campos.numero_voo || campos.voo || '';
        
        const cardWidth = 495;
        const cardHeight = 120;
        const xStart = 50;
        
        doc.roundedRect(xStart, yPos, cardWidth, cardHeight, 8).fillAndStroke(lightGray, mondialRed);
        
        doc.roundedRect(xStart, yPos, cardWidth, 30, 8).fill(mondialRed);
        doc.fontSize(12).fillColor('#FFFFFF').text('BOARDING PASS - CARTÃO DE EMBARQUE', xStart + 10, yPos + 10);
        
        doc.fontSize(8).fillColor('#666').text('PASSAGEIRO(S)', xStart + 15, yPos + 42);
        doc.fontSize(10).fillColor('#000').font('Helvetica-Bold');
        
        const maxPassageiros = 3;
        const passageirosExibir = passageirosList.slice(0, maxPassageiros);
        passageirosExibir.forEach((pax, idx) => {
          doc.text(pax.nome.toUpperCase(), xStart + 15, yPos + 52 + (idx * 10));
        });
        if (passageirosList.length > maxPassageiros) {
          doc.fontSize(8).text(`+${passageirosList.length - maxPassageiros} passageiro(s)`, xStart + 15, yPos + 52 + (maxPassageiros * 10));
        }
        doc.font('Helvetica');
        
        const centerX = xStart + 200;
        doc.fontSize(24).fillColor(mondialDarkRed).font('Helvetica-Bold');
        doc.text(origem, centerX, yPos + 50, { width: 65, align: 'center' });
        
        doc.fontSize(18).fillColor('#000');
        doc.text('✈', centerX + 70, yPos + 54, { width: 20, align: 'center' });
        
        doc.fontSize(24).fillColor(mondialDarkRed);
        doc.text(destino, centerX + 95, yPos + 50, { width: 65, align: 'center' });
        doc.font('Helvetica');
        
        const infoX = xStart + 380;
        doc.fontSize(7).fillColor('#666').text('VOO', infoX, yPos + 42);
        doc.fontSize(10).fillColor('#000').text(voo || '-', infoX, yPos + 50);
        
        doc.fontSize(7).fillColor('#666').text('HORÁRIO', infoX, yPos + 65);
        doc.fontSize(10).fillColor(mondialRed).font('Helvetica-Bold').text(horario, infoX, yPos + 73);
        doc.font('Helvetica');
        
        doc.fontSize(7).fillColor('#666').text('LOCALIZADOR', infoX, yPos + 88);
        doc.fontSize(10).fillColor('#000').font('Helvetica-Bold').text(localizador, infoX, yPos + 96);
        doc.font('Helvetica');
        
        return cardHeight + 15;
      }

      let valorTotal = 0;
      itens.rows.forEach(item => {
        const valor = parseFloat(item.total_venda) || parseFloat(item.preco_venda_unitario) || 0;
        valorTotal += valor;
        
        const isAereo = item.tipo_servico && (
          item.tipo_servico.toLowerCase().includes('aéreo') || 
          item.tipo_servico.toLowerCase().includes('aereo') ||
          item.tipo_servico.toLowerCase().includes('voo') ||
          item.tipo_servico.toLowerCase().includes('passagem')
        );
        
        if (isAereo) {
          const passageirosVinculados = item.passageiros_vinculados || [];
          const passageirosList = passageirosComDocumento.filter(p => 
            passageirosVinculados.includes(p.id)
          );
          
          if (passageirosList.length === 0 && passageirosComDocumento.length > 0) {
            passageirosList.push(...passageirosComDocumento);
          }
          
          if (doc.y > 650) {
            doc.addPage();
          }
          
          const alturaUsada = desenharCartaoEmbarque(doc, item, passageirosList, doc.y);
          doc.moveDown(alturaUsada / 12);
          
          doc.fontSize(9).fillColor('#666');
          doc.text(`${item.descricao || 'Passagem aérea'} - ${item.fornecedor_nome || 'Cia Aérea'} - R$ ${valor.toFixed(2)}`, 50);
          doc.moveDown(0.8);
        } else {
          doc.fontSize(10).fillColor('#000').font('Helvetica-Bold');
          doc.text(`• ${item.tipo_servico}: ${item.descricao || '-'} - ${item.fornecedor_nome || '-'} - R$ ${valor.toFixed(2)}`);
          doc.font('Helvetica');
          
          const detalhesEspecificos = formatarCamposEspecificos(item);
          if (detalhesEspecificos) {
            doc.fontSize(9).fillColor('#666').text(detalhesEspecificos);
          }
          
          const passageirosVinculados = item.passageiros_vinculados || [];
          if (passageirosVinculados.length > 0) {
            const passageirosList = passageirosComDocumento.filter(p => 
              passageirosVinculados.includes(p.id)
            );
            
            if (passageirosList.length > 0) {
              doc.fontSize(9).fillColor('#666').text(`   Passageiros:`, { continued: false });
              passageirosList.forEach(pax => {
                doc.text(`     • ${pax.nome}`, { continued: false });
              });
            }
          }
          
          doc.fillColor('#000');
          doc.moveDown(0.8);
        }
      });

      doc.moveDown();
      doc.fontSize(12).fillColor(mondialRed).font('Helvetica-Bold').text(`VALOR TOTAL: R$ ${valorTotal.toFixed(2)}`, { align: 'right' });
      doc.font('Helvetica');

      if (clausulas.rows.length > 0) {
        if (doc.y > 600) {
          doc.addPage();
        }
        
        doc.moveDown();
        doc.fontSize(14).fillColor(mondialRed).text('CLÁUSULAS E CONDIÇÕES GERAIS', { underline: true });
        doc.moveDown(0.5);

        const clausulasPorTopico = {};
        clausulas.rows.forEach(c => {
          if (!clausulasPorTopico[c.topico]) {
            clausulasPorTopico[c.topico] = [];
          }
          clausulasPorTopico[c.topico].push(c);
        });

        Object.entries(clausulasPorTopico).forEach(([topico, items]) => {
          if (doc.y > 700) {
            doc.addPage();
          }
          
          doc.fontSize(11).fillColor(mondialRed).font('Helvetica-Bold').text(topico);
          doc.font('Helvetica');
          doc.moveDown(0.3);
          doc.fontSize(9).fillColor('#000');
          items.forEach(c => {
            doc.text(`• ${c.texto}`, { align: 'justify' });
            doc.moveDown(0.3);
          });
          doc.moveDown(0.5);
        });
      }

      if (doc.y > 680) {
        doc.addPage();
      }

      doc.moveDown(3);
      doc.fontSize(10).fillColor('#000');
      doc.text('_____________________________________', 100, doc.y, { width: 150, align: 'center' });
      doc.text('Mondial Turismo', 100, doc.y + 5, { width: 150, align: 'center' });
      
      doc.text('_____________________________________', 350, doc.y - 20, { width: 150, align: 'center' });
      doc.text(vendaData.pagante_nome || 'Cliente', 350, doc.y + 5, { width: 150, align: 'center' });
      
      doc.addPage();
      
      doc.fontSize(16).fillColor(mondialRed).font('Helvetica-Bold').text('ASSINATURAS DIGITAIS', { align: 'center' });
      doc.font('Helvetica');
      doc.moveDown();
      doc.fontSize(9).fillColor('#64748b').text('Este contrato foi assinado digitalmente conforme a Lei nº 14.063/2020', { align: 'center' });
      doc.moveDown(2);
      
      if (assinaturaData.assinatura_cliente) {
        doc.fontSize(12).fillColor(mondialRed).font('Helvetica-Bold').text('Assinatura do Cliente:', { underline: true });
        doc.font('Helvetica');
        doc.moveDown(0.5);
        try {
          const imgBuffer = Buffer.from(assinaturaData.assinatura_cliente.split(',')[1], 'base64');
          doc.image(imgBuffer, { width: 250, height: 100 });
        } catch (e) {
          doc.fillColor('#000').fontSize(10).text('(Assinatura digital registrada)');
        }
        doc.moveDown(0.5);
        
        if (assinaturaData.data_assinatura_cliente) {
          doc.fillColor('#000').fontSize(10).text(`📅 Data/Hora: ${new Date(assinaturaData.data_assinatura_cliente).toLocaleString('pt-BR')}`);
        }
        
        if (assinaturaData.metadados_cliente) {
          const meta = assinaturaData.metadados_cliente;
          if (meta.ip) doc.fontSize(9).fillColor('#666').text(`🌐 IP: ${meta.ip}`);
          if (meta.geolocalizacao_cliente) {
            const geo = meta.geolocalizacao_cliente;
            doc.text(`📍 Localização declarada: Latitude ${geo.latitude}, Longitude ${geo.longitude}`);
          }
        }
        doc.moveDown(2);
      }
      
      if (assinaturaData.assinatura_diretor) {
        doc.fontSize(12).fillColor(mondialRed).font('Helvetica-Bold').text('Assinatura do Diretor / Mondial Turismo:', { underline: true });
        doc.font('Helvetica');
        doc.moveDown(0.5);
        try {
          const imgBuffer = Buffer.from(assinaturaData.assinatura_diretor.split(',')[1], 'base64');
          doc.image(imgBuffer, { width: 250, height: 100 });
        } catch (e) {
          doc.fillColor('#000').fontSize(10).text('(Assinatura digital registrada)');
        }
        doc.moveDown(0.5);
        
        if (assinaturaData.data_assinatura_diretor) {
          doc.fillColor('#000').fontSize(10).text(`📅 Data/Hora: ${new Date(assinaturaData.data_assinatura_diretor).toLocaleString('pt-BR')}`);
        }
        
        if (assinaturaData.metadados_diretor) {
          const meta = assinaturaData.metadados_diretor;
          if (meta.ip) doc.fontSize(9).fillColor('#666').text(`🌐 IP: ${meta.ip}`);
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
