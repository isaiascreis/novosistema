const express = require('express');
const cors = require('cors');
const path = require('path');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const http = require('http');
const { Server } = require('socket.io');
const pool = require('./db');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: true,
    credentials: true
  }
});

const PORT = process.env.PORT || 5000;

app.use(cors({
  origin: true,
  credentials: true,
  exposedHeaders: ['Authorization'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());

app.use(session({
  store: new pgSession({
    pool: pool,
    tableName: 'session',
    createTableIfMissing: true
  }),
  secret: process.env.SESSION_SECRET || 'mondial-turismo-secret-key-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000,
    httpOnly: true,
    secure: false,
    sameSite: 'lax'
  }
}));

app.use((req, res, next) => {
  if (req.path.includes('/whatsapp')) {
    console.log(`📥 ${req.method} ${req.path} - Cookie: ${req.headers.cookie ? 'PRESENTE' : 'AUSENTE'}`);
  }
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

app.use(express.static(path.join(__dirname, '../client/public')));
app.use('/attached_assets', express.static(path.join(__dirname, '../attached_assets')));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

const authRoutes = require('./routes/auth');
const pessoasRoutes = require('./routes/pessoas');
const vendasRoutes = require('./routes/vendas');
const fornecedoresRoutes = require('./routes/fornecedores');
const pagamentosRoutes = require('./routes/pagamentos');
const documentosRoutes = require('./routes/documentos');
const vendedoresRoutes = require('./routes/vendedores');
const usuariosRoutes = require('./routes/usuarios');
const canaisRoutes = require('./routes/canais');
const moedasRoutes = require('./routes/moedas');
const contasBancariasRoutes = require('./routes/contas-bancarias');
const categoriasPlanoContasRoutes = require('./routes/categorias-plano-contas');
const financeiroRoutes = require('./routes/financeiro');
const widgetsRoutes = require('./routes/widgets');
const clausulasRoutes = require('./routes/clausulas');
const anexosRoutes = require('./routes/anexos');
const dreRoutes = require('./routes/dre');
const configuracoesRoutes = require('./routes/configuracoes');
const whatsappRoutes = require('./routes/whatsapp');
const metasRoutes = require('./routes/metas');
const comissoesRoutes = require('./routes/comissoes');
const migrationTempRoutes = require('./routes/migration-temp');
const taxasCartaoRoutes = require('./routes/taxas-cartao');
const publicRoutes = require('./routes/public');
const leadsRoutes = require('./routes/leads');
const chatbotRoutes = require('./routes/chatbot');
const reservasRoutes = require('./routes/reservas');
const etiquetasRoutes = require('./routes/etiquetas');
const analyticsRoutes = require('./routes/analytics');
const assinaturasRoutes = require('./routes/assinaturas');
const recebimentoFornecedorRoutes = require('./routes/recebimento-fornecedor');

app.use('/api/public', publicRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/chatbot', chatbotRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/pessoas', pessoasRoutes);
app.use('/api/vendas', vendasRoutes);
app.use('/api/fornecedores', fornecedoresRoutes);
app.use('/api/pagamentos', pagamentosRoutes);
app.use('/api/documentos', documentosRoutes);
app.use('/api/vendedores', vendedoresRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/canais', canaisRoutes);
app.use('/api/moedas', moedasRoutes);
app.use('/api/contas-bancarias', contasBancariasRoutes);
app.use('/api/categorias-plano-contas', categoriasPlanoContasRoutes);
app.use('/api/financeiro', financeiroRoutes);
app.use('/api/widgets', widgetsRoutes);
app.use('/api/clausulas', clausulasRoutes);
app.use('/api/dre', dreRoutes);
app.use('/api/configuracoes', configuracoesRoutes);
app.use('/api/config', configuracoesRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/metas', metasRoutes);
app.use('/api/comissoes', comissoesRoutes);
app.use('/api/taxas-cartao', taxasCartaoRoutes);
app.use('/api/reservas', reservasRoutes);
app.use('/api/etiquetas', etiquetasRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/assinaturas', assinaturasRoutes);
app.use('/api/recebimento-fornecedor', recebimentoFornecedorRoutes);
app.use('/api', anexosRoutes);
app.use('/api/migration', migrationTempRoutes);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'API funcionando corretamente' });
});

// ⚠️ ENDPOINT TEMPORÁRIO PARA DEBUG DO BANCO
app.get('/api/debug-db-constraint', async (req, res) => {
  try {
    // 1. Verificar constraint atual
    const checkResult = await pool.query(`
      SELECT pg_get_constraintdef(oid) as definition 
      FROM pg_constraint 
      WHERE conname = 'mensagens_tipo_check'
    `);
    
    const currentConstraint = checkResult.rows[0]?.definition || 'NÃO ENCONTRADA';
    
    // 2. Corrigir constraint se necessário
    if (!currentConstraint.includes('template')) {
      await pool.query('ALTER TABLE mensagens DROP CONSTRAINT IF EXISTS mensagens_tipo_check');
      await pool.query(`
        ALTER TABLE mensagens 
        ADD CONSTRAINT mensagens_tipo_check 
        CHECK (tipo IN ('recebida', 'enviada', 'sistema', 'template'))
      `);
      
      // 3. Verificar após correção
      const afterResult = await pool.query(`
        SELECT pg_get_constraintdef(oid) as definition 
        FROM pg_constraint 
        WHERE conname = 'mensagens_tipo_check'
      `);
      
      res.json({
        status: 'CORRIGIDO',
        antes: currentConstraint,
        depois: afterResult.rows[0]?.definition
      });
    } else {
      res.json({
        status: 'JÁ ESTAVA CORRETO',
        constraint: currentConstraint
      });
    }
  } catch (error) {
    res.status(500).json({ error: error.message, stack: error.stack });
  }
});

app.get('/app.js', (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.sendFile(path.join(__dirname, '../client/public/app.js'));
});

// Rota para landing page Black Friday (pública - sem autenticação)
app.get('/blackfriday', (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.sendFile(path.join(__dirname, '../client/public/blackfriday.html'));
});

app.get('*', (req, res) => {
  if (req.path.endsWith('.html') && req.path !== '/') {
    const filePath = req.path.startsWith('/') ? req.path.slice(1) : req.path;
    return res.sendFile(path.join(__dirname, '../client/public', filePath));
  }
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.sendFile(path.join(__dirname, '../client/public/index.html'));
});

io.on('connection', (socket) => {
  console.log('Cliente conectado ao WebSocket:', socket.id);

  socket.on('entrar_atendimento', async (usuarioId) => {
    socket.join(`usuario_${usuarioId}`);
    socket.usuarioId = usuarioId;
    console.log(`Usuário ${usuarioId} entrou no atendimento (socket: ${socket.id})`);
    
    // 🟢 Registrar socket como ONLINE (permite múltiplos sockets por usuário)
    try {
      await pool.query(
        `INSERT INTO usuarios_online (usuario_id, socket_id, conectado_em, ultima_atividade) 
         VALUES ($1, $2, NOW(), NOW())`,
        [usuarioId, socket.id]
      );
      
      console.log(`🟢 Socket ${socket.id} registrado para usuário ${usuarioId}`);
      
      // Buscar lista atualizada de usuários online (DISTINCT para evitar duplicatas)
      const usuariosOnline = await pool.query(
        `SELECT DISTINCT u.id, u.nome, u.cargo, MIN(uo.conectado_em) as conectado_em
         FROM usuarios_online uo
         JOIN usuarios u ON u.id = uo.usuario_id
         WHERE u.ativo = true
         GROUP BY u.id, u.nome, u.cargo
         ORDER BY u.nome`
      );
      
      // Notificar TODOS os usuários sobre atualização de status
      io.emit('usuarios_online_atualizado', {
        usuariosOnline: usuariosOnline.rows
      });
    } catch (error) {
      console.error('❌ Erro ao registrar usuário online:', error);
    }
  });

  socket.on('atendente_digitando', (data) => {
    socket.broadcast.emit('atendente_digitando', {
      conversaId: data.conversaId,
      usuarioNome: data.usuarioNome,
      digitando: data.digitando
    });
  });

  // 🎙️ Receber áudio do microfone do agente (navegador → WhatsApp)
  let audioPacketsReceived = 0;
  socket.on('browser_audio_outgoing', (data) => {
    const { callId, samples, sampleRate } = data;
    audioPacketsReceived++;
    
    if (audioPacketsReceived === 1) {
      console.log(`🎙️ [AUDIO] Primeiro pacote de áudio recebido do navegador`);
      console.log(`   CallID: ${callId}, Samples: ${samples.length}, Sample Rate: ${sampleRate}Hz`);
    }
    
    // Importar activeCalls do whatsapp.js
    const whatsappRoutes = require('./routes/whatsapp');
    const call = whatsappRoutes.getActiveCall(callId);
    
    if (!call) {
      if (audioPacketsReceived % 100 === 0) {
        console.warn(`⚠️ [AUDIO] Chamada não encontrada: ${callId} (pacote ${audioPacketsReceived})`);
      }
      return;
    }
    
    if (!call.audioSource) {
      console.warn(`⚠️ [AUDIO] audioSource não disponível para callId: ${callId}`);
      return;
    }
    
    if (call && call.audioSource) {
      try {
        // Converter array para Int16Array
        const samplesInt16 = new Int16Array(samples);
        
        // Enviar para WhatsApp via RTCAudioSource
        call.audioSource.onData({
          samples: samplesInt16,
          sampleRate,
          bitsPerSample: 16,
          channelCount: 1,
          numberOfFrames: samplesInt16.length
        });
        
        // Log a cada 100 pacotes (~10 segundos)
        if (audioPacketsReceived % 100 === 0) {
          console.log(`📤 [AUDIO] Enviados ${audioPacketsReceived} pacotes para WhatsApp (${samplesInt16.length} samples @ ${sampleRate}Hz)`);
        }
      } catch (err) {
        console.error('❌ [AUDIO] Erro ao enviar áudio para WhatsApp:', err.message);
      }
    }
  });

  socket.on('disconnect', async () => {
    console.log('Cliente desconectado:', socket.id);
    
    // 🔴 Remover APENAS este socket específico (usuário pode ter outros sockets ativos)
    if (socket.usuarioId) {
      try {
        await pool.query(
          'DELETE FROM usuarios_online WHERE usuario_id = $1 AND socket_id = $2',
          [socket.usuarioId, socket.id]
        );
        
        console.log(`🔴 Socket ${socket.id} removido (usuário ${socket.usuarioId})`);
        
        // Verificar se usuário ainda tem outros sockets ativos
        const socketsAtivos = await pool.query(
          'SELECT COUNT(*) as count FROM usuarios_online WHERE usuario_id = $1',
          [socket.usuarioId]
        );
        
        const aindaOnline = socketsAtivos.rows[0].count > 0;
        console.log(`   Usuário ${socket.usuarioId} ${aindaOnline ? 'ainda está ONLINE (outros sockets ativos)' : 'está OFFLINE (todos sockets desconectados)'}`);
        
        // Buscar lista atualizada de usuários online (DISTINCT para evitar duplicatas)
        const usuariosOnline = await pool.query(
          `SELECT DISTINCT u.id, u.nome, u.cargo, MIN(uo.conectado_em) as conectado_em
           FROM usuarios_online uo
           JOIN usuarios u ON u.id = uo.usuario_id
           WHERE u.ativo = true
           GROUP BY u.id, u.nome, u.cargo
           ORDER BY u.nome`
        );
        
        // Notificar TODOS os usuários sobre atualização de status
        io.emit('usuarios_online_atualizado', {
          usuariosOnline: usuariosOnline.rows
        });
      } catch (error) {
        console.error('❌ Erro ao remover usuário online:', error);
      }
    }
  });
});

app.set('io', io);

process.on('uncaughtException', (error) => {
  console.error('❌❌❌ ERRO FATAL NÃO CAPTURADO (uncaughtException):', error);
  console.error('Stack trace:', error.stack);
  console.error('⚠️ O processo será encerrado para evitar estado corrompido');
  
  server.close(() => {
    pool.pool.end().then(() => {
      console.error('🔴 Encerrando processo após erro fatal');
      process.exit(1);
    }).catch(() => {
      process.exit(1);
    });
  });
  
  setTimeout(() => {
    console.error('🔴 Forçando encerramento após timeout');
    process.exit(1);
  }, 5000);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('❌❌❌ PROMISE REJEITADA NÃO TRATADA (unhandledRejection):', reason);
  console.error('Promise:', promise);
  console.error('⚠️ O processo será encerrado para evitar estado corrompido');
  
  server.close(() => {
    pool.pool.end().then(() => {
      console.error('🔴 Encerrando processo após promise rejeitada');
      process.exit(1);
    }).catch(() => {
      process.exit(1);
    });
  });
  
  setTimeout(() => {
    console.error('🔴 Forçando encerramento após timeout');
    process.exit(1);
  }, 5000);
});

const gracefulShutdown = async (signal) => {
  console.log(`⚠️ ${signal} recebido - encerrando graciosamente...`);
  
  server.close(async () => {
    console.log('✅ Servidor HTTP encerrado com sucesso');
    
    try {
      await pool.pool.end();
      console.log('✅ Pool de conexões do banco encerrado com sucesso');
      process.exit(0);
    } catch (error) {
      console.error('❌ Erro ao encerrar pool de conexões:', error);
      process.exit(1);
    }
  });
  
  setTimeout(() => {
    console.error('⚠️ Encerramento forçado após timeout de 10s');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Servidor rodando em http://0.0.0.0:${PORT}`);
  console.log(`🔌 WebSocket pronto para conexões`);
}).on('error', (err) => {
  console.error('❌ Erro ao iniciar servidor:', err);
  process.exit(1);
});
