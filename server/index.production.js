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
    origin: process.env.APP_URL || true,
    credentials: true
  }
});

// ⚠️ Em produção, Passenger gerencia a porta automaticamente
// Não use process.env.PORT diretamente, deixe o Passenger gerenciar
const PORT = process.env.PORT || 3000;

// CORS configurado para produção
app.use(cors({
  origin: process.env.APP_URL || true,
  credentials: true,
  exposedHeaders: ['Authorization'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Session com PostgreSQL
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
    maxAge: 24 * 60 * 60 * 1000, // 24 horas
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production', // true em produção com HTTPS
    sameSite: 'lax'
  }
}));

// Cache control para evitar problemas de atualização
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

// Servir arquivos estáticos
app.use(express.static(path.join(__dirname, '../client/public')));
app.use('/attached_assets', express.static(path.join(__dirname, '../attached_assets')));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Importar rotas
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
const metasRoutes = require('./routes/metas');
const comissoesRoutes = require('./routes/comissoes');
const despesasRoutes = require('./routes/despesas');
const clientesRoutes = require('./routes/clientes');
const dashboardRoutes = require('./routes/dashboard');
const projecaoRoutes = require('./routes/projecao');
const whatsappRoutes = require('./routes/whatsapp');
const landingRoutes = require('./routes/landing');
const reservasRoutes = require('./routes/reservas');
const assinaturasRoutes = require('./routes/assinaturas');
const recebimentoFornecedorRoutes = require('./routes/recebimento-fornecedor');

// Registrar rotas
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
app.use('/api/metas', metasRoutes);
app.use('/api/comissoes', comissoesRoutes);
app.use('/api/despesas', despesasRoutes);
app.use('/api/clientes', clientesRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/projecao', projecaoRoutes);
app.use('/api/whatsapp', whatsappRoutes(io));
app.use('/api/landing', landingRoutes);
app.use('/api/reservas', reservasRoutes);
app.use('/api/assinaturas', assinaturasRoutes);
app.use('/api/recebimento-fornecedor', recebimentoFornecedorRoutes);

// Rota para servir a landing page
app.get('/landing', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/public/landing.html'));
});

// Rota padrão - servir index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/public/index.html'));
});

// Socket.IO para CRM em tempo real
io.on('connection', (socket) => {
  console.log('🔌 Cliente conectado via Socket.IO:', socket.id);

  socket.on('disconnect', () => {
    console.log('🔌 Cliente desconectado:', socket.id);
  });

  socket.on('join-conversation', (conversationId) => {
    socket.join(`conversation-${conversationId}`);
    console.log(`📱 Cliente ${socket.id} entrou na conversa ${conversationId}`);
  });

  socket.on('leave-conversation', (conversationId) => {
    socket.leave(`conversation-${conversationId}`);
    console.log(`📱 Cliente ${socket.id} saiu da conversa ${conversationId}`);
  });
});

// Middleware de erro global
app.use((err, req, res, next) => {
  console.error('❌ Erro global:', err);
  res.status(500).json({
    error: 'Erro interno do servidor',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Ocorreu um erro inesperado'
  });
});

// Iniciar servidor
server.listen(PORT, '0.0.0.0', () => {
  console.log('🚀 Servidor rodando em produção');
  console.log(`📍 Porta: ${PORT}`);
  console.log(`🌍 Ambiente: ${process.env.NODE_ENV}`);
  console.log(`🔐 HTTPS: ${process.env.NODE_ENV === 'production' ? 'Ativo' : 'Desativado'}`);
  console.log('🔌 WebSocket pronto para conexões');
});

// Tratamento de erros não capturados
process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught Exception:', error);
  process.exit(1);
});

module.exports = { app, server, io };
