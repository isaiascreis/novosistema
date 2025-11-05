const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  allowExitOnIdle: false,
});

pool.on('error', (err, client) => {
  console.error('❌ Erro inesperado no pool de conexões do PostgreSQL:', err);
  console.error('Detalhes do erro:', {
    message: err.message,
    code: err.code,
    stack: err.stack
  });
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
};
