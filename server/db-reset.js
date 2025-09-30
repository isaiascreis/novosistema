const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const resetDatabase = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(`DROP TABLE IF EXISTS contas_pagar CASCADE`);
    await client.query(`DROP TABLE IF EXISTS contas_receber CASCADE`);
    await client.query(`DROP TABLE IF EXISTS documentos CASCADE`);
    await client.query(`DROP TABLE IF EXISTS parcelas CASCADE`);
    await client.query(`DROP TABLE IF EXISTS venda_pagamentos CASCADE`);
    await client.query(`DROP TABLE IF EXISTS formas_pagamento CASCADE`);
    await client.query(`DROP TABLE IF EXISTS venda_passageiros CASCADE`);
    await client.query(`DROP TABLE IF EXISTS venda_itens CASCADE`);
    await client.query(`DROP TABLE IF EXISTS venda_status_historico CASCADE`);
    await client.query(`DROP TABLE IF EXISTS vendas CASCADE`);
    await client.query(`DROP TABLE IF EXISTS fornecedores CASCADE`);
    await client.query(`DROP TABLE IF EXISTS passageiros CASCADE`);
    await client.query(`DROP TABLE IF EXISTS clientes CASCADE`);

    console.log('✅ Tabelas antigas removidas com sucesso!');

    await client.query(`
      CREATE TABLE clientes (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(255) NOT NULL,
        email VARCHAR(255),
        telefone VARCHAR(50),
        cpf_cnpj VARCHAR(20),
        endereco TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE passageiros (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(255) NOT NULL,
        cpf VARCHAR(14),
        rg VARCHAR(20),
        data_nascimento DATE,
        passaporte VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE fornecedores (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(255) NOT NULL,
        tipo VARCHAR(50),
        contato VARCHAR(255),
        comissao_padrao DECIMAL(5,2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE vendas (
        id SERIAL PRIMARY KEY,
        numero_venda VARCHAR(50) UNIQUE NOT NULL,
        cliente_id INTEGER REFERENCES clientes(id),
        status VARCHAR(50) DEFAULT 'cotacao',
        tipo VARCHAR(50),
        data_viagem DATE,
        subtotal DECIMAL(10,2) DEFAULT 0,
        total_custo DECIMAL(10,2) DEFAULT 0,
        markup_percentual DECIMAL(5,2),
        markup_valor DECIMAL(10,2) DEFAULT 0,
        fee_agencia DECIMAL(10,2) DEFAULT 0,
        desconto_percentual DECIMAL(5,2) DEFAULT 0,
        desconto_valor DECIMAL(10,2) DEFAULT 0,
        total_venda DECIMAL(10,2) DEFAULT 0,
        observacoes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE venda_status_historico (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id) ON DELETE CASCADE,
        status_anterior VARCHAR(50),
        status_novo VARCHAR(50) NOT NULL,
        observacao TEXT,
        usuario VARCHAR(100),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE venda_itens (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id) ON DELETE CASCADE,
        tipo_servico VARCHAR(50) NOT NULL,
        descricao TEXT,
        fornecedor_id INTEGER REFERENCES fornecedores(id),
        quantidade INTEGER DEFAULT 1,
        custo_unitario DECIMAL(10,2),
        margem_percentual DECIMAL(5,2),
        preco_venda_unitario DECIMAL(10,2),
        total_custo DECIMAL(10,2),
        total_venda DECIMAL(10,2),
        comissao_fornecedor DECIMAL(10,2) DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE venda_passageiros (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id) ON DELETE CASCADE,
        passageiro_id INTEGER REFERENCES passageiros(id),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE formas_pagamento (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(100) NOT NULL,
        tipo VARCHAR(50),
        taxa_percentual DECIMAL(5,2) DEFAULT 0,
        taxa_fixa DECIMAL(10,2) DEFAULT 0,
        ativo BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE venda_pagamentos (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id) ON DELETE CASCADE,
        forma_pagamento_id INTEGER REFERENCES formas_pagamento(id),
        numero_parcelas INTEGER DEFAULT 1,
        valor_bruto DECIMAL(10,2),
        taxa_aplicada DECIMAL(10,2) DEFAULT 0,
        valor_total DECIMAL(10,2),
        data_primeiro_vencimento DATE,
        status VARCHAR(50) DEFAULT 'pendente',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE parcelas (
        id SERIAL PRIMARY KEY,
        venda_pagamento_id INTEGER REFERENCES venda_pagamentos(id) ON DELETE CASCADE,
        numero_parcela INTEGER,
        valor DECIMAL(10,2),
        data_vencimento DATE,
        data_pagamento DATE,
        status VARCHAR(50) DEFAULT 'pendente',
        forma_recebimento VARCHAR(100),
        comprovante_path VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE documentos (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id) ON DELETE CASCADE,
        tipo VARCHAR(50) NOT NULL,
        numero_documento VARCHAR(100),
        caminho_arquivo VARCHAR(255),
        tamanho_bytes INTEGER,
        hash_arquivo VARCHAR(64),
        gerado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        gerado_por VARCHAR(100)
      );
    `);

    await client.query(`
      CREATE TABLE contas_receber (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id),
        parcela_id INTEGER REFERENCES parcelas(id),
        valor DECIMAL(10,2),
        data_vencimento DATE,
        data_recebimento DATE,
        status VARCHAR(50) DEFAULT 'pendente',
        observacao TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE contas_pagar (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id),
        fornecedor_id INTEGER REFERENCES fornecedores(id),
        valor DECIMAL(10,2),
        data_vencimento DATE,
        data_pagamento DATE,
        status VARCHAR(50) DEFAULT 'pendente',
        descricao TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      INSERT INTO formas_pagamento (nome, tipo, taxa_percentual, taxa_fixa) 
      VALUES 
        ('Dinheiro', 'a_vista', 0, 0),
        ('PIX', 'a_vista', 0, 0),
        ('Cartão de Crédito', 'parcelado', 2.99, 0),
        ('Cartão de Débito', 'a_vista', 1.99, 0),
        ('Boleto', 'a_vista', 0, 3.50),
        ('Transferência Bancária', 'a_vista', 0, 0);
    `);

    await client.query('COMMIT');
    console.log('✅ Banco de dados resetado e recriado com sucesso!');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Erro ao resetar banco:', error);
    throw error;
  } finally {
    client.release();
  }
};

resetDatabase()
  .then(() => {
    console.log('Database reset completed');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Database reset failed:', err);
    process.exit(1);
  });
