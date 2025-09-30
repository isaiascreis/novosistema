const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../client/public')));

const clientesRoutes = require('./routes/clientes');
const vendasRoutes = require('./routes/vendas-v2');
const fornecedoresRoutes = require('./routes/fornecedores');
const passageirosRoutes = require('./routes/passageiros');
const pagamentosRoutes = require('./routes/pagamentos');
const documentosRoutes = require('./routes/documentos');

app.use('/api/clientes', clientesRoutes);
app.use('/api/vendas', vendasRoutes);
app.use('/api/fornecedores', fornecedoresRoutes);
app.use('/api/passageiros', passageirosRoutes);
app.use('/api/pagamentos', pagamentosRoutes);
app.use('/api/documentos', documentosRoutes);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'API funcionando corretamente' });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/public/index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Servidor rodando em http://0.0.0.0:${PORT}`);
});
