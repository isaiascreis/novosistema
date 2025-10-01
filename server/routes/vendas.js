const express = require('express');
const router = express.Router();
const db = require('../db');
const { body, validationResult } = require('express-validator');

router.get('/', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT v.*, p.nome as pagante_nome, vend.nome as vendedor_nome, cv.nome as canal_nome,
        (SELECT COUNT(*) FROM venda_itens WHERE venda_id = v.id) as total_itens,
        (SELECT COUNT(DISTINCT pessoa_id) FROM venda_pessoas WHERE venda_id = v.id AND papel IN ('passageiro', 'pagante_passageiro')) as total_passageiros
      FROM vendas v
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN vendedores vend ON v.vendedor_id = vend.id
      LEFT JOIN canais_venda cv ON v.canal_venda_id = cv.id
      ORDER BY v.id DESC
    `);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const venda = await db.query(`
      SELECT v.*, p.nome as pagante_nome, p.email as pagante_email,
        vend.nome as vendedor_nome, cv.nome as canal_nome, m.codigo as moeda_codigo, m.simbolo as moeda_simbolo
      FROM vendas v
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN vendedores vend ON v.vendedor_id = vend.id
      LEFT JOIN canais_venda cv ON v.canal_venda_id = cv.id
      LEFT JOIN moedas m ON v.moeda_base_id = m.id
      WHERE v.id = $1
    `, [req.params.id]);

    if (venda.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const itens = await db.query(`
      SELECT vi.*, f.nome as fornecedor_nome, m.codigo as moeda_codigo, m.simbolo as moeda_simbolo
      FROM venda_itens vi
      LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
      LEFT JOIN moedas m ON vi.moeda_id = m.id
      WHERE vi.venda_id = $1
    `, [req.params.id]);

    const itensComCampos = itens.rows.map(item => {
      const camposEspecificos = item.campos_especificos || {};
      return {
        ...item,
        ...camposEspecificos,
        passageiros: item.passageiros_vinculados || []
      };
    });

    const passageiros = await db.query(`
      SELECT p.*, vp.papel
      FROM pessoas p
      INNER JOIN venda_pessoas vp ON p.id = vp.pessoa_id
      WHERE vp.venda_id = $1 AND vp.papel IN ('passageiro', 'pagante_passageiro')
    `, [req.params.id]);

    const pagamentos = await db.query(`
      SELECT vp.*, fp.nome as forma_pagamento_nome, p.nome as pessoa_nome
      FROM venda_pagamentos vp
      LEFT JOIN formas_pagamento fp ON vp.forma_pagamento_id = fp.id
      LEFT JOIN pessoas p ON vp.pessoa_id = p.id
      WHERE vp.venda_id = $1
    `, [req.params.id]);

    const historico = await db.query(`
      SELECT * FROM venda_status_historico
      WHERE venda_id = $1
      ORDER BY created_at DESC
    `, [req.params.id]);

    res.json({
      ...venda.rows[0],
      itens: itensComCampos,
      passageiros: passageiros.rows,
      pagamentos: pagamentos.rows,
      historico: historico.rows
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

const calcularTotaisVenda = async (itens, descontoPercentual = 0, descontoValor = 0, feeAgencia = 0, acrescimoValor = 0, moedaBaseId = 1) => {
  let subtotal = 0;
  let totalCusto = 0;
  
  const moedaBase = await db.query('SELECT taxa_conversao FROM moedas WHERE id = $1', [moedaBaseId]);
  const taxaBase = moedaBase.rows.length > 0 ? parseFloat(moedaBase.rows[0].taxa_conversao) : 1;
  
  for (const item of itens) {
    const quantidade = item.quantidade || 1;
    const custoUnitario = parseFloat(item.custo_unitario) || 0;
    const precoVendaUnitario = parseFloat(item.preco_venda_unitario) || 0;
    const moedaItemId = item.moeda_id || moedaBaseId;
    
    let custoConvertido = custoUnitario;
    let precoConvertido = precoVendaUnitario;
    
    if (moedaItemId != moedaBaseId) {
      const moedaItem = await db.query('SELECT taxa_conversao FROM moedas WHERE id = $1', [moedaItemId]);
      if (moedaItem.rows.length > 0) {
        const taxaItem = parseFloat(moedaItem.rows[0].taxa_conversao);
        custoConvertido = (custoUnitario / taxaItem) * taxaBase;
        precoConvertido = (precoVendaUnitario / taxaItem) * taxaBase;
      }
    }
    
    totalCusto += custoConvertido * quantidade;
    subtotal += precoConvertido * quantidade;
  }

  let descontoTotal = parseFloat(descontoValor) || 0;
  if (descontoPercentual > 0) {
    descontoTotal = subtotal * (parseFloat(descontoPercentual) / 100);
  }

  const feeAgenciaValor = parseFloat(feeAgencia) || 0;
  const acrescimo = parseFloat(acrescimoValor) || 0;
  const totalVenda = subtotal - descontoTotal + feeAgenciaValor + acrescimo;

  const markupValor = subtotal - totalCusto;
  const markupPercentual = totalCusto > 0 ? (markupValor / totalCusto * 100) : 0;

  return {
    subtotal: parseFloat(subtotal.toFixed(2)),
    totalCusto: parseFloat(totalCusto.toFixed(2)),
    markup_valor: parseFloat(markupValor.toFixed(2)),
    markup_percentual: parseFloat(markupPercentual.toFixed(2)),
    desconto_valor: parseFloat(descontoTotal.toFixed(2)),
    fee_agencia: parseFloat(feeAgenciaValor.toFixed(2)),
    acrescimo_valor: parseFloat(acrescimo.toFixed(2)),
    total_venda: parseFloat(totalVenda.toFixed(2))
  };
};

router.post('/', [
  body('pagante_id').isInt().withMessage('Pagante é obrigatório'),
  body('tipo').notEmpty().withMessage('Tipo de viagem é obrigatório'),
  body('itens').isArray({ min: 1 }).withMessage('Pelo menos um item é necessário'),
  body('passageiros').isArray({ min: 1 }).withMessage('Pelo menos um passageiro é necessário')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { 
      pagante_id, vendedor_id, canal_venda_id, tipo, data_viagem, moeda_base_id,
      itens, passageiros, observacoes, validade_proposta,
      desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor
    } = req.body;
    
    const numeroVenda = `VND-${Date.now()}`;
    const totais = await calcularTotaisVenda(itens, desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor, moeda_base_id || 1);

    const vendaResult = await client.query(
      `INSERT INTO vendas (
        numero_venda, data_venda, pagante_id, vendedor_id, canal_venda_id, tipo, data_viagem, moeda_base_id,
        subtotal, total_custo, markup_valor, markup_percentual,
        desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor, total_venda, 
        validade_proposta, observacoes, status
      ) VALUES ($1, CURRENT_TIMESTAMP, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19) RETURNING *`,
      [
        numeroVenda, pagante_id, vendedor_id, canal_venda_id, tipo, data_viagem, moeda_base_id || 1,
        totais.subtotal, totais.totalCusto, totais.markup_valor, totais.markup_percentual,
        desconto_percentual || 0, totais.desconto_valor, totais.fee_agencia, totais.acrescimo_valor, totais.total_venda,
        validade_proposta, observacoes, 'cotacao'
      ]
    );

    const vendaId = vendaResult.rows[0].id;

    await client.query(
      `INSERT INTO venda_status_historico (venda_id, status_novo, observacao, usuario)
       VALUES ($1, $2, $3, $4)`,
      [vendaId, 'cotacao', 'Venda criada', 'sistema']
    );

    if (itens && itens.length > 0) {
      for (const item of itens) {
        const quantidade = item.quantidade || 1;
        const custoUnitario = parseFloat(item.custo_unitario) || 0;
        const precoVendaUnitario = parseFloat(item.preco_venda_unitario) || 0;
        const totalCustoItem = custoUnitario * quantidade;
        const totalVendaItem = precoVendaUnitario * quantidade;
        const margemPercentual = custoUnitario > 0 ? ((precoVendaUnitario - custoUnitario) / custoUnitario * 100) : 0;

        const camposEspecificos = {};
        switch(item.tipo_servico) {
          case 'aereo':
            camposEspecificos.cia_aerea = item.cia_aerea;
            camposEspecificos.localizador_pnr = item.localizador_pnr;
            camposEspecificos.voos = item.voos || item.trechos;
            camposEspecificos.franquia_bagagem = item.franquia_bagagem;
            camposEspecificos.classe_tarifa = item.classe_tarifa;
            camposEspecificos.regras_penalidades = item.regras_penalidades;
            break;
          case 'hospedagem':
            camposEspecificos.nome_hotel = item.nome_hotel;
            camposEspecificos.data_checkin = item.data_checkin;
            camposEspecificos.data_checkout = item.data_checkout;
            camposEspecificos.regime_hospedagem = item.regime_hospedagem;
            camposEspecificos.tipo_apto = item.tipo_apto;
            camposEspecificos.rooming_list = item.rooming_list;
            break;
          case 'terrestre':
            camposEspecificos.tipo_terrestre = item.tipo_terrestre;
            camposEspecificos.origem = item.origem;
            camposEspecificos.destino = item.destino;
            camposEspecificos.data_servico = item.data_servico;
            camposEspecificos.hora_servico = item.hora_servico;
            break;
          case 'ingresso':
            camposEspecificos.tipo_ingresso = item.tipo_ingresso;
            camposEspecificos.local_experiencia = item.local_experiencia;
            camposEspecificos.data_ingresso = item.data_ingresso;
            break;
          case 'taxa':
            camposEspecificos.tipo_taxa = item.tipo_taxa;
            break;
        }

        await client.query(
          `INSERT INTO venda_itens (
            venda_id, tipo_servico, descricao, fornecedor_id, moeda_id, quantidade, 
            custo_unitario, margem_percentual, preco_venda_unitario, 
            total_custo, total_venda, comissao_fornecedor,
            campos_especificos, passageiros_vinculados, observacoes,
            forma_liquidacao, origem_comissao, percentual_misto, valor_agencia_misto, valor_direto_misto
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
          [
            vendaId, item.tipo_servico, item.descricao, item.fornecedor_id, item.moeda_id || moeda_base_id || 1, quantidade,
            custoUnitario, margemPercentual.toFixed(2), precoVendaUnitario,
            totalCustoItem, totalVendaItem, item.comissao || 0,
            JSON.stringify(camposEspecificos), JSON.stringify(item.passageiros || []), item.observacoes || null,
            item.forma_liquidacao || 'via_agencia', item.origem_comissao || 'fornecedor', 
            item.percentual_misto, item.valor_agencia_misto, item.valor_direto_misto
          ]
        );
      }
    }

    await client.query(
      'INSERT INTO venda_pessoas (venda_id, pessoa_id, papel) VALUES ($1, $2, $3)',
      [vendaId, pagante_id, 'pagante']
    );

    if (passageiros && passageiros.length > 0) {
      for (const pass of passageiros) {
        const paganteEhPassageiro = pass.pessoa_id === pagante_id;
        const papel = paganteEhPassageiro ? 'pagante_passageiro' : 'passageiro';
        
        if (paganteEhPassageiro) {
          await client.query(
            'UPDATE venda_pessoas SET papel = $1 WHERE venda_id = $2 AND pessoa_id = $3',
            ['pagante_passageiro', vendaId, pagante_id]
          );
        } else {
          await client.query(
            'INSERT INTO venda_pessoas (venda_id, pessoa_id, papel) VALUES ($1, $2, $3)',
            [vendaId, pass.pessoa_id, papel]
          );
        }
      }
    }

    await client.query('COMMIT');

    const vendaCompleta = await client.query('SELECT * FROM vendas WHERE id = $1', [vendaId]);
    res.status(201).json(vendaCompleta.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.put('/:id/status', [
  body('status').isIn(['cotacao', 'proposta_enviada', 'pedido', 'confirmada', 'em_viagem', 'concluida', 'cancelada'])
    .withMessage('Status inválido')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { status, observacao, usuario } = req.body;
    
    const vendaAtual = await client.query('SELECT status, vendedor_id FROM vendas WHERE id = $1', [req.params.id]);
    
    if (vendaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const statusAnterior = vendaAtual.rows[0].status;
    const vendedorId = vendaAtual.rows[0].vendedor_id;

    const result = await client.query(
      'UPDATE vendas SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
      [status, req.params.id]
    );

    await client.query(
      `INSERT INTO venda_status_historico (venda_id, status_anterior, status_novo, observacao, usuario)
       VALUES ($1, $2, $3, $4, $5)`,
      [req.params.id, statusAnterior, status, observacao || null, usuario || 'sistema']
    );

    if (status === 'confirmada' && statusAnterior !== 'confirmada') {
      const contasExistentes = await client.query(
        'SELECT id FROM contas_receber WHERE venda_id = $1',
        [req.params.id]
      );

      if (contasExistentes.rows.length === 0) {
        const venda = await client.query('SELECT data_viagem FROM vendas WHERE id = $1', [req.params.id]);
        const dataVencimento = venda.rows[0].data_viagem;

        const itens = await client.query(`
          SELECT id, fornecedor_id, total_venda, total_custo, descricao, comissao_fornecedor,
                 forma_liquidacao, origem_comissao, percentual_misto, valor_agencia_misto, valor_direto_misto
          FROM venda_itens
          WHERE venda_id = $1 AND fornecedor_id IS NOT NULL
        `, [req.params.id]);

        for (const item of itens.rows) {
          const formaLiquidacao = item.forma_liquidacao || 'via_agencia';
          const origemComissao = item.origem_comissao || 'fornecedor';
          const totalVenda = parseFloat(item.total_venda) || 0;
          const totalCusto = parseFloat(item.total_custo) || 0;
          const comissaoFornecedor = parseFloat(item.comissao_fornecedor) || 0;

          if (formaLiquidacao === 'via_agencia') {
            if (totalVenda > 0) {
              await client.query(
                `INSERT INTO contas_receber (venda_id, venda_item_id, tipo, tipo_origem, valor, data_vencimento, status, descricao)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [req.params.id, item.id, 'recebimento', 'cliente_agencia', totalVenda, dataVencimento, 'pendente', `Cliente → Agência: ${item.descricao}`]
              );
            }

            if (totalCusto > 0) {
              await client.query(
                `INSERT INTO contas_pagar (venda_id, fornecedor_id, venda_item_id, tipo_origem, valor, data_vencimento, status, descricao)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [req.params.id, item.fornecedor_id, item.id, 'agencia_fornecedor', totalCusto, dataVencimento, 'pendente', `Agência → Fornecedor: ${item.descricao}`]
              );
            }

          } else if (formaLiquidacao === 'direto') {
            if (comissaoFornecedor > 0) {
              if (origemComissao === 'cliente') {
                await client.query(
                  `INSERT INTO contas_receber (venda_id, venda_item_id, tipo, tipo_origem, valor, data_vencimento, status, descricao)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                  [req.params.id, item.id, 'comissao', 'cliente_agencia', comissaoFornecedor, dataVencimento, 'pendente', `Comissão Cliente → Agência: ${item.descricao}`]
                );
              } else {
                await client.query(
                  `INSERT INTO contas_receber (venda_id, venda_item_id, tipo, tipo_origem, valor, data_vencimento, status, descricao)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                  [req.params.id, item.id, 'comissao', 'fornecedor_agencia', comissaoFornecedor, dataVencimento, 'pendente', `Comissão Fornecedor → Agência: ${item.descricao}`]
                );
              }
            }

            if (totalVenda > 0) {
              await client.query(
                `INSERT INTO contas_receber (venda_id, venda_item_id, tipo, tipo_origem, valor, data_vencimento, status, descricao)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [req.params.id, item.id, 'informativo', 'cliente_fornecedor', totalVenda, dataVencimento, 'informativo', `Pagamento Direto Cliente → Fornecedor: ${item.descricao}`]
              );
            }

          } else if (formaLiquidacao === 'misto') {
            const valorAgencia = parseFloat(item.valor_agencia_misto) || 0;
            const valorDireto = parseFloat(item.valor_direto_misto) || 0;
            const percentual = parseFloat(item.percentual_misto) || 0;

            if (valorAgencia > 0) {
              await client.query(
                `INSERT INTO contas_receber (venda_id, venda_item_id, tipo, tipo_origem, valor, data_vencimento, status, descricao)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [req.params.id, item.id, 'recebimento', 'cliente_agencia', valorAgencia, dataVencimento, 'pendente', `Cliente → Agência (${percentual}%): ${item.descricao}`]
              );

              const custoProRata = totalCusto * (percentual / 100);
              if (custoProRata > 0) {
                await client.query(
                  `INSERT INTO contas_pagar (venda_id, fornecedor_id, venda_item_id, tipo_origem, valor, data_vencimento, status, descricao)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                  [req.params.id, item.fornecedor_id, item.id, 'agencia_fornecedor', custoProRata, dataVencimento, 'pendente', `Agência → Fornecedor (${percentual}%): ${item.descricao}`]
                );
              }
            }

            if (valorDireto > 0) {
              await client.query(
                `INSERT INTO contas_receber (venda_id, venda_item_id, tipo, tipo_origem, valor, data_vencimento, status, descricao)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [req.params.id, item.id, 'informativo', 'cliente_fornecedor', valorDireto, dataVencimento, 'informativo', `Pagamento Direto Cliente → Fornecedor (${100 - percentual}%): ${item.descricao}`]
              );
            }

            if (origemComissao === 'cliente' && comissaoFornecedor > 0) {
              await client.query(
                `INSERT INTO contas_receber (venda_id, venda_item_id, tipo, tipo_origem, valor, data_vencimento, status, descricao)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [req.params.id, item.id, 'comissao', 'cliente_agencia', comissaoFornecedor, dataVencimento, 'pendente', `Comissão Cliente → Agência: ${item.descricao}`]
              );
            } else if (origemComissao === 'fornecedor' && comissaoFornecedor > 0) {
              await client.query(
                `INSERT INTO contas_receber (venda_id, venda_item_id, tipo, tipo_origem, valor, data_vencimento, status, descricao)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [req.params.id, item.id, 'comissao', 'fornecedor_agencia', comissaoFornecedor, dataVencimento, 'pendente', `Comissão Fornecedor → Agência: ${item.descricao}`]
              );
            }
          }
        }

        if (vendedorId) {
          const vendedor = await client.query('SELECT comissao_percentual FROM vendedores WHERE id = $1', [vendedorId]);
          const vendaTotal = await client.query('SELECT total_venda FROM vendas WHERE id = $1', [req.params.id]);
          
          if (vendedor.rows.length > 0 && vendedor.rows[0].comissao_percentual > 0) {
            const valorComissao = vendaTotal.rows[0].total_venda * (vendedor.rows[0].comissao_percentual / 100);
            await client.query(
              `INSERT INTO contas_pagar (venda_id, vendedor_id, tipo_origem, valor, data_vencimento, status, descricao)
               VALUES ($1, $2, $3, $4, $5, $6, $7)`,
              [req.params.id, vendedorId, 'agencia_vendedor', valorComissao, dataVencimento, 'pendente', 'Comissão do vendedor']
            );
          }
        }
      }
    }

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.put('/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor, observacoes, validade_proposta } = req.body;

    const vendaAtual = await client.query('SELECT moeda_base_id FROM vendas WHERE id = $1', [req.params.id]);
    const moedaBaseId = vendaAtual.rows.length > 0 ? vendaAtual.rows[0].moeda_base_id : 1;

    const itens = await client.query('SELECT * FROM venda_itens WHERE venda_id = $1', [req.params.id]);
    
    const totais = await calcularTotaisVenda(itens.rows, desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor, moedaBaseId);

    const result = await client.query(
      `UPDATE vendas SET 
        subtotal = $1, total_custo = $2, markup_valor = $3, markup_percentual = $4,
        desconto_percentual = $5, desconto_valor = $6, fee_agencia = $7, acrescimo_valor = $8,
        total_venda = $9, observacoes = $10, validade_proposta = $11, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $12 RETURNING *`,
      [
        totais.subtotal, totais.totalCusto, totais.markup_valor, totais.markup_percentual,
        desconto_percentual || 0, totais.desconto_valor, totais.fee_agencia, totais.acrescimo_valor,
        totais.total_venda, observacoes, validade_proposta, req.params.id
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.get('/:id/contas-receber', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT * FROM contas_receber
      WHERE venda_id = $1
      ORDER BY data_vencimento ASC, created_at ASC
    `, [req.params.id]);
    
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/contas-pagar', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT * FROM contas_pagar
      WHERE venda_id = $1
      ORDER BY data_vencimento ASC, created_at ASC
    `, [req.params.id]);
    
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/contas-receber/:id/pagamento', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { id } = req.params;
    const {
      data_recebimento,
      metodo_pagamento,
      pagamento_metadata,
      comprovante_url,
      observacao,
      usuario_baixa
    } = req.body;

    const contaAtual = await client.query('SELECT * FROM contas_receber WHERE id = $1', [id]);
    if (contaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Conta a receber não encontrada' });
    }

    if (contaAtual.rows[0].status === 'recebido') {
      return res.status(400).json({ error: 'Esta conta já foi recebida' });
    }

    if (!metodo_pagamento) {
      return res.status(400).json({ error: 'Método de pagamento é obrigatório' });
    }

    const result = await client.query(
      `UPDATE contas_receber 
       SET data_recebimento = $1, 
           metodo_pagamento = $2, 
           pagamento_metadata = $3,
           comprovante_url = $4,
           comprovante_anexado = $5,
           observacao = COALESCE($6, observacao),
           usuario_baixa = $7,
           status = 'recebido'
       WHERE id = $8 
       RETURNING *`,
      [
        data_recebimento || new Date().toISOString().split('T')[0],
        metodo_pagamento,
        pagamento_metadata ? JSON.stringify(pagamento_metadata) : null,
        comprovante_url,
        comprovante_url ? true : false,
        observacao,
        usuario_baixa || 'sistema',
        id
      ]
    );

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.patch('/contas-pagar/:id/pagamento', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { id } = req.params;
    const {
      data_pagamento,
      metodo_pagamento,
      pagamento_metadata,
      comprovante_url,
      observacao,
      usuario_baixa
    } = req.body;

    const contaAtual = await client.query('SELECT * FROM contas_pagar WHERE id = $1', [id]);
    if (contaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Conta a pagar não encontrada' });
    }

    if (contaAtual.rows[0].status === 'pago') {
      return res.status(400).json({ error: 'Esta conta já foi paga' });
    }

    if (!metodo_pagamento) {
      return res.status(400).json({ error: 'Método de pagamento é obrigatório' });
    }

    const result = await client.query(
      `UPDATE contas_pagar 
       SET data_pagamento = $1, 
           metodo_pagamento = $2, 
           pagamento_metadata = $3,
           comprovante_url = $4,
           comprovante_anexado = $5,
           observacao = COALESCE($6, observacao),
           usuario_baixa = $7,
           status = 'pago'
       WHERE id = $8 
       RETURNING *`,
      [
        data_pagamento || new Date().toISOString().split('T')[0],
        metodo_pagamento,
        pagamento_metadata ? JSON.stringify(pagamento_metadata) : null,
        comprovante_url,
        comprovante_url ? true : false,
        observacao,
        usuario_baixa || 'sistema',
        id
      ]
    );

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

module.exports = router;
