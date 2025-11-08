const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

router.get('/contas-receber', async (req, res) => {
  try {
    const { status, venda_id, data_inicio, data_fim } = req.query;
    
    let query = `
      SELECT cr.*,
        p.nome as pessoa_nome,
        f.nome as fornecedor_nome,
        v.numero_venda as venda_codigo,
        vi.descricao as item_descricao,
        cb.nome as conta_bancaria_nome,
        cat.descricao as categoria_descricao,
        cat.codigo as categoria_codigo
      FROM contas_receber cr
      LEFT JOIN pessoas p ON cr.pessoa_id = p.id
      LEFT JOIN fornecedores f ON cr.fornecedor_id = f.id
      LEFT JOIN vendas v ON cr.venda_id = v.id
      LEFT JOIN venda_itens vi ON cr.venda_item_id = vi.id
      LEFT JOIN contas_bancarias cb ON cr.conta_bancaria_id = cb.id
      LEFT JOIN categorias_plano_contas cat ON cr.categoria_id = cat.id
      WHERE 1=1
    `;
    
    const params = [];
    let paramIndex = 1;
    
    if (status) {
      query += ` AND cr.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }
    
    if (venda_id) {
      query += ` AND cr.venda_id = $${paramIndex}`;
      params.push(venda_id);
      paramIndex++;
    }
    
    if (data_inicio) {
      query += ` AND cr.data_vencimento >= $${paramIndex}`;
      params.push(data_inicio);
      paramIndex++;
    }
    
    if (data_fim) {
      query += ` AND cr.data_vencimento <= $${paramIndex}`;
      params.push(data_fim);
      paramIndex++;
    }
    
    query += ` ORDER BY cr.data_vencimento ASC, cr.id DESC`;
    
    const result = await db.pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/contas-receber/:id', async (req, res) => {
  try {
    const result = await db.pool.query(`
      SELECT cr.*,
        p.nome as pessoa_nome,
        p.cpf_cnpj as pessoa_cpf_cnpj,
        p.email as pessoa_email,
        p.telefone as pessoa_telefone,
        f.nome as fornecedor_nome,
        f.contato as fornecedor_contato,
        v.numero_venda as venda_codigo,
        vi.descricao as item_descricao,
        cb.nome as conta_bancaria_nome,
        cat.descricao as categoria_descricao,
        cat.codigo as categoria_codigo
      FROM contas_receber cr
      LEFT JOIN pessoas p ON cr.pessoa_id = p.id
      LEFT JOIN fornecedores f ON cr.fornecedor_id = f.id
      LEFT JOIN vendas v ON cr.venda_id = v.id
      LEFT JOIN venda_itens vi ON cr.venda_item_id = vi.id
      LEFT JOIN contas_bancarias cb ON cr.conta_bancaria_id = cb.id
      LEFT JOIN categorias_plano_contas cat ON cr.categoria_id = cat.id
      WHERE cr.id = $1
    `, [req.params.id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Conta a receber não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/contas-receber', requireAuth, async (req, res) => {
  try {
    const usuarioCargo = req.usuarioCargo?.toLowerCase() || '';
    
    if (usuarioCargo === 'vendedor' || usuarioCargo === 'supervisor') {
      return res.status(403).json({ error: 'Vendedores e supervisores não podem criar lançamentos financeiros' });
    }
    
    let {
      venda_id,
      venda_item_id,
      pessoa_id,
      fornecedor_id,
      categoria_id,
      centro_custo,
      valor,
      data_vencimento,
      descricao,
      observacao,
      anexos,
      recorrente,
      conta_bancaria_id,
      metodo_pagamento
    } = req.body;
    
    // Converter método de pagamento para minúscula (requisito do banco)
    if (metodo_pagamento && typeof metodo_pagamento === 'string') {
      metodo_pagamento = metodo_pagamento.trim().toLowerCase();
    }
    
    if (!categoria_id) {
      return res.status(400).json({ error: 'Categoria é obrigatória' });
    }
    
    if (!valor || valor <= 0) {
      return res.status(400).json({ error: 'Valor deve ser maior que zero' });
    }
    
    if (!data_vencimento) {
      return res.status(400).json({ error: 'Data de vencimento é obrigatória' });
    }
    
    if (venda_id && !pessoa_id) {
      const vendaResult = await db.pool.query(
        'SELECT pagante_id FROM vendas WHERE id = $1',
        [venda_id]
      );
      if (vendaResult.rows.length > 0 && vendaResult.rows[0].pagante_id) {
        pessoa_id = vendaResult.rows[0].pagante_id;
      }
    }
    
    if (recorrente && recorrente.tipo && recorrente.repeticoes) {
      const grupoRecorrencia = `REC-${Date.now()}`;
      const totalParcelas = recorrente.repeticoes;
      const lancamentos = [];
      
      const calcularProximaData = (dataAtual, tipo, intervalo) => {
        const data = new Date(dataAtual);
        if (tipo === 'diario') {
          data.setDate(data.getDate() + 1);
        } else if (tipo === 'semanal') {
          data.setDate(data.getDate() + 7);
        } else if (tipo === 'mensal') {
          data.setMonth(data.getMonth() + 1);
        } else if (tipo === 'personalizado' && intervalo) {
          data.setDate(data.getDate() + intervalo);
        }
        return data.toISOString().split('T')[0];
      };
      
      let dataAtual = data_vencimento;
      
      for (let i = 1; i <= totalParcelas; i++) {
        const descricaoRecorrente = `${descricao} (${i}/${totalParcelas})`;
        
        const result = await db.pool.query(`
          INSERT INTO contas_receber (
            venda_id, venda_item_id, pessoa_id, fornecedor_id, categoria_id, centro_custo,
            valor, saldo_em_aberto, data_vencimento, descricao, observacao, anexos, status,
            grupo_recorrencia, numero_parcela_recorrencia, total_parcelas_recorrencia,
            conta_bancaria_id, metodo_pagamento
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, $9, $10, $11, 'pendente', $12, $13, $14, $15, $16)
          RETURNING *
        `, [
          venda_id, venda_item_id, pessoa_id, fornecedor_id, categoria_id, centro_custo, 
          valor, dataAtual, descricaoRecorrente, observacao, JSON.stringify(anexos || []),
          grupoRecorrencia, i, totalParcelas, conta_bancaria_id, metodo_pagamento
        ]);
        
        lancamentos.push(result.rows[0]);
        
        if (i < totalParcelas) {
          dataAtual = calcularProximaData(dataAtual, recorrente.tipo, recorrente.intervalo_dias);
        }
      }
      
      return res.status(201).json({
        message: `${lancamentos.length} lançamentos recorrentes criados com sucesso`,
        lancamentos,
        grupo_recorrencia: grupoRecorrencia
      });
    }
    
    const result = await db.pool.query(`
      INSERT INTO contas_receber (
        venda_id, venda_item_id, pessoa_id, fornecedor_id, categoria_id, centro_custo,
        valor, saldo_em_aberto, data_vencimento, descricao, observacao, anexos, status,
        conta_bancaria_id, metodo_pagamento
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, $9, $10, $11, 'pendente', $12, $13)
      RETURNING *
    `, [venda_id, venda_item_id, pessoa_id, fornecedor_id, categoria_id, centro_custo, valor, data_vencimento, descricao, observacao, JSON.stringify(anexos || []), conta_bancaria_id, metodo_pagamento]);
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/contas-receber/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    console.log('📝 PUT /contas-receber/' + id, 'Body:', JSON.stringify(req.body, null, 2));
    
    let {
      venda_id,
      venda_item_id,
      pessoa_id,
      fornecedor_id,
      categoria_id,
      centro_custo,
      valor,
      data_vencimento,
      descricao,
      observacao,
      anexos,
      conta_bancaria_id,
      metodo_pagamento
    } = req.body;
    
    // Converter método de pagamento para minúscula (requisito do banco)
    if (metodo_pagamento && typeof metodo_pagamento === 'string') {
      metodo_pagamento = metodo_pagamento.trim().toLowerCase();
    }
    
    const contaAtual = await db.pool.query(
      'SELECT * FROM contas_receber WHERE id = $1',
      [id]
    );
    
    if (contaAtual.rows.length === 0) {
      console.error('❌ Conta a receber não encontrada:', id);
      return res.status(404).json({ error: 'Conta a receber não encontrada' });
    }
    
    const conta = contaAtual.rows[0];
    const usuarioCargo = req.usuarioCargo?.toLowerCase() || '';
    console.log('✅ Conta atual:', { id: conta.id, status: conta.status, conciliado: conta.conciliado, valor: conta.valor, saldo_em_aberto: conta.saldo_em_aberto, usuario_cargo: usuarioCargo });
    
    if (usuarioCargo === 'vendedor' || usuarioCargo === 'supervisor') {
      console.error('❌ Vendedores e supervisores não podem editar lançamentos financeiros');
      return res.status(403).json({ error: 'Vendedores e supervisores não podem editar lançamentos financeiros' });
    }
    
    if (conta.conciliado) {
      console.error('❌ Tentativa de editar lançamento conciliado');
      return res.status(400).json({ error: 'Não é possível editar um lançamento conciliado' });
    }
    
    const statusEditaveis = ['pendente', 'parcial'];
    if (!statusEditaveis.includes(conta.status) && usuarioCargo !== 'diretor') {
      console.error('❌ Tentativa de editar lançamento não editável. Status:', conta.status, 'Cargo:', usuarioCargo);
      return res.status(403).json({ error: 'Apenas lançamentos pendentes ou parciais podem ser editados. Lançamentos liquidados ou cancelados só podem ser editados por diretores.' });
    }
    
    const valorRecebido = parseFloat(conta.valor) - parseFloat(conta.saldo_em_aberto || conta.valor);
    
    if (valorRecebido > parseFloat(valor)) {
      return res.status(400).json({ 
        error: `Não é possível reduzir o valor para ${valor} pois já foram recebidos R$ ${valorRecebido.toFixed(2)}` 
      });
    }
    
    const novoSaldoAberto = parseFloat(valor) - valorRecebido;
    let novoStatus = conta.status;
    
    if (Math.abs(novoSaldoAberto) < 0.01) {
      novoStatus = 'liquidado';
    } else if (valorRecebido > 0) {
      novoStatus = 'parcial';
    } else {
      novoStatus = 'pendente';
    }
    
    const result = await db.pool.query(`
      UPDATE contas_receber SET
        venda_id = $1, venda_item_id = $2, pessoa_id = $3, fornecedor_id = $4, categoria_id = $5,
        centro_custo = $6, valor = $7, saldo_em_aberto = $8, data_vencimento = $9,
        descricao = $10, observacao = $11, anexos = $12, status = $13, 
        conta_bancaria_id = $14, metodo_pagamento = $15, updated_at = CURRENT_TIMESTAMP
      WHERE id = $16
      RETURNING *
    `, [venda_id, venda_item_id, pessoa_id, fornecedor_id, categoria_id, centro_custo, valor, novoSaldoAberto, data_vencimento, descricao, observacao, JSON.stringify(anexos || []), novoStatus, conta_bancaria_id, metodo_pagamento, id]);
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/contas-receber/:id/recebimento', async (req, res) => {
  let client;
  try {
    client = await db.pool.connect();
    await client.query('BEGIN');
    
    const { id } = req.params;
    const {
      data_recebimento,
      valor_recebido,
      metodo_pagamento,
      conta_bancaria_id,
      pagamento_metadata,
      comprovante_url,
      observacao,
      categoria_id,
      taxa_cartao_percentual,
      taxa_cartao_valor,
      taxa_cartao_categoria_id
    } = req.body;
    
    console.log('🔍 DEBUG LIQUIDAÇÃO RECEBIMENTO:', {
      id,
      data_recebimento,
      valor_recebido,
      metodo_pagamento,
      conta_bancaria_id,
      categoria_id,
      taxa_cartao_percentual,
      taxa_cartao_valor,
      taxa_cartao_categoria_id,
      body: req.body
    });
    
    if (!data_recebimento) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Data de recebimento é obrigatória' });
    }
    
    if (!valor_recebido || valor_recebido <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Valor recebido deve ser maior que zero' });
    }
    
    if (!metodo_pagamento) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Forma de pagamento é obrigatória' });
    }
    
    if ((metodo_pagamento === 'cartao_credito' || metodo_pagamento === 'cartao_debito')) {
      if (!taxa_cartao_percentual || !taxa_cartao_categoria_id) {
        await client.query('ROLLBACK');
        return res.status(400).json({ 
          error: 'Para pagamentos via cartão, é obrigatório informar o percentual e a categoria da taxa' 
        });
      }
    }
    
    // Normalizar método de pagamento para o banco (constraint só aceita valores simples)
    let metodo_pagamento_normalizado = metodo_pagamento;
    if (metodo_pagamento === 'cartao_credito' || metodo_pagamento === 'cartao_debito') {
      metodo_pagamento_normalizado = 'cartao';
    }
    
    const contaAtual = await client.query(
      'SELECT * FROM contas_receber WHERE id = $1',
      [id]
    );
    
    if (contaAtual.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Conta a receber não encontrada' });
    }
    
    const conta = contaAtual.rows[0];
    
    if (conta.status === 'liquidado') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Esta conta já foi liquidada' });
    }
    
    if (conta.status === 'cancelado') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Não é possível receber uma conta cancelada' });
    }
    
    const valorJaRecebido = parseFloat(conta.valor) - parseFloat(conta.saldo_em_aberto || conta.valor);
    const novoSaldoAberto = parseFloat(conta.saldo_em_aberto || conta.valor) - parseFloat(valor_recebido);
    
    if (novoSaldoAberto < -0.01) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Valor recebido excede o saldo em aberto' });
    }
    
    let novoStatus;
    if (Math.abs(novoSaldoAberto) < 0.01) {
      novoStatus = 'liquidado';
    } else if (valorJaRecebido + parseFloat(valor_recebido) > 0) {
      novoStatus = 'parcial';
    } else {
      novoStatus = conta.status;
    }
    
    const updateFields = [
      'saldo_em_aberto = $1',
      'status = $2',
      'data_recebimento = $3',
      'metodo_pagamento = $4',
      'conta_bancaria_id = $5',
      'pagamento_metadata = $6',
      'comprovante_url = $7',
      'observacao = COALESCE($8, observacao)',
      'updated_at = CURRENT_TIMESTAMP'
    ];
    
    const params = [
      Math.max(0, novoSaldoAberto),
      novoStatus,
      data_recebimento,
      metodo_pagamento_normalizado,
      conta_bancaria_id,
      JSON.stringify(pagamento_metadata || {}),
      comprovante_url,
      observacao
    ];
    
    if (categoria_id) {
      updateFields.push(`categoria_id = $${params.length + 1}`);
      params.push(categoria_id);
    }
    
    params.push(id);
    
    const updateResult = await client.query(`
      UPDATE contas_receber SET
        ${updateFields.join(', ')}
      WHERE id = $${params.length}
      RETURNING *
    `, params);
    
    if (taxa_cartao_valor && taxa_cartao_valor > 0 && taxa_cartao_categoria_id) {
      console.log('💳 Criando lançamento automático de taxa de cartão...');
      
      await client.query(`
        INSERT INTO contas_pagar (
          venda_id,
          categoria_id,
          valor,
          saldo_em_aberto,
          data_vencimento,
          descricao,
          observacao,
          status,
          metodo_pagamento,
          data_pagamento,
          conta_bancaria_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      `, [
        conta.venda_id,
        taxa_cartao_categoria_id,
        taxa_cartao_valor,
        0,
        data_recebimento,
        `Taxa de Cartão (${taxa_cartao_percentual}%) - ${conta.descricao}`,
        `Taxa de cartão aplicada automaticamente no recebimento. Ref: Conta a Receber #${id}`,
        'liquidado',
        metodo_pagamento_normalizado,
        data_recebimento,
        conta_bancaria_id
      ]);
      
      console.log('✅ Taxa de cartão lançada com sucesso!');
    }
    
    await client.query('COMMIT');
    res.json(updateResult.rows[0]);
  } catch (error) {
    console.error('❌ ERRO LIQUIDAÇÃO RECEBIMENTO:', error);
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Erro no rollback:', rollbackError);
      }
    }
    res.status(500).json({ error: error.message });
  } finally {
    if (client) {
      client.release();
    }
  }
});

router.patch('/contas-receber/:id/reverter', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    
    const contaAtual = await client.query(
      'SELECT * FROM contas_receber WHERE id = $1',
      [id]
    );
    
    if (contaAtual.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Conta a receber não encontrada' });
    }
    
    const conta = contaAtual.rows[0];
    
    if (conta.status !== 'liquidado') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Só é possível reverter contas liquidadas' });
    }
    
    const updateResult = await client.query(`
      UPDATE contas_receber SET
        saldo_em_aberto = valor,
        status = 'pendente',
        data_recebimento = NULL,
        metodo_pagamento = NULL,
        conta_bancaria_id = NULL,
        pagamento_metadata = NULL,
        comprovante_url = NULL,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *
    `, [id]);
    
    await client.query('COMMIT');
    res.json(updateResult.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.delete('/contas-receber/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { motivo_cancelamento } = req.body;
    
    const usuarioCargo = req.usuarioCargo?.toLowerCase() || '';
    
    if (!motivo_cancelamento) {
      return res.status(400).json({ error: 'Motivo do cancelamento é obrigatório' });
    }
    
    const contaAtual = await db.pool.query(
      'SELECT * FROM contas_receber WHERE id = $1',
      [id]
    );
    
    if (contaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Conta a receber não encontrada' });
    }
    
    const conta = contaAtual.rows[0];
    
    if (usuarioCargo === 'vendedor' || usuarioCargo === 'supervisor') {
      return res.status(403).json({ error: 'Vendedores e supervisores não podem excluir lançamentos financeiros' });
    }
    
    if (conta.conciliado) {
      return res.status(400).json({ error: 'Não é possível excluir um lançamento conciliado' });
    }
    
    if (conta.status === 'liquidado' && usuarioCargo !== 'diretor') {
      return res.status(403).json({ error: 'Apenas diretores podem excluir lançamentos liquidados' });
    }
    
    const result = await db.pool.query(`
      UPDATE contas_receber SET
        status = 'cancelado',
        motivo_cancelamento = $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING *
    `, [motivo_cancelamento, id]);
    
    res.json({ message: 'Conta a receber cancelada com sucesso', conta: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/contas-pagar', async (req, res) => {
  try {
    const { status, venda_id, data_inicio, data_fim } = req.query;
    
    let query = `
      SELECT cp.*,
        f.nome as fornecedor_nome,
        p.nome as pessoa_nome,
        vend.nome as vendedor_nome,
        sup.nome as supervisor_nome,
        v.numero_venda as venda_codigo,
        vi.descricao as item_descricao,
        cb.nome as conta_bancaria_nome,
        cat.descricao as categoria_descricao,
        cat.codigo as categoria_codigo
      FROM contas_pagar cp
      LEFT JOIN fornecedores f ON cp.fornecedor_id = f.id
      LEFT JOIN pessoas p ON cp.pessoa_id = p.id
      LEFT JOIN usuarios vend ON cp.vendedor_id = vend.id
      LEFT JOIN usuarios sup ON cp.supervisor_id = sup.id
      LEFT JOIN vendas v ON cp.venda_id = v.id
      LEFT JOIN venda_itens vi ON cp.venda_item_id = vi.id
      LEFT JOIN contas_bancarias cb ON cp.conta_bancaria_id = cb.id
      LEFT JOIN categorias_plano_contas cat ON cp.categoria_id = cat.id
      WHERE 1=1
    `;
    
    const params = [];
    let paramIndex = 1;
    
    if (status) {
      query += ` AND cp.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }
    
    if (venda_id) {
      query += ` AND cp.venda_id = $${paramIndex}`;
      params.push(venda_id);
      paramIndex++;
    }
    
    if (data_inicio) {
      query += ` AND cp.data_vencimento >= $${paramIndex}`;
      params.push(data_inicio);
      paramIndex++;
    }
    
    if (data_fim) {
      query += ` AND cp.data_vencimento <= $${paramIndex}`;
      params.push(data_fim);
      paramIndex++;
    }
    
    query += ` ORDER BY cp.data_vencimento ASC, cp.id DESC`;
    
    const result = await db.pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/contas-pagar/:id', async (req, res) => {
  try {
    const result = await db.pool.query(`
      SELECT cp.*,
        f.nome as fornecedor_nome,
        f.contato as fornecedor_contato,
        p.nome as pessoa_nome,
        p.cpf_cnpj as pessoa_cpf_cnpj,
        p.email as pessoa_email,
        p.telefone as pessoa_telefone,
        vend.nome as vendedor_nome,
        vend.cpf as vendedor_cpf,
        sup.nome as supervisor_nome,
        sup.cpf as supervisor_cpf,
        v.numero_venda as venda_codigo,
        vi.descricao as item_descricao,
        cb.nome as conta_bancaria_nome,
        cat.descricao as categoria_descricao,
        cat.codigo as categoria_codigo
      FROM contas_pagar cp
      LEFT JOIN fornecedores f ON cp.fornecedor_id = f.id
      LEFT JOIN pessoas p ON cp.pessoa_id = p.id
      LEFT JOIN usuarios vend ON cp.vendedor_id = vend.id
      LEFT JOIN usuarios sup ON cp.supervisor_id = sup.id
      LEFT JOIN vendas v ON cp.venda_id = v.id
      LEFT JOIN venda_itens vi ON cp.venda_item_id = vi.id
      LEFT JOIN contas_bancarias cb ON cp.conta_bancaria_id = cb.id
      LEFT JOIN categorias_plano_contas cat ON cp.categoria_id = cat.id
      WHERE cp.id = $1
    `, [req.params.id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Conta a pagar não encontrada' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Endpoint para calcular saldo em aberto de uma venda com um fornecedor específico
router.get('/saldo-operadora/:venda_id/:fornecedor_id', async (req, res) => {
  try {
    const { venda_id, fornecedor_id } = req.params;
    
    // 1. Calcular custo total dos ITENS da venda com este fornecedor
    const custoItens = await db.pool.query(`
      SELECT COALESCE(SUM(custo_unitario * quantidade), 0) as custo_total
      FROM venda_itens
      WHERE venda_id = $1 
        AND fornecedor_id = $2
    `, [venda_id, fornecedor_id]);
    
    const custoTotal = parseFloat(custoItens.rows[0].custo_total) || 0;
    
    // 2. Calcular quanto já foi pago/liquidado em contas_pagar e buscar detalhes das contas
    // valor_liquidado = valor - saldo_em_aberto (quanto já foi pago)
    const contasResult = await db.pool.query(`
      SELECT 
        COALESCE(SUM(valor - saldo_em_aberto), 0) as total_pago,
        COUNT(*) as total_contas,
        json_agg(
          json_build_object(
            'id', id,
            'descricao', descricao,
            'valor', valor,
            'valor_liquidado', (valor - saldo_em_aberto),
            'saldo_em_aberto', saldo_em_aberto,
            'status', status,
            'data_vencimento', data_vencimento
          ) ORDER BY data_vencimento ASC
        ) FILTER (WHERE id IS NOT NULL) as contas
      FROM contas_pagar
      WHERE venda_id = $1 
        AND fornecedor_id = $2
        AND status != 'cancelado'
    `, [venda_id, fornecedor_id]);
    
    const totalPago = parseFloat(contasResult.rows[0].total_pago) || 0;
    const totalContas = parseInt(contasResult.rows[0].total_contas) || 0;
    const contas = contasResult.rows[0].contas || [];
    
    // 3. Calcular saldo em aberto: CUSTO_TOTAL - TOTAL_PAGO
    const saldoAberto = custoTotal - totalPago;
    
    res.json({
      venda_id: parseInt(venda_id),
      fornecedor_id: parseInt(fornecedor_id),
      custo_total_itens: custoTotal,
      total_pago: totalPago,
      saldo_aberto: saldoAberto >= 0 ? saldoAberto : 0,
      total_contas: totalContas,
      contas: contas
    });
  } catch (error) {
    console.error('Erro ao calcular saldo operadora:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/contas-pagar', requireAuth, async (req, res) => {
  try {
    console.log('📥 Dados recebidos em POST /contas-pagar:', JSON.stringify(req.body, null, 2));
    
    const usuarioCargo = req.usuarioCargo?.toLowerCase() || '';
    
    if (usuarioCargo === 'vendedor' || usuarioCargo === 'supervisor') {
      return res.status(403).json({ error: 'Vendedores e supervisores não podem criar lançamentos financeiros' });
    }
    
    let {
      venda_id,
      venda_item_id,
      fornecedor_id,
      pessoa_id,
      vendedor_id,
      supervisor_id,
      categoria_id,
      centro_custo,
      valor,
      data_vencimento,
      descricao,
      observacao,
      anexos,
      recorrente,
      conta_bancaria_id,
      metodo_pagamento
    } = req.body;
    
    // Converter método de pagamento para minúscula (requisito do banco)
    if (metodo_pagamento && typeof metodo_pagamento === 'string') {
      metodo_pagamento = metodo_pagamento.trim().toLowerCase();
    }
    
    if (!categoria_id) {
      console.log('❌ Erro: Categoria não fornecida');
      return res.status(400).json({ error: 'Categoria é obrigatória' });
    }
    
    if (!valor || valor <= 0) {
      console.log('❌ Erro: Valor inválido:', valor);
      return res.status(400).json({ error: 'Valor deve ser maior que zero' });
    }
    
    if (!data_vencimento) {
      console.log('❌ Erro: Data de vencimento não fornecida');
      return res.status(400).json({ error: 'Data de vencimento é obrigatória' });
    }
    
    if (venda_item_id && !fornecedor_id) {
      const itemResult = await db.pool.query(
        'SELECT fornecedor_id FROM venda_itens WHERE id = $1',
        [venda_item_id]
      );
      if (itemResult.rows.length > 0 && itemResult.rows[0].fornecedor_id) {
        fornecedor_id = itemResult.rows[0].fornecedor_id;
      }
    }
    
    if (recorrente && recorrente.tipo && recorrente.repeticoes) {
      const grupoRecorrencia = `REC-${Date.now()}`;
      const totalParcelas = recorrente.repeticoes;
      const lancamentos = [];
      
      const calcularProximaData = (dataAtual, tipo, intervalo) => {
        const data = new Date(dataAtual);
        if (tipo === 'diario') {
          data.setDate(data.getDate() + 1);
        } else if (tipo === 'semanal') {
          data.setDate(data.getDate() + 7);
        } else if (tipo === 'mensal') {
          data.setMonth(data.getMonth() + 1);
        } else if (tipo === 'personalizado' && intervalo) {
          data.setDate(data.getDate() + intervalo);
        }
        return data.toISOString().split('T')[0];
      };
      
      let dataAtual = data_vencimento;
      
      for (let i = 1; i <= totalParcelas; i++) {
        const descricaoRecorrente = `${descricao} (${i}/${totalParcelas})`;
        
        const result = await db.pool.query(`
          INSERT INTO contas_pagar (
            venda_id, venda_item_id, fornecedor_id, pessoa_id, vendedor_id, supervisor_id, 
            categoria_id, centro_custo, valor, saldo_em_aberto, data_vencimento, descricao, 
            observacao, anexos, status, grupo_recorrencia, numero_parcela_recorrencia, 
            total_parcelas_recorrencia, conta_bancaria_id, metodo_pagamento
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, $11, $12, $13, 'pendente', $14, $15, $16, $17, $18)
          RETURNING *
        `, [
          venda_id, venda_item_id, fornecedor_id, pessoa_id, vendedor_id, supervisor_id,
          categoria_id, centro_custo, valor, dataAtual, descricaoRecorrente, observacao, 
          JSON.stringify(anexos || []), grupoRecorrencia, i, totalParcelas, conta_bancaria_id, metodo_pagamento
        ]);
        
        lancamentos.push(result.rows[0]);
        
        if (i < totalParcelas) {
          dataAtual = calcularProximaData(dataAtual, recorrente.tipo, recorrente.intervalo_dias);
        }
      }
      
      return res.status(201).json({
        message: `${lancamentos.length} lançamentos recorrentes criados com sucesso`,
        lancamentos,
        grupo_recorrencia: grupoRecorrencia
      });
    }
    
    const result = await db.pool.query(`
      INSERT INTO contas_pagar (
        venda_id, venda_item_id, fornecedor_id, pessoa_id, vendedor_id, supervisor_id,
        categoria_id, centro_custo, valor, saldo_em_aberto, data_vencimento, descricao, 
        observacao, anexos, status, conta_bancaria_id, metodo_pagamento
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, $11, $12, $13, 'pendente', $14, $15)
      RETURNING *
    `, [venda_id, venda_item_id, fornecedor_id, pessoa_id, vendedor_id, supervisor_id, categoria_id, centro_custo, valor, data_vencimento, descricao, observacao, JSON.stringify(anexos || []), conta_bancaria_id, metodo_pagamento]);
    
    console.log('✅ Conta a pagar criada com sucesso:', result.rows[0].id);
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('❌ Erro ao criar conta a pagar:', error);
    console.error('📋 Stack trace:', error.stack);
    console.error('📦 Dados recebidos:', JSON.stringify(req.body, null, 2));
    res.status(500).json({ error: error.message });
  }
});

router.put('/contas-pagar/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    let {
      venda_id,
      venda_item_id,
      fornecedor_id,
      pessoa_id,
      vendedor_id,
      supervisor_id,
      categoria_id,
      centro_custo,
      valor,
      data_vencimento,
      descricao,
      observacao,
      anexos,
      conta_bancaria_id,
      metodo_pagamento
    } = req.body;
    
    // Converter método de pagamento para minúscula (requisito do banco)
    if (metodo_pagamento && typeof metodo_pagamento === 'string') {
      metodo_pagamento = metodo_pagamento.trim().toLowerCase();
    }
    
    const contaAtual = await db.pool.query(
      'SELECT * FROM contas_pagar WHERE id = $1',
      [id]
    );
    
    if (contaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Conta a pagar não encontrada' });
    }
    
    const conta = contaAtual.rows[0];
    const usuarioCargo = req.usuarioCargo?.toLowerCase() || '';
    
    if (usuarioCargo === 'vendedor' || usuarioCargo === 'supervisor') {
      return res.status(403).json({ error: 'Vendedores e supervisores não podem editar lançamentos financeiros' });
    }
    
    if (conta.conciliado) {
      return res.status(400).json({ error: 'Não é possível editar um lançamento conciliado' });
    }
    
    const statusEditaveis = ['pendente', 'parcial'];
    if (!statusEditaveis.includes(conta.status) && usuarioCargo !== 'diretor') {
      return res.status(403).json({ error: 'Apenas lançamentos pendentes ou parciais podem ser editados. Lançamentos liquidados ou cancelados só podem ser editados por diretores.' });
    }
    
    const valorPago = parseFloat(conta.valor) - parseFloat(conta.saldo_em_aberto || conta.valor);
    
    if (valorPago > parseFloat(valor)) {
      return res.status(400).json({ 
        error: `Não é possível reduzir o valor para ${valor} pois já foram pagos R$ ${valorPago.toFixed(2)}` 
      });
    }
    
    const novoSaldoAberto = parseFloat(valor) - valorPago;
    let novoStatus = conta.status;
    
    if (Math.abs(novoSaldoAberto) < 0.01) {
      novoStatus = 'liquidado';
    } else if (valorPago > 0) {
      novoStatus = 'parcial';
    } else {
      novoStatus = 'pendente';
    }
    
    const result = await db.pool.query(`
      UPDATE contas_pagar SET
        venda_id = $1, venda_item_id = $2, fornecedor_id = $3, pessoa_id = $4, vendedor_id = $5,
        supervisor_id = $6, categoria_id = $7, centro_custo = $8, valor = $9, saldo_em_aberto = $10, 
        data_vencimento = $11, descricao = $12, observacao = $13, anexos = $14, status = $15, 
        conta_bancaria_id = $16, metodo_pagamento = $17, updated_at = CURRENT_TIMESTAMP
      WHERE id = $18
      RETURNING *
    `, [venda_id, venda_item_id, fornecedor_id, pessoa_id, vendedor_id, supervisor_id, categoria_id, centro_custo, valor, novoSaldoAberto, data_vencimento, descricao, observacao, JSON.stringify(anexos || []), novoStatus, conta_bancaria_id, metodo_pagamento, id]);
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/contas-pagar/:id/pagamento', async (req, res) => {
  let client;
  try {
    client = await db.pool.connect();
    await client.query('BEGIN');
    
    const { id } = req.params;
    const {
      data_pagamento,
      valor_pago,
      metodo_pagamento,
      conta_bancaria_id,
      pagamento_metadata,
      comprovante_url,
      observacao,
      categoria_id,
      taxa_cartao_percentual,
      taxa_cartao_valor,
      taxa_cartao_categoria_id
    } = req.body;
    
    if (!data_pagamento) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Data de pagamento é obrigatória' });
    }
    
    if (!valor_pago || valor_pago <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Valor pago deve ser maior que zero' });
    }
    
    if (!metodo_pagamento) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Forma de pagamento é obrigatória' });
    }
    
    if ((metodo_pagamento === 'cartao_credito' || metodo_pagamento === 'cartao_debito')) {
      if (!taxa_cartao_percentual || !taxa_cartao_categoria_id) {
        await client.query('ROLLBACK');
        return res.status(400).json({ 
          error: 'Para pagamentos via cartão, é obrigatório informar o percentual e a categoria da taxa' 
        });
      }
    }
    
    // Normalizar método de pagamento para o banco (constraint só aceita valores simples)
    let metodo_pagamento_normalizado = metodo_pagamento;
    if (metodo_pagamento === 'cartao_credito' || metodo_pagamento === 'cartao_debito') {
      metodo_pagamento_normalizado = 'cartao';
    }
    
    const contaAtual = await client.query(
      'SELECT * FROM contas_pagar WHERE id = $1',
      [id]
    );
    
    if (contaAtual.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Conta a pagar não encontrada' });
    }
    
    const conta = contaAtual.rows[0];
    
    if (conta.status === 'liquidado') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Esta conta já foi liquidada' });
    }
    
    if (conta.status === 'cancelado') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Não é possível pagar uma conta cancelada' });
    }
    
    const valorJaPago = parseFloat(conta.valor) - parseFloat(conta.saldo_em_aberto || conta.valor);
    const novoSaldoAberto = parseFloat(conta.saldo_em_aberto || conta.valor) - parseFloat(valor_pago);
    
    if (novoSaldoAberto < -0.01) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Valor pago excede o saldo em aberto' });
    }
    
    let novoStatus;
    if (Math.abs(novoSaldoAberto) < 0.01) {
      novoStatus = 'liquidado';
    } else if (valorJaPago + parseFloat(valor_pago) > 0) {
      novoStatus = 'parcial';
    } else {
      novoStatus = conta.status;
    }
    
    const updateFields = [
      'saldo_em_aberto = $1',
      'status = $2',
      'data_pagamento = $3',
      'metodo_pagamento = $4',
      'conta_bancaria_id = $5',
      'pagamento_metadata = $6',
      'comprovante_url = $7',
      'observacao = COALESCE($8, observacao)',
      'updated_at = CURRENT_TIMESTAMP'
    ];
    
    const params = [
      Math.max(0, novoSaldoAberto),
      novoStatus,
      data_pagamento,
      metodo_pagamento_normalizado,
      conta_bancaria_id,
      JSON.stringify(pagamento_metadata || {}),
      comprovante_url,
      observacao
    ];
    
    if (categoria_id) {
      updateFields.push(`categoria_id = $${params.length + 1}`);
      params.push(categoria_id);
    }
    
    params.push(id);
    
    const updateResult = await client.query(`
      UPDATE contas_pagar SET
        ${updateFields.join(', ')}
      WHERE id = $${params.length}
      RETURNING *
    `, params);
    
    if (taxa_cartao_valor && taxa_cartao_valor > 0 && taxa_cartao_categoria_id) {
      console.log('💳 Criando lançamento automático de taxa de cartão...');
      
      await client.query(`
        INSERT INTO contas_pagar (
          venda_id,
          categoria_id,
          valor,
          saldo_em_aberto,
          data_vencimento,
          descricao,
          observacao,
          status,
          metodo_pagamento,
          data_pagamento,
          conta_bancaria_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      `, [
        conta.venda_id,
        taxa_cartao_categoria_id,
        taxa_cartao_valor,
        0,
        data_pagamento,
        `Taxa de Cartão (${taxa_cartao_percentual}%) - ${conta.descricao}`,
        `Taxa de cartão aplicada automaticamente no pagamento. Ref: Conta a Pagar #${id}`,
        'liquidado',
        metodo_pagamento_normalizado,
        data_pagamento,
        conta_bancaria_id
      ]);
      
      console.log('✅ Taxa de cartão lançada com sucesso!');
    }
    
    await client.query('COMMIT');
    res.json(updateResult.rows[0]);
  } catch (error) {
    console.error('❌ ERRO LIQUIDAÇÃO PAGAMENTO:', error);
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Erro no rollback:', rollbackError);
      }
    }
    res.status(500).json({ error: error.message });
  } finally {
    if (client) {
      client.release();
    }
  }
});

router.patch('/contas-pagar/:id/reverter', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    
    const contaAtual = await client.query(
      'SELECT * FROM contas_pagar WHERE id = $1',
      [id]
    );
    
    if (contaAtual.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Conta a pagar não encontrada' });
    }
    
    const conta = contaAtual.rows[0];
    
    if (conta.status !== 'liquidado') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Só é possível reverter contas liquidadas' });
    }
    
    const updateResult = await client.query(`
      UPDATE contas_pagar SET
        saldo_em_aberto = valor,
        status = 'pendente',
        data_pagamento = NULL,
        metodo_pagamento = NULL,
        conta_bancaria_id = NULL,
        pagamento_metadata = NULL,
        comprovante_url = NULL,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *
    `, [id]);
    
    await client.query('COMMIT');
    res.json(updateResult.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.delete('/contas-pagar/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { motivo_cancelamento } = req.body;
    
    const usuarioCargo = req.usuarioCargo?.toLowerCase() || '';
    
    if (!motivo_cancelamento) {
      return res.status(400).json({ error: 'Motivo do cancelamento é obrigatório' });
    }
    
    const contaAtual = await db.pool.query(
      'SELECT * FROM contas_pagar WHERE id = $1',
      [id]
    );
    
    if (contaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Conta a pagar não encontrada' });
    }
    
    const conta = contaAtual.rows[0];
    
    if (usuarioCargo === 'vendedor' || usuarioCargo === 'supervisor') {
      return res.status(403).json({ error: 'Vendedores e supervisores não podem excluir lançamentos financeiros' });
    }
    
    if (conta.conciliado) {
      return res.status(400).json({ error: 'Não é possível excluir um lançamento conciliado' });
    }
    
    if (conta.status === 'liquidado' && usuarioCargo !== 'diretor') {
      return res.status(403).json({ error: 'Apenas diretores podem excluir lançamentos liquidados' });
    }
    
    const result = await db.pool.query(`
      UPDATE contas_pagar SET
        status = 'cancelado',
        motivo_cancelamento = $1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING *
    `, [motivo_cancelamento, id]);
    
    res.json({ message: 'Conta a pagar cancelada com sucesso', conta: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/projecao', async (req, res) => {
  try {
    const { dataInicio, dataFim, contasIds, incluirEmAberto, incluirLiquidados } = req.query;
    
    if (!dataInicio || !dataFim) {
      return res.status(400).json({ error: 'dataInicio e dataFim são obrigatórios' });
    }

    let saldoInicial;
    
    if (contasIds && contasIds !== 'all') {
      const idsArray = contasIds.split(',').map(id => parseInt(id));
      saldoInicial = await db.pool.query(`
        SELECT COALESCE(SUM(cb.saldo_inicial), 0) as saldo
        FROM contas_bancarias cb
        WHERE cb.id = ANY($1)
      `, [idsArray]);
    } else {
      saldoInicial = await db.pool.query(`
        SELECT COALESCE(SUM(cb.saldo_inicial), 0) as saldo
        FROM contas_bancarias cb
      `);
    }
    
    let statusFiltroReceber = '';
    let statusFiltroPagar = '';
    let contasFiltroReceber = '';
    let contasFiltroPagar = '';
    let queryParamsReceber = [dataInicio, dataFim];
    let queryParamsPagar = [dataInicio, dataFim];
    
    if (contasIds && contasIds !== 'all') {
      const idsArray = contasIds.split(',').map(id => parseInt(id));
      contasFiltroReceber = `AND cr.conta_bancaria_id = ANY($3)`;
      contasFiltroPagar = `AND cp.conta_bancaria_id = ANY($3)`;
      queryParamsReceber.push(idsArray);
      queryParamsPagar.push(idsArray);
    } else {
      contasFiltroReceber = '';
      contasFiltroPagar = '';
    }
    
    if (incluirEmAberto === 'true' && incluirLiquidados !== 'true') {
      statusFiltroReceber = `AND cr.status IN ('pendente', 'parcial')`;
      statusFiltroPagar = `AND cp.status IN ('pendente', 'parcial')`;
    } else if (incluirLiquidados === 'true' && incluirEmAberto !== 'true') {
      statusFiltroReceber = `AND cr.status IN ('recebido', 'liquidado')`;
      statusFiltroPagar = `AND cp.status IN ('pago', 'liquidado')`;
    } else if (incluirEmAberto === 'true' && incluirLiquidados === 'true') {
      statusFiltroReceber = `AND cr.status != 'cancelado'`;
      statusFiltroPagar = `AND cp.status != 'cancelado'`;
    } else {
      statusFiltroReceber = `AND 1=0`;
      statusFiltroPagar = `AND 1=0`;
    }

    const lancamentosReceber = await db.pool.query(`
      SELECT 
        cr.id,
        cr.data_vencimento as data,
        cr.valor,
        cr.descricao,
        cr.status,
        'receber' as tipo,
        p.nome as pessoa_nome,
        f.nome as fornecedor_nome
      FROM contas_receber cr
      LEFT JOIN pessoas p ON cr.pessoa_id = p.id
      LEFT JOIN pessoas f ON cr.fornecedor_id = f.id
      WHERE cr.data_vencimento BETWEEN $1 AND $2
        ${contasFiltroReceber}
        ${statusFiltroReceber}
      ORDER BY cr.data_vencimento ASC
    `, queryParamsReceber);

    const lancamentosPagar = await db.pool.query(`
      SELECT 
        cp.id,
        cp.data_vencimento as data,
        cp.valor,
        cp.descricao,
        cp.status,
        'pagar' as tipo,
        f.nome as fornecedor_nome,
        u.nome as vendedor_nome
      FROM contas_pagar cp
      LEFT JOIN fornecedores f ON cp.fornecedor_id = f.id
      LEFT JOIN usuarios u ON cp.vendedor_id = u.id
      WHERE cp.data_vencimento BETWEEN $1 AND $2
        AND (cp.tipo_origem IS NULL OR cp.tipo_origem != 'repasse_cliente_fornecedor')
        ${contasFiltroPagar}
        ${statusFiltroPagar}
      ORDER BY cp.data_vencimento ASC
    `, queryParamsPagar);

    res.json({
      saldoInicial: parseFloat(saldoInicial.rows[0].saldo),
      lancamentosReceber: lancamentosReceber.rows,
      lancamentosPagar: lancamentosPagar.rows
    });
  } catch (error) {
    console.error('Erro ao buscar projeção:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/transferencias', async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const {
      conta_origem_id,
      conta_destino_id,
      valor,
      data_liquidacao,
      descricao
    } = req.body;
    
    if (!conta_origem_id || !conta_destino_id) {
      return res.status(400).json({ error: 'Contas de origem e destino são obrigatórias' });
    }
    
    if (conta_origem_id === conta_destino_id) {
      return res.status(400).json({ error: 'Conta de origem e destino não podem ser iguais' });
    }
    
    if (!valor || valor <= 0) {
      return res.status(400).json({ error: 'Valor deve ser maior que zero' });
    }
    
    if (!data_liquidacao) {
      return res.status(400).json({ error: 'Data da transferência é obrigatória' });
    }
    
    await client.query('BEGIN');
    
    const contaOrigem = await client.query(
      'SELECT nome FROM contas_bancarias WHERE id = $1',
      [conta_origem_id]
    );
    
    const contaDestino = await client.query(
      'SELECT nome FROM contas_bancarias WHERE id = $1',
      [conta_destino_id]
    );
    
    if (contaOrigem.rows.length === 0 || contaDestino.rows.length === 0) {
      throw new Error('Conta bancária não encontrada');
    }
    
    const categoriaTransferencia = await client.query(
      `SELECT id FROM categorias_plano_contas 
       WHERE codigo = '3.02.01' OR descricao ILIKE '%transferência%' 
       LIMIT 1`
    );
    
    const categoria_id = categoriaTransferencia.rows.length > 0 
      ? categoriaTransferencia.rows[0].id 
      : null;
    
    const descricaoSaida = descricao || `Transferência para ${contaDestino.rows[0].nome}`;
    const descricaoEntrada = descricao || `Transferência de ${contaOrigem.rows[0].nome}`;
    
    const lancamentoPagar = await client.query(`
      INSERT INTO contas_pagar (
        fornecedor_id,
        categoria_id,
        valor,
        data_vencimento,
        data_pagamento,
        descricao,
        status,
        conta_bancaria_id,
        tipo_origem
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id
    `, [
      null,
      categoria_id,
      valor,
      data_liquidacao,
      data_liquidacao,
      descricaoSaida,
      'liquidado',
      conta_origem_id,
      'transferencia_bancaria'
    ]);
    
    const lancamentoReceber = await client.query(`
      INSERT INTO contas_receber (
        pessoa_id,
        fornecedor_id,
        categoria_id,
        valor,
        data_vencimento,
        data_recebimento,
        descricao,
        status,
        conta_bancaria_id,
        tipo_origem
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING id
    `, [
      null,
      null,
      categoria_id,
      valor,
      data_liquidacao,
      data_liquidacao,
      descricaoEntrada,
      'liquidado',
      conta_destino_id,
      'transferencia_bancaria'
    ]);
    
    await client.query(
      `UPDATE contas_pagar SET transferencia_ref_id = $1 WHERE id = $2`,
      [lancamentoReceber.rows[0].id, lancamentoPagar.rows[0].id]
    );
    
    await client.query(
      `UPDATE contas_receber SET transferencia_ref_id = $1 WHERE id = $2`,
      [lancamentoPagar.rows[0].id, lancamentoReceber.rows[0].id]
    );
    
    await client.query('COMMIT');
    
    res.json({
      success: true,
      lancamento_saida_id: lancamentoPagar.rows[0].id,
      lancamento_entrada_id: lancamentoReceber.rows[0].id,
      message: 'Transferência realizada com sucesso'
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao criar transferência:', error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.get('/analise-despesas', async (req, res) => {
  try {
    const { data_inicio, data_fim, categoria_id } = req.query;
    
    if (!data_inicio || !data_fim) {
      return res.status(400).json({ error: 'Data de início e fim são obrigatórias' });
    }
    
    let query = `
      SELECT 
        COALESCE(cat.id, 0) as categoria_id,
        COALESCE(cat.codigo, 'SEM_CAT') as categoria_codigo,
        COALESCE(cat.descricao, 'Sem Categoria') as categoria_descricao,
        SUM(cp.valor) as total_valor,
        COUNT(cp.id) as total_lancamentos,
        TO_CHAR(cp.data_vencimento, 'YYYY-MM') as mes_ano
      FROM contas_pagar cp
      LEFT JOIN categorias_plano_contas cat ON cp.categoria_id = cat.id
      WHERE cp.data_vencimento >= $1 
        AND cp.data_vencimento <= $2
        AND cp.status IN ('pendente', 'parcial', 'liquidado')
    `;
    
    const params = [data_inicio, data_fim];
    let paramIndex = 3;
    
    if (categoria_id && categoria_id !== '0') {
      query += ` AND cp.categoria_id = $${paramIndex}`;
      params.push(categoria_id);
      paramIndex++;
    }
    
    query += `
      GROUP BY cat.id, cat.codigo, cat.descricao, mes_ano
      ORDER BY mes_ano DESC, total_valor DESC
    `;
    
    const result = await db.pool.query(query, params);
    
    const totalGeralQuery = `
      SELECT 
        SUM(cp.valor) as total_geral,
        COUNT(cp.id) as total_lancamentos_geral
      FROM contas_pagar cp
      WHERE cp.data_vencimento >= $1 
        AND cp.data_vencimento <= $2
        AND cp.status IN ('pendente', 'parcial', 'liquidado')
    `;
    
    const totalResult = await db.pool.query(totalGeralQuery, [data_inicio, data_fim]);
    
    res.json({
      detalhes: result.rows,
      resumo: {
        total_geral: parseFloat(totalResult.rows[0].total_geral || 0),
        total_lancamentos_geral: parseInt(totalResult.rows[0].total_lancamentos_geral || 0)
      }
    });
  } catch (error) {
    console.error('Erro ao buscar análise de despesas:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/saldo-calculado', async (req, res) => {
  try {
    const { conta_id, data } = req.query;
    
    if (!conta_id || !data) {
      return res.status(400).json({ error: 'Parâmetros incompletos' });
    }
    
    const contaResult = await db.pool.query(
      'SELECT saldo_inicial FROM contas_bancarias WHERE id = $1',
      [conta_id]
    );
    
    if (contaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Conta bancária não encontrada' });
    }
    
    const saldoInicial = parseFloat(contaResult.rows[0].saldo_inicial || 0);
    
    const movimentacoesResult = await db.pool.query(`
      SELECT 
        COALESCE(SUM(CASE WHEN tipo = 'entrada' THEN valor ELSE -valor END), 0) as total_movimentacoes
      FROM movimentacoes_bancarias
      WHERE conta_bancaria_id = $1
        AND data_movimentacao <= $2
    `, [conta_id, data]);
    
    const totalMovimentacoes = parseFloat(movimentacoesResult.rows[0].total_movimentacoes || 0);
    const saldoCalculado = saldoInicial + totalMovimentacoes;
    
    res.json({
      saldo_inicial: saldoInicial,
      total_movimentacoes: totalMovimentacoes,
      saldo_calculado: saldoCalculado,
      data: data
    });
    
  } catch (error) {
    console.error('Erro ao calcular saldo:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/ajuste-saldo', async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const { conta_bancaria_id, data_ajuste, saldo_real, descricao } = req.body;
    
    if (!conta_bancaria_id || !data_ajuste || saldo_real === undefined) {
      return res.status(400).json({ error: 'Dados incompletos' });
    }
    
    await client.query('BEGIN');
    
    const contaResult = await client.query(
      'SELECT * FROM contas_bancarias WHERE id = $1',
      [conta_bancaria_id]
    );
    
    if (contaResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Conta bancária não encontrada' });
    }
    
    const conta = contaResult.rows[0];
    const saldoInicial = parseFloat(conta.saldo_inicial || 0);
    
    const movimentacoesResult = await client.query(`
      SELECT 
        COALESCE(SUM(CASE WHEN tipo = 'entrada' THEN valor ELSE -valor END), 0) as total_movimentacoes
      FROM movimentacoes_bancarias
      WHERE conta_bancaria_id = $1
        AND data_movimentacao <= $2
    `, [conta_bancaria_id, data_ajuste]);
    
    const totalMovimentacoes = parseFloat(movimentacoesResult.rows[0].total_movimentacoes || 0);
    const saldoCalculado = saldoInicial + totalMovimentacoes;
    const diferenca = parseFloat(saldo_real) - saldoCalculado;
    
    if (Math.abs(diferenca) < 0.01) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Não há diferença para ajustar' });
    }
    
    const categoriaAjusteResult = await client.query(
      `SELECT id FROM categorias_plano_contas 
       WHERE codigo LIKE '9.99%' OR descricao ILIKE '%ajuste%' 
       LIMIT 1`
    );
    
    let categoriaId = null;
    if (categoriaAjusteResult.rows.length > 0) {
      categoriaId = categoriaAjusteResult.rows[0].id;
    } else {
      const categoriaPadraoResult = await client.query(
        `SELECT id FROM categorias_plano_contas WHERE tipo = $1 LIMIT 1`,
        [diferenca > 0 ? 'receita' : 'despesa']
      );
      if (categoriaPadraoResult.rows.length > 0) {
        categoriaId = categoriaPadraoResult.rows[0].id;
      }
    }
    
    const descricaoCompleta = descricao || 
      `Ajuste de saldo - Conciliação bancária ${new Date(data_ajuste).toLocaleDateString('pt-BR')}`;
    
    if (diferenca > 0) {
      await client.query(`
        INSERT INTO contas_receber (
          descricao,
          valor,
          data_vencimento,
          data_recebimento,
          status,
          conta_bancaria_id,
          categoria_id,
          tipo_origem,
          metodo_pagamento,
          saldo_em_aberto
        ) VALUES ($1, $2, $3, $3, 'liquidado', $4, $5, 'cliente_agencia', 'transferencia', 0)
      `, [descricaoCompleta, Math.abs(diferenca), data_ajuste, conta_bancaria_id, categoriaId]);
      
      await client.query(`
        INSERT INTO movimentacoes_bancarias (
          conta_bancaria_id,
          tipo,
          valor,
          descricao,
          data_movimentacao,
          categoria
        ) VALUES ($1, 'entrada', $2, $3, $4, 'Ajuste de Saldo')
      `, [conta_bancaria_id, Math.abs(diferenca), descricaoCompleta, data_ajuste]);
      
    } else {
      await client.query(`
        INSERT INTO contas_pagar (
          descricao,
          valor,
          data_vencimento,
          data_pagamento,
          status,
          conta_bancaria_id,
          categoria_id,
          tipo_origem,
          saldo_em_aberto
        ) VALUES ($1, $2, $3, $3, 'liquidado', $4, $5, 'agencia_fornecedor', 0)
      `, [descricaoCompleta, Math.abs(diferenca), data_ajuste, conta_bancaria_id, categoriaId]);
      
      await client.query(`
        INSERT INTO movimentacoes_bancarias (
          conta_bancaria_id,
          tipo,
          valor,
          descricao,
          data_movimentacao,
          categoria
        ) VALUES ($1, 'saida', $2, $3, $4, 'Ajuste de Saldo')
      `, [conta_bancaria_id, Math.abs(diferenca), descricaoCompleta, data_ajuste]);
    }
    
    await client.query('COMMIT');
    
    res.json({
      success: true,
      message: `Ajuste de saldo realizado com sucesso! ${diferenca > 0 ? 'Receita' : 'Despesa'} de R$ ${Math.abs(diferenca).toFixed(2)} criada.`,
      diferenca: diferenca,
      tipo: diferenca > 0 ? 'receita' : 'despesa'
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao criar ajuste de saldo:', error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

module.exports = router;
