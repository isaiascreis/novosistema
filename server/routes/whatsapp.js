const express = require('express');
const router = express.Router();
const axios = require('axios');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const FormData = require('form-data');
const { spawn } = require('child_process');

const upload = multer({ dest: '/tmp/uploads/' });

// 📞 WebRTC para chamadas VoIP
const wrtc = require('@roamhq/wrtc');
const { RTCPeerConnection, RTCSessionDescription, nonstandard } = wrtc;
const { RTCAudioSource, RTCAudioSink } = nonstandard;

// 🚫 Phone Number IDs bloqueados (números de teste que causam problemas)
const BLOCKED_PHONE_NUMBER_IDS = ['823281037535923']; // 9291-1106

// 🗂️ Diretório para cache de mídias do WhatsApp
const MEDIA_CACHE_DIR = '/tmp/whatsapp_media';
if (!fs.existsSync(MEDIA_CACHE_DIR)) {
  fs.mkdirSync(MEDIA_CACHE_DIR, { recursive: true });
  console.log('📁 [CACHE] Diretório de cache de mídias criado:', MEDIA_CACHE_DIR);
}

// 🎙️ Armazenar conexões WebRTC ativas
const activeCalls = new Map();

// 🧹 Função para limpar recursos WebRTC de uma chamada
function limparRecursosWebRTC(callId) {
  const callData = activeCalls.get(callId);
  
  if (!callData) {
    console.log(`📞 [CLEANUP] Chamada ${callId} já foi limpa ou não existe`);
    return;
  }
  
  console.log(`🧹 [CLEANUP] Limpando recursos WebRTC para callId ${callId}...`);
  
  try {
    // Parar e fechar RTCAudioSink
    if (callData.audioSink) {
      try {
        callData.audioSink.stop();
        console.log(`✅ [CLEANUP] RTCAudioSink parado para callId ${callId}`);
      } catch (err) {
        console.warn(`⚠️ [CLEANUP] Erro ao parar audioSink:`, err.message);
      }
    }
    
    // Parar track de áudio
    if (callData.audioSource) {
      try {
        // RTCAudioSource não tem método stop, mas podemos limpar a referência
        console.log(`✅ [CLEANUP] RTCAudioSource desreferenciado para callId ${callId}`);
      } catch (err) {
        console.warn(`⚠️ [CLEANUP] Erro ao limpar audioSource:`, err.message);
      }
    }
    
    // Fechar RTCPeerConnection
    if (callData.pc) {
      try {
        callData.pc.close();
        console.log(`✅ [CLEANUP] RTCPeerConnection fechado para callId ${callId}`);
      } catch (err) {
        console.warn(`⚠️ [CLEANUP] Erro ao fechar pc:`, err.message);
      }
    }
    
    // Remover da Map
    activeCalls.delete(callId);
    console.log(`✅ [CLEANUP] Chamada ${callId} removida de activeCalls`);
    console.log(`📊 [CLEANUP] Chamadas ativas restantes: ${activeCalls.size}`);
    
  } catch (error) {
    console.error(`❌ [CLEANUP] Erro ao limpar recursos para callId ${callId}:`, error);
    // Mesmo com erro, remover da Map para evitar memory leak
    activeCalls.delete(callId);
  }
}

// ========== FUNÇÃO PARA GERAR SDP ANSWER COM WebRTC REAL ==========
async function gerarSDPAnswerComWebRTC(sdpOffer, callId, io) {
  console.log('📞 [WebRTC] Criando RTCPeerConnection...');
  
  // Criar peer connection
  const pc = new RTCPeerConnection({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  });
  
  // 🎵 Criar fonte de áudio para enviar para WhatsApp
  const audioSource = new RTCAudioSource();
  const track = audioSource.createTrack();
  pc.addTrack(track);
  
  // Armazenar conexão
  activeCalls.set(callId, { 
    pc, 
    audioSource,
    audioSink: null,
    io
  });
  
  console.log('📞 [WebRTC] Audio track adicionado');
  
  // 🔊 Capturar áudio RECEBIDO do WhatsApp e enviar para navegador
  pc.ontrack = (event) => {
    console.log('📞 [WebRTC] Audio track recebido do WhatsApp - iniciando ponte para navegador');
    const receivedTrack = event.track;
    
    // Criar sink para capturar áudio
    const audioSink = new RTCAudioSink(receivedTrack);
    const callData = activeCalls.get(callId);
    if (callData) {
      callData.audioSink = audioSink;
    }
    
    // Enviar áudio do WhatsApp para o navegador via Socket.IO
    let whatsappAudioPackets = 0;
    audioSink.ondata = (data) => {
      whatsappAudioPackets++;
      
      if (whatsappAudioPackets === 1) {
        console.log(`🎧 [AUDIO] Primeiro pacote de áudio recebido do WhatsApp`);
        console.log(`   CallID: ${callId}, Samples: ${data.samples.length}, Sample Rate: ${data.sampleRate}Hz`);
      }
      
      if (io) {
        // Converter Int16Array para array normal para transmissão
        const samplesArray = Array.from(data.samples);
        
        io.emit('whatsapp_audio_incoming', {
          callId,
          samples: samplesArray,
          sampleRate: data.sampleRate
        });
        
        // Log a cada 100 pacotes (~10 segundos)
        if (whatsappAudioPackets % 100 === 0) {
          console.log(`📥 [AUDIO] Recebidos ${whatsappAudioPackets} pacotes do WhatsApp (${data.samples.length} samples @ ${data.sampleRate}Hz)`);
        }
      } else {
        console.warn('⚠️ [AUDIO] Socket.IO não disponível para transmitir áudio');
      }
    };
    
    console.log('📞 [WebRTC] Ponte de áudio WhatsApp → Navegador configurada');
  };
  
  // Log de eventos ICE
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      console.log(`📞 [ICE] Candidate gerado para callId ${callId}:`, event.candidate.candidate.substring(0, 80) + '...');
    } else {
      console.log(`📞 [ICE] Todos os candidates gerados para callId ${callId}`);
    }
  };
  
  pc.oniceconnectionstatechange = () => {
    console.log(`📞 [ICE] Connection state para callId ${callId}:`, pc.iceConnectionState);
    
    if (pc.iceConnectionState === 'connected') {
      console.log(`✅ [ICE] Conexão estabelecida com sucesso para callId ${callId}!`);
    } else if (pc.iceConnectionState === 'failed') {
      console.error(`❌ [ICE] Falha na conexão para callId ${callId}`);
    } else if (pc.iceConnectionState === 'disconnected') {
      console.warn(`⚠️ [ICE] Desconectado para callId ${callId}`);
    }
  };
  
  pc.onconnectionstatechange = () => {
    console.log(`📞 [WebRTC] Connection state para callId ${callId}:`, pc.connectionState);
    
    if (pc.connectionState === 'connected') {
      console.log(`✅ [WebRTC] Conexão totalmente estabelecida para callId ${callId}!`);
    } else if (pc.connectionState === 'failed') {
      console.error(`❌ [WebRTC] Falha na conexão para callId ${callId}`);
      limparRecursosWebRTC(callId);
    } else if (pc.connectionState === 'closed') {
      console.log('📞 [WebRTC] Conexão fechada para callId', callId);
      limparRecursosWebRTC(callId);
    }
  };
  
  // Definir remote description (SDP offer do WhatsApp)
  console.log(`📞 [WebRTC] Definindo remote description (offer) para callId ${callId}...`);
  await pc.setRemoteDescription(new RTCSessionDescription({
    type: 'offer',
    sdp: sdpOffer
  }));
  console.log(`✅ [WebRTC] Remote description definida para callId ${callId}`);
  
  // Criar answer
  console.log(`📞 [WebRTC] Criando answer para callId ${callId}...`);
  const answer = await pc.createAnswer();
  console.log(`✅ [WebRTC] Answer criado para callId ${callId}`);
  
  console.log(`📞 [WebRTC] Definindo local description (answer) para callId ${callId}...`);
  await pc.setLocalDescription(answer);
  console.log(`✅ [WebRTC] Local description definida para callId ${callId}`);
  
  // Modificar SDP para compatibilidade com WhatsApp
  let sdpAnswer = answer.sdp;
  
  // Trocar a=setup:actpass para a=setup:active (OBRIGATÓRIO)
  const setupModified = sdpAnswer.includes('a=setup:actpass');
  sdpAnswer = sdpAnswer.replace(/a=setup:actpass/g, 'a=setup:active');
  
  console.log(`📞 [SDP] Modificações aplicadas para callId ${callId}:`);
  console.log(`   - a=setup:actpass → a=setup:active: ${setupModified ? 'SIM' : 'NÃO ENCONTRADO'}`);
  console.log(`📞 [WebRTC] Ponte bidirecional configurada para callId ${callId}`);
  console.log(`   ✓ Pronta para receber áudio do navegador via Socket.IO`);
  console.log(`   ✓ Pronta para enviar áudio do WhatsApp para navegador`);
  
  return sdpAnswer;
}

function converterOggParaMp3(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', [
      '-i', inputPath,
      '-codec:a', 'libmp3lame',
      '-qscale:a', '2',
      '-y',
      outputPath
    ]);

    let stderr = '';

    ffmpeg.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    ffmpeg.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        console.error('❌ [FFmpeg] Stderr:', stderr);
        reject(new Error(`FFmpeg exited with code ${code}`));
      }
    });

    const timeout = setTimeout(() => {
      ffmpeg.kill();
      reject(new Error('FFmpeg timeout after 30 seconds'));
    }, 30000);

    ffmpeg.on('error', (err) => {
      clearTimeout(timeout);
      reject(new Error(`Failed to start FFmpeg: ${err.message}`));
    });

    ffmpeg.on('exit', () => clearTimeout(timeout));
  });
}

async function baixarECacherarMidia(mediaId, whatsappToken, tipoMidia = 'audio') {
  try {
    const icones = {
      audio: '🎵',
      image: '📷',
      video: '🎥',
      document: '📄'
    };
    const icone = icones[tipoMidia] || '📦';
    
    console.log(`${icone} [${tipoMidia.toUpperCase()}] Iniciando download automático - Media ID: ${mediaId}`);
    
    const extensionMap = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'video/mp4': '.mp4',
      'audio/ogg': '.mp3',
      'audio/mpeg': '.mp3',
      'audio/mp4': '.mp3',
      'application/pdf': '.pdf',
      'application/msword': '.doc',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx'
    };

    console.log(`🔍 [${tipoMidia.toUpperCase()}] Buscando URL no WhatsApp API...`);
    const mediaResponse = await axios.get(
      `https://graph.facebook.com/v18.0/${mediaId}`,
      {
        headers: {
          'Authorization': `Bearer ${whatsappToken}`
        },
        timeout: 30000
      }
    );

    const mediaUrl = mediaResponse.data.url;
    let mimeType = mediaResponse.data.mime_type;
    
    let extension = extensionMap[mimeType];
    if (!extension && mimeType && mimeType.startsWith('audio/ogg')) {
      extension = '.mp3';
      mimeType = 'audio/ogg';
    }
    if (!extension) {
      extension = '.bin';
    }
    
    const finalFileName = `${mediaId}${extension}`;
    const finalFilePath = path.join(MEDIA_CACHE_DIR, finalFileName);
    
    if (fs.existsSync(finalFilePath)) {
      console.log(`✅ [${tipoMidia.toUpperCase()}] Mídia já está em cache: ${finalFileName}`);
      return finalFileName;
    }
    
    console.log(`📦 [${tipoMidia.toUpperCase()}] Tipo: ${mimeType}`);
    console.log(`⬇️ [${tipoMidia.toUpperCase()}] Baixando arquivo...`);

    const fileResponse = await axios.get(mediaUrl, {
      headers: {
        'Authorization': `Bearer ${whatsappToken}`
      },
      responseType: 'arraybuffer',
      timeout: 60000
    });

    console.log(`✅ [${tipoMidia.toUpperCase()}] Arquivo baixado - ${fileResponse.data.length} bytes`);

    if (tipoMidia === 'audio' && (mimeType === 'audio/ogg' || mimeType === 'audio/ogg; codecs=opus')) {
      const tempOggPath = path.join(MEDIA_CACHE_DIR, `${mediaId}_temp.ogg`);
      fs.writeFileSync(tempOggPath, fileResponse.data);
      console.log(`💾 [ÁUDIO] Arquivo temporário salvo: ${mediaId}_temp.ogg`);

      console.log(`🔄 [ÁUDIO] Convertendo OGG para MP3...`);
      await converterOggParaMp3(tempOggPath, finalFilePath);
      console.log(`✅ [ÁUDIO] Conversão concluída: ${finalFileName}`);

      fs.unlinkSync(tempOggPath);
      console.log(`🗑️ [ÁUDIO] Arquivo temporário removido`);
    } else {
      fs.writeFileSync(finalFilePath, fileResponse.data);
      console.log(`💾 [${tipoMidia.toUpperCase()}] Arquivo salvo: ${finalFileName}`);
    }

    console.log(`🎉 [${tipoMidia.toUpperCase()}] Download e cache concluídos com sucesso!`);
    return finalFileName;

  } catch (error) {
    console.error(`❌ [${tipoMidia.toUpperCase()}] Erro ao baixar/cachear:`, error.message);
    if (error.response) {
      console.error(`❌ [${tipoMidia.toUpperCase()}] Status:`, error.response.status);
      console.error(`❌ [${tipoMidia.toUpperCase()}] Dados:`, JSON.stringify(error.response.data, null, 2));
    }
    throw error;
  }
}

function normalizarNumeroWhatsApp(numero) {
  if (!numero) return null;
  
  // Verificar se tinha + no início (indica número internacional explícito)
  const tinhaPlus = numero.toString().trim().startsWith('+');
  
  const numeroLimpo = numero.toString().replace(/\D/g, '');
  
  // Lista de DDIs internacionais conhecidos (não-Brasil)
  const ddisInternacionais = [
    '1',    // EUA/Canadá (11 dígitos: 1 + 10)
    '7',    // Rússia
    '20',   // Egito
    '27',   // África do Sul
    '30',   // Grécia
    '31',   // Holanda
    '32',   // Bélgica
    '33',   // França
    '34',   // Espanha (11 dígitos: 34 + 9)
    '36',   // Hungria
    '39',   // Itália
    '40',   // Romênia
    '41',   // Suíça
    '43',   // Áustria
    '44',   // Reino Unido (11-12 dígitos)
    '45',   // Dinamarca
    '46',   // Suécia
    '47',   // Noruega
    '48',   // Polônia
    '49',   // Alemanha
    '51',   // Peru
    '52',   // México
    '53',   // Cuba
    '54',   // Argentina (12-13 dígitos: 54 + 11)
    '56',   // Chile
    '57',   // Colômbia
    '58',   // Venezuela
    '60',   // Malásia
    '61',   // Austrália
    '62',   // Indonésia
    '63',   // Filipinas
    '64',   // Nova Zelândia
    '65',   // Singapura
    '66',   // Tailândia
    '81',   // Japão
    '82',   // Coreia do Sul
    '84',   // Vietnã
    '86',   // China
    '90',   // Turquia
    '91',   // Índia
    '92',   // Paquistão
    '93',   // Afeganistão
    '94',   // Sri Lanka
    '95',   // Myanmar
    '98',   // Irã
    '212',  // Marrocos
    '213',  // Argélia
    '216',  // Tunísia
    '218',  // Líbia
    '220',  // Gâmbia
    '221',  // Senegal
    '222',  // Mauritânia
    '223',  // Mali
    '224',  // Guiné
    '225',  // Costa do Marfim
    '226',  // Burkina Faso
    '227',  // Níger
    '228',  // Togo
    '229',  // Benin
    '230',  // Maurício
    '231',  // Libéria
    '232',  // Serra Leoa
    '233',  // Gana
    '234',  // Nigéria
    '235',  // Chade
    '236',  // República Centro-Africana
    '237',  // Camarões
    '238',  // Cabo Verde
    '239',  // São Tomé e Príncipe
    '240',  // Guiné Equatorial
    '241',  // Gabão
    '242',  // Congo
    '243',  // RD Congo
    '244',  // Angola
    '245',  // Guiné-Bissau
    '246',  // Diego Garcia
    '248',  // Seychelles
    '249',  // Sudão
    '250',  // Ruanda
    '251',  // Etiópia
    '252',  // Somália
    '253',  // Djibuti
    '254',  // Quênia
    '255',  // Tanzânia
    '256',  // Uganda
    '257',  // Burundi
    '258',  // Moçambique
    '260',  // Zâmbia
    '261',  // Madagascar
    '262',  // Reunião/Mayotte
    '263',  // Zimbábue
    '264',  // Namíbia
    '265',  // Malawi
    '266',  // Lesoto
    '267',  // Botsuana
    '268',  // Suazilândia
    '269',  // Comores
    '290',  // Santa Helena
    '291',  // Eritreia
    '297',  // Aruba
    '298',  // Ilhas Faroé
    '299',  // Groenlândia
    '350',  // Gibraltar
    '351',  // Portugal (12 dígitos: 351 + 9)
    '352',  // Luxemburgo
    '353',  // Irlanda
    '354',  // Islândia
    '355',  // Albânia
    '356',  // Malta
    '357',  // Chipre
    '358',  // Finlândia
    '359',  // Bulgária
    '370',  // Lituânia
    '371',  // Letônia
    '372',  // Estônia
    '373',  // Moldávia
    '374',  // Armênia
    '375',  // Belarus
    '376',  // Andorra
    '377',  // Mônaco
    '378',  // San Marino
    '380',  // Ucrânia
    '381',  // Sérvia
    '382',  // Montenegro
    '383',  // Kosovo
    '385',  // Croácia
    '386',  // Eslovênia
    '387',  // Bósnia
    '389',  // Macedônia do Norte
    '420',  // República Tcheca
    '421',  // Eslováquia
    '423',  // Liechtenstein
    '500',  // Ilhas Malvinas
    '501',  // Belize
    '502',  // Guatemala
    '503',  // El Salvador
    '504',  // Honduras
    '505',  // Nicarágua
    '506',  // Costa Rica
    '507',  // Panamá
    '508',  // São Pedro e Miquelão
    '509',  // Haiti
    '590',  // Guadalupe
    '591',  // Bolívia
    '592',  // Guiana
    '593',  // Equador
    '594',  // Guiana Francesa
    '595',  // Paraguai
    '596',  // Martinica
    '597',  // Suriname
    '598',  // Uruguai
    '599',  // Antilhas Holandesas
    '670',  // Timor Leste
    '672',  // Ilha Norfolk
    '673',  // Brunei
    '674',  // Nauru
    '675',  // Papua Nova Guiné
    '676',  // Tonga
    '677',  // Ilhas Salomão
    '678',  // Vanuatu
    '679',  // Fiji
    '680',  // Palau
    '681',  // Wallis e Futuna
    '682',  // Ilhas Cook
    '683',  // Niue
    '685',  // Samoa
    '686',  // Kiribati
    '687',  // Nova Caledônia
    '688',  // Tuvalu
    '689',  // Polinésia Francesa
    '690',  // Tokelau
    '691',  // Micronésia
    '692',  // Ilhas Marshall
    '850',  // Coreia do Norte
    '852',  // Hong Kong
    '853',  // Macau
    '855',  // Camboja
    '856',  // Laos
    '880',  // Bangladesh
    '886',  // Taiwan
    '960',  // Maldivas
    '961',  // Líbano
    '962',  // Jordânia
    '963',  // Síria
    '964',  // Iraque
    '965',  // Kuwait
    '966',  // Arábia Saudita
    '967',  // Iêmen
    '968',  // Omã
    '970',  // Palestina
    '971',  // Emirados Árabes
    '972',  // Israel
    '973',  // Bahrein
    '974',  // Qatar
    '975',  // Butão
    '976',  // Mongólia
    '977',  // Nepal
    '992',  // Tajiquistão
    '993',  // Turcomenistão
    '994',  // Azerbaijão
    '995',  // Geórgia
    '996',  // Quirguistão
    '998'   // Uzbequistão
  ];
  
  // Verifica se começa com DDI internacional conhecido (não-Brasil)
  for (const ddi of ddisInternacionais) {
    if (numeroLimpo.startsWith(ddi)) {
      // Casos especiais de conflito DDI vs DDD brasileiro:
      
      // DDI 1 (EUA/Canadá): conflita com DDD 11-19 brasileiro
      if (ddi === '1') {
        // Se tinha + no início, é definitivamente internacional
        if (tinhaPlus) {
          return numeroLimpo;
        }
        
        // Se NÃO tinha +, verificar se pode ser brasileiro
        if (numeroLimpo.length === 10 || numeroLimpo.length === 11) {
          // Assumir que é brasileiro (DDD 1X) se não teve +
          return '55' + numeroLimpo;
        }
      }
      
      // É número internacional, retornar como está
      return numeroLimpo;
    }
  }
  
  // Se começa com 55 (Brasil), retornar como está
  if (numeroLimpo.startsWith('55')) {
    return numeroLimpo;
  }
  
  // Se é número brasileiro sem DDI (10 ou 11 dígitos), adicionar DDI 55
  if (numeroLimpo.length === 11) {
    // 11 dígitos: DDD (2) + 9 + número (8) - já está correto
    return '55' + numeroLimpo;
  }
  
  if (numeroLimpo.length === 10) {
    // 10 dígitos: DDD (2) + número antigo sem 9 (8) - precisa adicionar o 9
    const ddd = numeroLimpo.substring(0, 2);
    const numero = numeroLimpo.substring(2);
    const numeroComNove = ddd + '9' + numero; // Adiciona o 9 do celular
    console.log(`📱 [NORMALIZAÇÃO] Número antigo detectado: ${numeroLimpo} -> ${numeroComNove} (adicionado o 9)`);
    return '55' + numeroComNove;
  }
  
  // Qualquer outro formato, retornar como está
  return numeroLimpo;
}

/**
 * Gera variantes do número WhatsApp (com/sem 9º dígito) para detectar duplicatas
 * Números brasileiros antigos podem estar salvos com ou sem o 9, precisamos detectar ambos
 * 
 * Exemplo:
 * - Input: 5562991767571 → Output: ['5562991767571', '556291767571']
 * - Input: 556291767571 → Output: ['556291767571', '5562991767571']
 */
function gerarVariantesNumero(numero) {
  if (!numero) return [null];
  
  const numeroNormalizado = normalizarNumeroWhatsApp(numero);
  
  // Se não é brasileiro, retornar apenas o número normalizado
  if (!numeroNormalizado || !numeroNormalizado.startsWith('55')) {
    return [numeroNormalizado];
  }
  
  // Verificar o tamanho para detectar se tem o 9
  const ddi = numeroNormalizado.substring(0, 2); // '55'
  const ddd = numeroNormalizado.substring(2, 4); // Ex: '62'
  const resto = numeroNormalizado.substring(4); // Ex: '991767571' ou '91767571'
  
  // Se tem 13 dígitos (55 + 2 DDD + 1 nove + 8 resto = 13)
  if (numeroNormalizado.length === 13 && resto.startsWith('9')) {
    const comNove = numeroNormalizado; // 5562991767571
    const semNove = ddi + ddd + resto.substring(1); // 556291767571 (remove o 9)
    return [comNove, semNove];
  }
  
  // Se tem 12 dígitos (55 + 2 DDD + 8 resto = 12) - número antigo sem o 9
  if (numeroNormalizado.length === 12) {
    const semNove = numeroNormalizado; // 556291767571
    const comNove = ddi + ddd + '9' + resto; // 5562991767571 (adiciona o 9)
    return [semNove, comNove];
  }
  
  // Caso não se encaixe nos padrões, retornar apenas o normalizado
  return [numeroNormalizado];
}

/**
 * Busca conversa de forma inteligente por qualquer variante do número + linha telefônica
 * Detecta automaticamente conversas duplicadas com números com/sem o 9º dígito
 * Permite múltiplas conversas do mesmo cliente em diferentes linhas
 * 
 * @param {string} numeroWhatsapp - Número WhatsApp recebido do webhook
 * @param {string} phoneNumberId - ID da linha telefônica que recebeu a mensagem (opcional)
 * @returns {Object} Resultado da query com a conversa encontrada ou vazio
 */
async function buscarConversaPorVariantes(numeroWhatsapp, phoneNumberId = null) {
  console.log(`🔍 [BUSCA INTELIGENTE] Procurando conversa para: ${numeroWhatsapp} | Linha: ${phoneNumberId || 'qualquer'}`);
  
  // Gerar variantes do número (com/sem o 9)
  const variantes = gerarVariantesNumero(numeroWhatsapp);
  console.log(`📋 [BUSCA INTELIGENTE] Variantes geradas:`, variantes);
  
  let resultado;
  
  if (phoneNumberId) {
    // Primeiro: tentar buscar conversa com phone_number_id específico
    console.log(`🎯 [BUSCA PASSO 1] Buscando na linha específica: ${phoneNumberId}`);
    resultado = await db.query(
      `SELECT * FROM conversas 
       WHERE numero_whatsapp = ANY($1::varchar[]) 
       AND phone_number_id = $2
       ORDER BY criado_em ASC LIMIT 1`,
      [variantes, phoneNumberId]
    );
    
    // Fallback: se não encontrou, buscar conversas antigas (phone_number_id = NULL)
    if (resultado.rows.length === 0) {
      console.log(`⚠️ [BUSCA PASSO 2] Não encontrado na linha específica. Buscando conversas antigas (phone_number_id = NULL)...`);
      resultado = await db.query(
        `SELECT * FROM conversas 
         WHERE numero_whatsapp = ANY($1::varchar[]) 
         AND phone_number_id IS NULL
         ORDER BY criado_em ASC LIMIT 1`,
        [variantes]
      );
      
      // Se encontrou uma conversa antiga, atualizar o phone_number_id dela
      if (resultado.rows.length > 0) {
        const conversaAntiga = resultado.rows[0];
        console.log(`🔄 [MIGRAÇÃO] Conversa antiga encontrada (ID: ${conversaAntiga.id}). Atualizando phone_number_id para ${phoneNumberId}...`);
        
        await db.query(
          `UPDATE conversas SET phone_number_id = $1 WHERE id = $2`,
          [phoneNumberId, conversaAntiga.id]
        );
        
        // Atualizar o objeto resultado para refletir a mudança
        resultado.rows[0].phone_number_id = phoneNumberId;
        console.log(`✅ [MIGRAÇÃO] phone_number_id atualizado com sucesso!`);
      }
    }
  } else {
    // Se phoneNumberId não foi fornecido, buscar conversas antigas
    console.log(`🎯 [BUSCA] Buscando em conversas sem linha definida (antigas)`);
    resultado = await db.query(
      `SELECT * FROM conversas 
       WHERE numero_whatsapp = ANY($1::varchar[]) 
       AND phone_number_id IS NULL
       ORDER BY criado_em ASC LIMIT 1`,
      [variantes]
    );
  }
  
  if (resultado.rows.length > 0) {
    const conversa = resultado.rows[0];
    console.log(`✅ [BUSCA INTELIGENTE] Conversa encontrada! ID: ${conversa.id}, Número: ${conversa.numero_whatsapp}, Linha: ${conversa.phone_number_id || 'N/A'}`);
    
    // Se o número salvo for diferente do recebido, logar para informação
    if (conversa.numero_whatsapp !== numeroWhatsapp) {
      console.log(`📌 [BUSCA INTELIGENTE] Variante detectada! Salvo: ${conversa.numero_whatsapp}, Recebido: ${numeroWhatsapp}`);
    }
  } else {
    console.log(`❌ [BUSCA INTELIGENTE] Nenhuma conversa encontrada para as variantes ${phoneNumberId ? `na linha ${phoneNumberId}` : 'sem linha'}`);
  }
  
  return resultado;
}

function validarNumeroBrasileiro(numeroNormalizado) {
  if (!numeroNormalizado) {
    return { valido: false, erro: 'Número não fornecido' };
  }
  
  // Verifica se é número brasileiro (começa com 55)
  if (!numeroNormalizado.startsWith('55')) {
    // Não é brasileiro, não aplica validação do 9
    return { valido: true };
  }
  
  // É brasileiro - validar formato
  // Formato esperado: 55 + DDD (2 dígitos) + 9 + resto do número (8 dígitos) = 13 dígitos total
  
  if (numeroNormalizado.length !== 13) {
    // Tentar extrair DDD mesmo se número estiver incorreto (para mensagem de erro mais útil)
    const dddParcial = numeroNormalizado.length >= 4 ? numeroNormalizado.substring(2, 4) : '??';
    const restante = numeroNormalizado.length >= 5 ? numeroNormalizado.substring(4) : numeroNormalizado.substring(2);
    
    return { 
      valido: false, 
      erro: `Número brasileiro inválido: deve ter 13 dígitos (55 + DDD + 9 + 8 dígitos).\n\n` +
            `Número informado: +55 ${dddParcial} ${restante} (${numeroNormalizado.length} dígitos)\n` +
            `Formato correto: +55 ${dddParcial} 9XXXXXXXX (13 dígitos)\n\n` +
            `Exemplo: +55 64 992489263`
    };
  }
  
  // Extrair DDD (posições 2 e 3 após o 55)
  const ddd = numeroNormalizado.substring(2, 4);
  
  // Extrair o terceiro dígito após o DDD (posição 4)
  const terceiroDigito = numeroNormalizado.charAt(4);
  
  // Validar que o terceiro dígito é 9
  if (terceiroDigito !== '9') {
    return { 
      valido: false, 
      erro: `Número brasileiro inválido: para números brasileiros (+55), é obrigatório incluir o dígito 9 após o DDD.\n\n` +
            `Número informado: +55 ${ddd} ${numeroNormalizado.substring(4)}\n` +
            `Formato correto: +55 ${ddd} 9XXXXXXXX\n\n` +
            `Exemplo: +55 64 992489263 (e não +55 64 92489263)`
    };
  }
  
  return { valido: true };
}

function interpretarErroWhatsApp(errorCode, errorMessage) {
  const erros = {
    131026: {
      titulo: 'Mensagem Não Entregue',
      mensagem: 'A mensagem não pôde ser entregue ao destinatário.',
      causas: [
        'Número não tem WhatsApp',
        'DDI (código do país) incorreto ou ausente',
        'Cliente bloqueou sua empresa',
        'WhatsApp desatualizado',
        'Limite de mensagens atingido'
      ],
      sugestoes: [
        'Verifique se o número está correto e ativo no WhatsApp',
        'Para números internacionais: use DDI completo (ex: 1202555XXXX para EUA, 351912XXXXXX para Portugal)',
        'Para números brasileiros: pode usar só DDD+número (ex: 62999XXXXXX)',
        'Confirme que o cliente não bloqueou sua empresa',
        'Considere marcar este número como inválido'
      ],
      acao: 'marcar_invalido'
    },
    132012: {
      titulo: 'Parâmetros do Template Incorretos',
      mensagem: 'Os parâmetros da mensagem template não correspondem ao formato aprovado.',
      causas: [
        'Número de variáveis incorreto',
        'Tipo de mídia incorreto (esperava imagem, recebeu texto)',
        'Parâmetros fora de ordem'
      ],
      sugestoes: [
        'Verifique o template aprovado no WhatsApp Manager',
        'Confirme que está enviando o número correto de variáveis',
        'Use mensagem de texto simples dentro da janela de 24h'
      ],
      acao: 'usar_texto'
    },
    131030: {
      titulo: 'Janela de 24 Horas Expirada',
      mensagem: 'Não é possível enviar mensagens de texto livre. Use templates aprovados.',
      causas: [
        'Última mensagem do cliente foi há mais de 24 horas',
        'Tentando enviar texto livre fora da janela'
      ],
      sugestoes: [
        'Use o botão 📋 verde para enviar mensagens template',
        'Peça ao cliente para iniciar uma conversa',
        'Aguarde resposta do cliente para reabrir janela de 24h'
      ],
      acao: 'usar_template'
    },
    131047: {
      titulo: 'Número Inválido',
      mensagem: 'O número do WhatsApp fornecido é inválido.',
      causas: [
        'Formato de número incorreto',
        'Número não existe',
        'DDI (código do país) ou DDD incorreto'
      ],
      sugestoes: [
        'Brasil: use DDD+número (ex: 62999XXXXXX) ou DDI completo (5562999XXXXXX)',
        'Internacional: use DDI+número completo (ex: 1202555XXXX para EUA)',
        'Exemplos válidos: 5511999999999 (BR), 351912345678 (PT), 12025551234 (EUA)',
        'Confirme o número com o cliente',
        'Marque este contato como inválido se correto'
      ],
      acao: 'marcar_invalido'
    },
    131049: {
      titulo: 'Mensagem Bloqueada - Engajamento Saudável',
      mensagem: 'Mensagem não entregue para manter engajamento saudável do ecossistema WhatsApp.',
      causas: [
        'Janela de 24 horas expirada (última resposta do cliente foi há mais de 24h)',
        'Cliente nunca iniciou conversa com sua empresa',
        'Cliente bloqueou sua empresa ou número inválido',
        'Padrão de spam detectado pelo WhatsApp',
        'Cliente atingiu limite de mensagens marketing/promocionais'
      ],
      sugestoes: [
        '🔑 Use templates aprovados para mensagens fora da janela de 24h',
        '⏰ Aguarde o cliente iniciar conversa ou responder',
        '📋 Verifique se o número está correto e ativo',
        '🚫 Evite envio excessivo ou padrões de spam',
        '✅ Use mensagens de serviço ao invés de marketing quando possível'
      ],
      acao: 'usar_template_ou_aguardar'
    }
  };

  const erro = erros[errorCode] || {
    titulo: 'Erro ao Enviar Mensagem',
    mensagem: errorMessage || `Erro desconhecido (código ${errorCode})`,
    causas: ['Erro não catalogado'],
    sugestoes: ['Tente novamente em alguns minutos', 'Entre em contato com o suporte técnico'],
    acao: null
  };

  return {
    codigo: errorCode,
    ...erro
  };
}

// Função auxiliar para distribuição automática round-robin
async function atribuirAtendenteAutomatico() {
  try {
    console.log('');
    console.log('🔄 ========================================');
    console.log('🔄 INICIANDO DISTRIBUIÇÃO AUTOMÁTICA');
    console.log('🔄 ========================================');
    
    // 🟢 Buscar APENAS atendentes ONLINE (conectados ao chat) com detalhes completos
    const atendentes = await db.query(
      `SELECT DISTINCT u.id, u.nome, u.cargo
       FROM usuarios u
       INNER JOIN usuarios_online uo ON u.id = uo.usuario_id
       WHERE u.ativo = true 
       AND u.cargo IN ('Vendedor', 'Supervisor', 'vendedor', 'supervisor')
       ORDER BY u.id ASC`
    );
    
    console.log(`📊 Total de atendentes ONLINE encontrados: ${atendentes.rows.length}`);
    
    if (atendentes.rows.length === 0) {
      console.log('⚠️ ========================================');
      console.log('⚠️ NENHUM ATENDENTE ONLINE');
      console.log('⚠️ ========================================');
      console.log('❌ Não há vendedores ou supervisores conectados ao chat');
      console.log('📋 A conversa será criada SEM atendente');
      console.log('📋 Ficará aguardando até que alguém entre no chat');
      console.log('⚠️ ========================================');
      console.log('');
      return null;
    }
    
    // Exibir lista completa de atendentes online
    console.log('👥 ATENDENTES ONLINE:');
    atendentes.rows.forEach((atendente, index) => {
      console.log(`   ${index + 1}. ID ${atendente.id} - ${atendente.nome} (${atendente.cargo})`);
    });
    console.log('');
    
    // Buscar último atendente que recebeu atribuição
    const ultimoConfig = await db.query(
      'SELECT valor FROM config_sistema WHERE chave = $1',
      ['ultimo_atendente_distribuido']
    );
    
    const ultimoAtendenteId = parseInt(ultimoConfig.rows[0]?.valor || '0');
    console.log(`📌 Último atendente que recebeu conversa: ID ${ultimoAtendenteId}`);
    
    // Encontrar índice do último atendente na lista atual
    const ultimoIndex = atendentes.rows.findIndex(a => a.id === ultimoAtendenteId);
    
    if (ultimoIndex === -1) {
      console.log(`⚠️ Último atendente (ID ${ultimoAtendenteId}) NÃO está mais online`);
      console.log(`🔄 Reiniciando distribuição do primeiro atendente da lista`);
    } else {
      console.log(`✅ Último atendente encontrado na posição ${ultimoIndex + 1} da lista`);
    }
    
    // Próximo atendente (round-robin cíclico)
    const proximoIndex = (ultimoIndex + 1) % atendentes.rows.length;
    const proximoAtendente = atendentes.rows[proximoIndex];
    
    console.log('');
    console.log('🎯 CÁLCULO ROUND-ROBIN:');
    console.log(`   Índice anterior: ${ultimoIndex === -1 ? 'N/A' : ultimoIndex}`);
    console.log(`   Próximo índice: ${proximoIndex}`);
    console.log(`   Total de atendentes: ${atendentes.rows.length}`);
    console.log(`   Fórmula: (${ultimoIndex} + 1) % ${atendentes.rows.length} = ${proximoIndex}`);
    console.log('');
    
    // Atualizar configuração usando UPSERT para garantir persistência
    await db.query(
      `INSERT INTO config_sistema (chave, valor, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (chave) 
       DO UPDATE SET valor = EXCLUDED.valor, updated_at = NOW()`,
      ['ultimo_atendente_distribuido', proximoAtendente.id.toString()]
    );
    
    console.log('✅ ========================================');
    console.log('✅ DISTRIBUIÇÃO CONCLUÍDA');
    console.log('✅ ========================================');
    console.log(`🎯 Atendente selecionado: ID ${proximoAtendente.id} - ${proximoAtendente.nome} (${proximoAtendente.cargo})`);
    console.log(`💾 Configuração atualizada: ultimo_atendente_distribuido = ${proximoAtendente.id}`);
    console.log('✅ ========================================');
    console.log('');
    
    return proximoAtendente.id;
  } catch (error) {
    console.error('❌ ========================================');
    console.error('❌ ERRO NA DISTRIBUIÇÃO AUTOMÁTICA');
    console.error('❌ ========================================');
    console.error('Erro:', error);
    console.error('Stack:', error.stack);
    console.error('❌ ========================================');
    console.log('');
    return null;
  }
}

// Função auxiliar para determinar quais usuários devem receber notificação
async function obterUsuariosParaNotificacao(conversa) {
  console.log('🔍 DEBUG obterUsuariosParaNotificacao: Iniciando...');
  const usuariosNotificacao = [];
  
  // Se há atendente atribuído, adicionar
  if (conversa.atendente_id) {
    console.log('✅ Atendente encontrado:', conversa.atendente_id);
    usuariosNotificacao.push(conversa.atendente_id);
    
    // Se o atendente é vendedor, notificar também o supervisor dele
    const atendente = await db.query(
      'SELECT cargo, supervisor_id FROM usuarios WHERE id = $1',
      [conversa.atendente_id]
    );
    
    if (atendente.rows.length > 0) {
      const { cargo, supervisor_id } = atendente.rows[0];
      const cargoLower = cargo ? cargo.toLowerCase() : '';
      
      if (cargoLower === 'vendedor' && supervisor_id) {
        if (!usuariosNotificacao.includes(supervisor_id)) {
          usuariosNotificacao.push(supervisor_id);
          console.log('  📌 Supervisor do vendedor adicionado:', supervisor_id);
        }
      }
    }
  } else {
    console.log('⚠️ Sem atendente atribuído');
  }
  
  // Buscar todos os diretores (sempre recebem todas as notificações)
  console.log('🔍 Buscando diretores com cargo = "Diretor" e ativo = true...');
  const diretores = await db.query(
    'SELECT id FROM usuarios WHERE cargo = $1 AND ativo = true',
    ['Diretor']
  );
  console.log(`✅ ${diretores.rows.length} diretor(es) encontrado(s):`, diretores.rows);
  
  diretores.rows.forEach(dir => {
    if (!usuariosNotificacao.includes(dir.id)) {
      usuariosNotificacao.push(dir.id);
      console.log('  📌 Diretor adicionado:', dir.id);
    }
  });
  
  console.log('✅ Total de usuários para notificar:', usuariosNotificacao);
  return usuariosNotificacao;
}

router.get('/webhook', (req, res) => {
  const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'mondial_turismo_2024';
  
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode && token === VERIFY_TOKEN) {
    console.log('Webhook verificado com sucesso!');
    res.status(200).send(challenge);
  } else {
    console.error('Falha na verificação do webhook');
    res.sendStatus(403);
  }
});

router.post('/webhook', async (req, res) => {
  try {
    console.log('');
    console.log('🔔 ========== WEBHOOK RECEBIDO ==========');
    console.log('📅 Timestamp:', new Date().toLocaleString('pt-BR'));
    console.log('📦 Body completo:', JSON.stringify(req.body, null, 2));
    console.log('🌐 Headers:', JSON.stringify(req.headers, null, 2));

    const body = req.body;
    const io = req.app.get('io');
    console.log('🔌 Socket.IO disponível?', !!io);

    if (body.object === 'whatsapp_business_account') {
      console.log('✅ Objeto WhatsApp Business reconhecido');
      const entries = body.entry || [];
      console.log(`📨 ${entries.length} entrada(s) no webhook`);

      for (const entry of entries) {
        const changes = entry.changes || [];
        console.log(`🔄 ${changes.length} mudança(s) encontrada(s)`);

        for (const change of changes) {
          if (change.field === 'messages') {
            console.log('✉️ Campo "messages" detectado');
            const value = change.value;
            const messages = value.messages || [];
            const statuses = value.statuses || [];

            console.log(`📬 ${messages.length} mensagem(ns), 📊 ${statuses.length} status`);

            for (const message of messages) {
              console.log(`📥 Processando mensagem ${message.id} de ${message.from}`);
              await processarMensagemRecebida(message, value, io);
            }

            for (const status of statuses) {
              console.log(`📊 Processando status ${status.id}: ${status.status}`);
              await processarStatusMensagem(status, io);
            }
          } else if (change.field === 'calls') {
            console.log('📞 Campo "calls" detectado');
            const value = change.value;
            const calls = value.calls || [];
            
            console.log(`📞 ${calls.length} evento(s) de chamada`);
            
            for (const call of calls) {
              console.log(`📞 Processando chamada ${call.id}: ${call.status}`);
              await processarEventoChamada(call, value, io);
            }
          } else {
            console.log(`⚠️ Campo ignorado: ${change.field}`);
          }
        }
      }
    } else {
      console.log('⚠️ Objeto não reconhecido:', body.object);
    }

    console.log('✅ Webhook processado com sucesso');
    console.log('========================================');
    console.log('');
    res.sendStatus(200);
  } catch (error) {
    console.error('❌ ERRO ao processar webhook:', error);
    console.error('Stack:', error.stack);
    res.sendStatus(500);
  }
});

async function processarMensagemRecebida(message, value, io) {
  try {
    // 📞 CAPTURAR PHONE_NUMBER_ID (qual telefone da empresa recebeu a mensagem)
    const phoneNumberId = value.metadata?.phone_number_id || null;
    const displayPhoneNumber = value.metadata?.display_phone_number || null;
    
    console.log(`📞 Phone Number ID: ${phoneNumberId}`);
    console.log(`📱 Display Phone: ${displayPhoneNumber}`);
    
    // 🚫 BLOQUEIO: Descartar mensagens de números bloqueados
    if (phoneNumberId && BLOCKED_PHONE_NUMBER_IDS.includes(phoneNumberId)) {
      console.log(`🚫 ========== MENSAGEM BLOQUEADA ==========`);
      console.log(`❌ Phone Number ID ${phoneNumberId} está na lista de bloqueados`);
      console.log(`📱 Número de teste: ${displayPhoneNumber}`);
      console.log(`✅ Mensagem descartada sem processar`);
      console.log(`==========================================`);
      return; // Sai da função sem processar
    }
    
    // 🔴 IMPORTANTE: Usar EXATAMENTE o número que o WhatsApp enviou (wa_id)
    // NÃO normalizar! O WhatsApp já envia o ID correto da conta
    const numeroWhatsapp = message.from;
    console.log(`📱 WhatsApp ID (wa_id): ${numeroWhatsapp}`);
    console.log(`📋 Tipo de mensagem: ${message.type}`);
    
    let conteudo = '';
    
    if (message.type === 'text') {
      conteudo = message.text?.body || '';
    } else if (message.type === 'interactive') {
      if (message.interactive?.type === 'button_reply') {
        conteudo = message.interactive?.button_reply?.title || message.interactive?.button_reply?.id || '';
      } else if (message.interactive?.type === 'list_reply') {
        conteudo = message.interactive?.list_reply?.title || message.interactive?.list_reply?.id || '';
      }
    } else if (message.type === 'button') {
      conteudo = message.button?.text || message.button?.payload || '';
    } else if (message.type === 'image') {
      conteudo = message.image?.caption || '📷 Imagem';
    } else if (message.type === 'video') {
      conteudo = message.video?.caption || '🎥 Vídeo';
    } else if (message.type === 'audio') {
      conteudo = '🎤 Áudio';
    } else if (message.type === 'voice') {
      conteudo = '🎙️ Mensagem de voz';
    } else if (message.type === 'document') {
      const fileName = message.document?.filename || 'arquivo';
      conteudo = `📄 ${fileName}`;
    } else if (message.type === 'sticker') {
      conteudo = '🎨 Sticker';
    } else if (message.type === 'location') {
      const lat = message.location?.latitude || '';
      const lon = message.location?.longitude || '';
      const name = message.location?.name || '';
      conteudo = name ? `📍 ${name}` : `📍 Localização (${lat}, ${lon})`;
    } else if (message.type === 'contacts') {
      const numContacts = message.contacts?.length || 1;
      const primeiroContato = message.contacts?.[0];
      const nomeContato = primeiroContato?.name?.formatted_name || primeiroContato?.name?.first_name || 'Sem nome';
      conteudo = numContacts > 1 ? `👤 ${numContacts} contato(s)` : `👤 ${nomeContato}`;
    } else if (message.type === 'reaction') {
      conteudo = `${message.reaction?.emoji || '❤️'} (reação)`;
    } else {
      // Fallback para tipos desconhecidos
      conteudo = `📱 Mensagem (${message.type})`;
    }
    
    const whatsappMessageId = message.id;
    const tipo = message.type;
    const timestampWhatsApp = message.timestamp; // Epoch seconds do WhatsApp
    
    console.log(`📝 Conteúdo: "${conteudo}"`);
    console.log(`⏰ Timestamp WhatsApp (epoch): ${timestampWhatsApp}`);

    // 🔍 Buscar conversa de forma inteligente (detecta variantes com/sem 9º dígito + linha telefônica)
    let conversa = await buscarConversaPorVariantes(numeroWhatsapp, phoneNumberId);

    const fotoPerfil = value.contacts?.[0]?.profile?.photo_url || null;
    
    if (conversa.rows.length === 0) {
      console.log('');
      console.log('🆕 ========================================');
      console.log('🆕 NOVA CONVERSA DETECTADA');
      console.log('🆕 ========================================');
      console.log(`📱 Número WhatsApp: ${numeroWhatsapp}`);
      console.log(`📞 Phone Number ID: ${phoneNumberId || 'N/A'}`);
      console.log('');
      
      const pessoa = await buscarOuCriarPessoa(numeroWhatsapp, value);
      
      // Verificar se distribuição automática está habilitada
      const configDistribuicao = await db.query(
        'SELECT valor FROM config_sistema WHERE chave = $1',
        ['distribuicao_automatica']
      );
      
      const distribuicaoHabilitada = configDistribuicao.rows[0]?.valor === 'true';
      
      console.log('⚙️ CONFIGURAÇÃO DE DISTRIBUIÇÃO:');
      console.log(`   Distribuição automática: ${distribuicaoHabilitada ? '✅ HABILITADA' : '❌ DESABILITADA'}`);
      console.log('');
      
      let atendenteId = null;
      
      if (distribuicaoHabilitada) {
        console.log('🤖 Distribuição automática está HABILITADA');
        console.log('🔄 Chamando função atribuirAtendenteAutomatico()...');
        console.log('');
        
        // Buscar próximo atendente disponível (round-robin)
        atendenteId = await atribuirAtendenteAutomatico();
        
        if (atendenteId) {
          console.log('✅ ========================================');
          console.log(`✅ Atendente ID ${atendenteId} FOI ATRIBUÍDO à nova conversa`);
          console.log('✅ ========================================');
        } else {
          console.log('⚠️ ========================================');
          console.log('⚠️ NENHUM atendente foi atribuído (nenhum online)');
          console.log('⚠️ Conversa será criada SEM atendente');
          console.log('⚠️ ========================================');
        }
      } else {
        console.log('⚠️ Distribuição automática está DESABILITADA');
        console.log('📋 Conversa será criada SEM atendente (atribuição manual)');
      }
      
      console.log('');
      console.log('💾 Criando nova conversa no banco de dados...');
      
      const novaConversa = await db.query(
        `INSERT INTO conversas (numero_whatsapp, pessoa_id, status, ultima_mensagem, ultima_mensagem_em, mensagens_nao_lidas, foto_perfil_url, atendente_id, pendente_resposta, pendente_resposta_em, phone_number_id) 
         VALUES ($1, $2, $3, $4, to_timestamp($7), 1, $5, $6, true, to_timestamp($7), $8) 
         RETURNING *`,
        [numeroWhatsapp, pessoa?.id || null, 'ativa', conteudo.substring(0, 100), fotoPerfil, atendenteId, timestampWhatsApp, phoneNumberId]
      );
      conversa = novaConversa;
      
      console.log(`✅ Conversa ID ${conversa.rows[0]?.id} criada com sucesso!`);
      console.log(`   Atendente ID: ${atendenteId || 'Nenhum (não atribuído)'}`);
      console.log('🆕 ========================================');
      console.log('');
      
      if (conversa.rows.length > 0 && conversa.rows[0].numero_whatsapp !== numeroWhatsapp) {
        await db.query(
          'UPDATE conversas SET numero_whatsapp = $1 WHERE id = $2',
          [numeroWhatsapp, conversa.rows[0].id]
        );
        console.log(`✅ Conversa ${conversa.rows[0].id} atualizada para número normalizado: ${numeroWhatsapp}`);
      }
    } else {
      const conversaAtual = conversa.rows[0];
      
      if (conversaAtual.numero_whatsapp !== numeroWhatsapp) {
        console.log(`🔄 Atualizando número da conversa ${conversaAtual.id}: ${conversaAtual.numero_whatsapp} -> ${numeroWhatsapp}`);
        await db.query(
          'UPDATE conversas SET numero_whatsapp = $1 WHERE id = $2',
          [numeroWhatsapp, conversaAtual.id]
        );
      }
      
      if (conversaAtual.status === 'resolvida') {
        console.log('🔄 Reabrindo conversa resolvida:', conversaAtual.id);
        await db.query(
          `UPDATE conversas 
           SET status = 'ativa', 
               resolvida_em = NULL, 
               resolvida_por = NULL,
               ultima_mensagem = $1, 
               ultima_mensagem_em = to_timestamp($4), 
               mensagens_nao_lidas = mensagens_nao_lidas + 1,
               atualizado_em = to_timestamp($4),
               foto_perfil_url = COALESCE($3, foto_perfil_url),
               pendente_resposta = true,
               pendente_resposta_em = to_timestamp($4),
               phone_number_id = COALESCE($5, phone_number_id)
           WHERE id = $2`,
          [conteudo.substring(0, 100), conversaAtual.id, fotoPerfil, timestampWhatsApp, phoneNumberId]
        );
      } else {
        await db.query(
          `UPDATE conversas 
           SET ultima_mensagem = $1, 
               ultima_mensagem_em = to_timestamp($4), 
               mensagens_nao_lidas = mensagens_nao_lidas + 1,
               atualizado_em = to_timestamp($4),
               foto_perfil_url = COALESCE($3, foto_perfil_url),
               pendente_resposta = true,
               pendente_resposta_em = to_timestamp($4),
               phone_number_id = COALESCE($5, phone_number_id)
           WHERE id = $2`,
          [conteudo.substring(0, 100), conversaAtual.id, fotoPerfil, timestampWhatsApp, phoneNumberId]
        );
      }
      
      conversa = await db.query(
        'SELECT * FROM conversas WHERE id = $1',
        [conversaAtual.id]
      );
    }

    const conversaId = conversa.rows[0].id;

    let midiaUrl = null;
    let midiaTipo = null;
    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;

    if (tipo === 'image' && message.image) {
      if (WHATSAPP_TOKEN) {
        try {
          console.log('📷 [WEBHOOK] Imagem detectada - iniciando download automático...');
          const imageFileName = await baixarECacherarMidia(message.image.id, WHATSAPP_TOKEN, 'image');
          midiaUrl = imageFileName.replace(/\.(jpg|png|webp)$/, '');
          midiaTipo = 'image';
          console.log(`✅ [WEBHOOK] Imagem salva com sucesso: ${imageFileName}`);
        } catch (error) {
          console.error('❌ [WEBHOOK] Falha ao baixar imagem, salvando apenas ID:', error.message);
          midiaUrl = message.image.id;
          midiaTipo = 'image';
        }
      } else {
        midiaUrl = message.image.id;
        midiaTipo = 'image';
      }
    } else if (tipo === 'document' && message.document) {
      if (WHATSAPP_TOKEN) {
        try {
          console.log('📄 [WEBHOOK] Documento detectado - iniciando download automático...');
          const docFileName = await baixarECacherarMidia(message.document.id, WHATSAPP_TOKEN, 'document');
          midiaUrl = docFileName.replace(/\.(pdf|doc|docx)$/, '');
          midiaTipo = 'document';
          console.log(`✅ [WEBHOOK] Documento salvo com sucesso: ${docFileName}`);
        } catch (error) {
          console.error('❌ [WEBHOOK] Falha ao baixar documento, salvando apenas ID:', error.message);
          midiaUrl = message.document.id;
          midiaTipo = 'document';
        }
      } else {
        midiaUrl = message.document.id;
        midiaTipo = 'document';
      }
    } else if (tipo === 'audio' && message.audio) {
      if (WHATSAPP_TOKEN) {
        try {
          console.log('🎵 [WEBHOOK] Áudio detectado - iniciando download automático...');
          const audioFileName = await baixarECacherarMidia(message.audio.id, WHATSAPP_TOKEN, 'audio');
          midiaUrl = audioFileName.replace('.mp3', '');
          midiaTipo = 'audio';
          console.log(`✅ [WEBHOOK] Áudio salvo com sucesso: ${audioFileName}`);
        } catch (error) {
          console.error('❌ [WEBHOOK] Falha ao baixar áudio, salvando apenas ID:', error.message);
          midiaUrl = message.audio.id;
          midiaTipo = 'audio';
        }
      } else {
        midiaUrl = message.audio.id;
        midiaTipo = 'audio';
      }
    } else if (tipo === 'video' && message.video) {
      if (WHATSAPP_TOKEN) {
        try {
          console.log('🎥 [WEBHOOK] Vídeo detectado - iniciando download automático...');
          const videoFileName = await baixarECacherarMidia(message.video.id, WHATSAPP_TOKEN, 'video');
          midiaUrl = videoFileName.replace('.mp4', '');
          midiaTipo = 'video';
          console.log(`✅ [WEBHOOK] Vídeo salvo com sucesso: ${videoFileName}`);
        } catch (error) {
          console.error('❌ [WEBHOOK] Falha ao baixar vídeo, salvando apenas ID:', error.message);
          midiaUrl = message.video.id;
          midiaTipo = 'video';
        }
      } else {
        midiaUrl = message.video.id;
        midiaTipo = 'video';
      }
    }

    // Capturar contexto de mensagem citada (reply)
    let contextoMensagemWhatsappId = null;
    let mensagemCitadaId = null;
    
    if (message.context && message.context.id) {
      contextoMensagemWhatsappId = message.context.id;
      console.log(`💬 Mensagem é uma resposta! Contexto WhatsApp ID: ${contextoMensagemWhatsappId}`);
      
      // Buscar a mensagem original no banco pelo whatsapp_message_id
      const mensagemOriginal = await db.query(
        'SELECT id FROM mensagens WHERE whatsapp_message_id = $1 AND conversa_id = $2',
        [contextoMensagemWhatsappId, conversaId]
      );
      
      if (mensagemOriginal.rows.length > 0) {
        mensagemCitadaId = mensagemOriginal.rows[0].id;
        console.log(`✅ Mensagem original encontrada! ID: ${mensagemCitadaId}`);
      } else {
        console.log(`⚠️ Mensagem original não encontrada no banco`);
      }
    }

    // Capturar metadados para mensagens especiais (contatos, localização, etc)
    let metadata = null;
    
    if (tipo === 'contacts' && message.contacts) {
      metadata = {
        type: 'contacts',
        contacts: message.contacts.map(contact => ({
          name: {
            formatted_name: contact.name?.formatted_name || '',
            first_name: contact.name?.first_name || '',
            last_name: contact.name?.last_name || '',
            middle_name: contact.name?.middle_name || '',
            suffix: contact.name?.suffix || '',
            prefix: contact.name?.prefix || ''
          },
          phones: (contact.phones || []).map(phone => ({
            phone: phone.phone || '',
            wa_id: phone.wa_id || '',
            type: phone.type || ''
          })),
          emails: (contact.emails || []).map(email => ({
            email: email.email || '',
            type: email.type || ''
          })),
          org: contact.org || null,
          birthday: contact.birthday || null
        }))
      };
      console.log('👤 Metadados de contato capturados:', JSON.stringify(metadata, null, 2));
    } else if (tipo === 'location' && message.location) {
      metadata = {
        type: 'location',
        latitude: message.location.latitude,
        longitude: message.location.longitude,
        name: message.location.name || null,
        address: message.location.address || null
      };
    }

    // 🎯 CAPTURAR DADOS DE ANÚNCIO CLICK-TO-WHATSAPP
    console.log('');
    console.log('🔍 ========== DEBUG: VERIFICAÇÃO DE ANÚNCIO ==========');
    console.log('📦 message.referral existe?', !!message.referral);
    console.log('📦 message.context?.referral existe?', !!(message.context && message.context.referral));
    
    console.log('📱 OBJETO MESSAGE COMPLETO PARA DEBUG:');
    console.log(JSON.stringify(message, null, 2));
    console.log('====================================================');
    console.log('');
    
    let adReferralData = null;
    let origemReferral = null;
    
    // ✅ PRIORIDADE 1: message.referral (padrão oficial da Meta API)
    // ✅ PRIORIDADE 2: message.context.referral (fallback para compatibilidade)
    let referral = null;
    
    if (message.referral) {
      referral = message.referral;
      origemReferral = 'message.referral (✅ padrão Meta API 2024)';
      console.log('✅ Dados de anúncio encontrados em message.referral (CORRETO)');
    } else if (message.context && message.context.referral) {
      referral = message.context.referral;
      origemReferral = 'message.context.referral (fallback/compatibilidade)';
      console.log('⚠️ Dados de anúncio encontrados em message.context.referral (formato antigo)');
    } else {
      console.log('ℹ️ Esta mensagem NÃO possui dados de anúncio');
    }
    
    if (referral) {
      adReferralData = {
        source_url: referral.source_url || null,
        source_type: referral.source_type || null,
        source_id: referral.source_id || null,
        headline: referral.headline || null,
        body: referral.body || null,
        media_type: referral.media_type || null,
        image_url: referral.image_url || null,
        video_url: referral.video_url || null,
        thumbnail_url: referral.thumbnail_url || null,
        ctwa_clid: referral.ctwa_clid || null
      };
      
      console.log('🎯 ========== ANÚNCIO CLICK-TO-WHATSAPP DETECTADO ==========');
      console.log('📊 Origem dos dados:', origemReferral);
      console.log('📊 Dados da campanha capturados:');
      console.log('   📰 Headline:', adReferralData.headline);
      console.log('   📝 Body:', adReferralData.body);
      console.log('   🔗 Source URL:', adReferralData.source_url);
      console.log('   🆔 Source ID:', adReferralData.source_id);
      console.log('   📸 Media Type:', adReferralData.media_type);
      console.log('   🖼️ Image URL:', adReferralData.image_url);
      console.log('   🎬 Video URL:', adReferralData.video_url);
      console.log('   🏷️ CTWA Click ID:', adReferralData.ctwa_clid);
      console.log('💾 ad_referral_data será salvo no banco:', JSON.stringify(adReferralData, null, 2));
      console.log('=========================================================');
    }

    const mensagemResult = await db.query(
      `INSERT INTO mensagens (conversa_id, tipo, conteudo, midia_url, midia_tipo, whatsapp_message_id, enviado_em, phone_number_id, contexto_mensagem_whatsapp_id, mensagem_citada_id, metadata, ad_referral_data) 
       VALUES ($1, $2, $3, $4, $5, $6, to_timestamp($7), $8, $9, $10, $11, $12)
       RETURNING *`,
      [conversaId, 'recebida', conteudo, midiaUrl, midiaTipo, whatsappMessageId, timestampWhatsApp, phoneNumberId, contextoMensagemWhatsappId, mensagemCitadaId, metadata ? JSON.stringify(metadata) : null, adReferralData ? JSON.stringify(adReferralData) : null]
    );

    console.log(`Mensagem salva: Conversa ${conversaId}, De: ${numeroWhatsapp}`);
    console.log('🔍 DEBUG: Verificando Socket.IO...');
    console.log('🔍 io disponível?', !!io);

    if (io) {
      console.log('✅ Socket.IO disponível! Preparando notificação...');
      
      // Buscar nome do cliente para notificação
      let clienteNome = numeroWhatsapp;
      console.log('🔍 DEBUG: Buscando nome do cliente...');
      console.log('🔍 pessoa_id da conversa:', conversa.rows[0].pessoa_id);
      
      if (conversa.rows[0].pessoa_id) {
        const pessoa = await db.query(
          'SELECT nome FROM pessoas WHERE id = $1',
          [conversa.rows[0].pessoa_id]
        );
        if (pessoa.rows.length > 0) {
          clienteNome = pessoa.rows[0].nome;
          console.log('✅ Nome do cliente encontrado:', clienteNome);
        }
      }

      // Buscar usuários que devem receber a notificação
      console.log('🔍 DEBUG: Buscando usuários para notificação...');
      console.log('🔍 Conversa:', {
        id: conversa.rows[0].id,
        atendente_id: conversa.rows[0].atendente_id,
        status: conversa.rows[0].status
      });
      
      const usuariosNotificacao = await obterUsuariosParaNotificacao(conversa.rows[0]);
      console.log('✅ Usuários para notificação:', usuariosNotificacao);

      // Enviar notificação apenas para os usuários corretos
      const eventData = {
        conversaId,
        mensagem: mensagemResult.rows[0],
        conversa: conversa.rows[0],
        clienteNome: clienteNome
      };

      console.log(`🔊 Emitindo eventos para ${usuariosNotificacao.length} usuário(s):`, usuariosNotificacao);
      
      usuariosNotificacao.forEach(usuarioId => {
        console.log(`  📤 Emitindo "nova_mensagem" para usuario_${usuarioId}`);
        io.to(`usuario_${usuarioId}`).emit('nova_mensagem', eventData);
      });
    }

  } catch (error) {
    console.error('Erro ao processar mensagem:', error);
  }
}

async function processarStatusMensagem(status, io) {
  try {
    const whatsappMessageId = status.id;
    const novoStatus = status.status; // sent, delivered, read, failed
    
    console.log(`📊 Status recebido: ${whatsappMessageId} -> ${novoStatus}`);
    
    // 🔴 LOG DETALHADO PARA MENSAGENS COM FALHA
    if (novoStatus === 'failed') {
      console.error('\n❌ ========== MENSAGEM FALHOU ==========');
      console.error('📅 Timestamp:', new Date().toISOString());
      console.error('🆔 Message ID:', whatsappMessageId);
      console.error('📞 Destinatário:', status.recipient_id);
      console.error('📦 Objeto completo:', JSON.stringify(status, null, 2));
      
      if (status.errors && status.errors.length > 0) {
        console.error('\n🔍 DETALHES DOS ERROS:');
        status.errors.forEach((err, idx) => {
          console.error(`\n   Erro ${idx + 1}:`);
          console.error(`   📋 Código: ${err.code}`);
          console.error(`   📝 Título: ${err.title}`);
          console.error(`   💬 Mensagem: ${err.message}`);
          if (err.error_data) {
            console.error(`   📊 Detalhes: ${JSON.stringify(err.error_data, null, 2)}`);
          }
          
          // Diagnóstico específico
          if (err.code === 131047 || err.code === 131030) {
            console.error(`   ⚠️  DIAGNÓSTICO: Janela de 24h expirada`);
            console.error(`   💡 SOLUÇÃO: Use um template aprovado para reengajar`);
          }
          if (err.code === 131049) {
            console.error(`   ⚠️  DIAGNÓSTICO: Engajamento bloqueado (Janela 24h / Spam / Limite Marketing)`);
            console.error(`   💡 SOLUÇÃO: Use templates aprovados OU aguarde cliente responder`);
            console.error(`   📋 CAUSAS POSSÍVEIS:`);
            console.error(`       • Cliente não respondeu há mais de 24 horas`);
            console.error(`       • Cliente nunca iniciou conversa`);
            console.error(`       • Padrão de spam detectado`);
            console.error(`       • Limite de mensagens marketing atingido`);
          }
        });
      }
      console.error('==========================================\n');
    }
    
    // Mapear status do WhatsApp para nosso sistema
    let statusSistema = 'sent';
    if (novoStatus === 'delivered') statusSistema = 'delivered';
    if (novoStatus === 'read') statusSistema = 'read';
    if (novoStatus === 'failed') statusSistema = 'failed';
    
    // Atualizar status da mensagem
    let query, params;
    if (statusSistema === 'read') {
      query = `UPDATE mensagens 
               SET status = $1, lido_em = NOW()
               WHERE whatsapp_message_id = $2 
               RETURNING *`;
      params = [statusSistema, whatsappMessageId];
    } else {
      query = `UPDATE mensagens 
               SET status = $1
               WHERE whatsapp_message_id = $2 
               RETURNING *`;
      params = [statusSistema, whatsappMessageId];
    }
    
    const result = await db.query(query, params);
    
    if (result.rows.length > 0) {
      const mensagem = result.rows[0];
      console.log(`✅ Mensagem ${whatsappMessageId} atualizada para status: ${statusSistema}`);
      
      // Emitir evento de atualização via Socket.IO (filtrado por usuário)
      if (io) {
        // Buscar conversa para filtrar notificação
        const conversa = await db.query(
          'SELECT * FROM conversas WHERE id = $1',
          [mensagem.conversa_id]
        );
        
        if (conversa.rows.length > 0) {
          const usuariosNotificacao = await obterUsuariosParaNotificacao(conversa.rows[0]);
          
          const eventData = {
            mensagemId: mensagem.id,
            conversaId: mensagem.conversa_id,
            whatsappMessageId: whatsappMessageId,
            status: statusSistema,
            lido_em: mensagem.lido_em
          };
          
          usuariosNotificacao.forEach(usuarioId => {
            io.to(`usuario_${usuarioId}`).emit('status_mensagem_atualizado', eventData);
          });
        }
      }
    }
  } catch (error) {
    console.error('Erro ao processar status:', error);
  }
}

// 🔄 Função auxiliar para mapear status do WhatsApp para status do sistema
function mapearStatusChamada(whatsappStatus) {
  const mapeamento = {
    'connect': 'ringing',       // Chamada chegando
    'ringing': 'ringing',        // Tocando
    'accepted': 'accepted',      // Aceita
    'in_progress': 'accepted',   // Em andamento
    'rejected': 'rejected',      // Rejeitada
    'declined': 'rejected',      // Recusada
    'ended': 'ended',            // Encerrada
    'terminate': 'ended',        // Terminada (mapeado para ended)
    'completed': 'ended',        // Completada
    'failed': 'failed',          // Falhou
    'busy': 'rejected',          // Ocupado
    'no_answer': 'rejected'      // Sem resposta
  };
  
  return mapeamento[whatsappStatus] || whatsappStatus;
}

async function processarEventoChamada(call, value, io) {
  try {
    const callId = call.id;
    
    // ⚡ IMPORTANTE: WhatsApp usa "event" para incoming calls e "status" para updates
    const callStatus = call.event || call.status; // connect, ringing, accepted, rejected, ended
    const from = call.from || call.to; // Número do cliente
    const phoneNumberId = value.metadata?.phone_number_id;
    const direction = call.direction || 'unknown';
    
    console.log(`📞 ========== EVENTO DE CHAMADA ==========`);
    console.log(`📞 Call ID: ${callId}`);
    console.log(`📞 Status/Event (original): ${callStatus}`);
    console.log(`📞 From: ${from}`);
    console.log(`📞 Direction: ${direction}`);
    console.log(`📞 Phone Number ID: ${phoneNumberId}`);
    console.log(`📞 ========================================`);
    
    // Buscar conversa pelo número do cliente
    const conversaResult = await db.query(
      'SELECT * FROM conversas WHERE numero_whatsapp = $1 AND phone_number_id = $2',
      [from, phoneNumberId]
    );
    
    let conversaId = null;
    
    if (conversaResult.rows.length > 0) {
      conversaId = conversaResult.rows[0].id;
      console.log(`✅ Conversa existente encontrada: ID ${conversaId}`);
    } else {
      // 📞 Se não encontrou conversa, criar uma nova (primeira ligação do cliente)
      console.log(`📞 Cliente novo ligando - criando conversa automaticamente...`);
      const pessoa = await buscarOuCriarPessoa(from, value);
      
      // Verificar se distribuição automática está habilitada
      const configDistribuicao = await db.query(
        'SELECT valor FROM config_sistema WHERE chave = $1',
        ['distribuicao_automatica']
      );
      
      let atendenteId = null;
      
      if (configDistribuicao.rows[0]?.valor === 'true') {
        // Buscar próximo atendente disponível (round-robin)
        atendenteId = await atribuirAtendenteAutomatico();
        console.log('🤖 Distribuição automática: atendente', atendenteId, 'atribuído para chamada');
      } else {
        console.log('⚠️ Sem distribuição automática - conversa criada sem atendente');
      }
      
      const fotoPerfil = value.contacts?.[0]?.profile?.photo_url || null;
      
      const novaConversa = await db.query(
        `INSERT INTO conversas (
          numero_whatsapp, 
          pessoa_id, 
          phone_number_id, 
          status, 
          ultima_mensagem, 
          ultima_mensagem_em, 
          mensagens_nao_lidas, 
          foto_perfil_url, 
          atendente_id,
          pendente_resposta,
          pendente_resposta_em
        )
         VALUES ($1, $2, $3, 'ativa', '📞 Chamada recebida', NOW(), 0, $4, $5, false, NOW())
         RETURNING *`,
        [from, pessoa?.id || null, phoneNumberId, fotoPerfil, atendenteId]
      );
      
      conversaId = novaConversa.rows[0].id;
      console.log(`✅ Nova conversa criada para chamada: ID ${conversaId}`);
      console.log(`   - Número: ${from}`);
      console.log(`   - Pessoa ID: ${pessoa?.id || 'null'}`);
      console.log(`   - Atendente: ${atendenteId || 'nenhum (diretores serão notificados)'}`);
    }
    
    // Verificar se a chamada já existe no banco
    const chamadaExistente = await db.query(
      'SELECT * FROM whatsapp_chamadas WHERE call_id = $1',
      [callId]
    );
    
    if (chamadaExistente.rows.length === 0) {
      // Chamada nova (incoming)
      // Mapear eventos do WhatsApp para status do sistema
      let statusSistema = mapearStatusChamada(callStatus);
      
      console.log(`📞 [STATUS] Mapeando "${callStatus}" → "${statusSistema}"`);
      
      await db.query(
        `INSERT INTO whatsapp_chamadas 
         (call_id, conversa_id, tipo, status, numero_whatsapp, iniciada_em, metadata)
         VALUES ($1, $2, 'incoming', $3, $4, NOW(), $5)`,
        [
          callId,
          conversaId,
          statusSistema,
          from,
          JSON.stringify(call)
        ]
      );
      
      console.log(`✅ Nova chamada incoming registrada: ${callId} - Status: ${statusSistema}`);
      
      // 🔔 Emitir notificação via Socket.IO para TODOS os usuários ativos
      if (io) {
        const conversa = await db.query(
          `SELECT c.*, p.nome as pessoa_nome
           FROM conversas c
           LEFT JOIN pessoas p ON c.pessoa_id = p.id
           WHERE c.id = $1`,
          [conversaId]
        );
        
        if (conversa.rows.length > 0) {
          // 📞 CHAMADAS: Buscar TODOS os usuários ativos (não apenas atendente/diretores)
          const todosUsuarios = await db.query(
            'SELECT id, nome, cargo FROM usuarios WHERE ativo = true ORDER BY id'
          );
          
          console.log(`🔔 ========== NOTIFICAÇÃO DE CHAMADA ==========`);
          console.log(`📞 Chamada de: ${conversa.rows[0].pessoa_nome || from}`);
          console.log(`👥 Notificando TODOS os ${todosUsuarios.rows.length} usuário(s) ativos`);
          console.log(`=============================================`);
          
          todosUsuarios.rows.forEach(usuario => {
            console.log(`📤 Emitindo 'chamada_recebida' para usuario_${usuario.id} (${usuario.nome} - ${usuario.cargo})`);
            io.to(`usuario_${usuario.id}`).emit('chamada_recebida', {
              conversaId: conversaId,
              callId: callId,
              from: from,
              cliente: conversa.rows[0].pessoa_nome || from,
              status: statusSistema
            });
          });
          
          console.log(`✅ Notificação emitida para todos os usuários`);
        }
      }
    } else {
      // Atualizar chamada existente
      const statusMapeado = mapearStatusChamada(callStatus);
      console.log(`📞 [STATUS UPDATE] Mapeando "${callStatus}" → "${statusMapeado}"`);
      
      const agora = new Date();
      let query = 'UPDATE whatsapp_chamadas SET status = $1';
      const params = [statusMapeado, callId];
      
      if (statusMapeado === 'accepted') {
        query += ', aceita_em = $3';
        params.push(agora);
      } else if (statusMapeado === 'ended') {
        query += ', encerrada_em = $3';
        params.push(agora);
        
        // Calcular duração se foi aceita
        if (chamadaExistente.rows[0].aceita_em) {
          const aceitaEm = new Date(chamadaExistente.rows[0].aceita_em);
          const duracaoSegundos = Math.floor((agora - aceitaEm) / 1000);
          query += ', duracao_segundos = $4';
          params.push(duracaoSegundos);
        }
      }
      
      query += ' WHERE call_id = $2 RETURNING *';
      const result = await db.query(query, params);
      
      console.log(`✅ Chamada atualizada: ${callId} - "${callStatus}" → "${statusMapeado}"`);
      
      // 🧹 Limpar recursos WebRTC se chamada terminou
      if (statusMapeado === 'ended' || statusMapeado === 'failed' || statusMapeado === 'rejected') {
        console.log(`🧹 Chamada terminada (status: ${statusMapeado}) - iniciando limpeza de recursos...`);
        limparRecursosWebRTC(callId);
      }
      
      // Emitir atualização via Socket.IO
      if (io && result.rows.length > 0) {
        io.emit('chamada_atualizada', {
          conversaId: conversaId,
          chamada: result.rows[0]
        });
      }
    }
    
  } catch (error) {
    console.error('❌ Erro ao processar evento de chamada:', error);
  }
}

async function buscarOuCriarPessoa(numeroWhatsapp, value) {
  try {
    const numeroLimpo = numeroWhatsapp.replace(/\D/g, '');
    
    let pessoa = await db.query(
      `SELECT * FROM pessoas WHERE telefone LIKE $1 OR telefone LIKE $2`,
      [`%${numeroLimpo}%`, `%${numeroWhatsapp}%`]
    );

    if (pessoa.rows.length > 0) {
      return pessoa.rows[0];
    }

    const nomeContato = value.contacts?.[0]?.profile?.name || `Cliente ${numeroWhatsapp}`;
    
    const novaPessoa = await db.query(
      `INSERT INTO pessoas (nome, telefone, created_at) 
       VALUES ($1, $2, NOW()) 
       RETURNING *`,
      [nomeContato, numeroWhatsapp]
    );

    console.log(`Nova pessoa criada: ${nomeContato} - ${numeroWhatsapp}`);
    return novaPessoa.rows[0];
  } catch (error) {
    console.error('Erro ao buscar/criar pessoa:', error);
    return null;
  }
}

async function enviarMensagem(numeroWhatsapp, mensagem, usuarioId, io, context = null, phoneNumberId = null) {
  const timestampInicio = new Date().toISOString();
  
  try {
    // ✅ NORMALIZAR número antes de enviar para garantir formato Meta correto
    const numeroOriginal = numeroWhatsapp;
    const numeroNormalizado = normalizarNumeroWhatsApp(numeroWhatsapp);
    
    if (!numeroNormalizado) {
      throw new Error('Número WhatsApp inválido após normalização');
    }
    
    // 📋 LOG DETALHADO - INÍCIO
    console.log('\n🚀 ========== TENTATIVA DE ENVIO ==========');
    console.log('📅 Timestamp:', timestampInicio);
    console.log('👤 Usuário ID:', usuarioId);
    console.log('📞 WhatsApp ID (original):', numeroOriginal);
    console.log('📞 WhatsApp ID (normalizado):', numeroNormalizado);
    console.log('📱 Phone Number ID:', phoneNumberId);
    console.log('💬 Mensagem:', mensagem);
    console.log('📏 Tamanho mensagem:', mensagem.length, 'caracteres');
    if (context) {
      console.log('↩️ Contexto (mensagem citada):', context.message_id);
    }
    
    // Usar número normalizado para envio
    numeroWhatsapp = numeroNormalizado;
    
    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;

    if (!WHATSAPP_TOKEN) {
      throw new Error('Credenciais do WhatsApp incompletas. Verifique WHATSAPP_TOKEN');
    }

    if (!phoneNumberId) {
      throw new Error('Phone Number ID não fornecido');
    }

    const url = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`;
    
    let response;
    let tipoMensagem = 'texto';
    
    try {
      const payloadEnvio = {
        messaging_product: 'whatsapp',
        to: numeroWhatsapp,
        type: 'text',
        text: { body: mensagem }
      };
      
      // Adicionar context se estiver respondendo uma mensagem
      if (context && context.message_id) {
        payloadEnvio.context = {
          message_id: context.message_id
        };
      }
      
      console.log('📤 Payload de envio:', JSON.stringify(payloadEnvio, null, 2));
      console.log('🔗 URL da API:', url);
      console.log('🔑 Token presente:', WHATSAPP_TOKEN ? `Sim (${WHATSAPP_TOKEN.substring(0, 10)}...)` : 'Não');
      
      response = await axios.post(url, payloadEnvio, {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      });
      
      const timestampSucesso = new Date().toISOString();
      console.log('✅ SUCESSO - Texto livre enviado!');
      console.log('📅 Timestamp resposta:', timestampSucesso);
      console.log('📊 Status HTTP:', response.status);
      console.log('📦 Resposta completa:', JSON.stringify(response.data, null, 2));
    } catch (textoError) {
      if (textoError.response?.status === 400 && 
          (textoError.response?.data?.error?.code === 131030 || 
           textoError.response?.data?.error?.message?.includes('not in allowed list') ||
           textoError.response?.data?.error?.message?.includes('24 hour'))) {
        
        console.log('⚠️ Texto livre bloqueado. Usando template hello_world...');
        
        response = await axios.post(
          url,
          {
            messaging_product: 'whatsapp',
            to: numeroWhatsapp,
            type: 'template',
            template: {
              name: 'hello_world',
              language: { code: 'en_US' }
            }
          },
          {
            headers: {
              'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
              'Content-Type': 'application/json'
            }
          }
        );
        
        tipoMensagem = 'template';
        console.log('✅ Template hello_world enviado com sucesso!');
      } else {
        throw textoError;
      }
    }

    console.log('✅ Resposta da API WhatsApp:', response.data);

    const conversa = await db.query(
      'SELECT * FROM conversas WHERE numero_whatsapp = $1',
      [numeroWhatsapp]
    );

    if (conversa.rows.length > 0) {
      const conteudoMensagem = tipoMensagem === 'template' ? '[Template: Hello World]' : mensagem;
      
      // Buscar ID da mensagem citada se houver context
      let mensagemCitadaId = null;
      if (context && context.message_id) {
        const mensagemCitadaResult = await db.query(
          'SELECT id FROM mensagens WHERE whatsapp_message_id = $1',
          [context.message_id]
        );
        if (mensagemCitadaResult.rows.length > 0) {
          mensagemCitadaId = mensagemCitadaResult.rows[0].id;
          console.log('↩️ Mensagem citada encontrada no banco:', mensagemCitadaId);
        }
      }
      
      const mensagemResult = await db.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, whatsapp_message_id, enviado_por_usuario_id, status, enviado_em, mensagem_citada_id) 
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7)
         RETURNING *`,
        [conversa.rows[0].id, 'enviada', conteudoMensagem, response.data.messages[0].id, usuarioId, 'sent', mensagemCitadaId]
      );

      // Buscar nome do usuário para incluir na mensagem
      const usuarioResult = await db.query(
        'SELECT nome FROM usuarios WHERE id = $1',
        [usuarioId]
      );
      
      const mensagemComUsuario = {
        ...mensagemResult.rows[0],
        usuario_nome: usuarioResult.rows[0]?.nome || null,
        usuario_id: usuarioId
      };

      await db.query(
        `UPDATE conversas 
         SET ultima_mensagem = $1, 
             ultima_mensagem_em = NOW(), 
             atualizado_em = NOW(),
             pendente_resposta = false,
             pendente_resposta_em = NULL
         WHERE id = $2`,
        [conteudoMensagem.substring(0, 100), conversa.rows[0].id]
      );

      if (io) {
        const usuariosNotificacao = await obterUsuariosParaNotificacao(conversa.rows[0]);
        
        const eventData = {
          conversaId: conversa.rows[0].id,
          mensagem: mensagemComUsuario,
          conversa: conversa.rows[0]
        };

        usuariosNotificacao.forEach(usuarioId => {
          io.to(`usuario_${usuarioId}`).emit('nova_mensagem', eventData);
          io.to(`usuario_${usuarioId}`).emit('conversa_atualizada', {
            conversaId: conversa.rows[0].id,
            conversa: conversa.rows[0]
          });
        });
      }
    }

    return response.data;
  } catch (error) {
    const timestampErro = new Date().toISOString();
    
    // 📋 LOG DETALHADO - ERRO COMPLETO
    console.error('\n❌ ========== FALHA NO ENVIO ==========');
    console.error('📅 Timestamp erro:', timestampErro);
    console.error('📅 Tempo decorrido:', ((new Date(timestampErro) - new Date(timestampInicio)) / 1000).toFixed(2), 'segundos');
    console.error('📞 WhatsApp ID (wa_id) tentado:', numeroWhatsapp);
    console.error('💬 Mensagem tentada:', mensagem);
    console.error('🔴 Erro principal:', error.message);
    
    if (error.response) {
      console.error('\n📡 RESPOSTA DA API DO WHATSAPP:');
      console.error('   📊 Status HTTP:', error.response.status);
      console.error('   📦 Headers:', JSON.stringify(error.response.headers, null, 2));
      console.error('   📦 Dados completos:', JSON.stringify(error.response.data, null, 2));
      
      const errorData = error.response.data?.error;
      
      if (errorData) {
        console.error('\n🔍 DETALHES DO ERRO:');
        console.error('   Código:', errorData.code);
        console.error('   Mensagem:', errorData.message);
        console.error('   Tipo:', errorData.type);
        console.error('   FBTrace ID:', errorData.fbtrace_id);
        
        // Log específico por tipo de erro
        if (errorData.code === 131030 || errorData.code === 131047) {
          console.error('\n⚠️  DIAGNÓSTICO: Janela de 24h expirada');
          console.error('   → Use um template aprovado para reengajar o cliente');
        } else if (errorData.code === 131026) {
          console.error('\n⚠️  DIAGNÓSTICO: Número inválido ou não registrado no WhatsApp');
        } else if (errorData.code === 131000) {
          console.error('\n⚠️  DIAGNÓSTICO: Número inválido ou formato incorreto');
        } else if (errorData.code === 131009) {
          console.error('\n⚠️  DIAGNÓSTICO: Token de autenticação inválido ou expirado');
        } else if (errorData.code === 100) {
          console.error('\n⚠️  DIAGNÓSTICO: Parâmetro inválido na requisição');
        }
      }
      
      // Mensagens mais amigáveis para o usuário usando interpretador
      if (errorData?.code) {
        const erroInterpretado = interpretarErroWhatsApp(errorData.code, errorData.message);
        const erro = new Error(erroInterpretado.mensagem);
        erro.detalhes = erroInterpretado;
        throw erro;
      } else if (errorData?.message) {
        throw new Error(`WhatsApp API: ${errorData.message}`);
      }
    } else {
      console.error('\n🔴 ERRO SEM RESPOSTA DA API:');
      console.error('   Stack:', error.stack);
    }
    
    console.error('==========================================\n');
    throw error;
  }
}

// Função auxiliar para aplicar atribuição automática
async function aplicarAtribuicaoAutomatica(conversaId, usuarioId) {
  try {
    // Buscar configuração de atribuição automática
    const config = await db.query(
      "SELECT valor FROM config_sistema WHERE chave = 'whatsapp_atribuicao_automatica'",
      []
    );
    
    // Se configuração não existe ou está desativada, não fazer nada
    if (config.rows.length === 0 || config.rows[0].valor !== 'true') {
      return false;
    }
    
    // Buscar conversa para verificar se já tem atendente
    const conversa = await db.query(
      'SELECT atendente_id FROM conversas WHERE id = $1',
      [conversaId]
    );
    
    if (conversa.rows.length === 0) {
      return false;
    }
    
    // Se conversa já tem atendente, não atribuir
    if (conversa.rows[0].atendente_id) {
      return false;
    }
    
    // Atribuir conversa ao usuário que enviou a mensagem
    await db.query(
      'UPDATE conversas SET atendente_id = $1, status = $2 WHERE id = $3',
      [usuarioId, 'em_atendimento', conversaId]
    );
    
    console.log(`✅ Conversa ${conversaId} atribuída automaticamente ao usuário ${usuarioId}`);
    return true;
  } catch (error) {
    console.error('❌ Erro ao aplicar atribuição automática:', error);
    return false;
  }
}

router.post('/enviar', requireAuth, async (req, res) => {
  try {
    const { numeroWhatsapp, mensagem, context } = req.body;
    // 🔴 IMPORTANTE: Usar número exato do banco (wa_id), sem normalizar!
    const usuarioId = req.usuario?.id;
    const io = req.app.get('io');

    if (!numeroWhatsapp || !mensagem) {
      return res.status(400).json({ error: 'Número e mensagem são obrigatórios' });
    }

    // Verificar se a conversa existe e obter o phone_number_id
    const conversa = await db.query(
      'SELECT * FROM conversas WHERE numero_whatsapp = $1 ORDER BY criado_em DESC LIMIT 1',
      [numeroWhatsapp]
    );

    if (conversa.rows.length === 0) {
      return res.status(404).json({ 
        error: 'Conversa não encontrada. Crie uma nova conversa antes de enviar mensagens.' 
      });
    }

    const phoneNumberId = conversa.rows[0].phone_number_id;

    if (!phoneNumberId) {
      return res.status(400).json({ 
        error: 'Linha telefônica não identificada para esta conversa' 
      });
    }
    
    // 🚫 BLOQUEIO: Impedir envio por números bloqueados
    if (BLOCKED_PHONE_NUMBER_IDS.includes(phoneNumberId)) {
      console.log(`🚫 Tentativa de envio bloqueada para phone_number_id: ${phoneNumberId}`);
      return res.status(403).json({ 
        error: 'Este número está bloqueado para envio de mensagens',
        detalhes: 'Número de teste não pode ser usado para enviar mensagens'
      });
    }

    // Aplicar atribuição automática se configurado
    await aplicarAtribuicaoAutomatica(conversa.rows[0].id, usuarioId);

    const resultado = await enviarMensagem(numeroWhatsapp, mensagem, usuarioId, io, context, phoneNumberId);
    res.json({ success: true, data: resultado });
  } catch (error) {
    console.error('❌ Erro ao enviar mensagem:', error.message);
    
    // Determinar código de status baseado no tipo de erro
    let statusCode = 500;
    if (error.message.includes('Credenciais') || error.message.includes('inválidas')) {
      statusCode = 400;
    } else if (error.message.includes('24 horas') || error.message.includes('template')) {
      statusCode = 403;
    } else if (error.message.includes('não encontrada')) {
      statusCode = 404;
    }
    
    // Retornar erro estruturado se disponível
    if (error.detalhes) {
      res.status(statusCode).json({ 
        error: error.message,
        detalhes: error.detalhes
      });
    } else {
      res.status(statusCode).json({ error: error.message });
    }
  }
});

router.post('/enviar-audio', requireAuth, upload.single('audio'), async (req, res) => {
  const mp3Path = req.file ? req.file.path + '.mp3' : null;
  
  try {
    const { numeroWhatsapp } = req.body;
    // 🔴 IMPORTANTE: Usar número exato do banco (wa_id), sem normalizar!
    const usuarioId = req.usuario?.id;
    const io = req.app.get('io');

    console.log(`📞 Áudio - Número WhatsApp ID: ${numeroWhatsapp}`);

    if (!numeroWhatsapp || !req.file) {
      return res.status(400).json({ error: 'Número e áudio são obrigatórios' });
    }

    // Buscar conversa para obter phone_number_id
    const conversa = await db.query(
      'SELECT * FROM conversas WHERE numero_whatsapp = $1 ORDER BY criado_em DESC LIMIT 1',
      [numeroWhatsapp]
    );

    if (conversa.rows.length === 0) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }

    const phoneNumberId = conversa.rows[0].phone_number_id;

    if (!phoneNumberId) {
      return res.status(400).json({ error: 'Linha telefônica não identificada para esta conversa' });
    }
    
    // 🚫 BLOQUEIO: Impedir envio por números bloqueados
    if (BLOCKED_PHONE_NUMBER_IDS.includes(phoneNumberId)) {
      console.log(`🚫 Tentativa de envio de áudio bloqueada para phone_number_id: ${phoneNumberId}`);
      return res.status(403).json({ 
        error: 'Este número está bloqueado para envio de mensagens',
        detalhes: 'Número de teste não pode ser usado para enviar áudios'
      });
    }

    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;

    if (!WHATSAPP_TOKEN) {
      throw new Error('Credenciais do WhatsApp incompletas. Verifique WHATSAPP_TOKEN');
    }

    console.log('🔄 [ÁUDIO] Convertendo OGG para MP3...');
    try {
      await converterOggParaMp3(req.file.path, mp3Path);
      console.log('✅ [ÁUDIO] Conversão para MP3 concluída!');
    } catch (ffmpegError) {
      console.error('❌ [ÁUDIO] Erro na conversão FFmpeg:', ffmpegError.message);
      throw new Error('Falha ao converter áudio para MP3');
    }

    const formData = new FormData();
    formData.append('file', fs.createReadStream(mp3Path), {
      filename: 'voice-note.mp3',
      contentType: 'audio/mpeg'
    });
    formData.append('messaging_product', 'whatsapp');
    
    console.log('🎤 [ÁUDIO] Fazendo upload do MP3...');
    const uploadResponse = await axios.post(
      `https://graph.facebook.com/v18.0/${phoneNumberId}/media`,
      formData,
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          ...formData.getHeaders()
        }
      }
    );

    const mediaId = uploadResponse.data.id;
    console.log('✅ [ÁUDIO] Upload concluído! Media ID:', mediaId);

    console.log('📤 [ÁUDIO] Enviando nota de voz MP3 para:', numeroWhatsapp);
    const sendResponse = await axios.post(
      `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`,
      {
        messaging_product: 'whatsapp',
        to: numeroWhatsapp,
        type: 'audio',
        audio: { 
          id: mediaId
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log('✅ [ÁUDIO] Nota de voz enviada com sucesso!', sendResponse.data);

    if (conversa.rows.length > 0) {
      const mensagemResult = await db.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, midia_url, midia_tipo, whatsapp_message_id, enviado_por_usuario_id, enviado_em) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         RETURNING *`,
        [conversa.rows[0].id, 'enviada', '🎤 Áudio', mediaId, 'audio', sendResponse.data.messages[0].id, usuarioId]
      );

      // Buscar nome do usuário para incluir na mensagem
      const usuarioResult = await db.query(
        'SELECT nome FROM usuarios WHERE id = $1',
        [usuarioId]
      );
      
      const mensagemComUsuario = {
        ...mensagemResult.rows[0],
        usuario_nome: usuarioResult.rows[0]?.nome || null,
        usuario_id: usuarioId
      };

      await db.query(
        `UPDATE conversas 
         SET ultima_mensagem = $1, 
             ultima_mensagem_em = NOW(), 
             atualizado_em = NOW(),
             pendente_resposta = false,
             pendente_resposta_em = NULL
         WHERE id = $2`,
        ['🎤 Áudio', conversa.rows[0].id]
      );

      if (io) {
        const usuariosNotificacao = await obterUsuariosParaNotificacao(conversa.rows[0]);
        
        const eventData = {
          conversaId: conversa.rows[0].id,
          mensagem: mensagemComUsuario,
          conversa: conversa.rows[0]
        };

        usuariosNotificacao.forEach(usuarioId => {
          io.to(`usuario_${usuarioId}`).emit('nova_mensagem', eventData);
        });
      }
    }

    if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    if (fs.existsSync(mp3Path)) fs.unlinkSync(mp3Path);

    res.json({ success: true, data: sendResponse.data });
  } catch (error) {
    console.error('❌ [ÁUDIO] Erro ao enviar:', error.message);
    if (error.response) {
      console.error('❌ [ÁUDIO] Dados do erro:', JSON.stringify(error.response.data, null, 2));
    }
    
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    if (mp3Path && fs.existsSync(mp3Path)) {
      fs.unlinkSync(mp3Path);
    }
    
    const statusCode = error.message.includes('Credenciais') ? 400 : 500;
    res.status(statusCode).json({ error: error.message });
  }
});

router.post('/enviar-anexo', requireAuth, upload.single('arquivo'), async (req, res) => {
  try {
    const { numeroWhatsapp } = req.body;
    // 🔴 IMPORTANTE: Usar número exato do banco (wa_id), sem normalizar!
    const usuarioId = req.usuario?.id;
    const io = req.app.get('io');

    console.log(`📞 Anexo - Número WhatsApp ID: ${numeroWhatsapp}`);

    if (!numeroWhatsapp || !req.file) {
      return res.status(400).json({ error: 'Número e arquivo são obrigatórios' });
    }

    // Buscar conversa para obter phone_number_id
    const conversa = await db.query(
      'SELECT * FROM conversas WHERE numero_whatsapp = $1 ORDER BY criado_em DESC LIMIT 1',
      [numeroWhatsapp]
    );

    if (conversa.rows.length === 0) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }

    const phoneNumberId = conversa.rows[0].phone_number_id;

    if (!phoneNumberId) {
      return res.status(400).json({ error: 'Linha telefônica não identificada para esta conversa' });
    }

    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;

    if (!WHATSAPP_TOKEN) {
      throw new Error('Credenciais do WhatsApp incompletas. Verifique WHATSAPP_TOKEN');
    }

    console.log(`📎 [ANEXO] Enviando arquivo: ${req.file.originalname} (${req.file.mimetype})`);

    const formData = new FormData();
    formData.append('file', fs.createReadStream(req.file.path), {
      filename: req.file.originalname,
      contentType: req.file.mimetype
    });
    formData.append('messaging_product', 'whatsapp');
    
    const uploadResponse = await axios.post(
      `https://graph.facebook.com/v18.0/${phoneNumberId}/media`,
      formData,
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          ...formData.getHeaders()
        }
      }
    );

    const mediaId = uploadResponse.data.id;
    console.log(`✅ [ANEXO] Upload concluído - Media ID: ${mediaId}`);

    let mediaType = 'document';
    if (req.file.mimetype.startsWith('image/')) {
      mediaType = 'image';
    } else if (req.file.mimetype.startsWith('video/')) {
      mediaType = 'video';
    } else if (req.file.mimetype === 'application/pdf') {
      mediaType = 'document';
    }

    const sendResponse = await axios.post(
      `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`,
      {
        messaging_product: 'whatsapp',
        to: numeroWhatsapp,
        type: mediaType,
        [mediaType]: { 
          id: mediaId,
          ...(req.file.originalname && mediaType === 'document' ? { filename: req.file.originalname } : {})
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log(`✅ [ANEXO] Mensagem enviada com sucesso!`);

    if (conversa.rows.length > 0) {
      const iconeArquivo = mediaType === 'image' ? '🖼️' : mediaType === 'video' ? '🎥' : '📄';
      const conteudoMensagem = `${iconeArquivo} ${req.file.originalname || 'Arquivo'}`;

      const mensagemResult = await db.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, midia_tipo, midia_url, whatsapp_message_id, enviado_por_usuario_id, enviado_em) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         RETURNING *`,
        [conversa.rows[0].id, 'enviada', conteudoMensagem, mediaType, mediaId, sendResponse.data.messages[0].id, usuarioId]
      );

      // Buscar nome do usuário para incluir na mensagem
      const usuarioResult = await db.query(
        'SELECT nome FROM usuarios WHERE id = $1',
        [usuarioId]
      );
      
      const mensagemComUsuario = {
        ...mensagemResult.rows[0],
        usuario_nome: usuarioResult.rows[0]?.nome || null,
        usuario_id: usuarioId
      };

      await db.query(
        `UPDATE conversas 
         SET ultima_mensagem = $1, 
             ultima_mensagem_em = NOW(), 
             atualizado_em = NOW(),
             pendente_resposta = false,
             pendente_resposta_em = NULL
         WHERE id = $2`,
        [conteudoMensagem.substring(0, 100), conversa.rows[0].id]
      );

      if (io) {
        const usuariosNotificacao = await obterUsuariosParaNotificacao(conversa.rows[0]);
        
        const eventData = {
          conversaId: conversa.rows[0].id,
          mensagem: mensagemComUsuario,
          conversa: conversa.rows[0]
        };

        usuariosNotificacao.forEach(usuarioId => {
          io.to(`usuario_${usuarioId}`).emit('nova_mensagem', eventData);
        });
      }
    }

    fs.unlinkSync(req.file.path);

    res.json({ success: true, data: sendResponse.data });
  } catch (error) {
    console.error('❌ [ANEXO] Erro ao enviar:', error.message);
    if (error.response) {
      console.error('❌ [ANEXO] Dados do erro:', JSON.stringify(error.response.data, null, 2));
    }
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    const statusCode = error.message.includes('Credenciais') ? 400 : 500;
    res.status(statusCode).json({ error: error.message });
  }
});

router.get('/ultima-mensagem-usuario', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.session.usuarioId;
    
    const result = await db.query(
      `SELECT enviado_em 
       FROM mensagens 
       WHERE enviado_por_usuario_id = $1 
       ORDER BY enviado_em DESC 
       LIMIT 1`,
      [usuarioId]
    );
    
    if (result.rows.length > 0) {
      res.json({ ultimaMensagem: result.rows[0].enviado_em });
    } else {
      res.json({ ultimaMensagem: null });
    }
  } catch (error) {
    console.error('Erro ao buscar última mensagem:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/conversas', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.session.usuarioId;
    
    const usuarioResult = await db.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    const cargo = usuarioResult.rows[0]?.cargo;
    const cargoLower = cargo ? cargo.toLowerCase() : '';
    
    let query = `
      SELECT 
        c.*,
        p.nome as pessoa_nome,
        p.telefone,
        u.nome as atendente_nome,
        u.cargo as atendente_cargo,
        n.apelido as telefone_apelido,
        n.cor as telefone_cor,
        n.display_phone_number as telefone_display,
        (cp.usuario_id IS NOT NULL) as fixada_por_mim,
        cp.fixada_em as minha_fixada_em,
        (SELECT COUNT(*) FROM mensagens m WHERE m.conversa_id = c.id) as total_mensagens,
        (
          SELECT EXTRACT(EPOCH FROM (NOW() AT TIME ZONE 'UTC' - m.enviado_em)) / 3600 < 24
          FROM mensagens m 
          WHERE m.conversa_id = c.id 
          AND m.tipo = 'recebida'
          ORDER BY m.enviado_em DESC
          LIMIT 1
        ) as janela24h_ativa,
        COALESCE(
          (
            SELECT json_agg(json_build_object(
              'id', e.id,
              'nome', e.nome,
              'cor', e.cor,
              'icone', e.icone
            ) ORDER BY e.nome ASC)
            FROM conversa_etiquetas ce
            INNER JOIN etiquetas e ON ce.etiqueta_id = e.id
            WHERE ce.conversa_id = c.id AND e.ativo = true
          ),
          '[]'::json
        ) as etiquetas
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       LEFT JOIN numeros_whatsapp n ON c.phone_number_id = n.phone_number_id
       LEFT JOIN conversation_pins cp ON c.id = cp.conversa_id AND cp.usuario_id = ${usuarioId}
    `;
    
    const params = [];
    
    // 🚫 BLOQUEIO: Filtrar conversas de números bloqueados (aplicado a todos)
    const blockedNumbersPlaceholder = BLOCKED_PHONE_NUMBER_IDS.map(id => `'${id}'`).join(',');
    const blockedFilter = BLOCKED_PHONE_NUMBER_IDS.length > 0 
      ? `c.phone_number_id NOT IN (${blockedNumbersPlaceholder})` 
      : '';
    
    // Regras de visualização hierárquica
    if (cargoLower === 'diretor') {
      // Diretor vê todas as conversas (exceto bloqueadas)
      if (blockedFilter) {
        query += ` WHERE ${blockedFilter}`;
      }
    } else if (cargoLower === 'supervisor') {
      // Supervisor vê suas conversas + conversas dos vendedores da sua equipe + conversas não atribuídas
      query += ` WHERE (
        c.atendente_id = $1 
        OR c.atendente_id IN (
          SELECT id FROM usuarios WHERE supervisor_id = $1 AND LOWER(cargo) = 'vendedor'
        )
        OR c.atendente_id IS NULL
      )`;
      if (blockedFilter) {
        query += ` AND ${blockedFilter}`;
      }
      params.push(usuarioId);
    } else {
      // Vendedor vê apenas suas conversas + conversas não atribuídas
      query += ` WHERE (c.atendente_id = $1 OR c.atendente_id IS NULL)`;
      if (blockedFilter) {
        query += ` AND ${blockedFilter}`;
      }
      params.push(usuarioId);
    }
    
    query += ` ORDER BY c.ultima_mensagem_em DESC NULLS LAST, c.criado_em DESC`;
    
    const conversas = await db.query(query, params);

    res.json(conversas.rows);
  } catch (error) {
    console.error('Erro ao buscar conversas:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/conversas-nao-atribuidas/count', requireAuth, async (req, res) => {
  try {
    // 🚫 BLOQUEIO: Filtrar conversas de números bloqueados
    const blockedNumbersPlaceholder = BLOCKED_PHONE_NUMBER_IDS.map(id => `'${id}'`).join(',');
    const blockedFilter = BLOCKED_PHONE_NUMBER_IDS.length > 0 
      ? `AND c.phone_number_id NOT IN (${blockedNumbersPlaceholder})` 
      : '';
    
    const result = await db.query(`
      SELECT COUNT(*) as total
      FROM conversas c
      WHERE c.atendente_id IS NULL
      AND c.status = 'ativa'
      ${blockedFilter}
    `);
    
    res.json({ total: parseInt(result.rows[0].total) });
  } catch (error) {
    console.error('Erro ao buscar contagem de conversas não atribuídas:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/conversas-nao-atribuidas', requireAuth, async (req, res) => {
  try {
    // 🚫 BLOQUEIO: Filtrar conversas de números bloqueados
    const blockedNumbersPlaceholder = BLOCKED_PHONE_NUMBER_IDS.map(id => `'${id}'`).join(',');
    const blockedFilter = BLOCKED_PHONE_NUMBER_IDS.length > 0 
      ? `AND c.phone_number_id NOT IN (${blockedNumbersPlaceholder})` 
      : '';
    
    const result = await db.query(`
      SELECT 
        c.id,
        c.numero_whatsapp,
        c.criado_em,
        c.ultima_mensagem_em,
        p.nome as pessoa_nome,
        p.telefone,
        (SELECT COUNT(*) FROM mensagens m WHERE m.conversa_id = c.id) as total_mensagens,
        (
          SELECT m.conteudo 
          FROM mensagens m 
          WHERE m.conversa_id = c.id 
          ORDER BY m.enviado_em DESC 
          LIMIT 1
        ) as ultima_mensagem
      FROM conversas c
      LEFT JOIN pessoas p ON c.pessoa_id = p.id
      WHERE c.atendente_id IS NULL
      AND c.status = 'ativa'
      ${blockedFilter}
      ORDER BY c.ultima_mensagem_em DESC NULLS LAST, c.criado_em DESC
      LIMIT 50
    `);
    
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar conversas não atribuídas:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/estatisticas-por-atendente', requireAuth, async (req, res) => {
  try {
    console.log('📊 [STATS] Iniciando busca de estatísticas por atendente...');
    
    const blockedNumbersPlaceholder = BLOCKED_PHONE_NUMBER_IDS.map(id => `'${id}'`).join(',');
    const blockedFilter = BLOCKED_PHONE_NUMBER_IDS.length > 0 
      ? `AND (c.phone_number_id NOT IN (${blockedNumbersPlaceholder}) OR c.phone_number_id IS NULL)` 
      : '';
    
    console.log('📊 [STATS] Filtro de bloqueados:', blockedFilter || 'NENHUM');
    
    const query = `
      SELECT 
        u.id as atendente_id,
        u.nome as atendente_nome,
        COUNT(*) as total_conversas,
        COUNT(*) FILTER (
          WHERE DATE(timezone('America/Sao_Paulo', c.criado_em)) = DATE(timezone('America/Sao_Paulo', now()))
        ) as conversas_hoje
      FROM conversas c
      INNER JOIN usuarios u ON c.atendente_id = u.id
      WHERE c.atendente_id IS NOT NULL
      AND c.status = 'ativa'
      ${blockedFilter}
      GROUP BY u.id, u.nome
      HAVING COUNT(*) > 0
      ORDER BY u.nome ASC
    `;
    
    console.log('📊 [STATS] Executando query...');
    const result = await db.query(query);
    
    console.log('📊 [STATS] Resultado:', result.rows);
    console.log('📊 [STATS] Total de atendentes:', result.rows.length);
    
    res.json(result.rows);
  } catch (error) {
    console.error('❌ [STATS] Erro ao buscar estatísticas por atendente:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/conversas-criticas', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.usuarioId;
    
    const usuarioResult = await db.pool.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    const cargo = usuarioResult.rows[0]?.cargo;
    const cargoLower = cargo ? cargo.toLowerCase() : '';
    
    let query = `
      SELECT 
        c.*,
        p.nome as pessoa_nome,
        p.telefone,
        u.nome as atendente_nome,
        u.cargo as atendente_cargo,
        (
          SELECT EXTRACT(EPOCH FROM (NOW() AT TIME ZONE 'UTC' - m.enviado_em)) / 3600
          FROM mensagens m 
          WHERE m.conversa_id = c.id 
          AND m.tipo = 'recebida'
          ORDER BY m.enviado_em DESC
          LIMIT 1
        ) as horas_decorridas,
        (
          SELECT 24 - EXTRACT(EPOCH FROM (NOW() AT TIME ZONE 'UTC' - m.enviado_em)) / 3600
          FROM mensagens m 
          WHERE m.conversa_id = c.id 
          AND m.tipo = 'recebida'
          ORDER BY m.enviado_em DESC
          LIMIT 1
        ) as horas_restantes
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.status = 'ativa'
       AND EXISTS (
         SELECT 1 FROM mensagens m 
         WHERE m.conversa_id = c.id 
         AND m.tipo = 'recebida'
         AND EXTRACT(EPOCH FROM (NOW() AT TIME ZONE 'UTC' - m.enviado_em)) / 3600 < 24
         AND EXTRACT(EPOCH FROM (NOW() AT TIME ZONE 'UTC' - m.enviado_em)) / 3600 >= 20
       )
    `;
    
    const params = [];
    
    // 🚫 BLOQUEIO: Filtrar conversas de números bloqueados
    const blockedNumbersPlaceholder = BLOCKED_PHONE_NUMBER_IDS.map(id => `'${id}'`).join(',');
    if (BLOCKED_PHONE_NUMBER_IDS.length > 0) {
      query += ` AND c.phone_number_id NOT IN (${blockedNumbersPlaceholder})`;
    }
    
    // Regras de visualização hierárquica
    if (cargoLower === 'diretor') {
      // Diretor vê todas as conversas (exceto bloqueadas)
    } else if (cargoLower === 'supervisor') {
      query += ` AND (
        c.atendente_id = $1 
        OR c.atendente_id IN (
          SELECT id FROM usuarios WHERE supervisor_id = $1 AND LOWER(cargo) = 'vendedor'
        )
        OR c.atendente_id IS NULL
      )`;
      params.push(usuarioId);
    } else {
      query += ` AND (c.atendente_id = $1 OR c.atendente_id IS NULL)`;
      params.push(usuarioId);
    }
    
    query += ` ORDER BY horas_restantes ASC`;
    
    const conversas = await db.query(query, params);

    res.json(conversas.rows);
  } catch (error) {
    console.error('Erro ao buscar conversas críticas:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/metricas-atendentes', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.usuarioId;
    
    const usuarioResult = await db.pool.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    const cargo = usuarioResult.rows[0]?.cargo;
    const cargoLower = cargo ? cargo.toLowerCase() : '';
    
    const result = await db.pool.query(`
      WITH atendentes AS (
        SELECT id, nome, cargo
        FROM usuarios
        WHERE LOWER(cargo) IN ('vendedor', 'supervisor', 'diretor')
        AND ativo = true
      ),
      ultima_msg AS (
        SELECT 
          m.enviado_por_usuario_id,
          MAX(m.enviado_em) as ultima_mensagem_em
        FROM mensagens m
        WHERE m.tipo = 'enviada'
        AND m.enviado_por_usuario_id IS NOT NULL
        GROUP BY m.enviado_por_usuario_id
      ),
      tempo_resposta_hoje AS (
        SELECT 
          m_enviada.enviado_por_usuario_id as usuario_id,
          AVG(
            EXTRACT(EPOCH FROM (m_enviada.enviado_em - m_recebida.enviado_em))
          ) as segundos_medio
        FROM mensagens m_enviada
        INNER JOIN LATERAL (
          SELECT enviado_em, conversa_id
          FROM mensagens
          WHERE conversa_id = m_enviada.conversa_id
          AND tipo = 'recebida'
          AND enviado_em < m_enviada.enviado_em
          ORDER BY enviado_em DESC
          LIMIT 1
        ) m_recebida ON true
        WHERE m_enviada.tipo = 'enviada'
        AND m_enviada.enviado_por_usuario_id IS NOT NULL
        AND m_enviada.enviado_em >= CURRENT_DATE
        GROUP BY m_enviada.enviado_por_usuario_id
      ),
      tempo_resposta_2dias AS (
        SELECT 
          m_enviada.enviado_por_usuario_id as usuario_id,
          AVG(
            EXTRACT(EPOCH FROM (m_enviada.enviado_em - m_recebida.enviado_em))
          ) as segundos_medio
        FROM mensagens m_enviada
        INNER JOIN LATERAL (
          SELECT enviado_em, conversa_id
          FROM mensagens
          WHERE conversa_id = m_enviada.conversa_id
          AND tipo = 'recebida'
          AND enviado_em < m_enviada.enviado_em
          ORDER BY enviado_em DESC
          LIMIT 1
        ) m_recebida ON true
        WHERE m_enviada.tipo = 'enviada'
        AND m_enviada.enviado_por_usuario_id IS NOT NULL
        AND m_enviada.enviado_em >= CURRENT_DATE - INTERVAL '2 days'
        AND EXTRACT(DOW FROM m_enviada.enviado_em) != 0
        GROUP BY m_enviada.enviado_por_usuario_id
      )
      SELECT 
        a.id,
        a.nome,
        a.cargo,
        um.ultima_mensagem_em,
        COALESCE(tr_hoje.segundos_medio, 0) as tempo_medio_hoje_segundos,
        COALESCE(tr_2dias.segundos_medio, 0) as tempo_medio_2dias_segundos,
        EXTRACT(EPOCH FROM (NOW() - um.ultima_mensagem_em)) as segundos_desde_ultima_msg
      FROM atendentes a
      LEFT JOIN ultima_msg um ON a.id = um.enviado_por_usuario_id
      LEFT JOIN tempo_resposta_hoje tr_hoje ON a.id = tr_hoje.usuario_id
      LEFT JOIN tempo_resposta_2dias tr_2dias ON a.id = tr_2dias.usuario_id
      ORDER BY a.nome ASC
    `);
    
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar métricas de atendentes:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/conversas/:id/mensagens', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const usuarioId = req.session.usuarioId;

    const usuarioResult = await db.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    const cargo = usuarioResult.rows[0]?.cargo;

    const conversaResult = await db.query(
      `SELECT 
        c.*,
        p.nome as pessoa_nome,
        p.telefone,
        u.nome as atendente_nome,
        u.cargo as atendente_cargo,
        n.apelido as telefone_apelido,
        n.cor as telefone_cor,
        n.display_phone_number as telefone_display,
        (
          SELECT EXTRACT(EPOCH FROM (NOW() AT TIME ZONE 'UTC' - m.enviado_em)) / 3600 < 24
          FROM mensagens m 
          WHERE m.conversa_id = c.id 
          AND m.tipo = 'recebida'
          ORDER BY m.enviado_em DESC
          LIMIT 1
        ) as janela24h_ativa
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       LEFT JOIN numeros_whatsapp n ON c.phone_number_id = n.phone_number_id
       WHERE c.id = $1`,
      [id]
    );

    if (conversaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }

    const conversa = conversaResult.rows[0];

    if (cargo !== 'diretor' && conversa.atendente_id !== null && conversa.atendente_id !== usuarioId) {
      return res.status(403).json({ error: 'Acesso negado a esta conversa' });
    }

    const mensagens = await db.query(
      `SELECT 
        m.*,
        u.nome as usuario_nome,
        m.enviado_por_usuario_id as usuario_id,
        mc.conteudo as mensagem_citada_conteudo,
        mc.tipo as mensagem_citada_tipo,
        mc.enviado_por_usuario_id as mensagem_citada_usuario_id,
        uc.nome as mensagem_citada_usuario_nome
       FROM mensagens m
       LEFT JOIN usuarios u ON m.enviado_por_usuario_id = u.id
       LEFT JOIN mensagens mc ON m.mensagem_citada_id = mc.id
       LEFT JOIN usuarios uc ON mc.enviado_por_usuario_id = uc.id
       WHERE m.conversa_id = $1
       ORDER BY m.enviado_em ASC`,
      [id]
    );

    await db.query(
      `UPDATE conversas 
       SET mensagens_nao_lidas = 0, atualizado_em = NOW()
       WHERE id = $1`,
      [id]
    );

    res.json({
      conversa: conversaResult.rows[0],
      mensagens: mensagens.rows
    });
  } catch (error) {
    console.error('Erro ao buscar mensagens:', error);
    res.status(500).json({ error: error.message });
  }
});

// ✅ ROTA: Fixar/desfixar conversa (per-user pinning)
router.put('/conversas/:id/fixar', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { fixar } = req.body;
    const usuarioId = req.session.usuarioId;

    const usuarioResult = await db.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    const cargo = usuarioResult.rows[0]?.cargo;

    const conversaResult = await db.query(
      'SELECT * FROM conversas WHERE id = $1',
      [id]
    );

    if (conversaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }

    const conversa = conversaResult.rows[0];

    if (cargo !== 'diretor' && conversa.atendente_id !== usuarioId) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    if (fixar) {
      await db.query(
        `INSERT INTO conversation_pins (conversa_id, usuario_id, fixada_em)
         VALUES ($1, $2, NOW())
         ON CONFLICT (conversa_id, usuario_id) DO NOTHING`,
        [id, usuarioId]
      );
    } else {
      await db.query(
        `DELETE FROM conversation_pins
         WHERE conversa_id = $1 AND usuario_id = $2`,
        [id, usuarioId]
      );
    }

    const result = await db.query(`
      SELECT 
        c.*,
        (cp.usuario_id IS NOT NULL) as fixada_por_mim,
        cp.fixada_em as minha_fixada_em
      FROM conversas c
      LEFT JOIN conversation_pins cp ON c.id = cp.conversa_id AND cp.usuario_id = $2
      WHERE c.id = $1
    `, [id, usuarioId]);

    const conversaAtualizada = result.rows[0];

    const io = req.app.get('io');
    if (io) {
      io.to(`usuario_${usuarioId}`).emit('conversa_atualizada', {
        conversaId: id,
        conversa: conversaAtualizada
      });
    }

    res.json({ success: true, conversa: conversaAtualizada });
  } catch (error) {
    console.error('Erro ao fixar conversa:', error);
    res.status(500).json({ error: error.message });
  }
});

// ✅ ROTA: Atualizar conversa (vincular cliente, etc)
router.put('/conversas/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { pessoa_id, status, atendente_id } = req.body;
    const usuarioId = req.session.usuarioId;

    const usuarioResult = await db.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    const cargo = usuarioResult.rows[0]?.cargo;

    const conversaResult = await db.query(
      'SELECT * FROM conversas WHERE id = $1',
      [id]
    );

    if (conversaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }

    const conversa = conversaResult.rows[0];

    // Controle de acesso: diretor pode editar tudo, atendente apenas suas conversas
    if (cargo !== 'diretor' && conversa.atendente_id !== usuarioId) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    // Construir query dinâmica baseada nos campos fornecidos
    const updates = [];
    const values = [];
    let paramIndex = 1;

    if (pessoa_id !== undefined) {
      updates.push(`pessoa_id = $${paramIndex++}`);
      values.push(pessoa_id);
    }

    if (status !== undefined) {
      updates.push(`status = $${paramIndex++}`);
      values.push(status);
    }

    if (atendente_id !== undefined) {
      updates.push(`atendente_id = $${paramIndex++}`);
      values.push(atendente_id);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'Nenhum campo para atualizar' });
    }

    // Adicionar timestamp de atualização
    updates.push(`atualizado_em = NOW()`);

    // ID é o último parâmetro
    values.push(id);

    const result = await db.query(
      `UPDATE conversas 
       SET ${updates.join(', ')}
       WHERE id = $${paramIndex}
       RETURNING *`,
      values
    );

    // Emitir evento Socket.IO para atualização em tempo real
    const io = req.app.get('io');
    if (io) {
      const usuariosNotificacao = await obterUsuariosParaNotificacao(result.rows[0]);
      usuariosNotificacao.forEach(usuarioId => {
        io.to(`usuario_${usuarioId}`).emit('conversa_atualizada', {
          conversaId: id,
          conversa: result.rows[0]
        });
      });
    }

    res.json({ success: true, conversa: result.rows[0] });
  } catch (error) {
    console.error('Erro ao atualizar conversa:', error);
    res.status(500).json({ error: error.message });
  }
});

// ✅ ROTA: Excluir conversa (apenas diretores)
router.delete('/conversas/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const usuarioId = req.session.usuarioId;

    const usuarioResult = await db.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    const cargo = usuarioResult.rows[0]?.cargo;

    if (cargo !== 'diretor') {
      return res.status(403).json({ error: 'Apenas diretores podem excluir conversas' });
    }

    const conversaResult = await db.query(
      'SELECT * FROM conversas WHERE id = $1',
      [id]
    );

    if (conversaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }

    const conversa = conversaResult.rows[0];

    await db.query('DELETE FROM mensagens WHERE conversa_id = $1', [id]);
    await db.query('DELETE FROM conversas WHERE id = $1', [id]);

    // Emitir evento Socket.IO para remoção em tempo real
    const io = req.app.get('io');
    if (io) {
      const usuariosNotificacao = await obterUsuariosParaNotificacao(conversa);
      usuariosNotificacao.forEach(usuarioId => {
        io.to(`usuario_${usuarioId}`).emit('conversa_excluida', {
          conversaId: id
        });
      });
    }

    res.json({ success: true, message: 'Conversa excluída com sucesso' });
  } catch (error) {
    console.error('Erro ao excluir conversa:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/media/:mediaId', requireAuth, async (req, res) => {
  const { mediaId } = req.params;
  
  try {
    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;

    if (!WHATSAPP_TOKEN) {
      throw new Error('Token do WhatsApp não configurado');
    }

    // 🔍 VERIFICAR SE A MÍDIA JÁ ESTÁ EM CACHE
    const cachedFiles = fs.readdirSync(MEDIA_CACHE_DIR).filter(f => f.startsWith(mediaId));
    
    if (cachedFiles.length > 0) {
      const cachedFilePath = path.join(MEDIA_CACHE_DIR, cachedFiles[0]);
      const extension = path.extname(cachedFiles[0]);
      
      // Mapear extensão para mime-type
      const mimeTypes = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.mp4': 'video/mp4',
        '.ogg': 'audio/ogg',
        '.mp3': 'audio/mpeg',
        '.pdf': 'application/pdf',
        '.doc': 'application/msword',
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      };
      const mimeType = mimeTypes[extension] || 'application/octet-stream';
      
      console.log(`✅ [CACHE] Mídia encontrada em cache: ${cachedFiles[0]}`);
      
      const fileData = fs.readFileSync(cachedFilePath);
      res.set('Content-Type', mimeType);
      res.set('Content-Length', fileData.length);
      res.set('Cache-Control', 'public, max-age=31536000'); // Cache por 1 ano
      return res.send(fileData);
    }

    // 📥 MÍDIA NÃO ESTÁ EM CACHE - BAIXAR DO WHATSAPP
    console.log(`📥 [MÍDIA] Requisição de mídia - ID: ${mediaId} (não encontrada em cache)`);
    console.log(`🔍 [MÍDIA] Buscando URL da mídia no WhatsApp API...`);
    
    const mediaResponse = await axios.get(
      `https://graph.facebook.com/v18.0/${mediaId}`,
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`
        },
        timeout: 30000
      }
    );

    const mediaUrl = mediaResponse.data.url;
    const mimeType = mediaResponse.data.mime_type || 'application/octet-stream';
    const fileSize = mediaResponse.data.file_size || 'desconhecido';
    
    console.log(`📦 [MÍDIA] Mídia encontrada - Tipo: ${mimeType}, Tamanho: ${fileSize} bytes`);
    console.log(`⬇️ [MÍDIA] Baixando arquivo...`);

    const fileResponse = await axios.get(mediaUrl, {
      headers: {
        'Authorization': `Bearer ${WHATSAPP_TOKEN}`
      },
      responseType: 'arraybuffer',
      timeout: 60000,
      maxContentLength: 50 * 1024 * 1024
    });

    console.log(`✅ [MÍDIA] Arquivo baixado com sucesso - ${fileResponse.data.length} bytes`);

    // 💾 SALVAR NO CACHE
    const extensionMap = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'video/mp4': '.mp4',
      'audio/ogg': '.ogg',
      'audio/mpeg': '.mp3',
      'audio/mp4': '.mp3',
      'application/pdf': '.pdf',
      'application/msword': '.doc',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx'
    };
    const extension = extensionMap[mimeType] || '.bin';
    const cachedFileName = `${mediaId}${extension}`;
    const cachedFilePath = path.join(MEDIA_CACHE_DIR, cachedFileName);
    
    fs.writeFileSync(cachedFilePath, fileResponse.data);
    console.log(`💾 [CACHE] Mídia salva em cache: ${cachedFileName}`);

    res.set('Content-Type', mimeType);
    res.set('Content-Length', fileResponse.data.length);
    res.set('Accept-Ranges', 'bytes');
    res.set('Cache-Control', 'public, max-age=31536000'); // Cache por 1 ano
    res.send(fileResponse.data);
  } catch (error) {
    console.error('❌ [MÍDIA] Erro ao buscar mídia:', error.message);
    console.error('❌ [MÍDIA] Media ID:', mediaId);
    
    if (error.response) {
      console.error('❌ [MÍDIA] Status:', error.response.status);
      console.error('❌ [MÍDIA] Dados:', JSON.stringify(error.response.data, null, 2));
      
      // Erro 400 com subcode 33: Permissões ou mídia não encontrada
      if (error.response.status === 400 && error.response.data?.error?.error_subcode === 33) {
        console.error('⚠️ [MÍDIA] Possíveis causas:');
        console.error('   1. Mídia expirada (WhatsApp apaga após 30 dias)');
        console.error('   2. Token sem permissão para acessar esta mídia');
        console.error('   3. Mídia foi enviada para outro número/linha do WhatsApp');
        
        return res.status(410).json({ 
          error: 'Mídia indisponível',
          message: 'Esta mídia não pode ser acessada. Possíveis causas: arquivo expirado (WhatsApp apaga após 30 dias), falta de permissões, ou mídia de outra linha telefônica.'
        });
      }
      
      // Erro 404 ou 410: Mídia definitivamente não existe mais
      if (error.response.status === 404 || error.response.status === 410) {
        return res.status(410).json({ 
          error: 'Mídia não encontrada',
          message: 'Esta mídia não está mais disponível no WhatsApp. Arquivos são apagados após 30 dias.'
        });
      }
    }
    res.status(500).json({ error: 'Erro ao carregar mídia' });
  }
});

router.get('/testar-credenciais', requireAuth, async (req, res) => {
  try {
    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
    const WHATSAPP_PHONE_ID = process.env.WHATSAPP_PHONE_ID;

    const diagnostico = {
      token_configurado: !!WHATSAPP_TOKEN,
      token_primeiros_chars: WHATSAPP_TOKEN ? WHATSAPP_TOKEN.substring(0, 10) + '...' : null,
      phone_id_configurado: !!WHATSAPP_PHONE_ID,
      phone_id: WHATSAPP_PHONE_ID,
      testes: {}
    };

    if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_ID) {
      return res.json({ 
        sucesso: false,
        diagnostico,
        erro: 'Credenciais não configuradas corretamente'
      });
    }

    try {
      const testePhone = await axios.get(
        `https://graph.facebook.com/v18.0/${WHATSAPP_PHONE_ID}`,
        {
          headers: { 'Authorization': `Bearer ${WHATSAPP_TOKEN}` },
          params: { fields: 'id,display_phone_number,verified_name,quality_rating' }
        }
      );
      diagnostico.testes.phone_info = {
        sucesso: true,
        dados: testePhone.data
      };
    } catch (error) {
      diagnostico.testes.phone_info = {
        sucesso: false,
        erro: error.response?.data?.error?.message || error.message,
        detalhes: error.response?.data
      };
    }

    res.json({ 
      sucesso: diagnostico.testes.phone_info?.sucesso || false,
      diagnostico 
    });
  } catch (error) {
    res.status(500).json({ 
      sucesso: false,
      erro: error.message 
    });
  }
});

router.post('/registro/solicitar-codigo', requireAuth, async (req, res) => {
  try {
    const { phoneNumber, method = 'SMS', language = 'pt_BR' } = req.body;
    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
    const WHATSAPP_PHONE_ID = process.env.WHATSAPP_PHONE_ID;

    if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_ID) {
      return res.status(400).json({ error: 'Credenciais do WhatsApp não configuradas' });
    }

    console.log(`📱 [REGISTRO] Solicitando código de verificação para ${phoneNumber} via ${method}`);

    const response = await axios.post(
      `https://graph.facebook.com/v18.0/${WHATSAPP_PHONE_ID}/request_code`,
      null,
      {
        params: {
          code_method: method,
          language: language
        },
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log(`✅ [REGISTRO] Código solicitado com sucesso!`, response.data);

    res.json({ 
      success: true, 
      message: `Código de verificação enviado via ${method}`,
      data: response.data 
    });
  } catch (error) {
    console.error('❌ [REGISTRO] Erro ao solicitar código:', error.message);
    if (error.response) {
      console.error('❌ [REGISTRO] Status:', error.response.status);
      console.error('❌ [REGISTRO] Dados:', JSON.stringify(error.response.data, null, 2));
    }
    res.status(500).json({ 
      error: error.response?.data?.error?.message || error.message,
      details: error.response?.data 
    });
  }
});

router.post('/registro/verificar-codigo', requireAuth, async (req, res) => {
  try {
    const { code } = req.body;
    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
    const WHATSAPP_PHONE_ID = process.env.WHATSAPP_PHONE_ID;

    if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_ID) {
      return res.status(400).json({ error: 'Credenciais do WhatsApp não configuradas' });
    }

    if (!code) {
      return res.status(400).json({ error: 'Código de verificação é obrigatório' });
    }

    console.log(`🔐 [REGISTRO] Verificando código...`);

    const response = await axios.post(
      `https://graph.facebook.com/v18.0/${WHATSAPP_PHONE_ID}/verify_code`,
      { code },
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log(`✅ [REGISTRO] Código verificado com sucesso!`, response.data);

    res.json({ 
      success: true, 
      message: 'Código verificado com sucesso!',
      data: response.data 
    });
  } catch (error) {
    console.error('❌ [REGISTRO] Erro ao verificar código:', error.message);
    if (error.response) {
      console.error('❌ [REGISTRO] Status:', error.response.status);
      console.error('❌ [REGISTRO] Dados:', JSON.stringify(error.response.data, null, 2));
    }
    res.status(500).json({ 
      error: error.response?.data?.error?.message || error.message,
      details: error.response?.data 
    });
  }
});

// ========== NOVA ROTA DE TRANSFERÊNCIA (SEM MENSAGEM DE SISTEMA) ==========
router.post('/conversas/:id/transferir', requireAuth, async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    const { atendenteId } = req.body;
    const usuarioId = req.session.usuarioId;
    
    const usuarioResult = await client.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    
    if (usuarioResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(401).json({ error: 'Usuário não autenticado' });
    }
    
    const cargo = usuarioResult.rows[0].cargo;
    
    const conversaResult = await client.query(
      'SELECT * FROM conversas WHERE id = $1',
      [id]
    );
    
    if (conversaResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }
    
    const conversa = conversaResult.rows[0];
    
    if (cargo !== 'diretor' && conversa.atendente_id && conversa.atendente_id !== usuarioId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Você não tem permissão para transferir esta conversa' });
    }
    
    const atendenteIdFinal = atendenteId || null;
    
    if (conversa.atendente_id !== atendenteIdFinal) {
      await client.query(
        `INSERT INTO historico_transferencias 
         (conversa_id, atendente_anterior_id, atendente_novo_id, transferido_por)
         VALUES ($1, $2, $3, $4)`,
        [id, conversa.atendente_id, atendenteIdFinal, usuarioId]
      );
    }
    
    await client.query(
      `UPDATE conversas 
       SET atendente_id = $1, atualizado_em = NOW() 
       WHERE id = $2`,
      [atendenteIdFinal, id]
    );
    
    await client.query('COMMIT');
    
    const conversaAtualizada = await db.query(
      `SELECT c.*, p.nome as pessoa_nome, u.nome as atendente_nome
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.id = $1`,
      [id]
    );
    
    const io = req.app.get('io');
    if (io) {
      io.emit('conversa_atualizada', {
        conversaId: id,
        conversa: conversaAtualizada.rows[0]
      });
      io.emit('transferencia_realizada', { conversaId: id });
    }
    
    res.json({ success: true, conversa: conversaAtualizada.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Erro ao transferir conversa:', error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.post('/conversas/:id/atribuir', requireAuth, async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    const { atendenteId } = req.body;
    const usuarioId = req.session.usuarioId;
    
    const usuarioResult = await client.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    
    if (usuarioResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(401).json({ error: 'Usuário não autenticado' });
    }
    
    const cargo = usuarioResult.rows[0].cargo;
    
    const conversaResult = await client.query(
      'SELECT * FROM conversas WHERE id = $1',
      [id]
    );
    
    if (conversaResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }
    
    const conversa = conversaResult.rows[0];
    
    if (cargo !== 'diretor' && conversa.atendente_id && conversa.atendente_id !== usuarioId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Você não tem permissão para transferir esta conversa' });
    }
    
    const atendenteIdFinal = atendenteId || null;
    
    if (conversa.atendente_id !== atendenteIdFinal) {
      await client.query(
        `INSERT INTO historico_transferencias 
         (conversa_id, atendente_anterior_id, atendente_novo_id, transferido_por)
         VALUES ($1, $2, $3, $4)`,
        [id, conversa.atendente_id, atendenteIdFinal, usuarioId]
      );
      
      const transferidoPorResult = await client.query(
        'SELECT nome FROM usuarios WHERE id = $1',
        [usuarioId]
      );
      const transferidoPor = transferidoPorResult.rows[0]?.nome || 'Sistema';
      
      let mensagemTexto = '';
      
      if (conversa.atendente_id && atendenteIdFinal) {
        const anteriorResult = await client.query('SELECT nome FROM usuarios WHERE id = $1', [conversa.atendente_id]);
        const novoResult = await client.query('SELECT nome FROM usuarios WHERE id = $1', [atendenteIdFinal]);
        const anterior = anteriorResult.rows[0]?.nome || 'Desconhecido';
        const novo = novoResult.rows[0]?.nome || 'Desconhecido';
        mensagemTexto = `Conversa transferida por ${transferidoPor} de ${anterior} para ${novo}`;
      } else if (atendenteIdFinal) {
        const novoResult = await client.query('SELECT nome FROM usuarios WHERE id = $1', [atendenteIdFinal]);
        const novo = novoResult.rows[0]?.nome || 'Desconhecido';
        mensagemTexto = `Conversa atribuida a ${novo} por ${transferidoPor}`;
      } else {
        mensagemTexto = `Conversa desatribuida por ${transferidoPor}`;
      }
      
      console.log('📝 Inserindo mensagem de sistema:', {
        conversa_id: id,
        tipo: 'sistema',
        conteudo: mensagemTexto
      });
      
      await client.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, enviado_em) 
         VALUES ($1, $2, $3, NOW())`,
        [id, 'sistema', mensagemTexto]
      );
      
      console.log('✅ Mensagem de sistema inserida com sucesso');
    }
    
    await client.query(
      `UPDATE conversas 
       SET atendente_id = $1, atualizado_em = NOW() 
       WHERE id = $2`,
      [atendenteIdFinal, id]
    );
    
    await client.query('COMMIT');
    
    const conversaAtualizada = await db.query(
      `SELECT c.*, p.nome as pessoa_nome, u.nome as atendente_nome
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.id = $1`,
      [id]
    );
    
    const io = req.app.get('io');
    if (io) {
      io.emit('conversa_atualizada', {
        conversaId: id,
        conversa: conversaAtualizada.rows[0]
      });
      io.emit('transferencia_realizada', { conversaId: id });
    }
    
    res.json({ success: true, conversa: conversaAtualizada.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Erro ao atribuir atendente:', error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.post('/nova-conversa', requireAuth, async (req, res) => {
  try {
    const { nome, telefone, phoneNumberId, mensagemInicial } = req.body;
    const usuarioId = req.session.usuarioId;

    if (!nome || !telefone || !phoneNumberId) {
      return res.status(400).json({ error: 'Nome, telefone e linha telefônica são obrigatórios' });
    }

    const numeroFormatado = normalizarNumeroWhatsApp(telefone);
    console.log(`📞 Nova conversa - Telefone: ${telefone} -> Normalizado: ${numeroFormatado} | Linha: ${phoneNumberId}`);
    
    if (!numeroFormatado || numeroFormatado.length < 10) {
      return res.status(400).json({ error: 'Número de telefone inválido' });
    }

    // Verificar se já existe conversa com este número NESTA LINHA telefônica
    const conversaExistente = await db.query(
      'SELECT * FROM conversas WHERE numero_whatsapp = $1 AND phone_number_id = $2',
      [numeroFormatado, phoneNumberId]
    );

    if (conversaExistente.rows.length > 0) {
      return res.status(400).json({ 
        error: 'Já existe uma conversa com este número nesta linha telefônica',
        conversaId: conversaExistente.rows[0].id 
      });
    }

    let pessoaId = null;
    const numeroSemDDI = numeroFormatado.replace(/^55/, '');
    
    const pessoaExistente = await db.query(
      'SELECT id FROM pessoas WHERE telefone = $1',
      [numeroSemDDI]
    );

    if (pessoaExistente.rows.length > 0) {
      pessoaId = pessoaExistente.rows[0].id;
    } else {
      const novaPessoa = await db.query(
        `INSERT INTO pessoas (nome, telefone) 
         VALUES ($1, $2) 
         RETURNING id`,
        [nome, numeroSemDDI]
      );
      pessoaId = novaPessoa.rows[0].id;
    }

    // Criar conversa sem atendente (será atribuída apenas se configurado)
    const novaConversa = await db.query(
      `INSERT INTO conversas (pessoa_id, numero_whatsapp, phone_number_id, status, ultima_mensagem) 
       VALUES ($1, $2, $3, 'aguardando', $4) 
       RETURNING *`,
      [pessoaId, numeroFormatado, phoneNumberId, mensagemInicial || 'Nova conversa iniciada']
    );

    // Aplicar atribuição automática se configurado
    await aplicarAtribuicaoAutomatica(novaConversa.rows[0].id, usuarioId);

    if (mensagemInicial) {
      const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;

      if (!WHATSAPP_TOKEN || !phoneNumberId) {
        throw new Error('Credenciais do WhatsApp não configuradas');
      }

      // Usar o phone_number_id correto (linha selecionada pelo usuário)
      const sendResponse = await axios.post(
        `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`,
        {
          messaging_product: 'whatsapp',
          to: numeroFormatado,
          type: 'text',
          text: { body: mensagemInicial }
        },
        {
          headers: {
            'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
            'Content-Type': 'application/json'
          }
        }
      );

      await db.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, whatsapp_message_id, enviado_por_usuario_id, status, enviado_em) 
         VALUES ($1, 'enviada', $2, $3, $4, 'sent', NOW())`,
        [novaConversa.rows[0].id, mensagemInicial, sendResponse.data.messages[0].id, usuarioId]
      );

      await db.query(
        `UPDATE conversas 
         SET ultima_mensagem = $1, ultima_mensagem_em = NOW() 
         WHERE id = $2`,
        [mensagemInicial, novaConversa.rows[0].id]
      );
    }

    const conversaCompleta = await db.query(
      `SELECT c.*, p.nome as pessoa_nome, p.telefone, u.nome as atendente_nome
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.id = $1`,
      [novaConversa.rows[0].id]
    );

    const io = req.app.get('io');
    if (io) {
      const usuariosNotificacao = await obterUsuariosParaNotificacao(conversaCompleta.rows[0]);
      
      usuariosNotificacao.forEach(usuarioId => {
        io.to(`usuario_${usuarioId}`).emit('nova_conversa', conversaCompleta.rows[0]);
      });
    }

    res.json({ 
      success: true, 
      conversa: conversaCompleta.rows[0] 
    });
  } catch (error) {
    console.error('❌ Erro ao criar nova conversa:', error);
    res.status(500).json({ 
      error: error.message || 'Erro ao criar conversa' 
    });
  }
});


router.post('/registro/registrar-numero', requireAuth, async (req, res) => {
  try {
    const { pin } = req.body;
    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
    const WHATSAPP_PHONE_ID = process.env.WHATSAPP_PHONE_ID;

    if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_ID) {
      return res.status(400).json({ error: 'Credenciais do WhatsApp não configuradas' });
    }

    if (!pin) {
      return res.status(400).json({ error: 'PIN de verificação em 2 etapas é obrigatório' });
    }

    console.log(`🎯 [REGISTRO] Registrando número no WhatsApp...`);

    const response = await axios.post(
      `https://graph.facebook.com/v18.0/${WHATSAPP_PHONE_ID}/register`,
      {
        messaging_product: 'whatsapp',
        pin: pin
      },
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log(`✅ [REGISTRO] Número registrado com sucesso!`, response.data);

    res.json({ 
      success: true, 
      message: 'Número registrado com sucesso no WhatsApp Business API!',
      data: response.data 
    });
  } catch (error) {
    console.error('❌ [REGISTRO] Erro ao registrar número:', error.message);
    if (error.response) {
      console.error('❌ [REGISTRO] Status:', error.response.status);
      console.error('❌ [REGISTRO] Dados:', JSON.stringify(error.response.data, null, 2));
    }
    res.status(500).json({ 
      error: error.response?.data?.error?.message || error.message,
      details: error.response?.data 
    });
  }
});

// ✅ ROTA: Métricas de SLA e Tempo de Resposta
router.get('/metricas/sla', requireAuth, async (req, res) => {
  try {
    console.log('📊 [SLA] Iniciando cálculo de métricas...');
    console.log('📊 [SLA] req.usuario:', req.usuario);
    const { cargo } = req.usuario;
    const usuarioId = req.usuario.id;
    console.log('📊 [SLA] Cargo:', cargo, '| Usuário ID:', usuarioId);

    // Buscar conversas (com controle de acesso)
    let queryConversas = `
      SELECT 
        c.*,
        p.nome as pessoa_nome,
        u.nome as atendente_nome,
        EXTRACT(EPOCH FROM (NOW() - c.ultima_mensagem_em)) as tempo_desde_ultima,
        CASE 
          WHEN c.primeira_resposta_em IS NULL THEN 
            EXTRACT(EPOCH FROM (NOW() - c.criado_em))
          ELSE 
            c.tempo_primeira_resposta
        END as tempo_espera_atual
      FROM conversas c
      LEFT JOIN pessoas p ON p.id = c.pessoa_id
      LEFT JOIN usuarios u ON u.id = c.atendente_id
      WHERE c.status = 'ativa'
    `;

    const params = [];
    
    if (cargo !== 'Diretor') {
      queryConversas += ` AND (c.atendente_id = $1 OR c.atendente_id IS NULL)`;
      params.push(usuarioId);
    }

    queryConversas += ` ORDER BY c.ultima_mensagem_em DESC`;

    const conversas = await db.query(queryConversas, params);

    // Calcular métricas
    const agora = Date.now();
    const SLA_ALERTA = 5 * 60; // 5 minutos
    const SLA_CRITICO = 30 * 60; // 30 minutos

    let totalTempoResposta = 0;
    let conversasRespondidas = 0;
    let conversasPendentes = 0;
    let conversasAtrasadas = [];
    let conversasOk = 0;
    let conversasAlerta = 0;
    let conversasCriticas = 0;

    conversas.rows.forEach(conversa => {
      const tempoEspera = conversa.tempo_espera_atual || 0;

      // Se já foi respondida
      if (conversa.primeira_resposta_em && conversa.tempo_primeira_resposta) {
        totalTempoResposta += parseInt(conversa.tempo_primeira_resposta);
        conversasRespondidas++;
      }

      // Se está pendente (sem primeira resposta)
      if (!conversa.primeira_resposta_em) {
        conversasPendentes++;

        // Classificar por SLA
        if (tempoEspera >= SLA_CRITICO) {
          conversasCriticas++;
          conversasAtrasadas.push({
            id: conversa.id,
            cliente: conversa.pessoa_nome || conversa.numero_whatsapp,
            tempoEspera: Math.floor(tempoEspera),
            urgencia: 'critico'
          });
        } else if (tempoEspera >= SLA_ALERTA) {
          conversasAlerta++;
          conversasAtrasadas.push({
            id: conversa.id,
            cliente: conversa.pessoa_nome || conversa.numero_whatsapp,
            tempoEspera: Math.floor(tempoEspera),
            urgencia: 'alerta'
          });
        } else {
          conversasOk++;
        }
      }
    });

    // Calcular tempo médio
    const tempoMedioResposta = conversasRespondidas > 0 
      ? Math.floor(totalTempoResposta / conversasRespondidas) 
      : 0;

    // Calcular taxa de SLA (% respondidas dentro do prazo de 30 min)
    const conversasNoPrazo = conversas.rows.filter(c => 
      c.tempo_primeira_resposta && c.tempo_primeira_resposta <= SLA_CRITICO
    ).length;
    
    const taxaSLA = conversasRespondidas > 0 
      ? Math.floor((conversasNoPrazo / conversasRespondidas) * 100) 
      : 100;

    // Ordenar atrasadas por tempo de espera (mais urgente primeiro)
    conversasAtrasadas.sort((a, b) => b.tempoEspera - a.tempoEspera);

    const resposta = {
      tempoMedioResposta, // em segundos
      conversasPendentes,
      conversasRespondidas,
      taxaSLA, // em %
      slaDistribuicao: {
        ok: conversasOk,
        alerta: conversasAlerta,
        critico: conversasCriticas
      },
      conversasAtrasadas: conversasAtrasadas.slice(0, 10), // Top 10 mais urgentes
      totalConversas: conversas.rows.length
    };
    
    console.log('📊 [SLA] Métricas calculadas:', resposta);
    res.json(resposta);

  } catch (error) {
    console.error('❌ [SLA] Erro ao buscar métricas SLA:', error);
    res.status(500).json({ error: error.message });
  }
});

// ========== MENSAGENS PRONTAS / RESPOSTAS RÁPIDAS ==========

// GET: Listar mensagens prontas (com filtro de visibilidade)
router.get('/mensagens-prontas', requireAuth, async (req, res) => {
  try {
    const { id: usuarioId, cargo } = req.usuario;
    
    let query = `
      SELECT 
        mp.*,
        u.nome as usuario_nome,
        c.nome as criador_nome
      FROM mensagens_prontas mp
      LEFT JOIN usuarios u ON u.id = mp.usuario_id
      LEFT JOIN usuarios c ON c.id = mp.criado_por
      WHERE 
        mp.visibilidade = 'todos'
        OR (mp.visibilidade = 'especifico' AND mp.usuario_id = $1)
        OR (mp.visibilidade = 'diretor' AND $2 = 'Diretor')
      ORDER BY mp.categoria ASC, mp.atalho ASC
    `;
    
    const result = await db.query(query, [usuarioId, cargo]);
    
    // Agrupar mensagens por categoria
    const agrupado = {
      geral: [],
      'follow-up': [],
      cobranca: []
    };
    
    result.rows.forEach(msg => {
      const cat = msg.categoria || 'geral';
      if (agrupado[cat]) {
        agrupado[cat].push(msg);
      }
    });
    
    res.json(agrupado);
    
  } catch (error) {
    console.error('Erro ao listar mensagens prontas:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST: Criar mensagem pronta
router.post('/mensagens-prontas', requireAuth, async (req, res) => {
  try {
    const { atalho, titulo, mensagem, categoria, visibilidade, usuarioId } = req.body;
    const criadoPor = req.usuario.id;
    
    // Validações
    if (!atalho || !titulo || !mensagem || !visibilidade) {
      return res.status(400).json({ error: 'Dados incompletos' });
    }
    
    // Verificar se atalho já existe
    const existe = await db.query(
      'SELECT id FROM mensagens_prontas WHERE atalho = $1',
      [atalho]
    );
    
    if (existe.rows.length > 0) {
      return res.status(400).json({ error: 'Este atalho já está em uso' });
    }
    
    // Inserir mensagem pronta
    const result = await db.query(
      `INSERT INTO mensagens_prontas 
       (atalho, titulo, mensagem, categoria, visibilidade, usuario_id, criado_por) 
       VALUES ($1, $2, $3, $4, $5, $6, $7) 
       RETURNING *`,
      [atalho, titulo, mensagem, categoria || 'geral', visibilidade, usuarioId || null, criadoPor]
    );
    
    res.json(result.rows[0]);
    
  } catch (error) {
    console.error('Erro ao criar mensagem pronta:', error);
    res.status(500).json({ error: error.message });
  }
});

// PUT: Editar mensagem pronta
router.put('/mensagens-prontas/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { atalho, titulo, mensagem, categoria, visibilidade, usuarioId } = req.body;
    
    // Validações
    if (!atalho || !titulo || !mensagem || !visibilidade) {
      return res.status(400).json({ error: 'Dados incompletos' });
    }
    
    // Verificar se atalho já existe (exceto o próprio)
    const existe = await db.query(
      'SELECT id FROM mensagens_prontas WHERE atalho = $1 AND id != $2',
      [atalho, id]
    );
    
    if (existe.rows.length > 0) {
      return res.status(400).json({ error: 'Este atalho já está em uso' });
    }
    
    const result = await db.query(
      `UPDATE mensagens_prontas 
       SET atalho = $1, titulo = $2, mensagem = $3, categoria = $4, visibilidade = $5, 
           usuario_id = $6, updated_at = CURRENT_TIMESTAMP
       WHERE id = $7
       RETURNING *`,
      [atalho, titulo, mensagem, categoria || 'geral', visibilidade, usuarioId || null, id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Mensagem pronta não encontrada' });
    }
    
    res.json(result.rows[0]);
    
  } catch (error) {
    console.error('Erro ao editar mensagem pronta:', error);
    res.status(500).json({ error: error.message });
  }
});

// DELETE: Deletar mensagem pronta
router.delete('/mensagens-prontas/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.query(
      'DELETE FROM mensagens_prontas WHERE id = $1 RETURNING *',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Mensagem pronta não encontrada' });
    }
    
    res.json({ success: true, mensagem: result.rows[0] });
    
  } catch (error) {
    console.error('Erro ao deletar mensagem pronta:', error);
    res.status(500).json({ error: error.message });
  }
});

// ========== NOTAS INTERNAS ==========

// GET: Listar notas de uma conversa
router.get('/conversas/:conversaId/notas', requireAuth, async (req, res) => {
  try {
    const { conversaId } = req.params;
    
    const notas = await db.query(
      `SELECT n.*, u.nome as usuario_nome
       FROM notas_internas n
       LEFT JOIN usuarios u ON u.id = n.usuario_id
       WHERE n.conversa_id = $1
       ORDER BY n.created_at DESC`,
      [conversaId]
    );
    
    res.json(notas.rows);
    
  } catch (error) {
    console.error('Erro ao listar notas internas:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST: Criar nota interna
router.post('/conversas/:conversaId/notas', requireAuth, async (req, res) => {
  try {
    const { conversaId } = req.params;
    const { nota } = req.body;
    const usuarioId = req.usuario.id;
    
    if (!nota || !nota.trim()) {
      return res.status(400).json({ error: 'Nota não pode estar vazia' });
    }
    
    const result = await db.query(
      `INSERT INTO notas_internas (conversa_id, usuario_id, nota)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [conversaId, usuarioId, nota.trim()]
    );
    
    // Buscar com nome do usuário
    const notaCompleta = await db.query(
      `SELECT n.*, u.nome as usuario_nome
       FROM notas_internas n
       LEFT JOIN usuarios u ON u.id = n.usuario_id
       WHERE n.id = $1`,
      [result.rows[0].id]
    );
    
    // Criar mensagem de sistema
    const usuario = await db.query('SELECT nome FROM usuarios WHERE id = $1', [usuarioId]);
    if (usuario.rows.length > 0) {
      const previewNota = nota.trim().length > 50 ? nota.trim().substring(0, 50) + '...' : nota.trim();
      const msgSistema = await db.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, enviado_em) 
         VALUES ($1, $2, $3, NOW())
         RETURNING *`,
        [conversaId, 'sistema', `Nota interna adicionada por ${usuario.rows[0].nome}: "${previewNota}"`]
      );
      
      // Emitir via Socket.IO com payload completo
      if (msgSistema.rows.length > 0) {
        const conversa = await db.query(
          `SELECT c.*, p.nome as pessoa_nome FROM conversas c
           LEFT JOIN pessoas p ON c.pessoa_id = p.id WHERE c.id = $1`,
          [conversaId]
        );
        
        req.app.get('io').emit('nova_mensagem', {
          conversaId: conversaId,
          mensagem: msgSistema.rows[0],
          conversa: conversa.rows[0],
          clienteNome: conversa.rows[0]?.pessoa_nome || conversa.rows[0]?.numero_whatsapp
        });
      }
    }
    
    res.json(notaCompleta.rows[0]);
    
  } catch (error) {
    console.error('Erro ao criar nota interna:', error);
    res.status(500).json({ error: error.message });
  }
});

// PUT: Editar nota interna
router.put('/notas/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { nota } = req.body;
    
    if (!nota || !nota.trim()) {
      return res.status(400).json({ error: 'Nota não pode estar vazia' });
    }
    
    const result = await db.query(
      `UPDATE notas_internas 
       SET nota = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [nota.trim(), id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Nota não encontrada' });
    }
    
    res.json(result.rows[0]);
    
  } catch (error) {
    console.error('Erro ao editar nota interna:', error);
    res.status(500).json({ error: error.message });
  }
});

// DELETE: Deletar nota interna
router.delete('/notas/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.query(
      'DELETE FROM notas_internas WHERE id = $1 RETURNING *',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Nota não encontrada' });
    }
    
    res.json({ success: true });
    
  } catch (error) {
    console.error('Erro ao deletar nota interna:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET: Histórico de transferências de uma conversa
router.get('/conversas/:conversaId/transferencias', requireAuth, async (req, res) => {
  try {
    const { conversaId } = req.params;
    
    const transferencias = await db.query(
      `SELECT 
        ht.*,
        u1.nome as atendente_anterior_nome,
        u2.nome as atendente_novo_nome,
        u3.nome as transferido_por_nome
       FROM historico_transferencias ht
       LEFT JOIN usuarios u1 ON u1.id = ht.atendente_anterior_id
       LEFT JOIN usuarios u2 ON u2.id = ht.atendente_novo_id
       LEFT JOIN usuarios u3 ON u3.id = ht.transferido_por
       WHERE ht.conversa_id = $1
       ORDER BY ht.created_at DESC`,
      [conversaId]
    );
    
    res.json(transferencias.rows);
    
  } catch (error) {
    console.error('Erro ao buscar histórico de transferências:', error);
    res.status(500).json({ error: error.message });
  }
});

// ========== RESOLVER / REABRIR CONVERSA ==========

// POST: Resolver conversa
router.post('/conversas/:id/resolver', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const usuarioId = req.usuario.id;
    
    await db.query(
      `UPDATE conversas 
       SET status = 'resolvida', resolvida_em = NOW(), resolvida_por = $1
       WHERE id = $2`,
      [usuarioId, id]
    );
    
    // Criar mensagem de sistema
    const usuario = await db.query('SELECT nome FROM usuarios WHERE id = $1', [usuarioId]);
    let mensagemSistemaResolvida = null;
    if (usuario.rows.length > 0) {
      const msgSistema = await db.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, enviado_em) 
         VALUES ($1, $2, $3, NOW())
         RETURNING *`,
        [id, 'sistema', `Conversa resolvida por ${usuario.rows[0].nome}`]
      );
      
      mensagemSistemaResolvida = msgSistema.rows[0];
    }
    
    const conversaAtualizada = await db.query(
      `SELECT c.*, p.nome as pessoa_nome, u.nome as atendente_nome
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.id = $1`,
      [id]
    );
    
    const io = req.app.get('io');
    if (io) {
      // Emitir mensagem de sistema com payload completo
      if (mensagemSistemaResolvida) {
        io.emit('nova_mensagem', {
          conversaId: id,
          mensagem: mensagemSistemaResolvida,
          conversa: conversaAtualizada.rows[0],
          clienteNome: conversaAtualizada.rows[0].pessoa_nome || conversaAtualizada.rows[0].numero_whatsapp
        });
      }
      
      io.emit('conversa_atualizada', {
        conversaId: id,
        conversa: conversaAtualizada.rows[0]
      });
    }
    
    res.json({ success: true, conversa: conversaAtualizada.rows[0] });
  } catch (error) {
    console.error('Erro ao resolver conversa:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST: Desmarcar pendência de resposta
router.post('/conversas/:id/desmarcar-pendencia', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    await db.query(
      `UPDATE conversas 
       SET pendente_resposta = false,
           pendente_resposta_em = NULL
       WHERE id = $1`,
      [id]
    );
    
    const conversaAtualizada = await db.query(
      `SELECT c.*, p.nome as pessoa_nome, u.nome as atendente_nome
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.id = $1`,
      [id]
    );
    
    const io = req.app.get('io');
    if (io) {
      io.emit('conversa_atualizada', {
        conversaId: id,
        conversa: conversaAtualizada.rows[0]
      });
    }
    
    res.json({ success: true, conversa: conversaAtualizada.rows[0] });
  } catch (error) {
    console.error('Erro ao desmarcar pendência:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST: Toggle "Não requer resposta"
router.post('/conversas/:id/nao-requer-resposta', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const conversaAtual = await db.query(
      'SELECT nao_requer_resposta FROM conversas WHERE id = $1',
      [id]
    );
    
    if (conversaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }
    
    const novoValor = !conversaAtual.rows[0].nao_requer_resposta;
    
    await db.query(
      'UPDATE conversas SET nao_requer_resposta = $1 WHERE id = $2',
      [novoValor, id]
    );
    
    const conversaAtualizada = await db.query(
      `SELECT c.*, p.nome as pessoa_nome, u.nome as atendente_nome
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.id = $1`,
      [id]
    );
    
    const io = req.app.get('io');
    if (io) {
      io.emit('conversa_atualizada', {
        conversaId: id,
        conversa: conversaAtualizada.rows[0]
      });
    }
    
    res.json({ success: true, nao_requer_resposta: novoValor, conversa: conversaAtualizada.rows[0] });
  } catch (error) {
    console.error('Erro ao alternar não requer resposta:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST: Marcar/desmarcar conversa como não lida
router.post('/conversas/:id/marcar-nao-lida', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const conversaAtual = await db.query(
      'SELECT marcada_nao_lida FROM conversas WHERE id = $1',
      [id]
    );
    
    if (conversaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }
    
    const novoValor = !conversaAtual.rows[0].marcada_nao_lida;
    
    await db.query(
      'UPDATE conversas SET marcada_nao_lida = $1 WHERE id = $2',
      [novoValor, id]
    );
    
    const conversaAtualizada = await db.query(
      `SELECT c.*, p.nome as pessoa_nome, u.nome as atendente_nome
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.id = $1`,
      [id]
    );
    
    const io = req.app.get('io');
    if (io) {
      io.emit('conversa_atualizada', {
        conversaId: id,
        conversa: conversaAtualizada.rows[0]
      });
    }
    
    res.json({ success: true, marcada_nao_lida: novoValor, conversa: conversaAtualizada.rows[0] });
  } catch (error) {
    console.error('Erro ao marcar como não lida:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST: Reabrir conversa
router.post('/conversas/:id/reabrir', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const usuarioId = req.usuario.id;
    
    await db.query(
      `UPDATE conversas 
       SET status = 'ativa', resolvida_em = NULL, resolvida_por = NULL
       WHERE id = $1`,
      [id]
    );
    
    // Criar mensagem de sistema
    const usuario = await db.query('SELECT nome FROM usuarios WHERE id = $1', [usuarioId]);
    let mensagemSistemaReaberta = null;
    if (usuario.rows.length > 0) {
      const msgSistema = await db.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, enviado_em) 
         VALUES ($1, $2, $3, NOW())
         RETURNING *`,
        [id, 'sistema', `Conversa reaberta por ${usuario.rows[0].nome}`]
      );
      
      mensagemSistemaReaberta = msgSistema.rows[0];
    }
    
    const conversaAtualizada = await db.query(
      `SELECT c.*, p.nome as pessoa_nome, u.nome as atendente_nome
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.id = $1`,
      [id]
    );
    
    const io = req.app.get('io');
    if (io) {
      // Emitir mensagem de sistema com payload completo
      if (mensagemSistemaReaberta) {
        io.emit('nova_mensagem', {
          conversaId: id,
          mensagem: mensagemSistemaReaberta,
          conversa: conversaAtualizada.rows[0],
          clienteNome: conversaAtualizada.rows[0].pessoa_nome || conversaAtualizada.rows[0].numero_whatsapp
        });
      }
      
      io.emit('conversa_atualizada', {
        conversaId: id,
        conversa: conversaAtualizada.rows[0]
      });
    }
    
    res.json({ success: true, conversa: conversaAtualizada.rows[0] });
  } catch (error) {
    console.error('Erro ao reabrir conversa:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST: Vincular pessoa à conversa
router.post('/conversas/:id/vincular-pessoa', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { pessoaId } = req.body;
    
    await db.query(
      'UPDATE conversas SET pessoa_id = $1 WHERE id = $2',
      [pessoaId, id]
    );
    
    const conversaAtualizada = await db.query(
      `SELECT c.*, p.nome as pessoa_nome, u.nome as atendente_nome
       FROM conversas c
       LEFT JOIN pessoas p ON c.pessoa_id = p.id
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.id = $1`,
      [id]
    );
    
    // Criar mensagem de sistema para o vínculo
    const pessoa = await db.query('SELECT nome FROM pessoas WHERE id = $1', [pessoaId]);
    let mensagemVinculoCliente = null;
    if (pessoa.rows.length > 0) {
      const msgSistema = await db.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, enviado_em) 
         VALUES ($1, $2, $3, NOW())
         RETURNING *`,
        [id, 'sistema', `Cliente vinculado: ${pessoa.rows[0].nome}`]
      );
      
      mensagemVinculoCliente = msgSistema.rows[0];
    }
    
    const io = req.app.get('io');
    if (io) {
      // Emitir mensagem de sistema com payload completo
      if (mensagemVinculoCliente) {
        io.emit('nova_mensagem', {
          conversaId: id,
          mensagem: mensagemVinculoCliente,
          conversa: conversaAtualizada.rows[0],
          clienteNome: conversaAtualizada.rows[0].pessoa_nome || conversaAtualizada.rows[0].numero_whatsapp
        });
      }
      
      io.emit('conversa_atualizada', {
        conversaId: id,
        conversa: conversaAtualizada.rows[0]
      });
    }
    
    res.json({ success: true, conversa: conversaAtualizada.rows[0] });
  } catch (error) {
    console.error('Erro ao vincular pessoa à conversa:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST: Vincular venda à conversa
router.post('/conversas/:id/vincular-venda', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { vendaId } = req.body;
    const usuarioId = req.session.usuarioId;
    
    // Verificar se já existe vínculo
    const vinculoExistente = await db.query(
      'SELECT id FROM conversa_vendas WHERE conversa_id = $1 AND venda_id = $2',
      [id, vendaId]
    );
    
    if (vinculoExistente.rows.length > 0) {
      return res.status(400).json({ error: 'Reserva já vinculada a esta conversa' });
    }
    
    // Criar vínculo
    await db.query(
      'INSERT INTO conversa_vendas (conversa_id, venda_id, criado_por) VALUES ($1, $2, $3)',
      [id, vendaId, usuarioId]
    );
    
    // Buscar dados da venda para mensagem de sistema
    const venda = await db.query(
      'SELECT numero_venda, total_venda FROM vendas WHERE id = $1',
      [vendaId]
    );
    
    if (venda.rows.length > 0) {
      const { numero_venda, total_venda } = venda.rows[0];
      const msgSistema = await db.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, enviado_em) 
         VALUES ($1, $2, $3, NOW())
         RETURNING *`,
        [id, 'sistema', `Reserva vinculada: #${numero_venda} - R$ ${parseFloat(total_venda || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`]
      );
      
      // Buscar conversa atualizada para emitir com payload completo
      if (msgSistema.rows.length > 0) {
        const conversa = await db.query(
          `SELECT c.*, p.nome as pessoa_nome FROM conversas c
           LEFT JOIN pessoas p ON c.pessoa_id = p.id WHERE c.id = $1`,
          [id]
        );
        
        req.app.get('io').emit('nova_mensagem', {
          conversaId: id,
          mensagem: msgSistema.rows[0],
          conversa: conversa.rows[0],
          clienteNome: conversa.rows[0]?.pessoa_nome || conversa.rows[0]?.numero_whatsapp
        });
      }
    }
    
    res.json({ success: true });
  } catch (error) {
    console.error('Erro ao vincular venda:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET: Listar vendas vinculadas à conversa
router.get('/conversas/:id/vendas', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const vendas = await db.query(
      `SELECT v.* FROM vendas v
       INNER JOIN conversa_vendas cv ON cv.venda_id = v.id
       WHERE cv.conversa_id = $1
       ORDER BY cv.criado_em DESC`,
      [id]
    );
    
    res.json(vendas.rows);
  } catch (error) {
    console.error('Erro ao listar vendas vinculadas:', error);
    res.status(500).json({ error: error.message });
  }
});

// DELETE: Desvincular venda da conversa
router.delete('/conversas/:id/desvincular-venda/:vendaId', requireAuth, async (req, res) => {
  try {
    const { id, vendaId } = req.params;
    
    // Buscar dados da venda para mensagem de sistema
    const venda = await db.query(
      'SELECT numero_venda FROM vendas WHERE id = $1',
      [vendaId]
    );
    
    await db.query(
      'DELETE FROM conversa_vendas WHERE conversa_id = $1 AND venda_id = $2',
      [id, vendaId]
    );
    
    if (venda.rows.length > 0) {
      const msgSistema = await db.query(
        `INSERT INTO mensagens (conversa_id, tipo, conteudo, enviado_em) 
         VALUES ($1, $2, $3, NOW())
         RETURNING *`,
        [id, 'sistema', `Reserva desvinculada: #${venda.rows[0].numero_venda}`]
      );
      
      // Buscar conversa atualizada para emitir com payload completo
      if (msgSistema.rows.length > 0) {
        const conversa = await db.query(
          `SELECT c.*, p.nome as pessoa_nome FROM conversas c
           LEFT JOIN pessoas p ON c.pessoa_id = p.id WHERE c.id = $1`,
          [id]
        );
        
        req.app.get('io').emit('nova_mensagem', {
          conversaId: id,
          mensagem: msgSistema.rows[0],
          conversa: conversa.rows[0],
          clienteNome: conversa.rows[0]?.pessoa_nome || conversa.rows[0]?.numero_whatsapp
        });
      }
    }
    
    res.json({ success: true });
  } catch (error) {
    console.error('Erro ao desvincular venda:', error);
    res.status(500).json({ error: error.message });
  }
});

// ========== DASHBOARD DE ATENDIMENTO ==========

// GET: Métricas do dashboard
router.get('/dashboard/metricas', requireAuth, async (req, res) => {
  try {
    const { periodo, dataInicio, dataFim } = req.query;
    
    let whereClause = '';
    let params = [];
    
    if (periodo === 'hoje') {
      whereClause = "WHERE DATE(criado_em) = CURRENT_DATE";
    } else if (periodo === '7dias') {
      whereClause = "WHERE criado_em >= CURRENT_DATE - INTERVAL '7 days'";
    } else if (periodo === '30dias') {
      whereClause = "WHERE criado_em >= CURRENT_DATE - INTERVAL '30 days'";
    } else if (periodo === 'customizado' && dataInicio && dataFim) {
      whereClause = "WHERE DATE(criado_em) BETWEEN $1 AND $2";
      params = [dataInicio, dataFim];
    }
    
    // Total de conversas
    const totalQuery = await db.query(
      `SELECT COUNT(*) as total FROM conversas ${whereClause}`,
      params
    );
    const totalConversas = parseInt(totalQuery.rows[0].total);
    
    // Status das conversas
    const statusQuery = await db.query(
      `SELECT 
        COUNT(*) FILTER (WHERE status = 'em_atendimento') as em_andamento,
        COUNT(*) FILTER (WHERE status = 'aguardando') as aguardando,
        COUNT(*) FILTER (WHERE status = 'resolvida') as resolvidas
       FROM conversas ${whereClause}`,
      params
    );
    
    // Conversas atrasadas (> 30 minutos sem resposta)
    const atrasadasQuery = await db.query(
      `SELECT COUNT(*) as total 
       FROM conversas 
       WHERE status != 'resolvida' 
       AND EXTRACT(EPOCH FROM (NOW() - ultima_mensagem_em))/60 > 30
       ${whereClause ? 'AND ' + whereClause.replace('WHERE', '') : ''}`,
      params
    );
    
    // Volume por dia
    let volumeQuery;
    if (periodo === 'hoje') {
      volumeQuery = await db.query(
        `SELECT DATE(criado_em) as data, COUNT(*) as total 
         FROM conversas 
         WHERE DATE(criado_em) = CURRENT_DATE
         GROUP BY DATE(criado_em)
         ORDER BY data`
      );
    } else {
      volumeQuery = await db.query(
        `SELECT DATE(criado_em) as data, COUNT(*) as total 
         FROM conversas 
         ${whereClause}
         GROUP BY DATE(criado_em)
         ORDER BY data`,
        params
      );
    }
    
    // Calcular variação (comparar com período anterior)
    let variacao = 0;
    // TODO: Implementar cálculo de variação
    
    res.json({
      totalConversas,
      emAndamento: parseInt(statusQuery.rows[0].em_andamento),
      aguardando: parseInt(statusQuery.rows[0].aguardando),
      resolvidas: parseInt(statusQuery.rows[0].resolvidas),
      atrasadas: parseInt(atrasadasQuery.rows[0].total),
      volumePorDia: volumeQuery.rows,
      variacao
    });
    
  } catch (error) {
    console.error('Erro ao buscar métricas dashboard:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET: Desempenho por atendente
router.get('/dashboard/desempenho-atendentes', requireAuth, async (req, res) => {
  try {
    const { periodo, dataInicio, dataFim } = req.query;
    
    let whereClause = '';
    let params = [];
    
    if (periodo === 'hoje') {
      whereClause = "AND DATE(c.criado_em) = CURRENT_DATE";
    } else if (periodo === '7dias') {
      whereClause = "AND c.criado_em >= CURRENT_DATE - INTERVAL '7 days'";
    } else if (periodo === '30dias') {
      whereClause = "AND c.criado_em >= CURRENT_DATE - INTERVAL '30 days'";
    } else if (periodo === 'customizado' && dataInicio && dataFim) {
      whereClause = "AND DATE(c.criado_em) BETWEEN $1 AND $2";
      params = [dataInicio, dataFim];
    }
    
    const query = `
      SELECT 
        u.id,
        u.nome,
        u.cargo,
        COUNT(DISTINCT c.id) as total_atendidos,
        COUNT(DISTINCT c.id) FILTER (WHERE c.status = 'resolvida') as total_concluidos,
        AVG(EXTRACT(EPOCH FROM (c.primeira_resposta_em - c.criado_em))/60) as tempo_medio_resposta,
        COUNT(DISTINCT cv.venda_id) as conversoes
      FROM usuarios u
      LEFT JOIN conversas c ON c.atendente_id = u.id ${whereClause}
      LEFT JOIN conversa_vendas cv ON cv.conversa_id = c.id
      WHERE u.cargo IN ('vendedor', 'supervisor', 'diretor')
      GROUP BY u.id, u.nome, u.cargo
      HAVING COUNT(DISTINCT c.id) > 0
      ORDER BY total_atendidos DESC
    `;
    
    const result = await db.query(query, params);
    
    res.json(result.rows);
    
  } catch (error) {
    console.error('Erro ao buscar desempenho atendentes:', error);
    res.status(500).json({ error: error.message });
  }
});

// ========== CONFIGURAÇÕES DO SISTEMA ==========

// GET: Buscar configuração
router.get('/config/:chave', requireAuth, async (req, res) => {
  try {
    const { chave } = req.params;
    
    console.log(`\n${'='.repeat(80)}`);
    console.log(`📥 [CONFIG DEBUG] INICIANDO BUSCA DE CONFIGURAÇÃO`);
    console.log(`${'='.repeat(80)}`);
    console.log(`📌 Chave recebida: "${chave}"`);
    console.log(`📏 Comprimento: ${chave.length} caracteres`);
    console.log(`🔤 Tipo: ${typeof chave}`);
    console.log(`🔢 Códigos dos caracteres: [${Array.from(chave).map(c => c.charCodeAt(0)).join(', ')}]`);
    console.log(`✂️  Chave trimmed: "${chave.trim()}" (comprimento: ${chave.trim().length})`);
    console.log(`🔄 Chave lowercase: "${chave.toLowerCase()}"`);
    console.log(`📋 Chave original === trimmed? ${chave === chave.trim()}`);
    
    // Buscar todas as configurações para comparação detalhada
    const allConfigs = await db.query('SELECT chave FROM config_sistema ORDER BY chave');
    console.log(`\n📊 [CONFIG DEBUG] CONFIGURAÇÕES DISPONÍVEIS NO BANCO:`);
    console.log(`📊 Total: ${allConfigs.rows.length} configurações`);
    
    allConfigs.rows.forEach((row, index) => {
      const dbChave = row.chave;
      const match = dbChave === chave;
      const matchTrimmed = dbChave === chave.trim();
      const matchLower = dbChave.toLowerCase() === chave.toLowerCase();
      
      console.log(`\n  ${index + 1}. "${dbChave}"`);
      console.log(`     • Comprimento: ${dbChave.length}`);
      console.log(`     • Códigos: [${Array.from(dbChave).map(c => c.charCodeAt(0)).join(', ')}]`);
      console.log(`     • Match exato? ${match ? '✅ SIM' : '❌ NÃO'}`);
      console.log(`     • Match trimmed? ${matchTrimmed ? '✅ SIM' : '❌ NÃO'}`);
      console.log(`     • Match lowercase? ${matchLower ? '✅ SIM' : '❌ NÃO'}`);
    });
    
    // Buscar configuração
    const result = await db.query(
      'SELECT * FROM config_sistema WHERE chave = $1',
      [chave]
    );
    
    console.log(`\n🔍 [CONFIG DEBUG] RESULTADO DA QUERY SQL:`);
    console.log(`   Query: SELECT * FROM config_sistema WHERE chave = $1`);
    console.log(`   Parâmetro: "${chave}"`);
    console.log(`   Linhas retornadas: ${result.rows.length}`);
    
    if (result.rows.length === 0) {
      console.warn(`\n⚠️  [CONFIG DEBUG] CONFIGURAÇÃO NÃO ENCONTRADA!`);
      console.warn(`⚠️  Chave buscada: "${chave}"`);
      console.warn(`⚠️  Timestamp: ${new Date().toISOString()}`);
      
      // 🔧 FALLBACK AUTOMÁTICO: Criar configuração se for "distribuicao_automatica"
      if (chave === 'distribuicao_automatica' || chave.trim() === 'distribuicao_automatica') {
        console.log(`\n🔧 [CONFIG DEBUG] CRIANDO CONFIGURAÇÃO AUTOMATICAMENTE...`);
        
        const createResult = await db.query(
          `INSERT INTO config_sistema (chave, valor, descricao, updated_at)
           VALUES ('distribuicao_automatica', 'true', 'Habilitar distribuição automática de conversas', NOW())
           ON CONFLICT (chave) DO UPDATE 
           SET updated_at = NOW()
           RETURNING *`
        );
        
        console.log(`✅ [CONFIG DEBUG] Configuração criada/atualizada:`, createResult.rows[0]);
        console.log(`${'='.repeat(80)}\n`);
        return res.json(createResult.rows[0]);
      }
      
      console.log(`${'='.repeat(80)}\n`);
      return res.status(404).json({ error: 'Configuração não encontrada' });
    }
    
    console.log(`\n✅ [CONFIG DEBUG] CONFIGURAÇÃO ENCONTRADA COM SUCESSO!`);
    console.log(`✅ Dados:`, JSON.stringify(result.rows[0], null, 2));
    console.log(`${'='.repeat(80)}\n`);
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error(`\n❌ [CONFIG DEBUG] ERRO NA ROTA:`);
    console.error(`❌ Mensagem:`, error.message);
    console.error(`❌ Stack:`, error.stack);
    console.log(`${'='.repeat(80)}\n`);
    res.status(500).json({ error: error.message });
  }
});

// PUT: Atualizar configuração
router.put('/config/:chave', requireAuth, async (req, res) => {
  try {
    const { chave } = req.params;
    const { valor } = req.body;
    const { cargo } = req.usuario;
    
    // Apenas diretores podem alterar configurações do sistema
    if (cargo !== 'Diretor' && cargo !== 'diretor') {
      return res.status(403).json({ error: 'Acesso negado' });
    }
    
    const result = await db.query(
      `UPDATE config_sistema 
       SET valor = $1, updated_at = NOW()
       WHERE chave = $2
       RETURNING *`,
      [valor, chave]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Configuração não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao atualizar configuração:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/atualizar-numeros', requireAuth, async (req, res) => {
  try {
    const usuarioCargo = req.usuario?.cargo;
    
    if (usuarioCargo !== 'Diretor' && usuarioCargo !== 'diretor') {
      return res.status(403).json({ error: 'Acesso negado. Apenas diretores podem atualizar números.' });
    }

    console.log('🔄 [ATUALIZAR NÚMEROS] Iniciando correção de números brasileiros...');

    // PASSO 1: Identificar conversas antigas (12 dígitos) e mapear para números novos (13 dígitos)
    const conversasAntigas = await db.query(`
      SELECT id, numero_whatsapp, pessoa_id, criado_em,
             substring(numero_whatsapp, 3, 2) as ddd,
             substring(numero_whatsapp, 5) as numero_sem_ddd,
             '55' || substring(numero_whatsapp, 3, 2) || '9' || substring(numero_whatsapp, 5) as numero_novo
      FROM conversas 
      WHERE numero_whatsapp LIKE '55%' 
        AND length(numero_whatsapp) = 12
    `);

    console.log(`📊 Encontradas ${conversasAntigas.rows.length} conversas antigas (12 dígitos)`);

    let conversasCorrigidas = 0;
    let conversasUnificadas = 0;
    let conversasDeletadas = 0;
    
    for (const conversaAntiga of conversasAntigas.rows) {
      const numeroAntigo = conversaAntiga.numero_whatsapp;
      const numeroNovo = conversaAntiga.numero_novo;
      
      // Verificar se já existe uma conversa com o número novo (correto)
      const conversaExistente = await db.query(
        'SELECT id, criado_em FROM conversas WHERE numero_whatsapp = $1 AND id != $2',
        [numeroNovo, conversaAntiga.id]
      );

      if (conversaExistente.rows.length > 0) {
        // JÁ EXISTE conversa com número correto - precisa unificar
        const conversaCorreta = conversaExistente.rows[0];
        
        console.log(`🔗 [UNIFICAR] ${numeroAntigo} (ID ${conversaAntiga.id}) → ${numeroNovo} (ID ${conversaCorreta.id})`);
        
        // Migrar todas as mensagens da conversa antiga para a correta
        const mensagensMigradas = await db.query(
          'UPDATE mensagens SET conversa_id = $1 WHERE conversa_id = $2 RETURNING id',
          [conversaCorreta.id, conversaAntiga.id]
        );
        
        console.log(`   📨 ${mensagensMigradas.rows.length} mensagens migradas`);
        
        // Deletar a conversa antiga (duplicada)
        await db.query('DELETE FROM conversas WHERE id = $1', [conversaAntiga.id]);
        
        conversasUnificadas++;
        conversasDeletadas++;
        
        console.log(`   ✅ Conversa ${conversaAntiga.id} deletada (unificada com ${conversaCorreta.id})`);
        
      } else {
        // NÃO existe conversa com número correto - pode atualizar diretamente
        await db.query(
          'UPDATE conversas SET numero_whatsapp = $1 WHERE id = $2',
          [numeroNovo, conversaAntiga.id]
        );
        
        conversasCorrigidas++;
        
        console.log(`✅ Conversa ${conversaAntiga.id}: ${numeroAntigo} → ${numeroNovo}`);
      }
    }

    // PASSO 2: Corrigir números de pessoas (sem unificação, pois pessoas podem ter números diferentes)
    const pessoasAntigas = await db.query(`
      SELECT id, telefone,
             substring(telefone, 3, 2) as ddd,
             substring(telefone, 5) as numero_sem_ddd
      FROM pessoas 
      WHERE telefone LIKE '55%' 
        AND length(telefone) = 12
    `);

    const pessoasCorrigidas = [];
    
    for (const pessoa of pessoasAntigas.rows) {
      const numeroAntigo = pessoa.telefone;
      const numeroNovo = '55' + pessoa.ddd + '9' + pessoa.numero_sem_ddd;
      
      await db.query(
        'UPDATE pessoas SET telefone = $1 WHERE id = $2',
        [numeroNovo, pessoa.id]
      );
      
      pessoasCorrigidas.push({
        id: pessoa.id,
        antigo: numeroAntigo,
        novo: numeroNovo
      });
      
      console.log(`✅ Pessoa ${pessoa.id}: ${numeroAntigo} → ${numeroNovo}`);
    }

    // PASSO 3: Verificar e unificar quaisquer outras conversas duplicadas restantes
    console.log('🔍 [VERIFICAÇÃO FINAL] Buscando conversas duplicadas...');
    
    const duplicatas = await db.query(`
      SELECT numero_whatsapp, array_agg(id ORDER BY criado_em DESC) as conversa_ids, count(*) as total
      FROM conversas
      GROUP BY numero_whatsapp
      HAVING count(*) > 1
    `);

    let duplicatasExtras = 0;
    
    for (const dup of duplicatas.rows) {
      const conversaIds = dup.conversa_ids;
      const conversaManter = conversaIds[0]; // Mais recente
      const conversasRemover = conversaIds.slice(1);
      
      console.log(`🔗 Unificando ${dup.total} conversas para número ${dup.numero_whatsapp}`);
      console.log(`   Manter: ${conversaManter}, Remover: ${conversasRemover.join(', ')}`);
      
      // Migrar mensagens das conversas antigas para a conversa principal
      for (const conversaId of conversasRemover) {
        await db.query(
          'UPDATE mensagens SET conversa_id = $1 WHERE conversa_id = $2',
          [conversaManter, conversaId]
        );
        console.log(`   ✅ Mensagens migradas da conversa ${conversaId} → ${conversaManter}`);
      }
      
      // Deletar conversas duplicadas
      await db.query(
        'DELETE FROM conversas WHERE id = ANY($1)',
        [conversasRemover]
      );
      
      duplicatasExtras++;
      conversasDeletadas += conversasRemover.length;
      
      console.log(`   ✅ Conversas duplicadas removidas: ${conversasRemover.join(', ')}`);
    }

    const totalConversasCorrigidas = conversasCorrigidas;
    const totalPessoasCorrigidas = pessoasCorrigidas.length;
    const totalUnificadas = conversasUnificadas + duplicatasExtras;
    const totalDeletadas = conversasDeletadas;

    console.log(`✅ [ATUALIZAR NÚMEROS] Processo concluído!`);
    console.log(`   - Conversas corrigidas: ${totalConversasCorrigidas}`);
    console.log(`   - Pessoas corrigidas: ${totalPessoasCorrigidas}`);
    console.log(`   - Conversas unificadas: ${totalUnificadas}`);
    console.log(`   - Conversas deletadas: ${totalDeletadas}`);

    res.json({
      success: true,
      message: `${totalConversasCorrigidas + totalPessoasCorrigidas} número(s) corrigido(s) e ${totalUnificadas} conversa(s) unificada(s)`,
      detalhes: {
        numerosCorrigidos: {
          conversas: totalConversasCorrigidas,
          pessoas: totalPessoasCorrigidas,
          total: totalConversasCorrigidas + totalPessoasCorrigidas
        },
        conversasUnificadas: totalUnificadas,
        conversasDeletadas: totalDeletadas
      }
    });

  } catch (error) {
    console.error('❌ [ATUALIZAR NÚMEROS] Erro:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/unificar-duplicadas', requireAuth, async (req, res) => {
  try {
    const usuarioCargo = req.usuario?.cargo;
    
    if (usuarioCargo !== 'Diretor' && usuarioCargo !== 'diretor') {
      return res.status(403).json({ error: 'Acesso negado. Apenas diretores podem unificar conversas.' });
    }

    console.log('🔗 [UNIFICAR] Iniciando busca por conversas duplicadas...');

    // Buscar conversas duplicadas agrupadas por número (versão com e sem o 9)
    const duplicatas = await db.query(`
      SELECT 
        CASE 
          WHEN length(numero_whatsapp) = 12 AND numero_whatsapp LIKE '55%' 
          THEN '55' || substring(numero_whatsapp, 3, 2) || '9' || substring(numero_whatsapp, 5)
          ELSE numero_whatsapp
        END as numero_normalizado,
        json_agg(
          json_build_object(
            'id', id, 
            'numero_whatsapp', numero_whatsapp, 
            'criado_em', criado_em,
            'pessoa_id', pessoa_id,
            'atendente_id', atendente_id
          ) ORDER BY criado_em ASC
        ) as conversas
      FROM conversas
      WHERE numero_whatsapp IS NOT NULL
      GROUP BY numero_normalizado
      HAVING COUNT(*) > 1
    `);

    console.log(`📊 Encontrados ${duplicatas.rows.length} grupos de conversas duplicadas`);

    let gruposUnificados = 0;
    let conversasDeletadas = 0;
    let mensagensMigradas = 0;

    for (const grupo of duplicatas.rows) {
      const conversas = grupo.conversas;
      const conversaPrincipal = conversas[0]; // Mais antiga
      const duplicadas = conversas.slice(1);

      console.log(`🔗 Unificando grupo: ${grupo.numero_normalizado}`);
      console.log(`   ✅ Principal: ID ${conversaPrincipal.id} (${conversaPrincipal.numero_whatsapp})`);

      for (const dup of duplicadas) {
        console.log(`   🔄 Duplicada: ID ${dup.id} (${dup.numero_whatsapp})`);

        // Migrar mensagens
        const msgMigradas = await db.query(
          'UPDATE mensagens SET conversa_id = $1 WHERE conversa_id = $2 RETURNING id',
          [conversaPrincipal.id, dup.id]
        );

        mensagensMigradas += msgMigradas.rows.length;
        console.log(`      📨 ${msgMigradas.rows.length} mensagens migradas`);

        // Deletar conversa duplicada
        await db.query('DELETE FROM conversas WHERE id = $1', [dup.id]);
        conversasDeletadas++;
        
        console.log(`      ✅ Conversa ${dup.id} deletada`);
      }

      // Atualizar número da conversa principal para formato normalizado
      if (conversaPrincipal.numero_whatsapp !== grupo.numero_normalizado) {
        await db.query(
          'UPDATE conversas SET numero_whatsapp = $1 WHERE id = $2',
          [grupo.numero_normalizado, conversaPrincipal.id]
        );
        console.log(`   📱 Número atualizado: ${conversaPrincipal.numero_whatsapp} → ${grupo.numero_normalizado}`);
      }

      gruposUnificados++;
    }

    console.log(`✅ [UNIFICAR] Processo concluído!`);
    console.log(`   - Grupos unificados: ${gruposUnificados}`);
    console.log(`   - Conversas deletadas: ${conversasDeletadas}`);
    console.log(`   - Mensagens migradas: ${mensagensMigradas}`);

    res.json({
      success: true,
      message: `${gruposUnificados} grupo(s) de conversas unificado(s)`,
      detalhes: {
        gruposUnificados,
        conversasDeletadas,
        mensagensMigradas
      }
    });

  } catch (error) {
    console.error('❌ [UNIFICAR] Erro:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/corrigir-conversas-sem-numero', requireAuth, async (req, res) => {
  try {
    const usuarioCargo = req.usuario?.cargo;
    
    if (usuarioCargo !== 'Diretor' && usuarioCargo !== 'diretor') {
      return res.status(403).json({ error: 'Acesso negado. Apenas diretores podem corrigir conversas.' });
    }

    console.log('🔧 [CORRIGIR CONVERSAS] Iniciando correção de conversas sem número...');

    // Buscar conversas com numero_whatsapp NULL ou vazio
    const conversasSemNumero = await db.query(`
      SELECT 
        c.id,
        c.pessoa_id,
        c.numero_whatsapp,
        c.criado_em,
        p.telefone as pessoa_telefone,
        (SELECT whatsapp_message_id 
         FROM mensagens 
         WHERE conversa_id = c.id 
         AND tipo = 'recebida' 
         ORDER BY enviado_em DESC 
         LIMIT 1
        ) as ultimo_message_id
      FROM conversas c
      LEFT JOIN pessoas p ON p.id = c.pessoa_id
      WHERE c.numero_whatsapp IS NULL OR c.numero_whatsapp = ''
      ORDER BY c.criado_em DESC
    `);

    console.log(`📊 Encontradas ${conversasSemNumero.rows.length} conversas sem número`);

    let conversasCorrigidas = [];
    let errosCorreção = [];

    for (const conversa of conversasSemNumero.rows) {
      try {
        let numeroRecuperado = null;
        let fonte = null;

        // TENTATIVA 1: Pegar número da pessoa associada (telefone)
        if (conversa.pessoa_telefone) {
          numeroRecuperado = conversa.pessoa_telefone;
          fonte = 'pessoa_telefone';
          console.log(`✅ [${conversa.id}] Número recuperado do telefone da pessoa: ${numeroRecuperado}`);
        }

        // TENTATIVA 2: Se a pessoa existe mas não tem telefone, deixar para correção manual
        if (!numeroRecuperado && conversa.pessoa_id) {
          errosCorreção.push({
            id: conversa.id,
            pessoa_id: conversa.pessoa_id,
            motivo: 'Pessoa vinculada não tem telefone cadastrado - necessário cadastrar manualmente'
          });
          console.log(`❌ Conversa ${conversa.id}: pessoa ${conversa.pessoa_id} sem telefone`);
          continue;
        }

        // TENTATIVA 3: Se não tem pessoa vinculada, não podemos recuperar
        if (!numeroRecuperado && !conversa.pessoa_id) {
          errosCorreção.push({
            id: conversa.id,
            motivo: 'Conversa sem pessoa vinculada - impossível recuperar número'
          });
          console.log(`❌ Conversa ${conversa.id}: sem pessoa vinculada`);
          continue;
        }

        // Se conseguiu recuperar o número, atualizar conversa
        if (numeroRecuperado) {
          const numeroNormalizado = normalizarNumeroWhatsApp(numeroRecuperado);
          
          await db.query(
            'UPDATE conversas SET numero_whatsapp = $1, atualizado_em = NOW() WHERE id = $2',
            [numeroNormalizado, conversa.id]
          );

          conversasCorrigidas.push({
            id: conversa.id,
            pessoa_id: conversa.pessoa_id,
            numero: numeroNormalizado,
            fonte: fonte
          });

          console.log(`✅ Conversa ${conversa.id} corrigida: ${numeroNormalizado} (fonte: ${fonte})`);
        }
      } catch (error) {
        errosCorreção.push({
          id: conversa.id,
          motivo: error.message
        });
        console.error(`❌ Erro ao corrigir conversa ${conversa.id}:`, error.message);
      }
    }

    console.log(`✅ [CORRIGIR CONVERSAS] Processo concluído!`);
    console.log(`   - Conversas corrigidas: ${conversasCorrigidas.length}`);
    console.log(`   - Conversas com erro: ${errosCorreção.length}`);

    res.json({
      success: true,
      message: `${conversasCorrigidas.length} conversa(s) corrigida(s)`,
      detalhes: {
        totalEncontradas: conversasSemNumero.rows.length,
        corrigidas: conversasCorrigidas.length,
        erros: errosCorreção.length
      },
      conversasCorrigidas,
      errosCorreção
    });

  } catch (error) {
    console.error('❌ [CORRIGIR CONVERSAS] Erro:', error);
    res.status(500).json({ error: error.message });
  }
});

// ========== CONSOLIDAÇÃO DE CONVERSAS DUPLICADAS ==========

/**
 * GET /api/whatsapp/duplicatas
 * Lista conversas duplicadas (números com/sem 9º dígito)
 */
router.get('/duplicatas', requireAuth, async (req, res) => {
  try {
    console.log('🔍 [DUPLICATAS] Buscando conversas duplicadas...');
    
    // Buscar todas as conversas brasileiras (começam com 55)
    const todasConversas = await db.query(
      `SELECT id, numero_whatsapp, pessoa_id, criado_em, 
              (SELECT COUNT(*) FROM mensagens WHERE conversa_id = conversas.id) as total_mensagens
       FROM conversas 
       WHERE numero_whatsapp LIKE '55%'
       ORDER BY criado_em DESC`
    );
    
    const conversas = todasConversas.rows;
    const duplicatas = [];
    const processados = new Set();
    
    // Para cada conversa, verificar se há outra com variante do número
    for (const conversa of conversas) {
      if (processados.has(conversa.id)) continue;
      
      const variantes = gerarVariantesNumero(conversa.numero_whatsapp);
      
      // Buscar outras conversas com as variantes (excluindo a atual)
      const outrasConversas = conversas.filter(c => 
        c.id !== conversa.id && 
        variantes.includes(c.numero_whatsapp) &&
        !processados.has(c.id)
      );
      
      if (outrasConversas.length > 0) {
        // Encontrou duplicata!
        const grupo = [conversa, ...outrasConversas];
        
        // Marcar todas como processadas
        grupo.forEach(c => processados.add(c.id));
        
        // Ordenar por data de criação (mais antiga primeiro)
        grupo.sort((a, b) => new Date(a.criado_em) - new Date(b.criado_em));
        
        duplicatas.push({
          principal: grupo[0], // Mais antiga
          duplicadas: grupo.slice(1),
          variantes: variantes,
          totalMensagens: grupo.reduce((sum, c) => sum + parseInt(c.total_mensagens || 0), 0)
        });
      }
    }
    
    console.log(`✅ [DUPLICATAS] Encontrados ${duplicatas.length} grupo(s) de duplicatas`);
    
    res.json({
      success: true,
      totalGrupos: duplicatas.length,
      duplicatas: duplicatas
    });
    
  } catch (error) {
    console.error('❌ [DUPLICATAS] Erro:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/whatsapp/consolidar-duplicatas
 * Consolida conversas duplicadas automaticamente
 */
router.post('/consolidar-duplicatas', requireAuth, async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    await client.query('BEGIN');
    
    console.log('🔄 [CONSOLIDAR] Iniciando consolidação de conversas duplicadas...');
    
    // Buscar todas as conversas brasileiras
    const todasConversas = await client.query(
      `SELECT id, numero_whatsapp, pessoa_id, criado_em, atendente_id, status
       FROM conversas 
       WHERE numero_whatsapp LIKE '55%'
       ORDER BY criado_em DESC`
    );
    
    const conversas = todasConversas.rows;
    const consolidacoes = [];
    const processados = new Set();
    
    // Para cada conversa, verificar se há outra com variante do número
    for (const conversa of conversas) {
      if (processados.has(conversa.id)) continue;
      
      const variantes = gerarVariantesNumero(conversa.numero_whatsapp);
      
      // Buscar outras conversas com as variantes (excluindo a atual)
      const outrasConversas = conversas.filter(c => 
        c.id !== conversa.id && 
        variantes.includes(c.numero_whatsapp) &&
        !processados.has(c.id)
      );
      
      if (outrasConversas.length > 0) {
        const grupo = [conversa, ...outrasConversas];
        grupo.forEach(c => processados.add(c.id));
        
        // Ordenar por data de criação (mais antiga primeiro = principal)
        grupo.sort((a, b) => new Date(a.criado_em) - new Date(b.criado_em));
        
        const principal = grupo[0];
        const duplicadas = grupo.slice(1);
        
        console.log(`📌 [CONSOLIDAR] Consolidando grupo: Principal=${principal.id}, Duplicadas=[${duplicadas.map(d => d.id).join(', ')}]`);
        
        for (const duplicada of duplicadas) {
          // 1. Transferir todas as mensagens da duplicada para a principal
          const resultadoMensagens = await client.query(
            'UPDATE mensagens SET conversa_id = $1 WHERE conversa_id = $2 RETURNING id',
            [principal.id, duplicada.id]
          );
          
          const mensagensMovidas = resultadoMensagens.rowCount || 0;
          console.log(`  ✅ ${mensagensMovidas} mensagem(ns) movidas de ${duplicada.id} → ${principal.id}`);
          
          // 2. Deletar a conversa duplicada
          await client.query(
            'DELETE FROM conversas WHERE id = $1',
            [duplicada.id]
          );
          
          console.log(`  🗑️ Conversa ${duplicada.id} deletada`);
          
          consolidacoes.push({
            principal: principal.id,
            numeroPrincipal: principal.numero_whatsapp,
            duplicada: duplicada.id,
            numeroDuplicada: duplicada.numero_whatsapp,
            mensagensMovidas: mensagensMovidas
          });
        }
        
        // 3. Atualizar timestamp da principal
        await client.query(
          'UPDATE conversas SET atualizado_em = NOW() WHERE id = $1',
          [principal.id]
        );
      }
    }
    
    await client.query('COMMIT');
    
    console.log(`✅ [CONSOLIDAR] Consolidação concluída! ${consolidacoes.length} conversa(s) consolidada(s)`);
    
    res.json({
      success: true,
      message: `${consolidacoes.length} conversa(s) duplicada(s) consolidada(s) com sucesso`,
      consolidacoes: consolidacoes
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ [CONSOLIDAR] Erro:', error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

// ==========================================
// ENDPOINTS DE ETIQUETAS PARA CONVERSAS
// ==========================================

// POST /api/whatsapp/conversas/:id/etiquetas - Adicionar etiqueta a uma conversa
router.post('/conversas/:id/etiquetas', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { etiquetaId } = req.body;
  
  if (!etiquetaId) {
    return res.status(400).json({ error: 'etiquetaId é obrigatório' });
  }
  
  try {
    const result = await db.query(`
      INSERT INTO conversa_etiquetas (conversa_id, etiqueta_id, created_by)
      VALUES ($1, $2, $3)
      ON CONFLICT (conversa_id, etiqueta_id) DO NOTHING
      RETURNING *
    `, [id, etiquetaId, req.session.usuarioId]);
    
    if (result.rows.length === 0) {
      return res.status(200).json({ message: 'Etiqueta já vinculada a esta conversa' });
    }
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao adicionar etiqueta à conversa:', error);
    res.status(500).json({ error: 'Erro ao adicionar etiqueta' });
  }
});

// DELETE /api/whatsapp/conversas/:id/etiquetas/:etiquetaId - Remover etiqueta de uma conversa
router.delete('/conversas/:id/etiquetas/:etiquetaId', requireAuth, async (req, res) => {
  const { id, etiquetaId } = req.params;
  
  try {
    const result = await db.query(`
      DELETE FROM conversa_etiquetas
      WHERE conversa_id = $1 AND etiqueta_id = $2
      RETURNING *
    `, [id, etiquetaId]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vinculação não encontrada' });
    }
    
    res.json({ message: 'Etiqueta removida da conversa com sucesso' });
  } catch (error) {
    console.error('Erro ao remover etiqueta da conversa:', error);
    res.status(500).json({ error: 'Erro ao remover etiqueta' });
  }
});

// GET /api/whatsapp/conversas/:id/etiquetas - Listar etiquetas de uma conversa específica
router.get('/conversas/:id/etiquetas', requireAuth, async (req, res) => {
  const { id } = req.params;
  
  try {
    const result = await db.query(`
      SELECT 
        e.*,
        ce.created_at as vinculado_em,
        u.nome as vinculado_por_nome
      FROM conversa_etiquetas ce
      INNER JOIN etiquetas e ON ce.etiqueta_id = e.id
      LEFT JOIN usuarios u ON ce.created_by = u.id
      WHERE ce.conversa_id = $1 AND e.ativo = true
      ORDER BY e.nome ASC
    `, [id]);
    
    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao listar etiquetas da conversa:', error);
    res.status(500).json({ error: 'Erro ao listar etiquetas' });
  }
});

// ========================================
// TEMPLATES DO WHATSAPP
// ========================================

// 🔄 Sincronizar templates do WABA
router.get('/templates/sincronizar', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.session.usuarioId;
    
    const usuarioResult = await db.query(
      'SELECT cargo FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    const cargo = usuarioResult.rows[0]?.cargo;
    
    if (cargo !== 'diretor') {
      return res.status(403).json({ error: 'Apenas diretores podem sincronizar templates' });
    }
    
    const WABA_ID = '1235510418335411';
    const ACCESS_TOKEN = process.env.WHATSAPP_TOKEN;
    
    if (!ACCESS_TOKEN) {
      return res.status(500).json({ error: 'Token do WhatsApp não configurado' });
    }
    
    console.log('🔄 [TEMPLATES] Sincronizando templates do WABA...');
    
    // Buscar templates aprovados da API do WhatsApp
    const response = await axios.get(
      `https://graph.facebook.com/v21.0/${WABA_ID}/message_templates`,
      {
        headers: {
          'Authorization': `Bearer ${ACCESS_TOKEN}`
        },
        params: {
          status: 'APPROVED',
          limit: 100
        }
      }
    );
    
    const templates = response.data.data || [];
    console.log(`📥 [TEMPLATES] ${templates.length} templates encontrados`);
    
    // 🔍 LOG DETALHADO: Mostrar TODOS os templates retornados pela API
    console.log('🔍 [TEMPLATES DEBUG] Lista completa de templates retornados pela API:');
    templates.forEach((t, index) => {
      console.log(`   ${index + 1}. Nome: "${t.name}" | Categoria: ${t.category} | Status: ${t.status} | Idioma: ${t.language}`);
    });
    
    let novos = 0;
    let atualizados = 0;
    
    for (const template of templates) {
      const bodyComponent = template.components?.find(c => c.type === 'BODY');
      const corpo = bodyComponent?.text || '';
      
      // Contar variáveis {{1}}, {{2}}, etc
      const variaveis = corpo.match(/\{\{\d+\}\}/g) || [];
      const numVariaveis = variaveis.length;
      
      // Extrair descrição das variáveis dos examples se disponível
      const variaveisDescricao = bodyComponent?.example?.body_text?.[0] || [];
      
      const existente = await db.query(
        'SELECT id FROM whatsapp_templates WHERE template_name = $1 AND idioma = $2',
        [template.name, template.language]
      );
      
      if (existente.rows.length > 0) {
        await db.query(
          `UPDATE whatsapp_templates 
           SET categoria = $1, corpo_mensagem = $2, num_variaveis = $3, 
               variaveis_descricao = $4, status = $5, components = $6, atualizado_em = NOW()
           WHERE id = $7`,
          [
            template.category, 
            corpo, 
            numVariaveis, 
            JSON.stringify(variaveisDescricao),
            template.status,
            JSON.stringify(template.components),
            existente.rows[0].id
          ]
        );
        atualizados++;
      } else {
        await db.query(
          `INSERT INTO whatsapp_templates 
           (template_name, waba_id, categoria, idioma, corpo_mensagem, num_variaveis, variaveis_descricao, status, components)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            template.name,
            WABA_ID,
            template.category,
            template.language,
            corpo,
            numVariaveis,
            JSON.stringify(variaveisDescricao),
            template.status,
            JSON.stringify(template.components)
          ]
        );
        novos++;
      }
    }
    
    console.log(`✅ [TEMPLATES] Sincronização concluída: ${novos} novos, ${atualizados} atualizados`);
    
    res.json({
      success: true,
      total: templates.length,
      novos,
      atualizados
    });
    
  } catch (error) {
    console.error('❌ Erro ao sincronizar templates:', error.response?.data || error);
    res.status(500).json({ error: error.message });
  }
});

// 📋 Listar templates disponíveis
router.get('/templates', requireAuth, async (req, res) => {
  try {
    console.log('📋 [TEMPLATES] GET /templates - Listando templates aprovados...');
    
    const result = await db.query(
      `SELECT id, template_name, categoria, idioma, corpo_mensagem, num_variaveis, variaveis_descricao, status
       FROM whatsapp_templates
       WHERE status = 'APPROVED'
       ORDER BY categoria, template_name`
    );
    
    console.log(`📊 [TEMPLATES] Total de templates encontrados no banco: ${result.rows.length}`);
    
    // Agrupar por categoria
    const grouped = {};
    result.rows.forEach(template => {
      const cat = template.categoria || 'OUTROS';
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push(template);
    });
    
    console.log('📂 [TEMPLATES] Templates agrupados por categoria:');
    Object.keys(grouped).forEach(cat => {
      console.log(`   ${cat}: ${grouped[cat].length} templates`);
      grouped[cat].forEach((t, i) => {
        console.log(`      ${i+1}. ${t.template_name} (${t.idioma}) - ${t.num_variaveis} variáveis`);
      });
    });
    
    console.log('✅ [TEMPLATES] Retornando templates agrupados para o frontend');
    res.json(grouped);
  } catch (error) {
    console.error('❌ [TEMPLATES] Erro ao listar templates:', error);
    res.status(500).json({ error: error.message });
  }
});

// 📤 Enviar template com variáveis
router.post('/enviar-template', requireAuth, async (req, res) => {
  try {
    const { conversa_id, template_name, variaveis } = req.body;
    const usuarioId = req.session.usuarioId;
    
    if (!conversa_id || !template_name) {
      return res.status(400).json({ error: 'conversa_id e template_name são obrigatórios' });
    }
    
    // Buscar conversa
    const conversaResult = await db.query(
      'SELECT * FROM conversas WHERE id = $1',
      [conversa_id]
    );
    
    if (conversaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }
    
    const conversa = conversaResult.rows[0];
    const numeroWhatsapp = conversa.numero_whatsapp;
    const phoneNumberId = conversa.phone_number_id || '837596492770358';
    
    // 🚫 BLOQUEIO: Impedir envio por números bloqueados
    if (BLOCKED_PHONE_NUMBER_IDS.includes(phoneNumberId)) {
      console.log(`🚫 Tentativa de envio de template bloqueada para phone_number_id: ${phoneNumberId}`);
      return res.status(403).json({ 
        error: 'Este número está bloqueado para envio de mensagens',
        detalhes: 'Número de teste não pode ser usado para enviar templates'
      });
    }
    
    // Buscar template
    const templateResult = await db.query(
      'SELECT * FROM whatsapp_templates WHERE template_name = $1',
      [template_name]
    );
    
    if (templateResult.rows.length === 0) {
      return res.status(404).json({ error: 'Template não encontrado' });
    }
    
    const template = templateResult.rows[0];
    
    // Montar payload para API do WhatsApp
    const payload = {
      messaging_product: 'whatsapp',
      to: numeroWhatsapp,
      type: 'template',
      template: {
        name: template_name,
        language: {
          code: template.idioma
        }
      }
    };
    
    // Adicionar parâmetros se houver variáveis
    if (template.num_variaveis > 0 && variaveis && variaveis.length > 0) {
      payload.template.components = [
        {
          type: 'body',
          parameters: variaveis.map(valor => ({
            type: 'text',
            text: String(valor)
          }))
        }
      ];
    }
    
    console.log('📤 [TEMPLATE] Enviando:', JSON.stringify(payload, null, 2));
    
    const ACCESS_TOKEN = process.env.WHATSAPP_TOKEN;
    
    // Enviar para API do WhatsApp
    const response = await axios.post(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
      payload,
      {
        headers: {
          'Authorization': `Bearer ${ACCESS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    const whatsappMessageId = response.data.messages?.[0]?.id;
    
    const tipoParaInserir = 'enviada';
    console.log('🚨🚨🚨 TIPO SENDO INSERIDO:', tipoParaInserir, '🚨🚨🚨');
    
    // Salvar mensagem no banco
    // NOTA: Usando 'enviada' temporariamente devido a problema de cache com 'template'
    const mensagemResult = await db.query(
      `INSERT INTO mensagens 
       (conversa_id, tipo, conteudo, whatsapp_message_id, enviado_em, phone_number_id, metadata)
       VALUES ($1, $2, $3, $4, NOW(), $5, $6)
       RETURNING *`,
      [
        conversa_id,
        tipoParaInserir,
        template.corpo_mensagem,
        whatsappMessageId,
        phoneNumberId,
        JSON.stringify({
          type: 'template',
          template_name: template_name,
          variaveis: variaveis || [],
          categoria: template.categoria,
          is_template: true
        })
      ]
    );
    
    // Atualizar última mensagem da conversa
    await db.query(
      `UPDATE conversas 
       SET ultima_mensagem = $1, ultima_mensagem_em = NOW(), atualizado_em = NOW()
       WHERE id = $2`,
      [`📋 Template: ${template_name}`, conversa_id]
    );
    
    // Buscar nome do usuário para Socket.IO
    const usuarioEnvio = await db.query(
      'SELECT nome FROM usuarios WHERE id = $1',
      [usuarioId]
    );
    
    const mensagemCompleta = {
      ...mensagemResult.rows[0],
      usuario_nome: usuarioEnvio.rows[0]?.nome || 'Sistema'
    };
    
    // Emitir via Socket.IO
    const io = req.app.get('io');
    if (io) {
      io.emit('nova_mensagem', {
        conversaId: conversa_id,
        mensagem: mensagemCompleta
      });
      
      console.log('📡 [Socket.IO] Mensagem de template emitida');
    }
    
    res.json({
      success: true,
      mensagem: mensagemCompleta,
      whatsapp_response: response.data
    });
    
  } catch (error) {
    console.error('❌ Erro ao enviar template:', error.response?.data || error);
    res.status(500).json({ 
      error: error.response?.data?.error?.message || error.message 
    });
  }
});

// ========== WHATSAPP BUSINESS CALLING API ==========

// POST: Iniciar chamada VoIP para cliente
router.post('/iniciar-chamada', requireAuth, async (req, res) => {
  try {
    const { conversa_id } = req.body;
    const usuarioId = req.session.usuarioId;
    
    if (!conversa_id) {
      return res.status(400).json({ error: 'ID da conversa é obrigatório' });
    }
    
    // Buscar conversa e número do cliente
    const conversaResult = await db.query(
      'SELECT * FROM conversas WHERE id = $1',
      [conversa_id]
    );
    
    if (conversaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Conversa não encontrada' });
    }
    
    const conversa = conversaResult.rows[0];
    const numeroCliente = conversa.numero_whatsapp;
    
    if (!numeroCliente) {
      return res.status(400).json({ error: 'Número do WhatsApp não encontrado' });
    }
    
    // Configurações da API do WhatsApp
    const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
    const phoneNumberId = conversa.phone_number_id || process.env.WHATSAPP_PHONE_NUMBER_ID || '837596492770358';
    
    if (!WHATSAPP_TOKEN) {
      throw new Error('Token do WhatsApp não configurado');
    }
    
    console.log(`📞 [CALL] Iniciando chamada para ${numeroCliente}...`);
    
    // Fazer chamada para WhatsApp Cloud API
    const response = await axios.post(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/calls`,
      {
        messaging_product: 'whatsapp',
        to: numeroCliente,
        type: 'voice'
      },
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    const callId = response.data.id || response.data.call_id;
    
    console.log(`✅ [CALL] Chamada iniciada com sucesso. Call ID: ${callId}`);
    
    // Salvar chamada no banco de dados
    const chamadaResult = await db.query(
      `INSERT INTO whatsapp_chamadas 
       (call_id, conversa_id, tipo, status, numero_whatsapp, atendente_id, metadata)
       VALUES ($1, $2, 'outgoing', 'ringing', $3, $4, $5)
       RETURNING *`,
      [
        callId,
        conversa_id,
        numeroCliente,
        usuarioId,
        JSON.stringify(response.data)
      ]
    );
    
    // Emitir notificação via Socket.IO
    const io = req.app.get('io');
    if (io) {
      io.emit('chamada_iniciada', {
        conversaId: conversa_id,
        chamada: chamadaResult.rows[0]
      });
    }
    
    res.json({
      success: true,
      chamada: chamadaResult.rows[0],
      whatsapp_response: response.data
    });
    
  } catch (error) {
    console.error('❌ [CALL] Erro ao iniciar chamada:', error.response?.data || error);
    res.status(500).json({ 
      error: error.response?.data?.error?.message || error.message 
    });
  }
});

// POST: Atualizar status da chamada (aceitar/rejeitar/encerrar)
router.post('/atualizar-chamada/:call_id', requireAuth, async (req, res) => {
  try {
    const { call_id } = req.params;
    let { status } = req.body;
    
    // Mapear status para garantir consistência
    status = mapearStatusChamada(status);
    
    console.log(`📞 [CALL API] Status recebido e mapeado: ${req.body.status} → ${status}`);
    
    if (!['accepted', 'rejected', 'ended', 'ringing', 'failed'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido' });
    }
    
    // ⚡ SE ACEITAR CHAMADA: Enviar SDP para WhatsApp API
    if (status === 'accepted') {
      console.log(`📞 [CALL] Aceitando chamada ${call_id} - enviando SDP para WhatsApp API...`);
      
      // Buscar dados da chamada para pegar o SDP original e phone_number_id
      const chamadaAtual = await db.query(
        `SELECT c.metadata, co.phone_number_id 
         FROM whatsapp_chamadas c
         JOIN conversas co ON c.conversa_id = co.id
         WHERE c.call_id = $1`,
        [call_id]
      );
      
      if (chamadaAtual.rows.length === 0) {
        return res.status(404).json({ error: 'Chamada não encontrada' });
      }
      
      const metadata = chamadaAtual.rows[0].metadata;
      const phoneNumberId = chamadaAtual.rows[0].phone_number_id;
      const sessionOffer = metadata?.session;
      
      if (!sessionOffer || !sessionOffer.sdp) {
        console.error('❌ [CALL] Session SDP não encontrado no metadata');
        return res.status(400).json({ error: 'SDP da chamada não encontrado' });
      }
      
      if (!phoneNumberId) {
        console.error('❌ [CALL] Phone Number ID não encontrado');
        return res.status(400).json({ error: 'Phone Number ID não encontrado' });
      }
      
      console.log(`📞 [CALL] Phone Number ID: ${phoneNumberId}`);
      console.log(`📞 [CALL] SDP Offer recebido:`, sessionOffer.sdp.substring(0, 100) + '...');
      
      // Obter Socket.IO instance
      const io = req.app.get('io');
      
      // Gerar SDP de resposta (answer) com WebRTC real
      const sdpAnswer = await gerarSDPAnswerComWebRTC(sessionOffer.sdp, call_id, io);
      
      console.log(`📞 [CALL] SDP Answer gerado:`, sdpAnswer.substring(0, 100) + '...');
      
      // Enviar answer para WhatsApp API
      const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
      if (!WHATSAPP_TOKEN) {
        throw new Error('Token do WhatsApp não configurado');
      }
      
      try {
        console.log(`📤 [CALL] Enviando SDP Answer para WhatsApp API...`);
        console.log(`   URL: https://graph.facebook.com/v21.0/${phoneNumberId}/calls`);
        console.log(`   Payload: {`);
        console.log(`     messaging_product: "whatsapp",`);
        console.log(`     call_id: "${call_id}",`);
        console.log(`     action: "accept",`);
        console.log(`     session: { sdp_type: "answer", sdp: "..." }`);
        console.log(`   }`);
        
        // ✅ ENDPOINT CORRETO: POST /{phone_number_id}/calls
        const whatsappResponse = await axios.post(
          `https://graph.facebook.com/v21.0/${phoneNumberId}/calls`,
          {
            messaging_product: 'whatsapp',
            call_id: call_id,
            action: 'accept',
            session: {
              sdp_type: 'answer',
              sdp: sdpAnswer
            }
          },
          {
            headers: {
              'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
              'Content-Type': 'application/json'
            }
          }
        );
        
        console.log(`✅ [CALL] SDP Answer enviado com sucesso para WhatsApp API!`);
        console.log(`📞 [CALL] Resposta da API:`, JSON.stringify(whatsappResponse.data, null, 2));
        console.log(`✅ [CALL] Chamada aceita - WebRTC estabelecido entre Backend ↔ WhatsApp`);
        console.log(`📡 [CALL] Aguardando conexão ICE para áudio bidirecional...`);
        
      } catch (apiError) {
        console.error('❌ [CALL] Erro ao enviar SDP para WhatsApp API:');
        console.error('   Status:', apiError.response?.status);
        console.error('   Data:', JSON.stringify(apiError.response?.data, null, 2));
        console.error('   Message:', apiError.message);
        throw new Error(`Falha ao conectar chamada no WhatsApp: ${apiError.response?.data?.error?.message || apiError.message}`);
      }
    }
    
    const agora = new Date();
    
    // Atualizar no banco de dados
    let query = 'UPDATE whatsapp_chamadas SET status = $1';
    const params = [status, call_id];
    
    if (status === 'accepted') {
      query += ', aceita_em = $3';
      params.push(agora);
    } else if (status === 'ended') {
      query += ', encerrada_em = $3';
      params.push(agora);
      
      // Calcular duração se foi aceita
      const chamadaAtual = await db.query(
        'SELECT aceita_em FROM whatsapp_chamadas WHERE call_id = $1',
        [call_id]
      );
      
      if (chamadaAtual.rows.length > 0 && chamadaAtual.rows[0].aceita_em) {
        const aceitaEm = new Date(chamadaAtual.rows[0].aceita_em);
        const duracaoSegundos = Math.floor((agora - aceitaEm) / 1000);
        query += ', duracao_segundos = $4';
        params.push(duracaoSegundos);
      }
    }
    
    query += ' WHERE call_id = $2 RETURNING *';
    
    const result = await db.query(query, params);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Chamada não encontrada' });
    }
    
    const chamada = result.rows[0];
    
    // 🧹 Limpar recursos WebRTC se chamada terminou
    if (status === 'ended' || status === 'rejected') {
      console.log(`🧹 Chamada encerrada manualmente (status: ${status}) - limpando recursos WebRTC...`);
      limparRecursosWebRTC(call_id);
    }
    
    // Emitir atualização via Socket.IO
    const io = req.app.get('io');
    if (io) {
      io.emit('chamada_atualizada', {
        conversaId: chamada.conversa_id,
        chamada: chamada
      });
    }
    
    console.log(`📞 [CALL] Chamada ${call_id} atualizada para status: ${status}`);
    
    res.json({
      success: true,
      chamada: chamada
    });
    
  } catch (error) {
    console.error('❌ [CALL] Erro ao atualizar chamada:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET: Buscar histórico de chamadas de uma conversa
router.get('/conversas/:id/chamadas', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.query(
      `SELECT c.*, u.nome as atendente_nome
       FROM whatsapp_chamadas c
       LEFT JOIN usuarios u ON c.atendente_id = u.id
       WHERE c.conversa_id = $1
       ORDER BY c.iniciada_em DESC`,
      [id]
    );
    
    res.json(result.rows);
    
  } catch (error) {
    console.error('❌ [CALL] Erro ao buscar chamadas:', error);
    res.status(500).json({ error: error.message });
  }
});

// 📞 Exportar função para acessar chamadas ativas
router.getActiveCall = (callId) => {
  return activeCalls.get(callId);
};

module.exports = router;
