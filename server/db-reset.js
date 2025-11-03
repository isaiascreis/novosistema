const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const resetDatabase = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(`DROP TABLE IF EXISTS venda_comissoes CASCADE`);
    await client.query(`DROP TABLE IF EXISTS contas_pagar CASCADE`);
    await client.query(`DROP TABLE IF EXISTS contas_receber CASCADE`);
    await client.query(`DROP TABLE IF EXISTS documentos CASCADE`);
    await client.query(`DROP TABLE IF EXISTS parcelas CASCADE`);
    await client.query(`DROP TABLE IF EXISTS venda_pagamentos CASCADE`);
    await client.query(`DROP TABLE IF EXISTS formas_pagamento CASCADE`);
    await client.query(`DROP TABLE IF EXISTS venda_pessoas CASCADE`);
    await client.query(`DROP TABLE IF EXISTS venda_passageiros CASCADE`);
    await client.query(`DROP TABLE IF EXISTS venda_itens CASCADE`);
    await client.query(`DROP TABLE IF EXISTS venda_status_historico CASCADE`);
    await client.query(`DROP TABLE IF EXISTS vendas CASCADE`);
    await client.query(`DROP TABLE IF EXISTS fornecedor_servicos CASCADE`);
    await client.query(`DROP TABLE IF EXISTS fornecedores CASCADE`);
    await client.query(`DROP TABLE IF EXISTS pessoas CASCADE`);
    await client.query(`DROP TABLE IF EXISTS passageiros CASCADE`);
    await client.query(`DROP TABLE IF EXISTS clientes CASCADE`);
    await client.query(`DROP TABLE IF EXISTS usuario_cargos CASCADE`);
    await client.query(`DROP TABLE IF EXISTS usuarios CASCADE`);
    await client.query(`DROP TABLE IF EXISTS vendedores CASCADE`);
    await client.query(`DROP TABLE IF EXISTS canais_venda CASCADE`);
    await client.query(`DROP TABLE IF EXISTS taxas_cartao CASCADE`);
    await client.query(`DROP TABLE IF EXISTS categorias_plano_contas CASCADE`);
    await client.query(`DROP TABLE IF EXISTS contas_bancarias CASCADE`);
    await client.query(`DROP TABLE IF EXISTS moedas CASCADE`);

    console.log('✅ Tabelas antigas removidas com sucesso!');

    await client.query(`
      CREATE TABLE usuarios (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(255) NOT NULL,
        cargo VARCHAR(50) CHECK (cargo IN ('vendedor', 'supervisor', 'diretor')),
        email VARCHAR(255),
        telefone VARCHAR(50),
        cpf VARCHAR(14),
        comissao_percentual DECIMAL(5,2) DEFAULT 0,
        supervisor_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
        ativo BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE usuario_cargos (
        id SERIAL PRIMARY KEY,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        cargo VARCHAR(50) NOT NULL CHECK (cargo IN ('vendedor', 'supervisor', 'diretor')),
        comissao_percentual DECIMAL(5,2) DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(usuario_id, cargo)
      );
    `);

    await client.query(`
      CREATE INDEX idx_usuario_cargos_usuario ON usuario_cargos(usuario_id);
    `);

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
      CREATE TABLE contas_bancarias (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(255) NOT NULL,
        banco VARCHAR(255),
        agencia VARCHAR(50),
        conta VARCHAR(50),
        tipo VARCHAR(50) DEFAULT 'corrente' CHECK (tipo IN ('corrente', 'poupanca', 'investimento')),
        saldo_inicial DECIMAL(15,2) DEFAULT 0,
        ativo BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE categorias_plano_contas (
        id SERIAL PRIMARY KEY,
        codigo VARCHAR(20) NOT NULL UNIQUE,
        descricao VARCHAR(255) NOT NULL,
        tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('receita', 'despesa')),
        categoria_pai_id INTEGER REFERENCES categorias_plano_contas(id) ON DELETE SET NULL,
        nivel INTEGER DEFAULT 1,
        repasse BOOLEAN DEFAULT false,
        ativo BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE INDEX idx_categorias_tipo ON categorias_plano_contas(tipo);
    `);

    await client.query(`
      CREATE INDEX idx_categorias_pai ON categorias_plano_contas(categoria_pai_id);
    `);

    await client.query(`
      CREATE TABLE taxas_cartao (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(255) NOT NULL,
        tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('debito', 'credito')),
        percentual DECIMAL(5,2) NOT NULL,
        categoria_despesa_id INTEGER REFERENCES categorias_plano_contas(id),
        ativo BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE INDEX idx_taxas_cartao_tipo ON taxas_cartao(tipo);
    `);

    await client.query(`
      CREATE TABLE pessoas (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(255) NOT NULL,
        cpf_cnpj VARCHAR(20),
        data_nascimento DATE,
        sexo VARCHAR(20),
        email VARCHAR(255),
        telefone VARCHAR(50),
        endereco TEXT,
        
        passaporte_numero VARCHAR(50),
        passaporte_validade DATE,
        passaporte_pais VARCHAR(100),
        vistos TEXT,
        rg VARCHAR(20),
        
        preferencias_bagagem TEXT,
        preferencias_assento TEXT,
        preferencias_alimentacao TEXT,
        preferencias_assistencia TEXT,
        programas_fidelidade JSONB,
        
        is_corporativo BOOLEAN DEFAULT false,
        razao_social VARCHAR(255),
        cnpj_empresa VARCHAR(20),
        contrato TEXT,
        aprovadores TEXT,
        
        observacoes TEXT,
        usuario_atribuido_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE INDEX idx_pessoas_cpf_cnpj ON pessoas(cpf_cnpj);
    `);

    await client.query(`
      CREATE INDEX idx_pessoas_usuario_atribuido ON pessoas(usuario_atribuido_id);
    `);

    await client.query(`
      CREATE TABLE fornecedores (
        id SERIAL PRIMARY KEY,
        nome VARCHAR(255) NOT NULL,
        contato VARCHAR(255),
        comissao_padrao DECIMAL(5,2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE fornecedor_servicos (
        id SERIAL PRIMARY KEY,
        fornecedor_id INTEGER REFERENCES fornecedores(id) ON DELETE CASCADE,
        tipo_servico VARCHAR(50) NOT NULL,
        comissao_especifica DECIMAL(5,2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(fornecedor_id, tipo_servico)
      );
    `);

    await client.query(`
      CREATE INDEX idx_fornecedor_servicos_tipo ON fornecedor_servicos(tipo_servico);
    `);

    await client.query(`
      CREATE TABLE vendas (
        id SERIAL PRIMARY KEY,
        numero_venda VARCHAR(50) UNIQUE NOT NULL,
        data_venda TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        pagante_id INTEGER REFERENCES pessoas(id),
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
        passageiros_vinculados JSONB,
        campos_especificos JSONB,
        anexos JSONB,
        observacoes TEXT,
        
        forma_liquidacao VARCHAR(50) DEFAULT 'via_agencia' CHECK (forma_liquidacao IN ('via_agencia', 'direto', 'misto')),
        origem_comissao VARCHAR(50) DEFAULT 'fornecedor' CHECK (origem_comissao IN ('cliente', 'fornecedor')),
        percentual_misto DECIMAL(5,2),
        valor_agencia_misto DECIMAL(10,2),
        valor_direto_misto DECIMAL(10,2),
        
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE venda_pessoas (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id) ON DELETE CASCADE,
        pessoa_id INTEGER REFERENCES pessoas(id),
        papel VARCHAR(50) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(venda_id, pessoa_id, papel)
      );
    `);

    await client.query(`
      CREATE INDEX idx_venda_pessoas_papel ON venda_pessoas(papel);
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
        pessoa_id INTEGER REFERENCES pessoas(id),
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
        venda_id INTEGER REFERENCES vendas(id),
        venda_item_id INTEGER REFERENCES venda_itens(id),
        pessoa_origem_id INTEGER REFERENCES pessoas(id),
        pessoa_destino_id INTEGER REFERENCES pessoas(id),
        fornecedor_id INTEGER REFERENCES fornecedores(id),
        
        tipo_origem VARCHAR(50) DEFAULT 'cliente_agencia' CHECK (tipo_origem IN ('cliente_agencia', 'agencia_fornecedor', 'fornecedor_agencia', 'cliente_fornecedor')),
        numero_parcela INTEGER,
        tipo VARCHAR(50) DEFAULT 'parcela',
        
        valor_bruto DECIMAL(10,2),
        valor_taxas DECIMAL(10,2) DEFAULT 0,
        valor_liquido DECIMAL(10,2),
        
        data_vencimento DATE,
        data_pagamento DATE,
        status VARCHAR(50) DEFAULT 'pendente',
        
        forma_pagamento VARCHAR(100),
        conta_caixa VARCHAR(100),
        
        pix_chave VARCHAR(255),
        pix_e2e VARCHAR(255),
        pix_banco VARCHAR(100),
        
        cartao_bandeira VARCHAR(50),
        cartao_nsu VARCHAR(100),
        cartao_mdr_percentual DECIMAL(5,2),
        cartao_mdr_valor DECIMAL(10,2),
        cartao_parcelas INTEGER,
        cartao_liquidacao_dias INTEGER,
        cartao_gateway VARCHAR(100),
        
        boleto_carteira VARCHAR(50),
        boleto_linha_digitavel VARCHAR(255),
        boleto_nosso_numero VARCHAR(100),
        boleto_tarifa DECIMAL(10,2),
        boleto_status VARCHAR(50),
        
        comprovante_path VARCHAR(255),
        comprovante_anexado BOOLEAN DEFAULT false,
        observacoes TEXT,
        
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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
        venda_item_id INTEGER REFERENCES venda_itens(id),
        parcela_id INTEGER REFERENCES parcelas(id),
        pessoa_id INTEGER REFERENCES pessoas(id),
        vendedor_id INTEGER REFERENCES vendedores(id),
        conta_bancaria_id INTEGER REFERENCES contas_bancarias(id),
        categoria_id INTEGER REFERENCES categorias_plano_contas(id),
        centro_custo VARCHAR(100),
        tipo VARCHAR(50) DEFAULT 'recebimento' CHECK (tipo IN ('recebimento', 'comissao', 'informativo')),
        tipo_origem VARCHAR(50) DEFAULT 'cliente_agencia' CHECK (tipo_origem IN ('cliente_agencia', 'agencia_fornecedor', 'fornecedor_agencia', 'cliente_fornecedor')),
        valor DECIMAL(10,2),
        saldo_em_aberto DECIMAL(10,2),
        data_vencimento DATE,
        data_recebimento DATE,
        data_pagamento DATE,
        metodo_pagamento VARCHAR(20) CHECK (metodo_pagamento IN ('pix', 'cartao', 'boleto', 'dinheiro', 'transferencia', 'outro')),
        pagamento_metadata JSONB,
        comprovante_url TEXT,
        usuario_baixa VARCHAR(100),
        status VARCHAR(50) DEFAULT 'pendente' CHECK (status IN ('pendente', 'vencido', 'parcial', 'liquidado', 'cancelado')),
        comprovante_anexado BOOLEAN DEFAULT false,
        descricao TEXT,
        observacao TEXT,
        anexos JSONB,
        motivo_cancelamento TEXT,
        taxa_cartao_id INTEGER REFERENCES taxas_cartao(id),
        taxa_cartao_valor DECIMAL(10,2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE contas_pagar (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id),
        parcela_id INTEGER REFERENCES parcelas(id),
        fornecedor_id INTEGER REFERENCES fornecedores(id),
        vendedor_id INTEGER REFERENCES vendedores(id),
        venda_item_id INTEGER REFERENCES venda_itens(id),
        conta_bancaria_id INTEGER REFERENCES contas_bancarias(id),
        categoria_id INTEGER REFERENCES categorias_plano_contas(id),
        centro_custo VARCHAR(100),
        tipo_origem VARCHAR(50) DEFAULT 'agencia_fornecedor' CHECK (tipo_origem IN ('agencia_fornecedor', 'fornecedor_agencia', 'agencia_vendedor')),
        valor DECIMAL(10,2),
        saldo_em_aberto DECIMAL(10,2),
        data_vencimento DATE,
        data_pagamento DATE,
        metodo_pagamento VARCHAR(20) CHECK (metodo_pagamento IN ('pix', 'cartao', 'boleto', 'dinheiro', 'transferencia', 'outro')),
        pagamento_metadata JSONB,
        comprovante_url TEXT,
        usuario_baixa VARCHAR(100),
        status VARCHAR(50) DEFAULT 'pendente' CHECK (status IN ('pendente', 'vencido', 'parcial', 'liquidado', 'cancelado')),
        comprovante_anexado BOOLEAN DEFAULT false,
        descricao TEXT,
        observacao TEXT,
        anexos JSONB,
        motivo_cancelamento TEXT,
        taxa_cartao_id INTEGER REFERENCES taxas_cartao(id),
        taxa_cartao_valor DECIMAL(10,2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE venda_comissoes (
        id SERIAL PRIMARY KEY,
        venda_id INTEGER REFERENCES vendas(id) ON DELETE CASCADE,
        usuario_id INTEGER REFERENCES usuarios(id),
        cargo VARCHAR(50) CHECK (cargo IN ('vendedor', 'supervisor', 'diretor')),
        tipo_valor VARCHAR(20) DEFAULT 'percentual' CHECK (tipo_valor IN ('fixo', 'percentual')),
        valor_fixo DECIMAL(10,2),
        valor_percentual DECIMAL(5,2),
        valor_calculado DECIMAL(10,2),
        base_calculo DECIMAL(10,2),
        data_previsao_pagamento DATE,
        conta_pagar_id INTEGER REFERENCES contas_pagar(id),
        observacoes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE INDEX idx_venda_comissoes_venda ON venda_comissoes(venda_id);
    `);

    await client.query(`
      CREATE INDEX idx_venda_comissoes_usuario ON venda_comissoes(usuario_id);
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
      INSERT INTO usuarios (nome, cargo, email, telefone, comissao_percentual) 
      VALUES 
        ('João Silva', 'vendedor', 'joao.silva@agencia.com', '(11) 98765-4321', 5.00),
        ('Maria Santos', 'supervisor', 'maria.santos@agencia.com', '(11) 98765-1234', 3.00),
        ('Pedro Costa', 'diretor', 'pedro.costa@agencia.com', '(11) 98765-5678', 2.00);
    `);

    await client.query(`
      INSERT INTO usuario_cargos (usuario_id, cargo, comissao_percentual)
      SELECT id, cargo, comissao_percentual FROM usuarios;
    `);

    await client.query(`
      INSERT INTO vendedores (nome, email, comissao_percentual) 
      VALUES 
        ('Vendedor Padrão', 'vendedor@example.com', 5.00);
    `);

    await client.query(`
      INSERT INTO fornecedores (nome, comissao_padrao) 
      VALUES 
        ('Fornecedor Padrão', 5.00);
    `);

    await client.query(`
      INSERT INTO fornecedor_servicos (fornecedor_id, tipo_servico, comissao_especifica) 
      VALUES 
        (1, 'Hotel', 5.00),
        (1, 'Aéreo', 7.00),
        (1, 'Transfer', 10.00);
    `);

    await client.query(`
      INSERT INTO categorias_plano_contas (codigo, descricao, tipo, categoria_pai_id, nivel) 
      VALUES 
        ('3', 'RECEITA OPERACIONAL BRUTA', 'receita', NULL, 1),
        ('3.01', 'SERVIÇOS INCLUÍDOS', 'receita', 1, 2),
        ('3.02', 'RECEITA OPERACIONAL LÍQUIDA', 'receita', NULL, 1),
        
        ('4', 'DESPESAS', 'despesa', NULL, 1),
        ('4.01', 'DESPESAS SERVIÇOS', 'despesa', 4, 2),
        ('4.01.01', 'COMISSÕES - NÃO FUNCIONÁRIOS', 'despesa', 5, 3),
        ('4.01.02', 'FORNECEDORES DE PASSEIOS', 'despesa', 5, 3),
        ('4.01.06', 'TRANSPORTES', 'despesa', 5, 3),
        ('4.01.07', 'GUIAS', 'despesa', 5, 3),
        ('4.01.08', 'RESTAURANTES', 'despesa', 5, 3),
        ('4.01.11', 'HOTÉIS', 'despesa', 5, 3),
        ('4.01.12', 'HOTÉIS FAZENDA', 'despesa', 5, 3),
        ('4.01.13', 'SEGUROS', 'despesa', 5, 3),
        
        ('4.02', 'DESPESAS EMISSIVO', 'despesa', 4, 2),
        ('4.02.01', 'PASSAGENS AÉREAS', 'despesa', 14, 3),
        
        ('4.03', 'DESPESAS COM FUNCIONÁRIOS', 'despesa', 4, 2),
        ('4.03.09', 'INSS', 'despesa', 16, 3),
        ('4.03.10', 'FGTS', 'despesa', 16, 3),
        ('4.03.13', 'ALIMENTAÇÃO', 'despesa', 16, 3);
    `);

    await client.query('COMMIT');
    console.log('✅ Banco de dados resetado e recriado com sucesso!');
    console.log('🔄 Nova estrutura: PESSOAS unificadas (Clientes + Passageiros)');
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
