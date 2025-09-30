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
    await client.query(`DROP TABLE IF EXISTS vendedores CASCADE`);
    await client.query(`DROP TABLE IF EXISTS canais_venda CASCADE`);
    await client.query(`DROP TABLE IF EXISTS moedas CASCADE`);

    console.log('✅ Tabelas antigas removidas com sucesso!');

    await client.query(`
      CREATE TABLE vendedores (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(255) NOT NULL,
        email VARCHAR(255),
        telefone VARCHAR(50),
        comissao_percentual DECIMAL(5,2) DEFAULT 0,
        ativo BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE canais_venda (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(100) NOT NULL,
        tipo VARCHAR(50),
        ativo BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE moedas (
        id SERIAL PRIMARY KEY,
        codigo VARCHAR(10) NOT NULL,
        nome VARCHAR(100),
        simbolo VARCHAR(10),
        taxa_conversao DECIMAL(10,6) DEFAULT 1,
        is_base BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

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
        passaporte VARCHAR(50),
        data_nascimento DATE,
        email VARCHAR(255),
        telefone VARCHAR(50),
        preferencias TEXT,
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
        data_venda TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        cliente_id INTEGER REFERENCES clientes(id),
        vendedor_id INTEGER REFERENCES vendedores(id),
        canal_venda_id INTEGER REFERENCES canais_venda(id),
        status VARCHAR(50) DEFAULT 'cotacao',
        tipo VARCHAR(50),
        data_viagem DATE,
        moeda_base_id INTEGER REFERENCES moedas(id),
        subtotal DECIMAL(10,2) DEFAULT 0,
        total_custo DECIMAL(10,2) DEFAULT 0,
        markup_percentual DECIMAL(5,2),
        markup_valor DECIMAL(10,2) DEFAULT 0,
        fee_agencia DECIMAL(10,2) DEFAULT 0,
        desconto_percentual DECIMAL(5,2) DEFAULT 0,
        desconto_valor DECIMAL(10,2) DEFAULT 0,
        acrescimo_valor DECIMAL(10,2) DEFAULT 0,
        total_venda DECIMAL(10,2) DEFAULT 0,
        validade_proposta DATE,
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
        moeda_id INTEGER REFERENCES moedas(id),
        quantidade INTEGER DEFAULT 1,
        custo_unitario DECIMAL(10,2),
        margem_percentual DECIMAL(5,2),
        preco_venda_unitario DECIMAL(10,2),
        total_custo DECIMAL(10,2),
        total_venda DECIMAL(10,2),
        comissao_fornecedor DECIMAL(10,2) DEFAULT 0,
        
        cia_aerea VARCHAR(100),
        localizador_pnr VARCHAR(50),
        voos TEXT,
        franquia_bagagem VARCHAR(100),
        classe_tarifa VARCHAR(50),
        regras_penalidades TEXT,
        
        nome_hotel VARCHAR(255),
        data_checkin DATE,
        data_checkout DATE,
        regime_hospedagem VARCHAR(100),
        tipo_apto VARCHAR(100),
        rooming_list TEXT,
        
        tipo_terrestre VARCHAR(100),
        origem VARCHAR(255),
        destino VARCHAR(255),
        data_servico DATE,
        hora_servico TIME,
        
        tipo_ingresso VARCHAR(255),
        local_experiencia VARCHAR(255),
        data_ingresso DATE,
        
        tipo_taxa VARCHAR(100),
        
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE venda_passageiros (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id) ON DELETE CASCADE,
        passageiro_id INTEGER REFERENCES passageiros(id),
        is_titular BOOLEAN DEFAULT false,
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
        permite_parcelamento BOOLEAN DEFAULT false,
        max_parcelas INTEGER DEFAULT 1,
        ativo BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE venda_pagamentos (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id) ON DELETE CASCADE,
        forma_pagamento_id INTEGER REFERENCES formas_pagamento(id),
        tipo VARCHAR(50) DEFAULT 'total',
        passageiro_id INTEGER REFERENCES passageiros(id),
        numero_parcelas INTEGER DEFAULT 1,
        valor_bruto DECIMAL(10,2),
        taxa_aplicada DECIMAL(10,2) DEFAULT 0,
        valor_total DECIMAL(10,2),
        percentual_sinal DECIMAL(5,2),
        valor_sinal DECIMAL(10,2),
        valor_saldo DECIMAL(10,2),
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
        tipo VARCHAR(50) DEFAULT 'parcela',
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
        subtipo VARCHAR(50),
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
        vendedor_id INTEGER REFERENCES vendedores(id),
        tipo VARCHAR(50) DEFAULT 'recebimento',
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
        venda_item_id INTEGER REFERENCES venda_itens(id),
        valor DECIMAL(10,2),
        data_vencimento DATE,
        data_pagamento DATE,
        status VARCHAR(50) DEFAULT 'pendente',
        descricao TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      INSERT INTO canais_venda (nome, tipo) 
      VALUES 
        ('Loja Física', 'presencial'),
        ('WhatsApp', 'digital'),
        ('Site/E-commerce', 'digital'),
        ('Telefone', 'digital'),
        ('E-mail', 'digital');
    `);

    await client.query(`
      INSERT INTO moedas (codigo, nome, simbolo, taxa_conversao, is_base) 
      VALUES 
        ('BRL', 'Real Brasileiro', 'R$', 1.00, true),
        ('USD', 'Dólar Americano', '$', 5.00, false),
        ('EUR', 'Euro', '€', 5.50, false),
        ('GBP', 'Libra Esterlina', '£', 6.30, false);
    `);

    await client.query(`
      INSERT INTO formas_pagamento (nome, tipo, taxa_percentual, taxa_fixa, permite_parcelamento, max_parcelas) 
      VALUES 
        ('Dinheiro', 'a_vista', 0, 0, false, 1),
        ('PIX', 'a_vista', 0, 0, false, 1),
        ('Cartão de Crédito', 'parcelado', 2.99, 0, true, 12),
        ('Cartão de Débito', 'a_vista', 1.99, 0, false, 1),
        ('Boleto', 'a_vista', 0, 3.50, false, 1),
        ('Transferência Bancária', 'a_vista', 0, 0, false, 1);
    `);

    await client.query(`
      INSERT INTO vendedores (nome, email, comissao_percentual) 
      VALUES 
        ('Vendedor Padrão', 'vendedor@example.com', 5.00);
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
