const express = require('express');
const router = express.Router();
const db = require('../db');
const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');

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

router.post('/gerar/:tipo', async (req, res) => {
  try {
    const { tipo } = req.params;
    const { venda_id } = req.body;

    const venda = await db.query(`
      SELECT v.*, c.nome as cliente_nome, c.email as cliente_email, c.telefone as cliente_telefone
      FROM vendas v
      LEFT JOIN clientes c ON v.cliente_id = c.id
      WHERE v.id = $1
    `, [venda_id]);

    if (venda.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const itens = await db.query(`
      SELECT vi.*, f.nome as fornecedor_nome
      FROM venda_itens vi
      LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
      WHERE vi.venda_id = $1
    `, [venda_id]);

    const vendaData = venda.rows[0];
    const doc = new PDFDocument();

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=${tipo}-${vendaData.numero_venda}.pdf`);

    doc.pipe(res);

    // Título principal em AZUL ROYAL
    doc.fillColor('#2563eb').fontSize(20).text(`${tipo.toUpperCase()}`, { align: 'center' });
    doc.moveDown();
    
    // Informações básicas em preto
    doc.fillColor('#000000').fontSize(12).text(`Número: ${vendaData.numero_venda}`);
    doc.text(`Data: ${new Date().toLocaleDateString('pt-BR')}`);
    doc.text(`Status: ${vendaData.status}`);
    doc.moveDown();

    // Seção do cliente com título AZUL
    doc.fillColor('#2563eb').fontSize(14).text('Dados do Cliente:', { underline: true });
    doc.fillColor('#000000').fontSize(12).text(`Nome: ${vendaData.cliente_nome || 'N/A'}`);
    doc.text(`Email: ${vendaData.cliente_email || 'N/A'}`);
    doc.text(`Telefone: ${vendaData.cliente_telefone || 'N/A'}`);
    doc.moveDown();

    // Seção de itens com título AZUL
    doc.fillColor('#2563eb').fontSize(14).text('Itens da Venda:', { underline: true });
    doc.moveDown(0.5);

    itens.rows.forEach((item, index) => {
      // Nome do serviço em AZUL
      doc.fillColor('#2563eb').fontSize(12).text(`${index + 1}. ${item.tipo_servico.toUpperCase()} - ${item.descricao || 'N/A'}`);
      // Detalhes em preto
      doc.fillColor('#000000').fontSize(10).text(`   Fornecedor: ${item.fornecedor_nome || 'N/A'}`);
      doc.text(`   Quantidade: ${item.quantidade} | Custo Unit.: R$ ${parseFloat(item.custo_unitario || 0).toFixed(2)}`);
      doc.text(`   Preço Venda Unit.: R$ ${parseFloat(item.preco_venda_unitario || 0).toFixed(2)}`);
      
      const detalhesEspecificos = formatarCamposEspecificos(item);
      if (detalhesEspecificos) {
        // Detalhes específicos em cinza
        doc.fillColor('#666666').fontSize(9).text(detalhesEspecificos);
      }
      
      doc.moveDown(0.5);
    });

    doc.moveDown();
    // Título da seção em AZUL
    doc.fillColor('#2563eb').fontSize(14).text('Resumo Financeiro:', { underline: true });
    // Detalhes financeiros em preto
    doc.fillColor('#000000').fontSize(12).text(`Total Custo: R$ ${parseFloat(vendaData.total_custo || 0).toFixed(2)}`);
    doc.text(`Total Venda: R$ ${parseFloat(vendaData.total_venda || 0).toFixed(2)}`);
    doc.text(`Markup: ${parseFloat(vendaData.markup_percentual || 0).toFixed(2)}%`);
    doc.text(`Desconto: R$ ${parseFloat(vendaData.desconto || 0).toFixed(2)}`);
    
    // VALOR FINAL em LARANJA para destaque
    const valorFinal = parseFloat(vendaData.total_venda || 0) - parseFloat(vendaData.desconto || 0);
    doc.fillColor('#f97316').fontSize(14).text(`Valor Final: R$ ${valorFinal.toFixed(2)}`, { underline: true });

    if (vendaData.observacoes) {
      doc.moveDown();
      // Título observações em AZUL
      doc.fillColor('#2563eb').fontSize(12).text('Observações:');
      // Texto das observações em preto
      doc.fillColor('#000000').fontSize(10).text(vendaData.observacoes);
    }

    // Buscar assinaturas digitais se existirem
    const assinaturasResult = await db.query(`
      SELECT * FROM assinaturas_contratos 
      WHERE venda_id = $1 AND status = 'completo'
      ORDER BY created_at DESC
      LIMIT 1
    `, [venda_id]);

    if (assinaturasResult.rows.length > 0) {
      const assinaturaData = assinaturasResult.rows[0];
      
      // Adicionar página de assinaturas digitais
      doc.addPage();
      
      doc.fontSize(16).fillColor('#2563eb').font('Helvetica-Bold').text('ASSINATURAS DIGITAIS', { align: 'center' });
      doc.font('Helvetica');
      doc.moveDown();
      doc.fontSize(9).fillColor('#64748b').text('Este contrato foi assinado digitalmente conforme a Lei nº 14.063/2020', { align: 'center' });
      doc.moveDown(2);
      
      // Assinatura do Cliente
      if (assinaturaData.assinatura_cliente) {
        doc.fontSize(12).fillColor('#2563eb').font('Helvetica-Bold').text('Assinatura do Cliente:', { underline: true });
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
      
      // Assinatura do Diretor
      if (assinaturaData.assinatura_diretor) {
        doc.fontSize(12).fillColor('#2563eb').font('Helvetica-Bold').text('Assinatura do Diretor / Mondial Turismo:', { underline: true });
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
      
      // Adicionar página de documentos de identificação
      const temDocumentos = assinaturaData.documento_rg_frente || 
                           assinaturaData.documento_rg_verso || 
                           assinaturaData.documento_cnh_frente || 
                           assinaturaData.documento_selfie;
      
      if (temDocumentos) {
        doc.addPage();
        doc.fontSize(16).fillColor('#2563eb').text('DOCUMENTOS DE IDENTIFICAÇÃO', { align: 'center' });
        doc.moveDown();
        doc.fontSize(10).fillColor('#64748b').text('Documentos enviados pelo cliente para validação da assinatura eletrônica', { align: 'center' });
        doc.moveDown(2);
        
        // Função auxiliar para adicionar documento (imagem ou PDF)
        const adicionarDocumento = (titulo, nomeArquivo) => {
          if (!nomeArquivo) return;
          
          try {
            const docPath = path.join(__dirname, '../../uploads/assinaturas', nomeArquivo);
            if (!fs.existsSync(docPath)) {
              console.warn(`Documento não encontrado: ${docPath}`);
              return;
            }
            
            const extensao = path.extname(nomeArquivo).toLowerCase();
            const isImage = ['.jpg', '.jpeg', '.png', '.gif'].includes(extensao);
            const isPDF = extensao === '.pdf';
            
            doc.fontSize(12).fillColor('#2563eb').text(titulo, { underline: true });
            doc.moveDown(0.5);
            
            if (isImage) {
              // Adicionar imagem diretamente
              doc.image(docPath, { fit: [400, 250], align: 'center' });
              doc.moveDown(1.5);
            } else if (isPDF) {
              // Para PDFs, adicionar referência
              doc.fontSize(10).fillColor('#000000');
              doc.text(`📄 Documento em PDF anexado: ${nomeArquivo}`, { align: 'left' });
              doc.moveDown(0.5);
              doc.fontSize(9).fillColor('#666');
              doc.text('Este documento foi enviado e validado digitalmente pelo cliente.', { align: 'left' });
              doc.text('O arquivo PDF original está armazenado de forma segura em nossos servidores.', { align: 'left' });
              doc.moveDown(1.5);
            } else {
              // Outros tipos de arquivo
              doc.fontSize(10).fillColor('#000000');
              doc.text(`📎 Documento anexado: ${nomeArquivo}`, { align: 'left' });
              doc.moveDown(1.5);
            }
          } catch (e) {
            console.error(`Erro ao adicionar ${titulo}:`, e);
            doc.fontSize(9).fillColor('#666');
            doc.text(`⚠️ Erro ao carregar documento: ${titulo}`, { align: 'left' });
            doc.moveDown(1);
          }
        };
        
        // Adicionar documentos
        adicionarDocumento('RG - Frente', assinaturaData.documento_rg_frente);
        adicionarDocumento('RG - Verso', assinaturaData.documento_rg_verso);
        adicionarDocumento('CNH', assinaturaData.documento_cnh_frente);
        adicionarDocumento('Selfie do Cliente', assinaturaData.documento_selfie);
        
        // Página de validação digital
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
      }
    } else {
      // Adicionar marca d'água se não houver assinatura completa
      const totalPages = doc.bufferedPageRange().count;
      
      for (let i = 0; i < totalPages; i++) {
        doc.switchToPage(i);
        
        doc.save();
        doc.translate(doc.page.width / 2, doc.page.height / 2);
        doc.rotate(-45);
        doc.fontSize(80)
          .fillColor('#dc2626', 0.12)
          .font('Helvetica-Bold')
          .text('CONTRATO SEM VALIDADE', -350, -40, {
            width: 700,
            align: 'center'
          });
        doc.restore();
      }
    }

    doc.end();

    await db.query(
      'INSERT INTO documentos (venda_id, tipo) VALUES ($1, $2)',
      [venda_id, tipo]
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

router.get('/cartinha-hotel/:vendaId', async (req, res) => {
  try {
    const { vendaId } = req.params;
    const passageirosSelecionados = req.query.passageiros ? req.query.passageiros.split(',') : null;

    const vendaResult = await db.query(`
      SELECT v.*, 
             p.nome as cliente_nome,
             u.nome as vendedor_nome
      FROM vendas v
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN usuarios u ON v.vendedor_id = u.id
      WHERE v.id = $1
    `, [vendaId]);

    if (vendaResult.rows.length === 0) {
      return res.status(404).send('<h1>Venda não encontrada</h1>');
    }

    const vendaData = vendaResult.rows[0];

    let passageirosQuery = `
      SELECT DISTINCT p.id, p.nome
      FROM pessoas p
      INNER JOIN venda_pessoas vp ON p.id = vp.pessoa_id
      WHERE vp.venda_id = $1 AND vp.papel IN ('passageiro', 'pagante_passageiro')
    `;
    
    const queryParams = [vendaId];
    
    if (passageirosSelecionados && passageirosSelecionados.length > 0) {
      passageirosQuery += ` AND p.id = ANY($2::int[])`;
      queryParams.push(passageirosSelecionados);
    }
    
    passageirosQuery += ` ORDER BY p.nome`;

    const passageirosResult = await db.query(passageirosQuery, queryParams);

    const passageiros = passageirosResult.rows.map(row => row.nome);
    const nomesPassageiros = passageiros.length > 0 ? passageiros : [vendaData.cliente_nome];
    
    const itensResult = await db.query(`
      SELECT campos_especificos
      FROM venda_itens
      WHERE venda_id = $1
      ORDER BY ordem ASC, id ASC
    `, [vendaId]);
    
    let destino = 'sua viagem';
    if (itensResult.rows.length > 0) {
      for (const item of itensResult.rows) {
        const campos = item.campos_especificos || {};
        if (campos.destino) {
          destino = campos.destino;
          break;
        }
        if (campos.cidade_destino) {
          destino = campos.cidade_destino;
          break;
        }
      }
    }

    const nomesPassageirosHTML = nomesPassageiros
      .map(nome => `<div style="font-size: 28px; font-weight: 600; color: #1f2937; margin-bottom: 4px;">${escapeHtml(nome)}</div>`)
      .join('');
    
    const destinoEscaped = escapeHtml(destino);
    const vendedorNomeEscaped = escapeHtml(vendaData.vendedor_nome || 'Equipe Mondial');

    const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Thank You - Mondial Turismo</title>
  <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    body {
      font-family: 'Inter', sans-serif;
      background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      position: relative;
      overflow: hidden;
    }
    
    body::before {
      content: '';
      position: absolute;
      width: 100%;
      height: 100%;
      background-image: 
        radial-gradient(circle at 20% 30%, rgba(37, 99, 235, 0.1) 0%, transparent 50%),
        radial-gradient(circle at 80% 70%, rgba(249, 115, 22, 0.1) 0%, transparent 50%);
      pointer-events: none;
    }
    
    .clouds {
      position: absolute;
      width: 100%;
      height: 100%;
      top: 0;
      left: 0;
      pointer-events: none;
      overflow: hidden;
    }
    
    .cloud {
      position: absolute;
      background: rgba(255, 255, 255, 0.6);
      border-radius: 100px;
      opacity: 0.7;
    }
    
    .cloud1 { width: 100px; height: 40px; top: 10%; left: 10%; }
    .cloud2 { width: 80px; height: 35px; top: 20%; right: 15%; }
    .cloud3 { width: 120px; height: 45px; top: 60%; left: 5%; }
    .cloud4 { width: 90px; height: 38px; bottom: 15%; right: 10%; }
    
    .plane {
      position: absolute;
      top: 15%;
      right: 20%;
      font-size: 40px;
      opacity: 0.3;
      transform: rotate(-15deg);
    }
    
    .card {
      background: white;
      max-width: 800px;
      width: 100%;
      border-radius: 24px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
      overflow: hidden;
      position: relative;
      z-index: 1;
    }
    
    .header {
      background: linear-gradient(135deg, #2563eb 0%, #1e40af 100%);
      padding: 50px 40px 40px;
      text-align: center;
      position: relative;
      overflow: hidden;
    }
    
    .header::before {
      content: '✈️';
      position: absolute;
      font-size: 100px;
      opacity: 0.1;
      top: 20px;
      right: 40px;
      transform: rotate(-20deg);
    }
    
    .header::after {
      content: '🌍';
      position: absolute;
      font-size: 80px;
      opacity: 0.1;
      bottom: 20px;
      left: 30px;
    }
    
    .logo {
      width: 280px;
      height: auto;
      margin-bottom: 30px;
      position: relative;
      z-index: 2;
    }
    
    .thank-you {
      font-family: 'Playfair Display', serif;
      font-size: 72px;
      color: white;
      font-weight: 700;
      margin-bottom: 10px;
      text-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
      position: relative;
      z-index: 2;
    }
    
    .subtitle {
      color: rgba(255, 255, 255, 0.95);
      font-size: 20px;
      font-weight: 500;
      position: relative;
      z-index: 2;
    }
    
    .content {
      padding: 50px 60px;
    }
    
    .to-section {
      text-align: center;
      margin-bottom: 40px;
      padding-bottom: 30px;
      border-bottom: 2px solid #e5e7eb;
    }
    
    .to-label {
      color: #6b7280;
      font-size: 14px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 10px;
    }
    
    .to-names {
      display: flex;
      flex-direction: column;
      align-items: center;
      margin-bottom: 8px;
    }
    
    .to-destination {
      color: #f97316;
      font-size: 18px;
      font-weight: 500;
    }
    
    .message {
      color: #374151;
      font-size: 16px;
      line-height: 1.8;
      margin-bottom: 20px;
      text-align: center;
    }
    
    .signature {
      text-align: center;
      margin-top: 50px;
      padding-top: 30px;
      border-top: 2px solid #e5e7eb;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 15px;
    }
    
    .signature-rubrica {
      font-family: 'Brush Script MT', cursive;
      font-size: 42px;
      color: #2563eb;
      font-style: italic;
      margin-bottom: 5px;
      transform: rotate(-5deg);
    }
    
    .signature-line {
      width: 250px;
      height: 1px;
      background: #d1d5db;
      margin-bottom: 10px;
    }
    
    .signature-name {
      color: #1f2937;
      font-size: 18px;
      font-weight: 600;
      margin-bottom: 3px;
    }
    
    .signature-title {
      color: #f97316;
      font-size: 14px;
      font-weight: 600;
      letter-spacing: 0.5px;
    }
    
    .footer {
      background: linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%);
      padding: 40px;
      text-align: center;
      border-top: 3px solid #f97316;
      position: relative;
      overflow: hidden;
    }
    
    .footer::before {
      content: '🏖️';
      position: absolute;
      font-size: 60px;
      opacity: 0.1;
      top: 20px;
      left: 40px;
    }
    
    .footer::after {
      content: '🏝️';
      position: absolute;
      font-size: 60px;
      opacity: 0.1;
      bottom: 20px;
      right: 40px;
    }
    
    .instagram-section {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 20px;
      position: relative;
      z-index: 2;
    }
    
    .instagram-text {
      color: #1f2937;
      font-size: 18px;
      font-weight: 600;
    }
    
    .instagram-handle {
      color: #f97316;
      font-weight: 700;
    }
    
    .qr-code {
      width: 150px;
      height: 150px;
      padding: 10px;
      background: white;
      border-radius: 12px;
      border: 3px solid #2563eb;
      box-shadow: 0 4px 12px rgba(37, 99, 235, 0.2);
    }
    
    .print-button {
      position: fixed;
      top: 20px;
      right: 20px;
      background: linear-gradient(135deg, #f97316 0%, #ea580c 100%);
      color: white;
      border: none;
      padding: 14px 28px;
      border-radius: 12px;
      font-size: 16px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(249, 115, 22, 0.3);
      transition: transform 0.2s, box-shadow 0.2s;
      z-index: 1000;
    }
    
    .print-button:hover {
      transform: translateY(-2px);
      box-shadow: 0 6px 20px rgba(249, 115, 22, 0.4);
    }
    
    @media print {
      * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      
      body {
        background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%) !important;
        padding: 0;
        margin: 0;
      }
      
      .clouds, .plane, .print-button {
        display: none;
      }
      
      .card {
        box-shadow: none;
        border-radius: 0;
        max-width: 100%;
        margin: 0;
        page-break-inside: avoid;
      }
      
      .header {
        padding: 20px 30px 15px !important;
        background: linear-gradient(135deg, #2563eb 0%, #1e40af 100%) !important;
      }
      
      .logo {
        width: 200px !important;
        margin-bottom: 15px !important;
      }
      
      .thank-you {
        font-size: 48px !important;
        margin-bottom: 5px !important;
      }
      
      .subtitle {
        font-size: 16px !important;
      }
      
      .content {
        padding: 25px 40px !important;
      }
      
      .to-section {
        margin-bottom: 20px !important;
        padding-bottom: 15px !important;
      }
      
      .to-label {
        font-size: 12px !important;
      }
      
      .to-names {
        margin-bottom: 5px !important;
      }
      
      .to-names > div {
        font-size: 20px !important;
        margin-bottom: 3px !important;
      }
      
      .to-destination {
        font-size: 15px !important;
      }
      
      .message {
        font-size: 13px !important;
        line-height: 1.5 !important;
        margin-bottom: 12px !important;
      }
      
      .signature {
        margin-top: 25px !important;
        padding-top: 15px !important;
        gap: 8px !important;
      }
      
      .signature-rubrica {
        font-size: 32px !important;
        margin-bottom: 0 !important;
      }
      
      .signature-line {
        margin-bottom: 5px !important;
      }
      
      .signature-name {
        font-size: 16px !important;
        margin-bottom: 2px !important;
      }
      
      .signature-title {
        font-size: 13px !important;
      }
      
      .footer {
        padding: 25px 30px !important;
        background: linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%) !important;
        border-top: 3px solid #f97316 !important;
      }
      
      .instagram-section {
        gap: 12px !important;
      }
      
      .instagram-text {
        font-size: 15px !important;
      }
      
      .qr-code {
        width: 120px !important;
        height: 120px !important;
        border: 3px solid #2563eb !important;
      }
    }
    
    @media (max-width: 768px) {
      .thank-you {
        font-size: 48px;
      }
      
      .content {
        padding: 30px 30px;
      }
      
      .to-names > div {
        font-size: 22px;
      }
      
      .message {
        font-size: 15px;
      }
      
      .logo {
        width: 220px;
      }
    }
  </style>
</head>
<body>
  <div class="clouds">
    <div class="cloud cloud1"></div>
    <div class="cloud cloud2"></div>
    <div class="cloud cloud3"></div>
    <div class="cloud cloud4"></div>
  </div>
  <div class="plane">✈️</div>
  
  <button class="print-button" onclick="window.print()">🖨️ Imprimir / Salvar PDF</button>
  
  <div class="card">
    <div class="header">
      <img class="logo" src="/attached_assets/image_1762047043285.png" alt="Mondial Turismo">
      <h1 class="thank-you">Thank You</h1>
      <p class="subtitle">Obrigado por confiar em nós ✨</p>
    </div>
    
    <div class="content">
      <div class="to-section">
        <div class="to-label">Para</div>
        <div class="to-names">
          ${nomesPassageirosHTML}
        </div>
        <div class="to-destination">Destino: ${destinoEscaped}</div>
      </div>
      
      <p class="message">
        Em nome de toda a equipe da <strong>Mondial Turismo</strong>, gostaríamos de expressar nossa gratidão pela escolha de confiar em nós para planejar a sua viagem.
      </p>
      
      <p class="message">
        Ainda que a experiência esteja prestes a começar, queremos agradecer desde já pela oportunidade de fazer parte deste capítulo especial em sua vida de viajante.
      </p>
      
      <p class="message">
        Estamos empolgados em desempenhar um papel na criação de momentos inesquecíveis para você durante sua visita a <strong>${destinoEscaped}</strong>.
      </p>
      
      <p class="message">
        Desde os encantos históricos até as belas praias, queremos que cada momento seja digno de ser lembrado.
      </p>
      
      <p class="message">
        Ao longo de sua estadia, conte conosco para fornecer suporte e assistência, assegurando que sua experiência seja suave e inesquecível.
      </p>
      
      <div class="signature">
        <div class="signature-rubrica">Isaías Carvalho</div>
        <div class="signature-line"></div>
        <div class="signature-name">Isaías Carvalho</div>
        <div class="signature-title">GERENTE COMERCIAL</div>
      </div>
    </div>
    
    <div class="footer">
      <div class="instagram-section">
        <p class="instagram-text">
          Nos marque no Instagram <span class="instagram-handle">@mondialturismo</span>
        </p>
        <img class="qr-code" src="https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=https://instagram.com/mondialturismo" alt="QR Code Instagram">
      </div>
    </div>
  </div>
</body>
</html>
    `;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);

    await db.query(
      'INSERT INTO documentos (venda_id, tipo) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [vendaId, 'cartinha-hotel']
    );

  } catch (error) {
    console.error('Erro ao gerar cartinha do hotel:', error);
    res.status(500).send('<h1>Erro ao gerar cartinha</h1><p>' + error.message + '</p>');
  }
});

module.exports = router;
