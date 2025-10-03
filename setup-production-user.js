const { Pool } = require('pg');
const argon2 = require('argon2');

async function hashSenha(senha) {
  return await argon2.hash(senha, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 2
  });
}

async function setupProductionUser() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });
  
  const client = await pool.connect();
  
  try {
    const cpf = '00000000000';
    const senha = 'Master2025!';
    const nome = 'Master Admin';
    const cargo = 'diretor';
    
    console.log('🔄 Criando usuário master para produção...');
    
    const senhaHash = await hashSenha(senha);
    
    const checkUser = await client.query(
      'SELECT id FROM usuarios WHERE cpf = $1',
      [cpf]
    );
    
    if (checkUser.rows.length > 0) {
      await client.query(
        `UPDATE usuarios 
         SET senha_hash = $1, 
             nome = $2, 
             cargo = $3, 
             ativo = true,
             tentativas_login = 0,
             bloqueado_at = NULL,
             precisa_redefinir_senha = false
         WHERE cpf = $4`,
        [senhaHash, nome, cargo, cpf]
      );
      console.log('✅ Usuário Master atualizado em PRODUÇÃO!');
    } else {
      await client.query(
        `INSERT INTO usuarios (nome, cpf, cargo, email, senha_hash, ativo, comissao_percentual, tentativas_login, precisa_redefinir_senha)
         VALUES ($1, $2, $3, $4, $5, true, 0, 0, false)`,
        [nome, cpf, cargo, 'master@mondialturismo.com.br', senhaHash]
      );
      console.log('✅ Usuário Master criado em PRODUÇÃO!');
    }
    
    console.log('\n📋 CREDENCIAIS DE ACESSO PRODUÇÃO:');
    console.log('=====================================');
    console.log('CPF: 000.000.000-00');
    console.log('Senha: Master2025!');
    console.log('=====================================\n');
    
  } catch (error) {
    console.error('❌ Erro:', error.message);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

setupProductionUser()
  .then(() => {
    console.log('✅ Setup concluído!');
    process.exit(0);
  })
  .catch((err) => {
    console.error('❌ Falha:', err);
    process.exit(1);
  });
