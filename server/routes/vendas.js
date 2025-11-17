const express = require('express');
const router = express.Router();
const db = require('../db');
const { body, validationResult } = require('express-validator');
const { requireAuth } = require('../middleware/auth');
const { aplicarFiltroHierarquico, aplicarFiltroHierarquicoAND, podeEditarVenda } = require('../middleware/permissions');
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;

function formatarCamposEspecificos(item) {
  if (!item.campos_especificos) return '';
  
  const campos = item.campos_especificos;
  let detalhes = '';
  
  switch(item.tipo_servico) {
    case 'aluguel-carro':
      if (campos.locadora) detalhes += `\n   Locadora: ${campos.locadora}`;
      if (campos.categoria_veiculo) detalhes += `\n   Categoria: ${campos.categoria_veiculo}`;
      if (campos.modelo_veiculo) detalhes += `\n   Modelo: ${campos.modelo_veiculo}`;
      if (campos.localizador_carro) detalhes += `\n   Localizador: ${campos.localizador_carro}`;
      if (campos.local_retirada || campos.data_retirada) {
        detalhes += `\n   Retirada: `;
        if (campos.local_retirada) detalhes += campos.local_retirada;
        if (campos.data_retirada) {
          const dataRetirada = new Date(campos.data_retirada);
          detalhes += (campos.local_retirada ? ' - ' : '') + dataRetirada.toLocaleString('pt-BR');
        }
      }
      if (campos.local_devolucao || campos.data_devolucao) {
        detalhes += `\n   Devolução: `;
        if (campos.local_devolucao) detalhes += campos.local_devolucao;
        if (campos.data_devolucao) {
          const dataDevolucao = new Date(campos.data_devolucao);
          detalhes += (campos.local_devolucao ? ' - ' : '') + dataDevolucao.toLocaleString('pt-BR');
        }
      }
      if (campos.diarias_carro) detalhes += `\n   Diárias: ${campos.diarias_carro}`;
      if (campos.protecao_carro) detalhes += `\n   Proteção: ${campos.protecao_carro}`;
      if (campos.politica_combustivel) detalhes += `\n   Combustível: ${campos.politica_combustivel}`;
      if (campos.km_carro) detalhes += `\n   Quilometragem: ${campos.km_carro}`;
      if (campos.adicionais_carro) detalhes += `\n   Adicionais: ${campos.adicionais_carro}`;
      if (campos.obs_carro) detalhes += `\n   Observações: ${campos.obs_carro}`;
      break;
      
    case 'aereo':
      if (campos.cia_aerea) detalhes += `\n   Cia Aérea: ${campos.cia_aerea}`;
      if (campos.localizador_pnr) detalhes += `\n   Localizador: ${campos.localizador_pnr}`;
      if (campos.voos && campos.voos.length > 0) {
        detalhes += `\n   Voos:`;
        campos.voos.forEach((voo, idx) => {
          detalhes += `\n     ${idx + 1}. ${voo.origem || ''} → ${voo.destino || ''} - Voo ${voo.numero_voo || 'N/A'}`;
          if (voo.data_partida) {
            const dataPartida = new Date(voo.data_partida);
            detalhes += ` (${dataPartida.toLocaleString('pt-BR')})`;
          }
        });
      }
      if (campos.franquia_mao || campos.franquia_porao) {
        detalhes += `\n   Franquia de Bagagem:`;
        if (campos.franquia_mao) detalhes += `\n     • Bagagem de Mão: ${campos.franquia_mao}`;
        if (campos.franquia_porao) detalhes += `\n     • Bagagem de Porão: ${campos.franquia_porao}`;
      }
      if (campos.assentos_ssr) detalhes += `\n   Assentos/SSR: ${campos.assentos_ssr}`;
      if (campos.tarifa_base) detalhes += `\n   Tarifa Base: R$ ${campos.tarifa_base}`;
      if (campos.taxas_aereo) detalhes += `\n   Taxas: R$ ${campos.taxas_aereo}`;
      if (campos.servicos_emd) detalhes += `\n   Serviços EMD: ${campos.servicos_emd}`;
      if (campos.politicas_aereo) detalhes += `\n   Políticas: ${campos.politicas_aereo}`;
      if (campos.obs_passageiro) detalhes += `\n   Observações: ${campos.obs_passageiro}`;
      if (campos.classe_tarifa) detalhes += `\n   Classe: ${campos.classe_tarifa}`;
      break;
      
    case 'hotel':
      if (campos.nome_hotel) detalhes += `\n   Hotel: ${campos.nome_hotel}`;
      if (campos.cidade_uf) detalhes += `\n   Cidade/UF: ${campos.cidade_uf}`;
      if (campos.localizador_hotel) detalhes += `\n   Localizador: ${campos.localizador_hotel}`;
      if (campos.categoria) detalhes += `\n   Categoria: ${campos.categoria}`;
      if (campos.data_checkin) {
        const checkin = new Date(campos.data_checkin);
        detalhes += `\n   Check-in: ${checkin.toLocaleDateString('pt-BR')}`;
      }
      if (campos.data_checkout) {
        const checkout = new Date(campos.data_checkout);
        detalhes += `\n   Check-out: ${checkout.toLocaleDateString('pt-BR')}`;
      }
      if (campos.noites) detalhes += `\n   Noites: ${campos.noites}`;
      if (campos.regime_hospedagem) detalhes += `\n   Regime: ${campos.regime_hospedagem}`;
      if (campos.tipo_apto) detalhes += `\n   Tipo Apartamento: ${campos.tipo_apto}`;
      if (campos.qtd_apartamentos) detalhes += `\n   Qtd Apartamentos: ${campos.qtd_apartamentos}`;
      if (campos.rooming_list) detalhes += `\n   Rooming: ${campos.rooming_list}`;
      if (campos.cama_extra) detalhes += `\n   Cama Extra: ${campos.cama_extra}`;
      if (campos.berco) detalhes += `\n   Berço: ${campos.berco}`;
      if (campos.politica_hotel) detalhes += `\n   Política: ${campos.politica_hotel}`;
      if (campos.taxas_hotel) detalhes += `\n   Taxas: ${campos.taxas_hotel}`;
      if (campos.inclusoes_hotel) detalhes += `\n   Inclusões: ${campos.inclusoes_hotel}`;
      if (campos.obs_passageiro) detalhes += `\n   Observações: ${campos.obs_passageiro}`;
      break;
      
    case 'transfer':
      if (campos.tipo_terrestre) detalhes += `\n   Tipo: ${campos.tipo_terrestre}`;
      if (campos.origem) detalhes += `\n   Origem: ${campos.origem}`;
      if (campos.destino) detalhes += `\n   Destino: ${campos.destino}`;
      if (campos.data_servico || campos.hora_servico) {
        detalhes += `\n   Data/Hora: `;
        if (campos.data_servico) {
          const dataServico = new Date(campos.data_servico);
          detalhes += dataServico.toLocaleDateString('pt-BR');
        }
        if (campos.hora_servico) {
          detalhes += (campos.data_servico ? ' ' : '') + campos.hora_servico;
        }
      }
      break;
      
    case 'ingresso':
      if (campos.tipo_ingresso) detalhes += `\n   Tipo: ${campos.tipo_ingresso}`;
      if (campos.local_experiencia) detalhes += `\n   Local: ${campos.local_experiencia}`;
      if (campos.data_ingresso) {
        const dataIngresso = new Date(campos.data_ingresso);
        detalhes += `\n   Data: ${dataIngresso.toLocaleDateString('pt-BR')}`;
      }
      break;
      
    case 'seguro':
      if (campos.tipo_seguro) detalhes += `\n   Tipo: ${campos.tipo_seguro}`;
      if (campos.cobertura) detalhes += `\n   Cobertura: ${campos.cobertura}`;
      break;
      
    case 'pacote':
      if (campos.descricao_pacote) detalhes += `\n   Descrição: ${campos.descricao_pacote}`;
      break;
      
    case 'taxa':
      if (campos.tipo_taxa) detalhes += `\n   Tipo: ${campos.tipo_taxa}`;
      break;
  }
  
  return detalhes;
}

async function sincronizarPassageirosVenda(client, vendaId) {
  try {
    const vendaResult = await client.query('SELECT pagante_id FROM vendas WHERE id = $1', [vendaId]);
    
    if (vendaResult.rows.length === 0) {
      throw new Error('Venda não encontrada');
    }
    
    const paganteId = vendaResult.rows[0].pagante_id;
    
    await client.query(
      'DELETE FROM venda_pessoas WHERE venda_id = $1 AND papel IN ($2, $3)',
      [vendaId, 'passageiro', 'pagante_passageiro']
    );
    
    const itensResult = await client.query(
      'SELECT passageiros_vinculados FROM venda_itens WHERE venda_id = $1',
      [vendaId]
    );
    
    const passageirosUnicos = new Set();
    
    for (const item of itensResult.rows) {
      if (item.passageiros_vinculados && Array.isArray(item.passageiros_vinculados)) {
        item.passageiros_vinculados.forEach(passageiroId => {
          if (passageiroId) {
            passageirosUnicos.add(Number(passageiroId));
          }
        });
      }
    }
    
    for (const passageiroId of passageirosUnicos) {
      const papel = passageiroId === paganteId ? 'pagante_passageiro' : 'passageiro';
      
      if (passageiroId === paganteId) {
        await client.query(
          'UPDATE venda_pessoas SET papel = $1 WHERE venda_id = $2 AND pessoa_id = $3',
          ['pagante_passageiro', vendaId, paganteId]
        );
      } else {
        await client.query(
          'INSERT INTO venda_pessoas (venda_id, pessoa_id, papel) VALUES ($1, $2, $3) ON CONFLICT (venda_id, pessoa_id, papel) DO NOTHING',
          [vendaId, passageiroId, papel]
        );
      }
    }
    
    console.log(`✅ Sincronização de passageiros concluída para venda ${vendaId}. Total de passageiros únicos: ${passageirosUnicos.size}`);
    
  } catch (error) {
    console.error(`❌ Erro ao sincronizar passageiros da venda ${vendaId}:`, error);
    throw error;
  }
}

const contratoStorage = multer.diskStorage({
  destination: async (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../../uploads/contratos');
    await fs.mkdir(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    const tipoContrato = req.body.tipo_contrato || 'desconhecido';
    cb(null, `contrato-${tipoContrato}-${req.params.id || 'temp'}-${uniqueSuffix}${ext}`);
  }
});

const uploadContrato = multer({
  storage: contratoStorage,
  limits: {
    fileSize: 10 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = /pdf/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = file.mimetype === 'application/pdf';
    
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error('Apenas arquivos PDF são permitidos para contratos'));
    }
  }
});

router.get('/', requireAuth, async (req, res) => {
  try {
    const { cargo, id } = req.usuario;
    
    const cargoNorm = cargo ? cargo.toLowerCase() : '';
    const scope = req.query.scope;
    let filtro, params;
    
    if (cargoNorm === 'vendedor' || (cargoNorm === 'supervisor' && scope === 'own')) {
      filtro = 'WHERE v.vendedor_id = $1';
      params = [id];
    } else {
      const hierarchicalFilter = aplicarFiltroHierarquico(cargo, id, 'v');
      filtro = hierarchicalFilter.filtro;
      params = hierarchicalFilter.params;
    }
    
    const incluirCanceladas = req.query.incluir_canceladas === 'true';
    const filtroCancelada = incluirCanceladas ? '' : "AND v.status != 'cancelada'";
    
    const filtrosAdicionais = [];
    const valoresFiltro = [...params];
    
    if (req.query.numero) {
      valoresFiltro.push(`%${req.query.numero}%`);
      filtrosAdicionais.push(`v.numero_venda ILIKE $${valoresFiltro.length}`);
    }
    
    if (req.query.cliente) {
      valoresFiltro.push(`%${req.query.cliente}%`);
      filtrosAdicionais.push(`p.nome ILIKE $${valoresFiltro.length}`);
    }
    
    if (req.query.vendedor_id) {
      valoresFiltro.push(req.query.vendedor_id);
      filtrosAdicionais.push(`v.vendedor_id = $${valoresFiltro.length}`);
    }
    
    if (req.query.data_embarque) {
      valoresFiltro.push(req.query.data_embarque);
      filtrosAdicionais.push(`v.data_inicio_viagem = $${valoresFiltro.length}`);
    }
    
    if (req.query.data_retorno) {
      valoresFiltro.push(req.query.data_retorno);
      filtrosAdicionais.push(`v.data_fim_viagem = $${valoresFiltro.length}`);
    }
    
    if (req.query.fornecedor_id) {
      valoresFiltro.push(req.query.fornecedor_id);
      filtrosAdicionais.push(`EXISTS (
        SELECT 1 FROM venda_itens vi 
        WHERE vi.venda_id = v.id AND vi.fornecedor_id = $${valoresFiltro.length}
      )`);
    }
    
    if (req.query.data_venda_inicio && req.query.data_venda_fim) {
      valoresFiltro.push(req.query.data_venda_inicio);
      valoresFiltro.push(req.query.data_venda_fim);
      filtrosAdicionais.push(`v.data_venda::date BETWEEN $${valoresFiltro.length - 1}::date AND $${valoresFiltro.length}::date`);
    } else if (req.query.data_venda_inicio) {
      valoresFiltro.push(req.query.data_venda_inicio);
      filtrosAdicionais.push(`v.data_venda::date >= $${valoresFiltro.length}::date`);
    } else if (req.query.data_venda_fim) {
      valoresFiltro.push(req.query.data_venda_fim);
      filtrosAdicionais.push(`v.data_venda::date <= $${valoresFiltro.length}::date`);
    }
    
    if (req.query.auditada !== undefined && req.query.auditada !== '') {
      const isAuditada = req.query.auditada === 'true' || req.query.auditada === '1';
      valoresFiltro.push(isAuditada);
      filtrosAdicionais.push(`v.auditada = $${valoresFiltro.length}`);
    }
    
    const filtroAdicional = filtrosAdicionais.length > 0 
      ? 'AND ' + filtrosAdicionais.join(' AND ') 
      : '';
    
    const whereClause = filtro || 'WHERE 1=1';
    
    const incluirItens = req.query.incluir_itens === 'true';
    const itensColumn = incluirItens ? `,
        COALESCE(
          (SELECT json_agg(
            json_build_object(
              'id', vi.id,
              'fornecedor_id', vi.fornecedor_id,
              'fornecedor_nome', f.nome,
              'total_venda', vi.total_venda,
              'preco_venda_unitario', vi.preco_venda_unitario,
              'quantidade', vi.quantidade,
              'tipo_servico', vi.tipo_servico,
              'descricao', vi.descricao
            ) ORDER BY vi.ordem
          )
          FROM venda_itens vi
          LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
          WHERE vi.venda_id = v.id
          ), '[]'::json
        ) as itens` : '';
    
    const result = await db.query(`
      SELECT v.*, 
        p.nome as cliente_nome, 
        vend.nome as vendedor_nome, 
        cv.nome as canal_nome,
        v.auditada,
        v.created_at,
        (SELECT COUNT(*) FROM venda_itens WHERE venda_id = v.id) as total_itens,
        (SELECT COUNT(DISTINCT pessoa_id) FROM venda_pessoas WHERE venda_id = v.id AND papel IN ('passageiro', 'pagante_passageiro')) as total_passageiros
        ${itensColumn}
      FROM vendas v
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN usuarios vend ON v.vendedor_id = vend.id
      LEFT JOIN canais_venda cv ON v.canal_venda_id = cv.id
      ${whereClause} ${filtroCancelada} ${filtroAdicional}
      ORDER BY v.id DESC
    `, valoresFiltro);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/relatorio-consolidado', requireAuth, async (req, res) => {
  try {
    const { cargo, id } = req.usuario;
    
    const cargoNorm = cargo ? cargo.toLowerCase() : '';
    
    if (cargoNorm !== 'diretor') {
      return res.status(403).json({ error: 'Acesso negado. Apenas diretores podem gerar relatórios consolidados.' });
    }
    const scope = req.query.scope;
    let filtro, params;
    
    if (cargoNorm === 'vendedor' || (cargoNorm === 'supervisor' && scope === 'own')) {
      filtro = 'WHERE v.vendedor_id = $1';
      params = [id];
    } else {
      const hierarchicalFilter = aplicarFiltroHierarquico(cargo, id, 'v');
      filtro = hierarchicalFilter.filtro;
      params = hierarchicalFilter.params;
    }
    
    const incluirCanceladas = req.query.incluir_canceladas === 'true';
    const filtroCancelada = incluirCanceladas ? '' : "AND v.status != 'cancelada'";
    
    const filtrosAdicionais = [];
    const valoresFiltro = [...params];
    
    if (req.query.vendedor_id) {
      valoresFiltro.push(req.query.vendedor_id);
      filtrosAdicionais.push(`v.vendedor_id = $${valoresFiltro.length}`);
    }
    
    if (req.query.fornecedor_id) {
      valoresFiltro.push(req.query.fornecedor_id);
      filtrosAdicionais.push(`EXISTS (
        SELECT 1 FROM venda_itens vi 
        WHERE vi.venda_id = v.id AND vi.fornecedor_id = $${valoresFiltro.length}
      )`);
    }
    
    if (req.query.data_venda_inicio && req.query.data_venda_fim) {
      valoresFiltro.push(req.query.data_venda_inicio);
      valoresFiltro.push(req.query.data_venda_fim);
      filtrosAdicionais.push(`v.data_venda::date BETWEEN $${valoresFiltro.length - 1}::date AND $${valoresFiltro.length}::date`);
    } else if (req.query.data_venda_inicio) {
      valoresFiltro.push(req.query.data_venda_inicio);
      filtrosAdicionais.push(`v.data_venda::date >= $${valoresFiltro.length}::date`);
    } else if (req.query.data_venda_fim) {
      valoresFiltro.push(req.query.data_venda_fim);
      filtrosAdicionais.push(`v.data_venda::date <= $${valoresFiltro.length}::date`);
    }
    
    if (req.query.data_viagem_inicio && req.query.data_viagem_fim) {
      valoresFiltro.push(req.query.data_viagem_inicio);
      valoresFiltro.push(req.query.data_viagem_fim);
      filtrosAdicionais.push(`v.data_inicio_viagem::date BETWEEN $${valoresFiltro.length - 1}::date AND $${valoresFiltro.length}::date`);
    } else if (req.query.data_viagem_inicio) {
      valoresFiltro.push(req.query.data_viagem_inicio);
      filtrosAdicionais.push(`v.data_inicio_viagem::date >= $${valoresFiltro.length}::date`);
    } else if (req.query.data_viagem_fim) {
      valoresFiltro.push(req.query.data_viagem_fim);
      filtrosAdicionais.push(`v.data_inicio_viagem::date <= $${valoresFiltro.length}::date`);
    }
    
    const filtroAdicional = filtrosAdicionais.length > 0 
      ? 'AND ' + filtrosAdicionais.join(' AND ') 
      : '';
    
    const whereClause = filtro || 'WHERE 1=1';
    
    const vendas = await db.query(`
      SELECT v.*, 
        p.nome as cliente_nome, 
        vend.nome as vendedor_nome,
        super.nome as supervisor_nome
      FROM vendas v
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN usuarios vend ON v.vendedor_id = vend.id
      LEFT JOIN usuarios super ON vend.supervisor_id = super.id
      ${whereClause} ${filtroCancelada} ${filtroAdicional}
      ORDER BY v.data_venda DESC, v.id DESC
    `, valoresFiltro);

    const vendasComDetalhes = [];
    let totalBruto = 0;
    let totalLiquido = 0;
    let totalComissoes = 0;
    let totalTaxasCartao = 0;
    let totalLucro = 0;

    for (const venda of vendas.rows) {
      const itens = await db.query(`
        SELECT * FROM venda_itens WHERE venda_id = $1 ORDER BY ordem ASC
      `, [venda.id]);

      const totais = await calcularTotaisVenda(
        itens.rows,
        venda.desconto_percentual || 0,
        venda.desconto_valor || 0,
        venda.fee_agencia || 0,
        venda.acrescimo_valor || 0,
        venda.moeda_id || 1
      );

      const comissoes = await db.query(`
        SELECT 
          COALESCE(SUM(valor_calculado), 0) as total_comissoes
        FROM venda_comissoes
        WHERE venda_id = $1
      `, [venda.id]);

      const taxasCartao = await db.query(`
        SELECT COALESCE(SUM(valor_taxa), 0) as total_taxas
        FROM taxas_cartao
        WHERE venda_id = $1
      `, [venda.id]);

      const vendaBruta = totais.total_venda;
      const vendaLiquida = totais.markup_valor;
      const comissoesVenda = parseFloat(comissoes.rows[0]?.total_comissoes || 0);
      const taxasVenda = parseFloat(taxasCartao.rows[0]?.total_taxas || 0);
      const lucroVenda = vendaLiquida - comissoesVenda - taxasVenda;

      totalBruto += vendaBruta;
      totalLiquido += vendaLiquida;
      totalComissoes += comissoesVenda;
      totalTaxasCartao += taxasVenda;
      totalLucro += lucroVenda;

      vendasComDetalhes.push({
        id: venda.id,
        numero_venda: venda.numero_venda,
        data_venda: venda.data_venda,
        data_inicio_viagem: venda.data_inicio_viagem,
        cliente_nome: venda.cliente_nome,
        vendedor_nome: venda.vendedor_nome,
        supervisor_nome: venda.supervisor_nome,
        venda_bruta: parseFloat(vendaBruta.toFixed(2)),
        venda_liquida: parseFloat(vendaLiquida.toFixed(2)),
        comissoes: parseFloat(comissoesVenda.toFixed(2)),
        taxas_cartao: parseFloat(taxasVenda.toFixed(2)),
        lucro_agencia: parseFloat(lucroVenda.toFixed(2))
      });
    }

    const filtrosAplicados = {};
    if (req.query.vendedor_id) filtrosAplicados.vendedor_id = req.query.vendedor_id;
    if (req.query.fornecedor_id) filtrosAplicados.fornecedor_id = req.query.fornecedor_id;
    if (req.query.data_venda_inicio) filtrosAplicados.data_venda_inicio = req.query.data_venda_inicio;
    if (req.query.data_venda_fim) filtrosAplicados.data_venda_fim = req.query.data_venda_fim;
    if (req.query.data_viagem_inicio) filtrosAplicados.data_viagem_inicio = req.query.data_viagem_inicio;
    if (req.query.data_viagem_fim) filtrosAplicados.data_viagem_fim = req.query.data_viagem_fim;

    res.json({
      vendas: vendasComDetalhes,
      totais: {
        venda_bruta_total: parseFloat(totalBruto.toFixed(2)),
        venda_liquida_total: parseFloat(totalLiquido.toFixed(2)),
        comissoes_total: parseFloat(totalComissoes.toFixed(2)),
        taxas_cartao_total: parseFloat(totalTaxasCartao.toFixed(2)),
        lucro_agencia_total: parseFloat(totalLucro.toFixed(2)),
        quantidade_vendas: vendasComDetalhes.length
      },
      filtros: filtrosAplicados
    });
  } catch (error) {
    console.error('Erro ao gerar relatório consolidado:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/passageiros', requireAuth, async (req, res) => {
  try {
    const { cargo, id: usuarioId } = req.usuario;
    const { filtro, params } = aplicarFiltroHierarquicoAND(cargo, usuarioId, 'v', 2);
    
    const queryParams = [req.params.id, ...params];
    
    const venda = await db.query(`
      SELECT v.id
      FROM vendas v
      WHERE v.id = $1 ${filtro}
    `, queryParams);

    if (venda.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const passageiros = await db.query(`
      SELECT DISTINCT p.id, p.nome, p.data_nascimento, p.cpf_cnpj, p.telefone, p.email
      FROM pessoas p
      WHERE EXISTS (
        SELECT 1 
        FROM venda_itens vi
        WHERE vi.venda_id = $1
        AND vi.passageiros_vinculados @> to_jsonb(p.id)
      )
      ORDER BY p.nome
    `, [req.params.id]);

    const passageirosComInfo = passageiros.rows.map(p => {
      const idade = p.data_nascimento ? Math.floor((new Date() - new Date(p.data_nascimento)) / (365.25 * 24 * 60 * 60 * 1000)) : null;
      return {
        ...p,
        idade
      };
    });

    res.json(passageirosComInfo);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', requireAuth, async (req, res) => {
  try {
    const { cargo, id: usuarioId } = req.usuario;
    const { filtro, params } = aplicarFiltroHierarquicoAND(cargo, usuarioId, 'v', 2);
    
    const queryParams = [req.params.id, ...params];
    
    const venda = await db.query(`
      SELECT v.*, 
        p.nome as pagante_nome, 
        p.cpf_cnpj as pagante_cpf_cnpj, 
        p.email as pagante_email, 
        p.telefone as pagante_telefone,
        p.endereco as pagante_endereco,
        p.data_nascimento as pagante_data_nascimento,
        vend.nome as vendedor_nome, cv.nome as canal_nome, m.codigo as moeda_codigo, m.simbolo as moeda_simbolo
      FROM vendas v
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN usuarios vend ON v.vendedor_id = vend.id
      LEFT JOIN canais_venda cv ON v.canal_venda_id = cv.id
      LEFT JOIN moedas m ON v.moeda_base_id = m.id
      WHERE v.id = $1 ${filtro}
    `, queryParams);

    if (venda.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const itens = await db.query(`
      SELECT vi.*, f.nome as fornecedor_nome, f.exige_contrato as fornecedor_exige_contrato, f.logo_url as fornecedor_logo_url, m.codigo as moeda_codigo, m.simbolo as moeda_simbolo
      FROM venda_itens vi
      LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
      LEFT JOIN moedas m ON vi.moeda_id = m.id
      WHERE vi.venda_id = $1
      ORDER BY vi.ordem ASC, vi.id ASC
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

    const passageirosComDocumento = passageiros.rows.map(p => {
      let documento_tipo = null;
      let documento_numero = null;
      
      if (p.passaporte_numero) {
        documento_tipo = 'Passaporte';
        documento_numero = p.passaporte_numero;
      } else if (p.rg) {
        documento_tipo = 'RG';
        documento_numero = p.rg;
      } else if (p.cpf_cnpj) {
        documento_tipo = p.cpf_cnpj.length > 14 ? 'CNPJ' : 'CPF';
        documento_numero = p.cpf_cnpj;
      }
      
      return {
        ...p,
        documento_tipo,
        documento_numero
      };
    });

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
      passageiros: passageirosComDocumento,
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

const gerarTarefasAutomaticasReserva = async (client, vendaId, itemVendaId, tipoServico, camposEspecificos, vendedorId) => {
  const tarefasCriadas = [];
  const hoje = new Date();
  
  try {
    switch(tipoServico) {
      case 'hotel':
        if (camposEspecificos.data_checkin) {
          const dataCheckin = new Date(camposEspecificos.data_checkin);
          
          if (dataCheckin > hoje) {
            const dataCheckinTask = new Date(dataCheckin);
            dataCheckinTask.setDate(dataCheckinTask.getDate() - 2);
            
            if (dataCheckinTask >= hoje) {
              await client.query(
                `INSERT INTO tarefas_reserva (venda_id, item_venda_id, tipo, titulo, descricao, data_vencimento, responsavel_id, criado_por_id, status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                [
                  vendaId, itemVendaId, 'checkin', 
                  'Check-in Hotel', 
                  `Realizar check-in no hotel ${camposEspecificos.nome_hotel || ''}. Data do check-in: ${dataCheckin.toLocaleDateString('pt-BR')}`,
                  dataCheckinTask.toISOString().split('T')[0],
                  vendedorId, vendedorId, 'pendente'
                ]
              );
              tarefasCriadas.push('Check-in hotel');
            }
            
            const dataCartinhaTask = new Date(dataCheckin);
            dataCartinhaTask.setDate(dataCartinhaTask.getDate() - 7);
            
            if (dataCartinhaTask >= hoje) {
              await client.query(
                `INSERT INTO tarefas_reserva (venda_id, item_venda_id, tipo, titulo, descricao, data_vencimento, responsavel_id, criado_por_id, status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                [
                  vendaId, itemVendaId, 'cartinha', 
                  'Enviar Cartinha de Boas-Vindas', 
                  `Enviar cartinha de boas-vindas para hotel ${camposEspecificos.nome_hotel || ''}`,
                  dataCartinhaTask.toISOString().split('T')[0],
                  vendedorId, vendedorId, 'pendente'
                ]
              );
              tarefasCriadas.push('Cartinha hotel');
            }
          }
        }
        break;
      
      case 'aereo':
        if (camposEspecificos.voos && camposEspecificos.voos.length > 0) {
          const primeiroVoo = camposEspecificos.voos[0];
          const dataVoo = new Date(primeiroVoo.data);
          
          if (dataVoo > hoje) {
            const dataCheckinTask = new Date(dataVoo);
            dataCheckinTask.setHours(dataCheckinTask.getHours() - 48);
            
            if (dataCheckinTask >= hoje) {
              await client.query(
                `INSERT INTO tarefas_reserva (venda_id, item_venda_id, tipo, titulo, descricao, data_vencimento, responsavel_id, criado_por_id, status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                [
                  vendaId, itemVendaId, 'checkin', 
                  'Check-in Online', 
                  `Realizar check-in online para voo ${primeiroVoo.origem || ''} → ${primeiroVoo.destino || ''}. Cia: ${camposEspecificos.cia_aerea || ''}`,
                  dataCheckinTask.toISOString().split('T')[0],
                  vendedorId, vendedorId, 'pendente'
                ]
              );
              tarefasCriadas.push('Check-in aéreo');
            }
            
            const dataVoucherTask = new Date(dataVoo);
            dataVoucherTask.setDate(dataVoucherTask.getDate() - 7);
            
            if (dataVoucherTask >= hoje) {
              await client.query(
                `INSERT INTO tarefas_reserva (venda_id, item_venda_id, tipo, titulo, descricao, data_vencimento, responsavel_id, criado_por_id, status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                [
                  vendaId, itemVendaId, 'voucher', 
                  'Enviar Voucher Aéreo', 
                  `Enviar voucher e bilhetes aéreos. Localizador: ${camposEspecificos.localizador_pnr || ''}`,
                  dataVoucherTask.toISOString().split('T')[0],
                  vendedorId, vendedorId, 'pendente'
                ]
              );
              tarefasCriadas.push('Voucher aéreo');
            }
          }
        }
        break;
      
      case 'transfer':
        if (camposEspecificos.data_servico) {
          const dataServico = new Date(camposEspecificos.data_servico);
          
          if (dataServico > hoje) {
            const dataConfirmacaoTask = new Date(dataServico);
            dataConfirmacaoTask.setDate(dataConfirmacaoTask.getDate() - 3);
            
            if (dataConfirmacaoTask >= hoje) {
              await client.query(
                `INSERT INTO tarefas_reserva (venda_id, item_venda_id, tipo, titulo, descricao, data_vencimento, responsavel_id, criado_por_id, status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                [
                  vendaId, itemVendaId, 'confirmacao', 
                  'Confirmar Transfer', 
                  `Confirmar transfer ${camposEspecificos.origem || ''} → ${camposEspecificos.destino || ''}`,
                  dataConfirmacaoTask.toISOString().split('T')[0],
                  vendedorId, vendedorId, 'pendente'
                ]
              );
              tarefasCriadas.push('Confirmação transfer');
            }
          }
        }
        break;
    }
    
  } catch (error) {
    console.error('Erro ao gerar tarefas automáticas:', error);
  }
  
  return tarefasCriadas;
};

router.post('/', [
  body('pagante_id').isInt().withMessage('Pagante é obrigatório'),
  body('tipo').notEmpty().withMessage('Tipo de viagem é obrigatório'),
  body('itens').isArray({ min: 1 }).withMessage('Pelo menos um item é necessário')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { 
      pagante_id, vendedor_id, canal_venda_id, tipo, data_venda, data_inicio_viagem, data_fim_viagem, moeda_base_id,
      itens, passageiros, observacoes, validade_proposta, tarifa_reembolsavel,
      desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor
    } = req.body;
    
    const itensArray = Array.isArray(itens) ? itens : [];
    
    if (itensArray.length === 0) {
      return res.status(400).json({ error: 'Adicione pelo menos um item à venda' });
    }
    
    const ultimaVendaResult = await client.query(
      `SELECT numero_venda FROM vendas ORDER BY id DESC LIMIT 1`
    );
    
    let proximoNumero = 800;
    if (ultimaVendaResult.rows.length > 0) {
      const ultimoNumero = ultimaVendaResult.rows[0].numero_venda;
      const numeroAtual = parseInt(ultimoNumero.replace('VND-', ''));
      proximoNumero = numeroAtual + 1;
    }
    
    const numeroVenda = `VND-${proximoNumero}`;
    const totais = await calcularTotaisVenda(itensArray, desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor, moeda_base_id || 1);

    const vendaResult = await client.query(
      `INSERT INTO vendas (
        numero_venda, data_venda, pagante_id, vendedor_id, canal_venda_id, tipo, data_inicio_viagem, data_fim_viagem, moeda_base_id,
        subtotal, total_custo, markup_valor, markup_percentual,
        desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor, total_venda, 
        validade_proposta, observacoes, tarifa_reembolsavel, status
      ) VALUES ($1, COALESCE($2, CURRENT_TIMESTAMP), $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22) RETURNING *`,
      [
        numeroVenda, data_venda, pagante_id, vendedor_id, canal_venda_id, tipo, data_inicio_viagem, data_fim_viagem, moeda_base_id || 1,
        totais.subtotal, totais.totalCusto, totais.markup_valor, totais.markup_percentual,
        desconto_percentual || 0, totais.desconto_valor, totais.fee_agencia, totais.acrescimo_valor, totais.total_venda,
        validade_proposta, observacoes, tarifa_reembolsavel || 'reembolsavel', 'cotacao'
      ]
    );

    const vendaId = vendaResult.rows[0].id;

    await client.query(
      `INSERT INTO venda_status_historico (venda_id, status_novo, observacao, usuario)
       VALUES ($1, $2, $3, $4)`,
      [vendaId, 'cotacao', 'Venda criada', 'sistema']
    );

    if (itensArray && itensArray.length > 0) {
      for (let i = 0; i < itensArray.length; i++) {
        const item = itensArray[i];
        const quantidade = item.quantidade || 1;
        const custoUnitario = parseFloat(item.custo_unitario) || 0;
        const precoVendaUnitario = parseFloat(item.preco_venda_unitario) || 0;
        const totalCustoItem = custoUnitario * quantidade;
        const totalVendaItem = precoVendaUnitario * quantidade;
        const margemPercentual = custoUnitario > 0 ? ((precoVendaUnitario - custoUnitario) / custoUnitario * 100) : 0;

        let tipoServico = item.tipo_servico;
        const tipoNormalizacao = {
          'hospedagem': 'hotel',
          'terrestre': 'transfer'
        };
        if (tipoNormalizacao[tipoServico]) {
          tipoServico = tipoNormalizacao[tipoServico];
        }

        const camposEspecificos = {};
        switch(tipoServico) {
          case 'aereo':
            camposEspecificos.cia_aerea = item.cia_aerea;
            camposEspecificos.localizador_pnr = item.localizador_pnr;
            camposEspecificos.voos = item.voos || item.trechos;
            camposEspecificos.franquia_mao = item.franquia_mao;
            camposEspecificos.franquia_porao = item.franquia_porao;
            camposEspecificos.assentos_ssr = item.assentos_ssr;
            camposEspecificos.tarifa_base = item.tarifa_base;
            camposEspecificos.classe_tarifa = item.classe_tarifa;
            camposEspecificos.regras_penalidades = item.regras_penalidades;
            break;
          case 'hotel':
            camposEspecificos.nome_hotel = item.nome_hotel;
            camposEspecificos.cidade_uf = item.cidade_uf;
            camposEspecificos.localizador_hotel = item.localizador_hotel;
            camposEspecificos.categoria = item.categoria;
            camposEspecificos.data_checkin = item.data_checkin;
            camposEspecificos.data_checkout = item.data_checkout;
            camposEspecificos.noites = item.noites;
            camposEspecificos.regime_hospedagem = item.regime_hospedagem;
            camposEspecificos.tipo_apto = item.tipo_apto;
            camposEspecificos.qtd_apartamentos = item.qtd_apartamentos;
            camposEspecificos.rooming_list = item.rooming_list;
            camposEspecificos.cama_extra = item.cama_extra;
            camposEspecificos.berco = item.berco;
            camposEspecificos.politica_hotel = item.politica_hotel;
            camposEspecificos.taxas_hotel = item.taxas_hotel;
            camposEspecificos.inclusoes_hotel = item.inclusoes_hotel;
            camposEspecificos.obs_passageiro = item.obs_passageiro;
            break;
          case 'transfer':
            camposEspecificos.tipo_terrestre = item.tipo_terrestre;
            camposEspecificos.origem = item.origem;
            camposEspecificos.destino = item.destino;
            camposEspecificos.data_servico = item.data_servico;
            camposEspecificos.hora_servico = item.hora_servico;
            break;
          case 'pacote':
            camposEspecificos.descricao_pacote = item.descricao_pacote;
            break;
          case 'ingresso':
            camposEspecificos.tipo_ingresso = item.tipo_ingresso;
            camposEspecificos.local_experiencia = item.local_experiencia;
            camposEspecificos.data_ingresso = item.data_ingresso;
            break;
          case 'seguro':
            camposEspecificos.tipo_seguro = item.tipo_seguro;
            camposEspecificos.cobertura = item.cobertura;
            break;
          case 'aluguel-carro':
            camposEspecificos.localizador_carro = item.localizador_carro;
            camposEspecificos.locadora = item.locadora;
            camposEspecificos.categoria_veiculo = item.categoria_veiculo;
            camposEspecificos.modelo_veiculo = item.modelo_veiculo;
            camposEspecificos.local_retirada = item.local_retirada;
            camposEspecificos.data_retirada = item.data_retirada;
            camposEspecificos.local_devolucao = item.local_devolucao;
            camposEspecificos.data_devolucao = item.data_devolucao;
            camposEspecificos.diarias_carro = item.diarias_carro;
            camposEspecificos.protecao_carro = item.protecao_carro;
            camposEspecificos.adicionais_carro = item.adicionais_carro;
            camposEspecificos.politica_combustivel = item.politica_combustivel;
            camposEspecificos.km_carro = item.km_carro;
            camposEspecificos.obs_carro = item.obs_carro;
            break;
          case 'taxa':
            camposEspecificos.tipo_taxa = item.tipo_taxa;
            break;
        }

        const itemResult = await client.query(
          `INSERT INTO venda_itens (
            venda_id, tipo_servico, descricao, fornecedor_id, moeda_id, quantidade, 
            custo_unitario, margem_percentual, preco_venda_unitario, 
            total_custo, total_venda, comissao_fornecedor,
            campos_especificos, passageiros_vinculados, observacoes,
            forma_liquidacao, origem_comissao, percentual_misto, valor_agencia_misto, valor_direto_misto,
            ordem
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21) RETURNING id`,
          [
            vendaId, item.tipo_servico, item.descricao, item.fornecedor_id, item.moeda_id || moeda_base_id || 1, quantidade,
            custoUnitario, margemPercentual.toFixed(2), precoVendaUnitario,
            totalCustoItem, totalVendaItem, item.comissao || 0,
            JSON.stringify(camposEspecificos), JSON.stringify(item.passageiros || []), item.observacoes || null,
            item.forma_liquidacao || 'via_agencia', item.origem_comissao || 'fornecedor', 
            item.percentual_misto, item.valor_agencia_misto, item.valor_direto_misto,
            i + 1
          ]
        );
        
        const itemVendaId = itemResult.rows[0].id;
        
        await gerarTarefasAutomaticasReserva(client, vendaId, itemVendaId, tipoServico, camposEspecificos, vendedor_id);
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

    if (data_fim_viagem) {
      const dataRetorno = new Date(data_fim_viagem);
      const hoje = new Date();
      
      if (dataRetorno > hoje) {
        const dataFollowUpTask = new Date(dataRetorno);
        dataFollowUpTask.setDate(dataFollowUpTask.getDate() + 3);
        
        await client.query(
          `INSERT INTO tarefas_reserva (venda_id, item_venda_id, tipo, titulo, descricao, data_vencimento, responsavel_id, criado_por_id, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            vendaId, null, 'followup', 
            'Follow-up Pós-Viagem', 
            'Entrar em contato com o cliente para coletar feedback sobre a viagem e oferecer novos serviços',
            dataFollowUpTask.toISOString().split('T')[0],
            vendedor_id, vendedor_id, 'pendente'
          ]
        );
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

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.post('/:id/cancelar', requireAuth, async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { excluir_lancamentos, motivo } = req.body;
    const vendaId = req.params.id;
    const usuarioNome = req.usuario?.nome || 'sistema';

    console.log('📋 Cancelando venda:', { vendaId, excluir_lancamentos, usuarioNome });

    const vendaAtual = await client.query('SELECT status, vendedor_id FROM vendas WHERE id = $1', [vendaId]);
    
    if (vendaAtual.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const statusAnterior = vendaAtual.rows[0].status;

    await client.query(
      'UPDATE vendas SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      ['cancelada', vendaId]
    );

    console.log('✅ Status atualizado para cancelada');

    await client.query(
      `INSERT INTO venda_status_historico (venda_id, status_anterior, status_novo, observacao, usuario)
       VALUES ($1, $2, $3, $4, $5)`,
      [vendaId, statusAnterior, 'cancelada', motivo || 'Venda cancelada', usuarioNome]
    );

    console.log('✅ Histórico de status criado');

    if (excluir_lancamentos) {
      console.log('🗑️ Excluindo lançamentos financeiros...');
      
      const deletedComissoes = await client.query(
        `DELETE FROM venda_comissoes 
         WHERE conta_pagar_id IN (SELECT id FROM contas_pagar WHERE venda_id = $1)`,
        [vendaId]
      );
      console.log(`✅ Excluídas ${deletedComissoes.rowCount} comissões vinculadas`);
      
      const deletedReceber = await client.query('DELETE FROM contas_receber WHERE venda_id = $1', [vendaId]);
      console.log(`✅ Excluídas ${deletedReceber.rowCount} contas a receber`);
      
      const deletedPagar = await client.query('DELETE FROM contas_pagar WHERE venda_id = $1', [vendaId]);
      console.log(`✅ Excluídas ${deletedPagar.rowCount} contas a pagar`);
    }

    await client.query('COMMIT');
    console.log('✅ Venda cancelada com sucesso!');
    res.json({ message: 'Venda cancelada com sucesso' });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Erro ao cancelar venda:', {
      message: error.message,
      stack: error.stack,
      detail: error.detail,
      code: error.code
    });
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.post('/:id/auditar', requireAuth, async (req, res) => {
  try {
    const vendaId = req.params.id;
    const usuarioId = req.usuario?.id;
    const usuarioNome = req.usuario?.nome;
    const usuarioPerfil = req.usuario?.cargo;

    if (usuarioPerfil !== 'diretor') {
      return res.status(403).json({ error: 'Apenas diretores podem auditar vendas' });
    }

    const vendaResult = await db.pool.query('SELECT * FROM vendas WHERE id = $1', [vendaId]);
    
    if (vendaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const venda = vendaResult.rows[0];

    if (venda.auditada) {
      return res.status(400).json({ error: 'Esta venda já foi auditada' });
    }

    const result = await db.pool.query(
      `UPDATE vendas 
       SET auditada = true, data_auditoria = CURRENT_TIMESTAMP, auditada_por_usuario_id = $1, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $2 
       RETURNING *`,
      [usuarioId, vendaId]
    );

    await db.pool.query(
      `INSERT INTO venda_status_historico (venda_id, status_anterior, status_novo, observacao, usuario)
       VALUES ($1, $2, $3, $4, $5)`,
      [vendaId, venda.status, venda.status, `Venda auditada por ${usuarioNome}`, usuarioNome]
    );

    res.json({ 
      message: 'Venda auditada com sucesso! ✅',
      venda: result.rows[0]
    });
  } catch (error) {
    console.error('Erro ao auditar venda:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/desauditar', requireAuth, async (req, res) => {
  try {
    const vendaId = req.params.id;
    const usuarioId = req.usuario?.id;
    const usuarioNome = req.usuario?.nome;
    const usuarioPerfil = req.usuario?.cargo;

    if (usuarioPerfil !== 'diretor') {
      return res.status(403).json({ error: 'Apenas diretores podem desauditar vendas' });
    }

    const vendaResult = await db.pool.query('SELECT * FROM vendas WHERE id = $1', [vendaId]);
    
    if (vendaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const venda = vendaResult.rows[0];

    if (!venda.auditada) {
      return res.status(400).json({ error: 'Esta venda não está auditada' });
    }

    const result = await db.pool.query(
      `UPDATE vendas 
       SET auditada = false, desauditada_em = CURRENT_TIMESTAMP, desauditada_por_usuario_id = $1, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $2 
       RETURNING *`,
      [usuarioId, vendaId]
    );

    await db.pool.query(
      `INSERT INTO venda_status_historico (venda_id, status_anterior, status_novo, observacao, usuario)
       VALUES ($1, $2, $3, $4, $5)`,
      [vendaId, venda.status, venda.status, `Venda desauditada por ${usuarioNome}`, usuarioNome]
    );

    res.json({ 
      message: 'Venda desauditada com sucesso! Edição liberada ✅',
      venda: result.rows[0]
    });
  } catch (error) {
    console.error('Erro ao desauditar venda:', error);
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', requireAuth, async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const { 
      pagante_id,
      vendedor_id,
      canal_venda_id,
      data_venda,
      data_inicio_viagem,
      data_fim_viagem,
      desconto_percentual, 
      desconto_valor, 
      fee_agencia, 
      acrescimo_valor, 
      observacoes, 
      validade_proposta,
      tarifa_reembolsavel
    } = req.body;

    const vendaAtual = await client.query('SELECT moeda_base_id, auditada, vendedor_id FROM vendas WHERE id = $1', [req.params.id]);
    
    if (vendaAtual.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    if (vendaAtual.rows[0].auditada) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Não é possível editar uma venda auditada' });
    }

    const usuarioCargo = req.session.usuarioCargo;
    const usuarioId = req.session.usuarioId;
    const vendedorIdDaVenda = vendaAtual.rows[0].vendedor_id;

    if (!podeEditarVenda(usuarioCargo, usuarioId, vendedorIdDaVenda)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Você não tem permissão para editar esta venda' });
    }
    
    const moedaBaseId = vendaAtual.rows[0].moeda_base_id;

    const itens = await client.query('SELECT * FROM venda_itens WHERE venda_id = $1 ORDER BY ordem ASC, id ASC', [req.params.id]);
    
    const totais = await calcularTotaisVenda(
      itens.rows, 
      desconto_percentual || 0, 
      desconto_valor || 0, 
      fee_agencia || 0, 
      acrescimo_valor || 0, 
      moedaBaseId
    );

    const result = await client.query(
      `UPDATE vendas SET 
        pagante_id = $1,
        vendedor_id = $2,
        canal_venda_id = $3,
        data_venda = COALESCE($4, data_venda),
        data_inicio_viagem = $5,
        data_fim_viagem = $6,
        subtotal = $7, total_custo = $8, markup_valor = $9, markup_percentual = $10,
        desconto_percentual = $11, desconto_valor = $12, fee_agencia = $13, acrescimo_valor = $14,
        total_venda = $15, observacoes = $16, validade_proposta = $17, tarifa_reembolsavel = $18, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $19 RETURNING *`,
      [
        pagante_id,
        vendedor_id,
        canal_venda_id,
        data_venda,
        data_inicio_viagem,
        data_fim_viagem,
        totais.subtotal, totais.totalCusto, totais.markup_valor, totais.markup_percentual,
        desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor,
        totais.total_venda, observacoes, validade_proposta, tarifa_reembolsavel, req.params.id
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    await sincronizarPassageirosVenda(client, req.params.id);

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.post('/:id/itens', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const vendaId = req.params.id;
    const item = req.body;

    const vendaExiste = await client.query('SELECT moeda_base_id, desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor, auditada FROM vendas WHERE id = $1', [vendaId]);
    
    if (vendaExiste.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const venda = vendaExiste.rows[0];
    
    if (venda.auditada) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Não é possível adicionar itens em uma venda auditada' });
    }

    const quantidade = item.quantidade || 1;
    const custoUnitario = parseFloat(item.custo_unitario) || 0;
    const precoVendaUnitario = parseFloat(item.preco_venda_unitario) || 0;
    const totalCustoItem = custoUnitario * quantidade;
    const totalVendaItem = precoVendaUnitario * quantidade;
    const margemPercentual = custoUnitario > 0 ? ((precoVendaUnitario - custoUnitario) / custoUnitario * 100) : 0;

    let tipoServico = item.tipo_servico;
    const tipoNormalizacao = {
      'hospedagem': 'hotel',
      'terrestre': 'transfer'
    };
    if (tipoNormalizacao[tipoServico]) {
      tipoServico = tipoNormalizacao[tipoServico];
    }

    const camposEspecificos = {};
    switch(tipoServico) {
      case 'aereo':
        camposEspecificos.cia_aerea = item.cia_aerea;
        camposEspecificos.localizador_pnr = item.localizador_pnr;
        camposEspecificos.voos = item.voos || item.trechos;
        camposEspecificos.franquia_mao = item.franquia_mao;
        camposEspecificos.franquia_porao = item.franquia_porao;
        camposEspecificos.assentos_ssr = item.assentos_ssr;
        camposEspecificos.tarifa_base = item.tarifa_base;
        camposEspecificos.taxas_aereo = item.taxas_aereo;
        camposEspecificos.servicos_emd = item.servicos_emd;
        camposEspecificos.politicas_aereo = item.politicas_aereo;
        camposEspecificos.obs_passageiro = item.obs_passageiro;
        camposEspecificos.classe_tarifa = item.classe_tarifa;
        camposEspecificos.regras_penalidades = item.regras_penalidades;
        break;
      case 'hotel':
        camposEspecificos.nome_hotel = item.nome_hotel;
        camposEspecificos.cidade_uf = item.cidade_uf;
        camposEspecificos.localizador_hotel = item.localizador_hotel;
        camposEspecificos.categoria = item.categoria;
        camposEspecificos.data_checkin = item.data_checkin;
        camposEspecificos.data_checkout = item.data_checkout;
        camposEspecificos.noites = item.noites;
        camposEspecificos.regime_hospedagem = item.regime_hospedagem;
        camposEspecificos.tipo_apto = item.tipo_apto;
        camposEspecificos.qtd_apartamentos = item.qtd_apartamentos;
        camposEspecificos.rooming_list = item.rooming_list;
        camposEspecificos.cama_extra = item.cama_extra;
        camposEspecificos.berco = item.berco;
        camposEspecificos.politica_hotel = item.politica_hotel;
        camposEspecificos.taxas_hotel = item.taxas_hotel;
        camposEspecificos.inclusoes_hotel = item.inclusoes_hotel;
        camposEspecificos.obs_passageiro = item.obs_passageiro;
        break;
      case 'transfer':
        camposEspecificos.tipo_terrestre = item.tipo_terrestre;
        camposEspecificos.origem = item.origem;
        camposEspecificos.destino = item.destino;
        camposEspecificos.data_servico = item.data_servico;
        camposEspecificos.hora_servico = item.hora_servico;
        break;
      case 'pacote':
        camposEspecificos.descricao_pacote = item.descricao_pacote;
        break;
      case 'ingresso':
        camposEspecificos.tipo_ingresso = item.tipo_ingresso;
        camposEspecificos.local_experiencia = item.local_experiencia;
        camposEspecificos.data_ingresso = item.data_ingresso;
        break;
      case 'seguro':
        camposEspecificos.tipo_seguro = item.tipo_seguro;
        camposEspecificos.cobertura = item.cobertura;
        break;
      case 'aluguel-carro':
        camposEspecificos.localizador_carro = item.localizador_carro;
        camposEspecificos.locadora = item.locadora;
        camposEspecificos.categoria_veiculo = item.categoria_veiculo;
        camposEspecificos.modelo_veiculo = item.modelo_veiculo;
        camposEspecificos.local_retirada = item.local_retirada;
        camposEspecificos.data_retirada = item.data_retirada;
        camposEspecificos.local_devolucao = item.local_devolucao;
        camposEspecificos.data_devolucao = item.data_devolucao;
        camposEspecificos.diarias_carro = item.diarias_carro;
        camposEspecificos.protecao_carro = item.protecao_carro;
        camposEspecificos.adicionais_carro = item.adicionais_carro;
        camposEspecificos.politica_combustivel = item.politica_combustivel;
        camposEspecificos.km_carro = item.km_carro;
        camposEspecificos.obs_carro = item.obs_carro;
        break;
      case 'taxa':
        camposEspecificos.tipo_taxa = item.tipo_taxa;
        break;
    }

    const ordemResult = await client.query(
      'SELECT COALESCE(MAX(ordem), 0) + 1 as proxima_ordem FROM venda_itens WHERE venda_id = $1',
      [vendaId]
    );
    const proximaOrdem = ordemResult.rows[0].proxima_ordem;

    await client.query(
      `INSERT INTO venda_itens (
        venda_id, tipo_servico, descricao, fornecedor_id, moeda_id, quantidade, 
        custo_unitario, margem_percentual, preco_venda_unitario, 
        total_custo, total_venda, comissao_fornecedor,
        campos_especificos, passageiros_vinculados, observacoes,
        forma_liquidacao, origem_comissao, percentual_misto, valor_agencia_misto, valor_direto_misto,
        ordem
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
      [
        vendaId, item.tipo_servico, item.descricao, item.fornecedor_id, item.moeda_id || venda.moeda_base_id || 1, quantidade,
        custoUnitario, margemPercentual.toFixed(2), precoVendaUnitario,
        totalCustoItem, totalVendaItem, item.comissao || 0,
        JSON.stringify(camposEspecificos), JSON.stringify(item.passageiros || []), item.observacoes || null,
        item.forma_liquidacao || 'via_agencia', item.origem_comissao || 'fornecedor', 
        item.percentual_misto, item.valor_agencia_misto, item.valor_direto_misto,
        proximaOrdem
      ]
    );

    const itens = await client.query('SELECT * FROM venda_itens WHERE venda_id = $1 ORDER BY ordem ASC, id ASC', [vendaId]);
    const totais = await calcularTotaisVenda(itens.rows, venda.desconto_percentual, venda.desconto_valor, venda.fee_agencia, venda.acrescimo_valor, venda.moeda_base_id);

    await client.query(
      `UPDATE vendas SET 
        subtotal = $1, total_custo = $2, markup_valor = $3, markup_percentual = $4,
        desconto_valor = $5, total_venda = $6, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $7`,
      [
        totais.subtotal, totais.totalCusto, totais.markup_valor, totais.markup_percentual,
        totais.desconto_valor, totais.total_venda, vendaId
      ]
    );

    await sincronizarPassageirosVenda(client, vendaId);

    await client.query('COMMIT');
    res.status(201).json({ success: true, message: 'Item adicionado com sucesso' });
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.put('/itens/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    console.log('[DEBUG PUT /itens/:id] Iniciando edição do item:', req.params.id);
    console.log('[DEBUG PUT /itens/:id] Body recebido:', JSON.stringify(req.body, null, 2));
    
    await client.query('BEGIN');

    const itemAtual = await client.query('SELECT venda_id FROM venda_itens WHERE id = $1', [req.params.id]);
    
    if (itemAtual.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item não encontrado' });
    }

    const vendaId = itemAtual.rows[0].venda_id;
    
    const vendaCheck = await client.query('SELECT auditada FROM vendas WHERE id = $1', [vendaId]);
    if (vendaCheck.rows.length > 0 && vendaCheck.rows[0].auditada) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Não é possível editar itens de uma venda auditada' });
    }
    
    const item = req.body;
    
    console.log('[DEBUG PUT /itens/:id] Venda ID:', vendaId);
    console.log('[DEBUG PUT /itens/:id] Passageiros:', item.passageiros);

    const quantidade = item.quantidade || 1;
    const custoUnitario = parseFloat(item.custo_unitario) || 0;
    const precoVendaUnitario = parseFloat(item.preco_venda_unitario) || 0;
    const totalCustoItem = custoUnitario * quantidade;
    const totalVendaItem = precoVendaUnitario * quantidade;
    const margemPercentual = custoUnitario > 0 ? ((precoVendaUnitario - custoUnitario) / custoUnitario * 100) : 0;

    let tipoServico = item.tipo_servico;
    const tipoNormalizacao = {
      'hospedagem': 'hotel',
      'terrestre': 'transfer'
    };
    if (tipoNormalizacao[tipoServico]) {
      tipoServico = tipoNormalizacao[tipoServico];
    }

    const camposEspecificos = {};
    switch(tipoServico) {
      case 'aereo':
        camposEspecificos.cia_aerea = item.cia_aerea;
        camposEspecificos.localizador_pnr = item.localizador_pnr;
        camposEspecificos.voos = item.voos || item.trechos;
        camposEspecificos.franquia_mao = item.franquia_mao;
        camposEspecificos.franquia_porao = item.franquia_porao;
        camposEspecificos.assentos_ssr = item.assentos_ssr;
        camposEspecificos.tarifa_base = item.tarifa_base;
        camposEspecificos.taxas_aereo = item.taxas_aereo;
        camposEspecificos.servicos_emd = item.servicos_emd;
        camposEspecificos.politicas_aereo = item.politicas_aereo;
        camposEspecificos.obs_passageiro = item.obs_passageiro;
        camposEspecificos.classe_tarifa = item.classe_tarifa;
        camposEspecificos.regras_penalidades = item.regras_penalidades;
        break;
      case 'hotel':
        camposEspecificos.nome_hotel = item.nome_hotel;
        camposEspecificos.cidade_uf = item.cidade_uf;
        camposEspecificos.localizador_hotel = item.localizador_hotel;
        camposEspecificos.categoria = item.categoria;
        camposEspecificos.data_checkin = item.data_checkin;
        camposEspecificos.data_checkout = item.data_checkout;
        camposEspecificos.noites = item.noites;
        camposEspecificos.regime_hospedagem = item.regime_hospedagem;
        camposEspecificos.tipo_apto = item.tipo_apto;
        camposEspecificos.qtd_apartamentos = item.qtd_apartamentos;
        camposEspecificos.rooming_list = item.rooming_list;
        camposEspecificos.cama_extra = item.cama_extra;
        camposEspecificos.berco = item.berco;
        camposEspecificos.politica_hotel = item.politica_hotel;
        camposEspecificos.taxas_hotel = item.taxas_hotel;
        camposEspecificos.inclusoes_hotel = item.inclusoes_hotel;
        camposEspecificos.obs_passageiro = item.obs_passageiro;
        break;
      case 'transfer':
        camposEspecificos.tipo_terrestre = item.tipo_terrestre;
        camposEspecificos.origem = item.origem;
        camposEspecificos.destino = item.destino;
        camposEspecificos.data_servico = item.data_servico;
        camposEspecificos.hora_servico = item.hora_servico;
        break;
      case 'pacote':
        camposEspecificos.descricao_pacote = item.descricao_pacote;
        break;
      case 'ingresso':
        camposEspecificos.tipo_ingresso = item.tipo_ingresso;
        camposEspecificos.local_experiencia = item.local_experiencia;
        camposEspecificos.data_ingresso = item.data_ingresso;
        break;
      case 'seguro':
        camposEspecificos.tipo_seguro = item.tipo_seguro;
        camposEspecificos.cobertura = item.cobertura;
        break;
      case 'aluguel-carro':
        camposEspecificos.localizador_carro = item.localizador_carro;
        camposEspecificos.locadora = item.locadora;
        camposEspecificos.categoria_veiculo = item.categoria_veiculo;
        camposEspecificos.modelo_veiculo = item.modelo_veiculo;
        camposEspecificos.local_retirada = item.local_retirada;
        camposEspecificos.data_retirada = item.data_retirada;
        camposEspecificos.local_devolucao = item.local_devolucao;
        camposEspecificos.data_devolucao = item.data_devolucao;
        camposEspecificos.diarias_carro = item.diarias_carro;
        camposEspecificos.protecao_carro = item.protecao_carro;
        camposEspecificos.adicionais_carro = item.adicionais_carro;
        camposEspecificos.politica_combustivel = item.politica_combustivel;
        camposEspecificos.km_carro = item.km_carro;
        camposEspecificos.obs_carro = item.obs_carro;
        break;
      case 'taxa':
        camposEspecificos.tipo_taxa = item.tipo_taxa;
        break;
    }

    console.log('[DEBUG PUT /itens/:id] Atualizando item com:', {
      tipo_servico: item.tipo_servico,
      descricao: item.descricao,
      fornecedor_id: item.fornecedor_id,
      moeda_id: item.moeda_id,
      quantidade,
      passageiros: item.passageiros
    });
    
    await client.query(
      `UPDATE venda_itens SET
        tipo_servico = $1, descricao = $2, fornecedor_id = $3, moeda_id = $4, quantidade = $5,
        custo_unitario = $6, margem_percentual = $7, preco_venda_unitario = $8,
        total_custo = $9, total_venda = $10, comissao_fornecedor = $11,
        campos_especificos = $12, passageiros_vinculados = $13, observacoes = $14,
        forma_liquidacao = $15, origem_comissao = $16, percentual_misto = $17, 
        valor_agencia_misto = $18, valor_direto_misto = $19
       WHERE id = $20`,
      [
        item.tipo_servico, item.descricao, item.fornecedor_id, item.moeda_id, quantidade,
        custoUnitario, margemPercentual.toFixed(2), precoVendaUnitario,
        totalCustoItem, totalVendaItem, item.comissao || 0,
        JSON.stringify(camposEspecificos), JSON.stringify(item.passageiros || []), item.observacoes || null,
        item.forma_liquidacao || 'via_agencia', item.origem_comissao || 'fornecedor',
        item.percentual_misto, item.valor_agencia_misto, item.valor_direto_misto,
        req.params.id
      ]
    );
    
    console.log('[DEBUG PUT /itens/:id] Item atualizado com sucesso');

    const vendaAtual = await client.query('SELECT moeda_base_id, desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor FROM vendas WHERE id = $1', [vendaId]);
    const venda = vendaAtual.rows[0];
    
    const itens = await client.query('SELECT * FROM venda_itens WHERE venda_id = $1 ORDER BY ordem ASC, id ASC', [vendaId]);
    const totais = await calcularTotaisVenda(itens.rows, venda.desconto_percentual, venda.desconto_valor, venda.fee_agencia, venda.acrescimo_valor, venda.moeda_base_id);

    await client.query(
      `UPDATE vendas SET 
        subtotal = $1, total_custo = $2, markup_valor = $3, markup_percentual = $4,
        desconto_valor = $5, total_venda = $6, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $7`,
      [
        totais.subtotal, totais.totalCusto, totais.markup_valor, totais.markup_percentual,
        totais.desconto_valor, totais.total_venda, vendaId
      ]
    );

    console.log('[DEBUG PUT /itens/:id] Sincronizando passageiros...');
    await sincronizarPassageirosVenda(client, vendaId);
    
    console.log('[DEBUG PUT /itens/:id] Fazendo commit...');
    await client.query('COMMIT');
    console.log('[DEBUG PUT /itens/:id] Sucesso total!');
    res.json({ success: true, message: 'Item atualizado com sucesso' });
  } catch (error) {
    console.error('[ERRO PUT /itens/:id]:', error.message);
    console.error('[ERRO PUT /itens/:id] Stack:', error.stack);
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.delete('/itens/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const itemAtual = await client.query('SELECT venda_id FROM venda_itens WHERE id = $1', [req.params.id]);
    
    if (itemAtual.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item não encontrado' });
    }

    const vendaId = itemAtual.rows[0].venda_id;
    
    const vendaCheck = await client.query('SELECT auditada FROM vendas WHERE id = $1', [vendaId]);
    if (vendaCheck.rows.length > 0 && vendaCheck.rows[0].auditada) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Não é possível excluir itens de uma venda auditada' });
    }

    await client.query('DELETE FROM venda_itens WHERE id = $1', [req.params.id]);

    const vendaAtual = await client.query('SELECT moeda_base_id, desconto_percentual, desconto_valor, fee_agencia, acrescimo_valor FROM vendas WHERE id = $1', [vendaId]);
    const venda = vendaAtual.rows[0];
    
    const itens = await client.query('SELECT * FROM venda_itens WHERE venda_id = $1 ORDER BY ordem ASC, id ASC', [vendaId]);
    const totais = await calcularTotaisVenda(itens.rows, venda.desconto_percentual, venda.desconto_valor, venda.fee_agencia, venda.acrescimo_valor, venda.moeda_base_id);

    await client.query(
      `UPDATE vendas SET 
        subtotal = $1, total_custo = $2, markup_valor = $3, markup_percentual = $4,
        desconto_valor = $5, total_venda = $6, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $7`,
      [
        totais.subtotal, totais.totalCusto, totais.markup_valor, totais.markup_percentual,
        totais.desconto_valor, totais.total_venda, vendaId
      ]
    );

    await sincronizarPassageirosVenda(client, vendaId);

    await client.query('COMMIT');
    res.json({ success: true, message: 'Item excluído com sucesso' });
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.put('/:id/itens/reordenar', requireAuth, async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const vendaId = req.params.id;
    const { itensOrdenados } = req.body;
    
    if (!Array.isArray(itensOrdenados) || itensOrdenados.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Array de itens ordenados é obrigatório' });
    }
    
    const vendaExiste = await client.query('SELECT id, auditada FROM vendas WHERE id = $1', [vendaId]);
    if (vendaExiste.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Venda não encontrada' });
    }
    
    if (vendaExiste.rows[0].auditada) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Não é possível reordenar itens de uma venda auditada' });
    }
    
    for (let i = 0; i < itensOrdenados.length; i++) {
      await client.query(
        'UPDATE venda_itens SET ordem = $1 WHERE id = $2 AND venda_id = $3',
        [i + 1, itensOrdenados[i], vendaId]
      );
    }
    
    await client.query('COMMIT');
    res.json({ success: true, message: 'Ordem dos itens atualizada com sucesso' });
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
      SELECT 
        cr.*,
        cat.codigo as categoria_codigo,
        cat.nome as categoria_nome
      FROM contas_receber cr
      LEFT JOIN categorias_plano_contas cat ON cat.id = cr.categoria_id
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
      SELECT 
        cp.*,
        f.nome as fornecedor_nome
      FROM contas_pagar cp
      LEFT JOIN fornecedores f ON f.id = cp.fornecedor_id
      WHERE cp.venda_id = $1
      ORDER BY cp.data_vencimento ASC, cp.created_at ASC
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
      usuario_baixa,
      pagamento_parcial,
      valor_pago,
      conta_bancaria_id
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

    const valorTotal = parseFloat(contaAtual.rows[0].saldo_em_aberto || contaAtual.rows[0].valor);
    let novoStatus = 'recebido';
    let saldoRestante = 0;
    let novaContaCriada = false;

    if (pagamento_parcial && valor_pago) {
      const valorPago = parseFloat(valor_pago);
      
      if (valorPago >= valorTotal) {
        return res.status(400).json({ error: 'Para pagamento total, use pagamento_parcial = false' });
      }

      saldoRestante = valorTotal - valorPago;
      novoStatus = 'parcial';

      await client.query(
        `UPDATE contas_receber 
         SET data_recebimento = $1, 
             metodo_pagamento = $2, 
             pagamento_metadata = $3,
             comprovante_url = $4,
             comprovante_anexado = $5,
             observacao = COALESCE($6, observacao),
             usuario_baixa = $7,
             status = 'parcial',
             saldo_em_aberto = $8,
             conta_bancaria_id = $9
         WHERE id = $10`,
        [
          data_recebimento || new Date().toISOString().split('T')[0],
          metodo_pagamento,
          pagamento_metadata ? JSON.stringify(pagamento_metadata) : null,
          comprovante_url,
          comprovante_url ? true : false,
          observacao,
          usuario_baixa || 'sistema',
          saldoRestante,
          conta_bancaria_id,
          id
        ]
      );

      const conta = contaAtual.rows[0];
      const novaDataVencimento = new Date();
      novaDataVencimento.setDate(novaDataVencimento.getDate() + 30);

      await client.query(
        `INSERT INTO contas_receber 
          (venda_id, tipo, tipo_origem, valor, data_vencimento, descricao, observacao, status, saldo_em_aberto, conta_origem_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pendente', $4, $8)`,
        [
          conta.venda_id,
          conta.tipo || 'recebimento',
          conta.tipo_origem || 'venda',
          saldoRestante,
          novaDataVencimento.toISOString().split('T')[0],
          `${conta.descricao || 'Recebimento'} - Saldo Restante (Pag. Parcial)`,
          `Saldo devedor da conta #${id} após pagamento parcial de R$ ${valorPago.toFixed(2)}`,
          id
        ]
      );

      novaContaCriada = true;
    } else {
      await client.query(
        `UPDATE contas_receber 
         SET data_recebimento = $1, 
             metodo_pagamento = $2, 
             pagamento_metadata = $3,
             comprovante_url = $4,
             comprovante_anexado = $5,
             observacao = COALESCE($6, observacao),
             usuario_baixa = $7,
             status = 'recebido',
             saldo_em_aberto = 0,
             conta_bancaria_id = $8
         WHERE id = $9`,
        [
          data_recebimento || new Date().toISOString().split('T')[0],
          metodo_pagamento,
          pagamento_metadata ? JSON.stringify(pagamento_metadata) : null,
          comprovante_url,
          comprovante_url ? true : false,
          observacao,
          usuario_baixa || 'sistema',
          conta_bancaria_id,
          id
        ]
      );
    }

    const result = await client.query('SELECT * FROM contas_receber WHERE id = $1', [id]);

    await client.query('COMMIT');
    res.json({
      ...result.rows[0],
      nova_conta_criada: novaContaCriada,
      saldo_restante: saldoRestante
    });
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
      usuario_baixa,
      pagamento_parcial,
      valor_pago,
      conta_bancaria_id
    } = req.body;
    
    console.log('[DEBUG PAGAMENTO] Body recebido:', JSON.stringify(req.body, null, 2));

    const contaAtual = await client.query('SELECT * FROM contas_pagar WHERE id = $1', [id]);
    if (contaAtual.rows.length === 0) {
      return res.status(404).json({ error: 'Conta a pagar não encontrada' });
    }

    if (contaAtual.rows[0].status === 'liquidado') {
      return res.status(400).json({ error: 'Esta conta já foi paga' });
    }

    if (!metodo_pagamento) {
      return res.status(400).json({ error: 'Método de pagamento é obrigatório' });
    }

    const valorTotal = parseFloat(contaAtual.rows[0].saldo_em_aberto || contaAtual.rows[0].valor);
    let novoStatus = 'liquidado';
    let saldoRestante = 0;
    let novaContaCriada = false;

    if (pagamento_parcial && valor_pago) {
      const valorPago = parseFloat(valor_pago);
      
      if (valorPago >= valorTotal) {
        return res.status(400).json({ error: 'Para pagamento total, use pagamento_parcial = false' });
      }

      saldoRestante = valorTotal - valorPago;
      novoStatus = 'parcial';

      await client.query(
        `UPDATE contas_pagar 
         SET data_pagamento = $1, 
             metodo_pagamento = $2, 
             pagamento_metadata = $3,
             comprovante_url = $4,
             comprovante_anexado = $5,
             observacao = COALESCE($6, observacao),
             usuario_baixa = $7,
             status = 'parcial',
             saldo_em_aberto = $8,
             conta_bancaria_id = $9
         WHERE id = $10`,
        [
          data_pagamento || new Date().toISOString().split('T')[0],
          metodo_pagamento,
          pagamento_metadata ? JSON.stringify(pagamento_metadata) : null,
          comprovante_url,
          comprovante_url ? true : false,
          observacao,
          usuario_baixa || 'sistema',
          saldoRestante,
          conta_bancaria_id,
          id
        ]
      );

      const conta = contaAtual.rows[0];
      const novaDataVencimento = new Date();
      novaDataVencimento.setDate(novaDataVencimento.getDate() + 30);

      await client.query(
        `INSERT INTO contas_pagar 
          (venda_id, fornecedor_id, tipo, tipo_origem, valor, data_vencimento, descricao, observacao, status, saldo_em_aberto, conta_origem_id, categoria_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pendente', $5, $9, $10)`,
        [
          conta.venda_id,
          conta.fornecedor_id,
          conta.tipo || 'pagamento',
          conta.tipo_origem || 'fornecedor',
          saldoRestante,
          novaDataVencimento.toISOString().split('T')[0],
          `${conta.descricao || 'Pagamento'} - Saldo Restante (Pag. Parcial)`,
          `Saldo devedor da conta #${id} após pagamento parcial de R$ ${valorPago.toFixed(2)}`,
          id,
          conta.categoria_id
        ]
      );

      novaContaCriada = true;
    } else {
      await client.query(
        `UPDATE contas_pagar 
         SET data_pagamento = $1, 
             metodo_pagamento = $2, 
             pagamento_metadata = $3,
             comprovante_url = $4,
             comprovante_anexado = $5,
             observacao = COALESCE($6, observacao),
             usuario_baixa = $7,
             status = 'liquidado',
             saldo_em_aberto = 0,
             conta_bancaria_id = $8
         WHERE id = $9`,
        [
          data_pagamento || new Date().toISOString().split('T')[0],
          metodo_pagamento,
          pagamento_metadata ? JSON.stringify(pagamento_metadata) : null,
          comprovante_url,
          comprovante_url ? true : false,
          observacao,
          usuario_baixa || 'sistema',
          conta_bancaria_id,
          id
        ]
      );
    }

    const result = await client.query('SELECT * FROM contas_pagar WHERE id = $1', [id]);

    await client.query('COMMIT');
    res.json({
      ...result.rows[0],
      nova_conta_criada: novaContaCriada,
      saldo_restante: saldoRestante
    });
  } catch (error) {
    console.error('[ERROR PAGAMENTO CONTAS-PAGAR] Erro ao processar:', error);
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.post('/contas-receber', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    console.log('[DEBUG POST /contas-receber] Body recebido:', JSON.stringify(req.body, null, 2));

    const {
      venda_id,
      tipo,
      tipo_origem,
      valor,
      data_vencimento,
      descricao,
      observacao,
      status,
      data_recebimento
    } = req.body;

    if (!venda_id || !tipo_origem || !valor || !data_vencimento) {
      console.error('[ERROR] Campos obrigatórios faltando:', { venda_id, tipo_origem, valor, data_vencimento });
      return res.status(400).json({ error: 'Campos obrigatórios faltando' });
    }

    const result = await client.query(
      `INSERT INTO contas_receber 
        (venda_id, tipo, tipo_origem, valor, data_vencimento, data_recebimento, descricao, observacao, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        venda_id,
        tipo || 'recebimento',
        tipo_origem,
        valor,
        data_vencimento,
        data_recebimento || null,
        descricao || '',
        observacao || null,
        status || 'pendente'
      ]
    );

    if (tipo === 'informativo' && tipo_origem === 'cliente_fornecedor') {
      const existingComissao = await client.query(
        `SELECT id FROM contas_receber 
         WHERE venda_id = $1 AND tipo = 'comissao' AND tipo_origem = 'fornecedor_agencia' 
         AND status IN ('pendente', 'parcial', 'recebido')
         LIMIT 1`,
        [venda_id]
      );

      if (existingComissao.rows.length === 0) {
        const vendaData = await client.query(
          'SELECT markup_valor, total_venda, total_custo FROM vendas WHERE id = $1',
          [venda_id]
        );

        if (vendaData.rows.length > 0) {
          const venda = vendaData.rows[0];
          const lucro = parseFloat(venda.markup_valor || 0);

          if (lucro > 0) {
            await client.query(
              `INSERT INTO contas_receber 
                (venda_id, tipo, tipo_origem, valor, data_vencimento, descricao, observacao, status)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [
                venda_id,
                'comissao',
                'fornecedor_agencia',
                lucro,
                data_vencimento,
                `Comissão da agência - Venda direta`,
                `Comissão gerada automaticamente. Cliente pagou R$ ${parseFloat(valor).toFixed(2)} diretamente ao fornecedor.`,
                'pendente'
              ]
            );
          }
        }
      }
    }

    await client.query('COMMIT');
    res.status(201).json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('[ERROR] Erro ao criar conta a receber:', error);
    console.error('[ERROR] Body recebido:', req.body);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.post('/contas-pagar', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    console.log('📥 POST /contas-pagar - Body recebido:', JSON.stringify(req.body, null, 2));

    const {
      venda_id,
      fornecedor_id,
      vendedor_id,
      tipo_origem,
      valor,
      data_vencimento,
      data_competencia,
      descricao,
      observacao,
      status,
      data_pagamento,
      categoria_id,
      conta_bancaria_id,
      metodo_pagamento,
      pagamento_metadata
    } = req.body;

    console.log('🔍 Validação - venda_id:', venda_id, 'tipo_origem:', tipo_origem, 'valor:', valor, 'data_vencimento:', data_vencimento);

    if (!venda_id || !tipo_origem || !valor || !data_vencimento) {
      console.error('❌ Validação falhou - campos obrigatórios faltando');
      return res.status(400).json({ error: 'Campos obrigatórios faltando' });
    }

    const saldoEmAberto = status === 'liquidado' ? 0 : valor;

    console.log('💾 Tentando inserir no banco com valores:', {
      venda_id,
      fornecedor_id: fornecedor_id || null,
      vendedor_id: vendedor_id || null,
      tipo_origem,
      valor,
      saldoEmAberto,
      data_vencimento,
      data_pagamento: data_pagamento || null,
      data_competencia: data_competencia || null,
      status: status || 'pendente'
    });

    const result = await client.query(
      `INSERT INTO contas_pagar 
        (venda_id, fornecedor_id, vendedor_id, tipo_origem, valor, saldo_em_aberto, data_vencimento, data_pagamento, data_competencia, descricao, observacao, status, categoria_id, conta_bancaria_id, metodo_pagamento, pagamento_metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       RETURNING *`,
      [
        venda_id,
        fornecedor_id || null,
        vendedor_id || null,
        tipo_origem,
        valor,
        saldoEmAberto,
        data_vencimento,
        data_pagamento || null,
        data_competencia || null,
        descricao || '',
        observacao || null,
        status || 'pendente',
        categoria_id || null,
        conta_bancaria_id || null,
        metodo_pagamento || null,
        pagamento_metadata ? JSON.stringify(pagamento_metadata) : null
      ]
    );

    console.log('✅ Conta a pagar criada com sucesso:', result.rows[0].id);

    // ===== REGRA DE OVERPAYMENT (Pagamento a mais) =====
    // Se tipo é REPASSE e valor pago > custo dos itens, retornar info para frontend
    let overpaymentInfo = null;
    
    if (tipo_origem === 'repasse_cliente_fornecedor' && fornecedor_id && venda_id) {
      console.log('🔍 Verificando overpayment para REPASSE...');
      
      // 1. Buscar custo total dos itens com este fornecedor
      const custoResult = await client.query(`
        SELECT COALESCE(SUM(custo_unitario * quantidade), 0) as custo_total
        FROM venda_itens
        WHERE venda_id = $1 AND fornecedor_id = $2
      `, [venda_id, fornecedor_id]);
      
      const custoTotal = parseFloat(custoResult.rows[0].custo_total) || 0;
      const valorPago = parseFloat(valor);
      
      console.log(`💰 Custo total itens: R$ ${custoTotal.toFixed(2)} | Valor pago: R$ ${valorPago.toFixed(2)}`);
      
      // 2. Se pagou a mais, retornar info de overpayment
      if (valorPago > custoTotal) {
        const diferenca = valorPago - custoTotal;
        console.log(`✨ OVERPAYMENT DETECTADO! R$ ${diferenca.toFixed(2)} - Aguardando data de recebimento do frontend`);
        
        overpaymentInfo = {
          detectado: true,
          custo_total: custoTotal,
          valor_pago: valorPago,
          diferenca: diferenca,
          fornecedor_id: fornecedor_id,
          venda_id: venda_id,
          descricao_base: descricao?.replace('REPASSE: ', '') || '',
          categoria_id: categoria_id,
          conta_bancaria_id: conta_bancaria_id,
          metodo_pagamento: metodo_pagamento,
          data_vencimento: data_vencimento,
          data_competencia: data_competencia
        };
      } else {
        console.log('ℹ️ Sem overpayment - valor pago igual ou menor que custo');
      }
    }

    await client.query('COMMIT');
    
    // Retornar conta criada + info de overpayment (se houver)
    res.status(201).json({
      conta: result.rows[0],
      overpayment: overpaymentInfo
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ ERRO ao criar conta a pagar:');
    console.error('   Mensagem:', error.message);
    console.error('   Stack:', error.stack);
    console.error('   Body:', req.body);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

// Endpoint para criar conta a receber de overpayment com data informada pelo usuário
router.post('/overpayment-receita', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    console.log('📥 POST /overpayment-receita - Body:', JSON.stringify(req.body, null, 2));
    
    const {
      venda_id,
      fornecedor_id,
      diferenca,
      custo_total,
      valor_pago,
      descricao_base,
      categoria_id,
      conta_bancaria_id,
      metodo_pagamento,
      data_vencimento,
      data_competencia,
      data_recebimento_prevista // Data informada pelo usuário
    } = req.body;
    
    if (!venda_id || !fornecedor_id || !diferenca || !data_recebimento_prevista) {
      return res.status(400).json({ error: 'Campos obrigatórios faltando' });
    }
    
    console.log(`💰 Criando receita de overpayment: R$ ${diferenca.toFixed(2)}`);
    
    const result = await client.query(`
      INSERT INTO contas_receber 
        (venda_id, fornecedor_id, tipo_origem, valor, saldo_em_aberto, data_vencimento, 
         data_competencia, descricao, observacao, status, categoria_id, 
         conta_bancaria_id, metodo_pagamento)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *
    `, [
      venda_id,
      fornecedor_id,
      'fornecedor_agencia',
      diferenca,
      diferenca, // saldo_em_aberto = diferenca (ainda não foi recebido)
      data_recebimento_prevista,
      data_competencia,
      `RECEITA: Overpayment Fornecedor - ${descricao_base}`,
      `Cliente pagou R$ ${valor_pago.toFixed(2)} ao fornecedor, mas custo era R$ ${custo_total.toFixed(2)}. Diferença de R$ ${diferenca.toFixed(2)} é receita da agência.`,
      'pendente', // Status pendente (válido: pendente, vencido, parcial, liquidado, cancelado)
      categoria_id,
      conta_bancaria_id,
      metodo_pagamento
    ]);
    
    await client.query('COMMIT');
    console.log(`✅ Receita de overpayment criada com ID: ${result.rows[0].id}`);
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Erro ao criar receita de overpayment:', error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.post('/lancamentos', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const {
      venda_id,
      tipo_pagamento,
      fornecedor_id,
      vendedor_id,
      valor,
      valor_liquidado,
      data_vencimento,
      data_pagamento,
      descricao
    } = req.body;

    if (!venda_id || !tipo_pagamento || !valor || !data_vencimento) {
      return res.status(400).json({ error: 'Campos obrigatórios faltando' });
    }

    if (tipo_pagamento === 'fornecedor' && !fornecedor_id) {
      return res.status(400).json({ error: 'Fornecedor é obrigatório para pagamentos a fornecedores' });
    }

    if (tipo_pagamento === 'vendedor' && !vendedor_id) {
      return res.status(400).json({ error: 'Vendedor é obrigatório para pagamentos a vendedores' });
    }

    const valorTotal = parseFloat(valor);
    
    let status;
    if (data_pagamento) {
      status = 'pago';
    } else {
      status = 'pendente';
    }

    let tipoOrigem;
    let fornecedorFinal = null;
    let vendedorFinal = null;

    if (tipo_pagamento === 'fornecedor') {
      tipoOrigem = 'agencia_fornecedor';
      fornecedorFinal = fornecedor_id;
    } else if (tipo_pagamento === 'vendedor') {
      tipoOrigem = 'agencia_vendedor';
      vendedorFinal = vendedor_id;
    } else {
      tipoOrigem = 'agencia_fornecedor';
    }

    const result = await client.query(
      `INSERT INTO contas_pagar 
        (venda_id, fornecedor_id, vendedor_id, tipo_origem, valor, data_vencimento, data_pagamento, descricao, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        venda_id,
        fornecedorFinal,
        vendedorFinal,
        tipoOrigem,
        valorTotal,
        data_vencimento,
        data_pagamento || null,
        descricao || '',
        status
      ]
    );

    await client.query('COMMIT');
    res.status(201).json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.put('/contas-receber/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { descricao, valor, data_vencimento, status } = req.body;
    
    const result = await db.pool.query(
      `UPDATE contas_receber 
       SET descricao = $1, valor = $2, data_vencimento = $3, status = $4
       WHERE id = $5
       RETURNING *`,
      [descricao, valor, data_vencimento, status || 'pendente', id]
    );
    
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Lançamento não encontrado' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/contas-receber/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.pool.query(
      'DELETE FROM contas_receber WHERE id = $1 RETURNING *',
      [id]
    );
    
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Lançamento não encontrado' });
    }
    
    res.json({ message: 'Lançamento excluído com sucesso', lancamento: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/contas-pagar/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { descricao, valor, data_vencimento, data_pagamento, status } = req.body;
    
    const result = await db.pool.query(
      `UPDATE contas_pagar 
       SET descricao = $1, valor = $2, data_vencimento = $3, data_pagamento = $4, status = $5
       WHERE id = $6
       RETURNING *`,
      [descricao, valor, data_vencimento, data_pagamento || null, status || 'pendente', id]
    );
    
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Lançamento não encontrado' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/contas-pagar/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    
    await client.query('DELETE FROM venda_comissoes WHERE conta_pagar_id = $1', [id]);
    
    const result = await client.query(
      'DELETE FROM contas_pagar WHERE id = $1 RETURNING *',
      [id]
    );
    
    if (result.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Lançamento não encontrado' });
    }
    
    await client.query('COMMIT');
    res.json({ message: 'Lançamento excluído com sucesso', lancamento: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.get('/:vendaId/comissoes', async (req, res) => {
  try {
    const { vendaId } = req.params;
    
    const result = await db.pool.query(`
      SELECT vc.*, 
             COALESCE(u.nome, p.nome) as beneficiario_nome,
             u.cargo as beneficiario_cargo,
             CASE 
               WHEN vc.pessoa_id IS NOT NULL THEN 'parceiro'
               ELSE 'funcionario'
             END as tipo_beneficiario,
             cp.status as status_pagamento,
             cp.data_pagamento
      FROM venda_comissoes vc
      LEFT JOIN usuarios u ON vc.usuario_id = u.id
      LEFT JOIN pessoas p ON vc.pessoa_id = p.id
      LEFT JOIN contas_pagar cp ON vc.conta_pagar_id = cp.id
      WHERE vc.venda_id = $1
      ORDER BY vc.created_at DESC
    `, [vendaId]);
    
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:vendaId/taxas-cartao', requireAuth, async (req, res) => {
  try {
    const { vendaId } = req.params;
    console.log(`📊 [TAXAS CARTÃO] Carregando taxas para venda ID: ${vendaId}`);
    
    const result = await db.pool.query(`
      SELECT COALESCE(SUM(valor_taxa), 0) as total_taxas
      FROM taxas_cartao
      WHERE venda_id = $1
    `, [vendaId]);
    
    const totalTaxas = parseFloat(result.rows[0]?.total_taxas || 0);
    
    console.log(`✅ [TAXAS CARTÃO] Total calculado: R$ ${totalTaxas.toFixed(2)}`);
    res.json({ total: totalTaxas });
  } catch (error) {
    console.error(`❌ [TAXAS CARTÃO] Erro ao carregar taxas para venda ${req.params.vendaId}:`, error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/tooltip-info', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { cargo } = req.usuario;
    
    const isDiretor = cargo === 'diretor';
    
    const assinaturasResult = await db.pool.query(`
      SELECT 
        assinatura_cliente,
        assinatura_diretor,
        data_assinatura_cliente,
        data_assinatura_diretor,
        status
      FROM assinaturas_contratos
      WHERE venda_id = $1
    `, [id]);
    
    const assinatura = assinaturasResult.rows[0] || {};
    
    const responseData = {
      assinatura_cliente: !!assinatura.assinatura_cliente,
      assinatura_diretor: !!assinatura.assinatura_diretor,
      data_assinatura_cliente: assinatura.data_assinatura_cliente,
      data_assinatura_diretor: assinatura.data_assinatura_diretor
    };
    
    if (isDiretor) {
      const comissoesResult = await db.pool.query(`
        SELECT 
          vc.id,
          vc.valor_calculado,
          COALESCE(u.nome, p.nome) as beneficiario_nome,
          u.cargo as beneficiario_cargo,
          cp.status as status_pagamento
        FROM venda_comissoes vc
        LEFT JOIN usuarios u ON vc.usuario_id = u.id
        LEFT JOIN pessoas p ON vc.pessoa_id = p.id
        LEFT JOIN contas_pagar cp ON vc.conta_pagar_id = cp.id
        WHERE vc.venda_id = $1
        ORDER BY u.cargo, vc.created_at
      `, [id]);
      
      const liquidacaoResult = await db.pool.query(`
        SELECT 
          CASE 
            WHEN COUNT(*) = 0 THEN 'sem_lancamentos'
            WHEN COUNT(*) = COUNT(*) FILTER (WHERE status = 'pago') THEN 'liquidado'
            ELSE 'em_aberto'
          END as status_liquidacao
        FROM contas_receber
        WHERE venda_id = $1
      `, [id]);
      
      responseData.comissoes = comissoesResult.rows;
      responseData.status_liquidacao = liquidacaoResult.rows[0]?.status_liquidacao || 'sem_lancamentos';
    }
    
    res.json(responseData);
  } catch (error) {
    console.error('Erro ao buscar informações de tooltip:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/:vendaId/comissoes', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { vendaId } = req.params;
    const {
      usuario_id,
      pessoa_id,
      cargo,
      tipo,
      tipo_valor,
      valor_fixo,
      valor_percentual,
      base_calculo,
      data_previsao_pagamento,
      observacoes
    } = req.body;
    
    const vendaResult = await client.query(`
      SELECT 
        v.numero_venda, 
        v.contrato_agencia_url, 
        v.contrato_fornecedor_url,
        COALESCE(
          (SELECT bool_or(f.exige_contrato)
           FROM venda_itens vi
           LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
           WHERE vi.venda_id = $1),
          false
        ) as algum_fornecedor_exige_contrato
      FROM vendas v
      WHERE v.id = $1
    `, [vendaId]);
    
    if (vendaResult.rows.length === 0) {
      throw new Error('Venda não encontrada');
    }
    
    const venda = vendaResult.rows[0];
    
    // Verificar se contrato foi dispensado
    const vendaCheck = await client.query(`
      SELECT contrato_dispensado FROM vendas WHERE id = $1
    `, [vendaId]);

    const contratoDispensado = vendaCheck.rows[0]?.contrato_dispensado || false;

    // Se contrato não foi dispensado, verificar assinaturas digitais
    if (!contratoDispensado) {
      const assinaturasResult = await client.query(`
        SELECT status, assinatura_cliente, assinatura_diretor
        FROM assinaturas_contratos
        WHERE venda_id = $1 AND status = 'completo'
        ORDER BY created_at DESC
        LIMIT 1
      `, [vendaId]);

      const assinaturasCompletas = assinaturasResult.rows.length > 0 && 
        assinaturasResult.rows[0].assinatura_cliente && 
        assinaturasResult.rows[0].assinatura_diretor;

      if (!assinaturasCompletas) {
        await client.query('ROLLBACK');
        
        return res.status(400).json({ 
          error: 'Não é possível cadastrar comissões sem as assinaturas digitais completas. O cliente e o diretor precisam assinar o contrato primeiro.' 
        });
      }
    }
    
    const numeroVenda = venda.numero_venda;
    
    let valorCalculado = 0;
    if (tipo_valor === 'fixo') {
      valorCalculado = parseFloat(valor_fixo) || 0;
    } else if (tipo_valor === 'percentual') {
      const baseCalc = parseFloat(base_calculo) || 0;
      const perc = parseFloat(valor_percentual) || 0;
      valorCalculado = (baseCalc * perc) / 100;
    }
    
    let beneficiarioNome = '';
    let cargoComissao = null;
    let vendedorId = null;
    let supervisorId = null;
    let tipoBeneficiario = '';
    
    if (usuario_id) {
      const usuarioResult = await client.query('SELECT nome, cargo FROM usuarios WHERE id = $1', [usuario_id]);
      beneficiarioNome = usuarioResult.rows[0]?.nome || 'Usuário';
      cargoComissao = cargo || usuarioResult.rows[0]?.cargo || 'vendedor';
      vendedorId = cargoComissao.toLowerCase() === 'vendedor' ? usuario_id : null;
      supervisorId = cargoComissao.toLowerCase() === 'supervisor' ? usuario_id : null;
      tipoBeneficiario = 'funcionario';
    } else if (pessoa_id) {
      const pessoaResult = await client.query('SELECT nome FROM pessoas WHERE id = $1', [pessoa_id]);
      beneficiarioNome = pessoaResult.rows[0]?.nome || 'Parceiro';
      tipoBeneficiario = 'parceiro';
    }
    
    const tipoComissao = tipo || 'comissao';
    let descricaoComissao;
    
    if (tipoBeneficiario === 'parceiro') {
      descricaoComissao = tipoComissao === 'premiacao'
        ? `Premiação CAJU por Indicação - ${beneficiarioNome} - Venda ${numeroVenda}`
        : `Comissão por Indicação - ${beneficiarioNome} - Venda ${numeroVenda}`;
    } else {
      descricaoComissao = tipoComissao === 'premiacao'
        ? `Premiação CAJU - ${beneficiarioNome} - Venda ${numeroVenda}`
        : `Comissão ${cargoComissao} - ${beneficiarioNome} - Venda ${numeroVenda}`;
    }
    
    const contaPagarResult = await client.query(`
      INSERT INTO contas_pagar (
        venda_id, vendedor_id, supervisor_id, tipo_origem, valor, data_vencimento, status, descricao
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id
    `, [
      vendaId,
      vendedorId,
      supervisorId,
      'agencia_vendedor',
      valorCalculado,
      data_previsao_pagamento,
      'pendente',
      descricaoComissao
    ]);
    
    const contaPagarId = contaPagarResult.rows[0].id;
    
    const comissaoResult = await client.query(`
      INSERT INTO venda_comissoes (
        venda_id, usuario_id, pessoa_id, cargo, tipo, tipo_valor,
        valor_fixo, valor_percentual, valor_calculado, base_calculo,
        data_previsao_pagamento, conta_pagar_id, observacoes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *
    `, [
      vendaId,
      usuario_id || null,
      pessoa_id || null,
      cargoComissao,
      tipoComissao,
      tipo_valor,
      tipo_valor === 'fixo' ? valor_fixo : null,
      tipo_valor === 'percentual' ? valor_percentual : null,
      valorCalculado,
      tipo_valor === 'percentual' ? base_calculo : null,
      data_previsao_pagamento,
      contaPagarId,
      observacoes
    ]);
    
    await client.query('COMMIT');
    
    const comissao = {
      ...comissaoResult.rows[0],
      beneficiario_nome: beneficiarioNome,
      beneficiario_cargo: cargoComissao,
      tipo_beneficiario: tipoBeneficiario,
      status_pagamento: 'pendente'
    };
    
    res.status(201).json(comissao);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.put('/comissoes/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    const {
      usuario_id,
      pessoa_id,
      cargo,
      tipo,
      tipo_valor,
      valor_fixo,
      valor_percentual,
      base_calculo,
      data_previsao_pagamento,
      observacoes
    } = req.body;
    
    let valorCalculado = 0;
    if (tipo_valor === 'fixo') {
      valorCalculado = parseFloat(valor_fixo) || 0;
    } else if (tipo_valor === 'percentual') {
      const baseCalc = parseFloat(base_calculo) || 0;
      const perc = parseFloat(valor_percentual) || 0;
      valorCalculado = (baseCalc * perc) / 100;
    }
    
    const comissaoAtual = await client.query('SELECT * FROM venda_comissoes WHERE id = $1', [id]);
    if (comissaoAtual.rows.length === 0) {
      throw new Error('Comissão não encontrada');
    }
    
    const contaPagarId = comissaoAtual.rows[0].conta_pagar_id;
    const vendaId = comissaoAtual.rows[0].venda_id;
    
    const vendaResult = await client.query('SELECT numero_venda FROM vendas WHERE id = $1', [vendaId]);
    const numeroVenda = vendaResult.rows[0]?.numero_venda || '';
    
    let beneficiarioNome = '';
    let cargoComissao = null;
    let tipoBeneficiario = '';
    
    if (usuario_id) {
      const usuarioResult = await client.query('SELECT nome, cargo FROM usuarios WHERE id = $1', [usuario_id]);
      beneficiarioNome = usuarioResult.rows[0]?.nome || 'Usuário';
      cargoComissao = cargo || usuarioResult.rows[0]?.cargo || 'vendedor';
      tipoBeneficiario = 'funcionario';
    } else if (pessoa_id) {
      const pessoaResult = await client.query('SELECT nome FROM pessoas WHERE id = $1', [pessoa_id]);
      beneficiarioNome = pessoaResult.rows[0]?.nome || 'Parceiro';
      tipoBeneficiario = 'parceiro';
    }
    
    const tipoComissao = tipo || comissaoAtual.rows[0].tipo || 'comissao';
    let descricaoComissao;
    
    if (tipoBeneficiario === 'parceiro') {
      descricaoComissao = tipoComissao === 'premiacao'
        ? `Premiação CAJU por Indicação - ${beneficiarioNome} - Venda ${numeroVenda}`
        : `Comissão por Indicação - ${beneficiarioNome} - Venda ${numeroVenda}`;
    } else {
      descricaoComissao = tipoComissao === 'premiacao'
        ? `Premiação CAJU - ${beneficiarioNome} - Venda ${numeroVenda}`
        : `Comissão ${cargoComissao} - ${beneficiarioNome} - Venda ${numeroVenda}`;
    }
    
    if (contaPagarId) {
      await client.query(`
        UPDATE contas_pagar 
        SET valor = $1, data_vencimento = $2, descricao = $3
        WHERE id = $4
      `, [
        valorCalculado,
        data_previsao_pagamento,
        descricaoComissao,
        contaPagarId
      ]);
    }
    
    const result = await client.query(`
      UPDATE venda_comissoes 
      SET usuario_id = $1, pessoa_id = $2, cargo = $3, tipo = $4, tipo_valor = $5,
          valor_fixo = $6, valor_percentual = $7, valor_calculado = $8,
          base_calculo = $9, data_previsao_pagamento = $10, observacoes = $11,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $12
      RETURNING *
    `, [
      usuario_id || null,
      pessoa_id || null,
      cargoComissao,
      tipoComissao,
      tipo_valor,
      tipo_valor === 'fixo' ? valor_fixo : null,
      tipo_valor === 'percentual' ? valor_percentual : null,
      valorCalculado,
      tipo_valor === 'percentual' ? base_calculo : null,
      data_previsao_pagamento,
      observacoes,
      id
    ]);
    
    await client.query('COMMIT');
    
    const comissao = {
      ...result.rows[0],
      beneficiario_nome: beneficiarioNome,
      beneficiario_cargo: cargoComissao,
      tipo_beneficiario: tipoBeneficiario
    };
    
    res.json(comissao);
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.delete('/comissoes/:id', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    
    const comissaoResult = await client.query(
      'SELECT conta_pagar_id FROM venda_comissoes WHERE id = $1',
      [id]
    );
    
    if (comissaoResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Comissão não encontrada' });
    }
    
    const contaPagarId = comissaoResult.rows[0].conta_pagar_id;
    
    await client.query('DELETE FROM venda_comissoes WHERE id = $1', [id]);
    
    if (contaPagarId) {
      const outrasComissoes = await client.query(
        'SELECT id FROM venda_comissoes WHERE conta_pagar_id = $1',
        [contaPagarId]
      );
      
      if (outrasComissoes.rows.length === 0) {
        await client.query('DELETE FROM contas_pagar WHERE id = $1', [contaPagarId]);
      }
    }
    
    await client.query('COMMIT');
    
    res.json({ message: 'Comissão excluída com sucesso' });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Erro ao excluir comissão:', error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

router.get('/:id/contrato', async (req, res) => {
  try {
    const venda = await db.query(`
      SELECT v.*, 
        p.nome as pagante_nome, 
        p.cpf_cnpj as pagante_cpf_cnpj, 
        p.email as pagante_email, 
        p.telefone as pagante_telefone,
        p.endereco as pagante_endereco,
        p.data_nascimento as pagante_data_nascimento,
        vend.nome as vendedor_nome
      FROM vendas v
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN usuarios vend ON v.vendedor_id = vend.id
      WHERE v.id = $1
    `, [req.params.id]);

    if (venda.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const itens = await db.query(`
      SELECT vi.*, f.nome as fornecedor_nome
      FROM venda_itens vi
      LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
      WHERE vi.venda_id = $1
      ORDER BY vi.ordem ASC, vi.id ASC
    `, [req.params.id]);

    const passageirosVenda = await db.query(`
      SELECT p.*, vp.papel
      FROM pessoas p
      INNER JOIN venda_pessoas vp ON p.id = vp.pessoa_id
      WHERE vp.venda_id = $1 AND vp.papel IN ('passageiro', 'pagante_passageiro')
    `, [req.params.id]);

    const passageirosIdsSet = new Set();
    passageirosVenda.rows.forEach(p => passageirosIdsSet.add(p.id));
    
    itens.rows.forEach(item => {
      const passageirosVinculados = item.passageiros_vinculados || [];
      passageirosVinculados.forEach(id => passageirosIdsSet.add(id));
    });

    const passageirosIds = Array.from(passageirosIdsSet);
    
    let passageirosCompletos = [];
    if (passageirosIds.length > 0) {
      const result = await db.query(`
        SELECT * FROM pessoas 
        WHERE id = ANY($1)
        ORDER BY nome
      `, [passageirosIds]);
      passageirosCompletos = result.rows;
    }

    const passageirosComDocumento = passageirosCompletos.map(p => {
      let documento_tipo = null;
      let documento_numero = null;
      
      if (p.passaporte_numero) {
        documento_tipo = 'Passaporte';
        documento_numero = p.passaporte_numero;
      } else if (p.rg) {
        documento_tipo = 'RG';
        documento_numero = p.rg;
      } else if (p.cpf_cnpj) {
        documento_tipo = p.cpf_cnpj.length > 14 ? 'CNPJ' : 'CPF';
        documento_numero = p.cpf_cnpj;
      }
      
      return {
        ...p,
        documento_tipo,
        documento_numero
      };
    });

    const clausulas = await db.query(`
      SELECT * FROM clausulas 
      WHERE tipo_documento = 'contrato' AND ativo = true
      ORDER BY created_at ASC, id ASC
    `);

    console.log(`[DEBUG CONTRATO] Buscando lançamentos para venda_id = ${req.params.id}`);
    
    const lancamentosReceber = await db.query(`
      SELECT 
        id, descricao, valor, data_vencimento, data_recebimento as data_pagamento,
        status, metodo_pagamento, pagamento_metadata, 'receber' as tipo_lancamento, tipo_origem
      FROM contas_receber
      WHERE venda_id = $1
        AND tipo_origem IN ('cliente_agencia', 'cliente_fornecedor')
      ORDER BY data_vencimento ASC, created_at ASC
    `, [req.params.id]);
    
    const lancamentosPagar = await db.query(`
      SELECT 
        id, descricao, valor, data_vencimento, data_pagamento,
        status, metodo_pagamento, pagamento_metadata, 'pagar' as tipo_lancamento, tipo_origem
      FROM contas_pagar
      WHERE venda_id = $1
        AND tipo_origem = 'repasse_cliente_fornecedor'
      ORDER BY data_vencimento ASC, created_at ASC
    `, [req.params.id]);
    
    const lancamentosFinanceiros = [...lancamentosReceber.rows, ...lancamentosPagar.rows]
      .sort((a, b) => new Date(a.data_vencimento) - new Date(b.data_vencimento));
    
    console.log(`[DEBUG CONTRATO] Encontrados ${lancamentosReceber.rows.length} a receber + ${lancamentosPagar.rows.length} repasses diretos = ${lancamentosFinanceiros.length} total`);

    res.json({
      ...venda.rows[0],
      itens: itens.rows,
      passageiros: passageirosComDocumento,
      clausulas: clausulas.rows,
      lancamentosReceber: lancamentosFinanceiros,
      lancamentosPagar: []
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/contrato/pdf', async (req, res) => {
  try {
    const PDFDocument = require('pdfkit');
    const path = require('path');
    
    const venda = await db.query(`
      SELECT v.*, 
        p.nome as pagante_nome, 
        p.cpf_cnpj as pagante_cpf_cnpj, 
        p.email as pagante_email, 
        p.telefone as pagante_telefone,
        p.endereco as pagante_endereco,
        p.data_nascimento as pagante_data_nascimento,
        vend.nome as vendedor_nome
      FROM vendas v
      LEFT JOIN pessoas p ON v.pagante_id = p.id
      LEFT JOIN usuarios vend ON v.vendedor_id = vend.id
      WHERE v.id = $1
    `, [req.params.id]);

    if (venda.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }

    const itens = await db.query(`
      SELECT vi.*, f.nome as fornecedor_nome
      FROM venda_itens vi
      LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
      WHERE vi.venda_id = $1
      ORDER BY vi.id
    `, [req.params.id]);

    const passageirosVenda = await db.query(`
      SELECT p.*, vp.papel
      FROM pessoas p
      INNER JOIN venda_pessoas vp ON p.id = vp.pessoa_id
      WHERE vp.venda_id = $1 AND vp.papel IN ('passageiro', 'pagante_passageiro')
      ORDER BY p.nome
    `, [req.params.id]);

    const passageirosIdsSet = new Set();
    passageirosVenda.rows.forEach(p => passageirosIdsSet.add(p.id));
    
    itens.rows.forEach(item => {
      const passageirosVinculados = item.passageiros_vinculados || [];
      passageirosVinculados.forEach(id => passageirosIdsSet.add(id));
    });

    const passageirosIds = Array.from(passageirosIdsSet);
    
    let passageirosCompletos = [];
    if (passageirosIds.length > 0) {
      const result = await db.query(`
        SELECT * FROM pessoas 
        WHERE id = ANY($1)
        ORDER BY nome
      `, [passageirosIds]);
      passageirosCompletos = result.rows;
    }

    const passageirosComDocumento = passageirosCompletos.map(p => {
      let documento_tipo = null;
      let documento_numero = null;
      
      if (p.passaporte_numero) {
        documento_tipo = 'Passaporte';
        documento_numero = p.passaporte_numero;
      } else if (p.rg) {
        documento_tipo = 'RG';
        documento_numero = p.rg;
      } else if (p.cpf_cnpj) {
        documento_tipo = p.cpf_cnpj.length > 14 ? 'CNPJ' : 'CPF';
        documento_numero = p.cpf_cnpj;
      }
      
      return {
        ...p,
        documento_tipo,
        documento_numero
      };
    });

    const clausulas = await db.query(`
      SELECT * FROM clausulas 
      WHERE tipo_documento = 'contrato' AND ativo = true
      ORDER BY created_at ASC, id ASC
    `);

    const assinaturaDigital = await db.query(`
      SELECT assinatura_cliente, assinatura_diretor, data_assinatura_cliente, data_assinatura_diretor
      FROM assinaturas_contratos
      WHERE venda_id = $1 AND status = 'completo'
      LIMIT 1
    `, [req.params.id]);

    const vendaData = venda.rows[0];
    const doc = new PDFDocument({ size: 'A4', margin: 50 });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=contrato-${req.params.id}.pdf`);

    doc.pipe(res);

    const mondialRed = '#C41E3A';
    const mondialDarkRed = '#8B0000';
    const lightGray = '#F5F5F5';

    const logoPath = path.join(__dirname, '../../client/public/logo-mondial.png');
    try {
      doc.image(logoPath, 50, 45, { width: 120 });
    } catch (err) {
      console.log('Logo não encontrado:', err.message);
    }

    doc.fontSize(16).fillColor(mondialRed).font('Helvetica-Bold').text('Mondial Turismo', 350, 50, { align: 'right' });
    doc.font('Helvetica');
    doc.fontSize(9).fillColor('#000').text('Mondial Turismo - CNPJ: 31191812000195', 350, 68, { align: 'right' });
    doc.text('xxxx', 350, 80, { align: 'right' });
    doc.text('Telefone: 64992489263', 350, 92, { align: 'right' });
    doc.text('E-mail: contato@mondialturismo.com.br', 350, 104, { align: 'right' });
    
    doc.moveDown(3);
    doc.strokeColor(mondialRed).lineWidth(1.5).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(1);

    doc.fontSize(18).fillColor(mondialRed).font('Helvetica-Bold').text('CONTRATO DE VIAGEM', { align: 'center' });
    doc.font('Helvetica');
    doc.moveDown(0.5);
    doc.fontSize(10).fillColor('#666').text(`Contrato Nº ${vendaData.numero_venda || vendaData.id}`, { align: 'center' });
    doc.text(`Data: ${new Date(vendaData.data_criacao).toLocaleDateString('pt-BR')}`, { align: 'center' });
    
    doc.moveDown(1.5);
    doc.strokeColor(mondialRed).lineWidth(1.5).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(1);

    doc.fontSize(13).fillColor(mondialRed).font('Helvetica-Bold').text('DADOS DO CLIENTE', { underline: false });
    doc.font('Helvetica');
    doc.moveDown(0.8);
    
    let clientDataY = doc.y;
    doc.fontSize(10).fillColor('#000').font('Helvetica-Bold').text('Nome:', 50, clientDataY, { width: 90, continued: false });
    const nomeHeight = doc.heightOfString(vendaData.pagante_nome || '-', { width: 200 });
    doc.font('Helvetica').text(vendaData.pagante_nome || '-', 100, clientDataY, { width: 200, continued: false });
    
    doc.font('Helvetica-Bold').text('CPF/CNPJ:', 310, clientDataY, { width: 70, continued: false });
    const cpfHeight = doc.heightOfString(vendaData.pagante_cpf_cnpj || '-', { width: 160 });
    doc.font('Helvetica').text(vendaData.pagante_cpf_cnpj || '-', 385, clientDataY, { width: 160, continued: false });
    
    clientDataY += Math.max(nomeHeight, cpfHeight, 12) + 3;
    doc.font('Helvetica-Bold').text('E-mail:', 50, clientDataY, { width: 90, continued: false });
    const emailHeight = doc.heightOfString(vendaData.pagante_email || '-', { width: 200 });
    doc.font('Helvetica').text(vendaData.pagante_email || '-', 100, clientDataY, { width: 200, continued: false });
    
    doc.font('Helvetica-Bold').text('Telefone:', 310, clientDataY, { width: 70, continued: false });
    const telefoneHeight = doc.heightOfString(vendaData.pagante_telefone || '-', { width: 160 });
    doc.font('Helvetica').text(vendaData.pagante_telefone || '-', 385, clientDataY, { width: 160, continued: false });
    
    clientDataY += Math.max(emailHeight, telefoneHeight, 12) + 3;
    doc.font('Helvetica-Bold').text('Endereço:', 50, clientDataY, { width: 90, continued: false });
    const enderecoHeight = doc.heightOfString(vendaData.pagante_endereco || '-', { width: 445 });
    doc.font('Helvetica').text(vendaData.pagante_endereco || '-', 100, clientDataY, { width: 445, continued: false });
    
    doc.y = clientDataY + enderecoHeight + 5;
    doc.moveDown(1);
    
    doc.fontSize(13).fillColor(mondialRed).font('Helvetica-Bold').text('PASSAGEIROS', { underline: false });
    doc.font('Helvetica');
    doc.moveDown(0.8);

    if (passageirosComDocumento.length === 0) {
      doc.fontSize(10).fillColor('#666').text('Nenhum passageiro cadastrado nesta venda', { align: 'center' });
    } else {
      const tableTop = doc.y;
      const colWidths = [140, 100, 60, 120];
      const headers = ['Nome', 'Data Nascimento', 'Idade', 'Documento'];
      
      doc.fontSize(9).fillColor('#000').font('Helvetica-Bold');
      headers.forEach((header, i) => {
        const x = 50 + colWidths.slice(0, i).reduce((a, b) => a + b, 0);
        doc.text(header, x, tableTop, { width: colWidths[i], align: i === 0 ? 'left' : 'center' });
      });
      
      doc.font('Helvetica');
      let currentY = tableTop + 15;
      
      passageirosComDocumento.forEach(p => {
        const dataNasc = p.data_nascimento ? new Date(p.data_nascimento).toLocaleDateString('pt-BR') : '-';
        const idade = p.data_nascimento ? Math.floor((new Date() - new Date(p.data_nascimento)) / (365.25 * 24 * 60 * 60 * 1000)) : '-';
        const documento = p.documento_tipo && p.documento_numero ? `${p.documento_tipo}: ${p.documento_numero}` : '-';
        
        doc.fontSize(8).fillColor('#000');
        doc.text(p.nome || '-', 50, currentY, { width: colWidths[0] });
        doc.text(dataNasc, 50 + colWidths[0], currentY, { width: colWidths[1], align: 'center' });
        doc.text(String(idade), 50 + colWidths[0] + colWidths[1], currentY, { width: colWidths[2], align: 'center' });
        doc.text(documento, 50 + colWidths[0] + colWidths[1] + colWidths[2], currentY, { width: colWidths[3], align: 'left' });
        
        currentY += 15;
      });
      
      doc.y = currentY;
    }

    doc.moveDown(1.5);
    doc.fontSize(14).fillColor(mondialRed).text('SERVIÇOS CONTRATADOS', { underline: true });
    doc.moveDown(1);

    function desenharCartaoEmbarque(doc, item, passageirosList, yPos) {
      const campos = item.campos_especificos || {};
      
      const primeiroVoo = (campos.voos && campos.voos.length > 0) ? campos.voos[0] : {};
      const origem = primeiroVoo.origem || campos.origem || 'N/A';
      const destino = primeiroVoo.destino || campos.destino || 'N/A';
      const dataPartida = primeiroVoo.data_partida || campos.data_partida || campos.data_ida;
      const horario = primeiroVoo.hora_partida || campos.horario || (dataPartida ? new Date(dataPartida).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'N/A');
      const localizador = campos.localizador_pnr || campos.localizador || campos.codigo_localizador || 'N/A';
      const voo = primeiroVoo.numero_voo || primeiroVoo.voo || campos.numero_voo || campos.voo || '';
      
      const cardWidth = 495;
      const cardHeight = 120;
      const xStart = 50;
      
      doc.roundedRect(xStart, yPos, cardWidth, cardHeight, 8).fillAndStroke(lightGray, mondialRed);
      
      doc.roundedRect(xStart, yPos, cardWidth, 30, 8).fill(mondialRed);
      doc.fontSize(12).fillColor('#FFFFFF').text('BOARDING PASS - CARTÃO DE EMBARQUE', xStart + 10, yPos + 10);
      
      doc.fontSize(8).fillColor('#666').text('PASSAGEIRO(S)', xStart + 15, yPos + 42);
      doc.fontSize(10).fillColor('#000').font('Helvetica-Bold');
      
      const maxPassageiros = 3;
      const passageirosExibir = passageirosList.slice(0, maxPassageiros);
      passageirosExibir.forEach((pax, idx) => {
        doc.text(pax.nome.toUpperCase(), xStart + 15, yPos + 52 + (idx * 10));
      });
      if (passageirosList.length > maxPassageiros) {
        doc.fontSize(8).text(`+${passageirosList.length - maxPassageiros} passageiro(s)`, xStart + 15, yPos + 52 + (maxPassageiros * 10));
      }
      doc.font('Helvetica');
      
      const centerX = xStart + 200;
      doc.fontSize(24).fillColor(mondialDarkRed).font('Helvetica-Bold');
      doc.text(origem, centerX, yPos + 50, { width: 65, align: 'center' });
      
      doc.fontSize(18).fillColor('#000');
      doc.text('✈', centerX + 70, yPos + 54, { width: 20, align: 'center' });
      
      doc.fontSize(24).fillColor(mondialDarkRed);
      doc.text(destino, centerX + 95, yPos + 50, { width: 65, align: 'center' });
      doc.font('Helvetica');
      
      const infoX = xStart + 380;
      doc.fontSize(7).fillColor('#666').text('VOO', infoX, yPos + 42);
      doc.fontSize(10).fillColor('#000').text(voo || '-', infoX, yPos + 50);
      
      doc.fontSize(7).fillColor('#666').text('HORÁRIO', infoX, yPos + 65);
      doc.fontSize(10).fillColor(mondialRed).font('Helvetica-Bold').text(horario, infoX, yPos + 73);
      doc.font('Helvetica');
      
      doc.fontSize(7).fillColor('#666').text('LOCALIZADOR', infoX, yPos + 88);
      doc.fontSize(10).fillColor('#000').font('Helvetica-Bold').text(localizador, infoX, yPos + 96);
      doc.font('Helvetica');
      
      return cardHeight + 15;
    }

    let valorTotal = 0;
    itens.rows.forEach(item => {
      const valor = parseFloat(item.total_venda) || parseFloat(item.preco_venda_unitario) || 0;
      valorTotal += valor;
      
      const isAereo = item.tipo_servico && (
        item.tipo_servico.toLowerCase().includes('aéreo') || 
        item.tipo_servico.toLowerCase().includes('aereo') ||
        item.tipo_servico.toLowerCase().includes('voo') ||
        item.tipo_servico.toLowerCase().includes('passagem')
      );
      
      if (isAereo) {
        const passageirosVinculados = item.passageiros_vinculados || [];
        const passageirosList = passageirosComDocumento.filter(p => 
          passageirosVinculados.includes(p.id)
        );
        
        if (passageirosList.length === 0 && passageirosComDocumento.length > 0) {
          passageirosList.push(...passageirosComDocumento);
        }
        
        if (doc.y > 650) {
          doc.addPage();
        }
        
        const alturaUsada = desenharCartaoEmbarque(doc, item, passageirosList, doc.y);
        doc.moveDown(alturaUsada / 12);
        
        doc.fontSize(9).fillColor('#666');
        doc.text(`${item.descricao || 'Passagem aérea'} - ${item.fornecedor_nome || 'Cia Aérea'} - R$ ${valor.toFixed(2)}`, 50);
        doc.moveDown(0.8);
      } else {
        doc.fontSize(10).fillColor('#000').font('Helvetica-Bold');
        doc.text(`• ${item.tipo_servico}: ${item.descricao || '-'} - ${item.fornecedor_nome || '-'} - R$ ${valor.toFixed(2)}`);
        doc.font('Helvetica');
        
        const detalhesEspecificos = formatarCamposEspecificos(item);
        if (detalhesEspecificos) {
          doc.fontSize(9).fillColor('#666').text(detalhesEspecificos);
        }
        
        const passageirosVinculados = item.passageiros_vinculados || [];
        if (passageirosVinculados.length > 0) {
          const passageirosList = passageirosComDocumento.filter(p => 
            passageirosVinculados.includes(p.id)
          );
          
          if (passageirosList.length > 0) {
            doc.fontSize(9).fillColor('#666').text(`   Passageiros:`, { continued: false });
            passageirosList.forEach(pax => {
              doc.text(`     • ${pax.nome}`, { continued: false });
            });
          }
        }
        
        doc.fillColor('#000');
        doc.moveDown(0.8);
      }
    });

    doc.moveDown();
    doc.fontSize(12).fillColor(mondialRed).font('Helvetica-Bold').text(`VALOR TOTAL: R$ ${valorTotal.toFixed(2)}`, { align: 'right' });
    doc.font('Helvetica');

    if (clausulas.rows.length > 0) {
      if (doc.y > 600) {
        doc.addPage();
      }
      
      doc.moveDown();
      doc.fontSize(14).fillColor(mondialRed).text('CLÁUSULAS E CONDIÇÕES GERAIS', { underline: true });
      doc.moveDown(0.5);

      const clausulasPorTopico = {};
      clausulas.rows.forEach(c => {
        if (!clausulasPorTopico[c.topico]) {
          clausulasPorTopico[c.topico] = [];
        }
        clausulasPorTopico[c.topico].push(c);
      });

      Object.entries(clausulasPorTopico).forEach(([topico, items]) => {
        if (doc.y > 700) {
          doc.addPage();
        }
        
        doc.fontSize(11).fillColor(mondialRed).font('Helvetica-Bold').text(topico);
        doc.font('Helvetica');
        doc.moveDown(0.3);
        doc.fontSize(9).fillColor('#000');
        items.forEach(c => {
          doc.text(`• ${c.texto}`, { align: 'justify' });
          doc.moveDown(0.3);
        });
        doc.moveDown(0.5);
      });
    }

    if (doc.y > 680) {
      doc.addPage();
    }

    doc.moveDown(3);
    doc.fontSize(10).fillColor('#000');

    const hasAssinaturas = assinaturaDigital.rows.length > 0 && 
                          assinaturaDigital.rows[0].assinatura_cliente && 
                          assinaturaDigital.rows[0].assinatura_diretor;

    if (hasAssinaturas) {
      const assinatura = assinaturaDigital.rows[0];
      
      const assinaturaClienteBuffer = Buffer.from(assinatura.assinatura_cliente.replace(/^data:image\/\w+;base64,/, ''), 'base64');
      const assinaturaDiretorBuffer = Buffer.from(assinatura.assinatura_diretor.replace(/^data:image\/\w+;base64,/, ''), 'base64');

      const yPos = doc.y;
      
      doc.image(assinaturaClienteBuffer, 350, yPos, { width: 150, height: 60 });
      doc.fontSize(8).fillColor('#666');
      if (assinatura.data_assinatura_cliente) {
        const dataFormatada = new Date(assinatura.data_assinatura_cliente).toLocaleString('pt-BR');
        doc.text(`Assinado em: ${dataFormatada}`, 350, yPos + 65, { width: 150, align: 'center' });
      }
      doc.fontSize(10).fillColor('#000');
      doc.text(vendaData.pagante_nome || 'Cliente', 350, yPos + 80, { width: 150, align: 'center' });
      
      doc.image(assinaturaDiretorBuffer, 100, yPos, { width: 150, height: 60 });
      doc.fontSize(8).fillColor('#666');
      if (assinatura.data_assinatura_diretor) {
        const dataFormatada = new Date(assinatura.data_assinatura_diretor).toLocaleString('pt-BR');
        doc.text(`Assinado em: ${dataFormatada}`, 100, yPos + 65, { width: 150, align: 'center' });
      }
      doc.fontSize(10).fillColor('#000');
      doc.text('Mondial Turismo', 100, yPos + 80, { width: 150, align: 'center' });
    } else {
      doc.text('_____________________________________', 100, doc.y, { width: 150, align: 'center' });
      doc.text('Mondial Turismo', 100, doc.y + 5, { width: 150, align: 'center' });
      
      doc.text('_____________________________________', 350, doc.y - 20, { width: 150, align: 'center' });
      doc.text(vendaData.pagante_nome || 'Cliente', 350, doc.y + 5, { width: 150, align: 'center' });
    }

    doc.end();
  } catch (error) {
    console.error('Erro ao gerar PDF:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/fornecedor/:fornecedorId/custo', requireAuth, async (req, res) => {
  try {
    const { id, fornecedorId } = req.params;
    const { cargo, id: usuarioId } = req.usuario;
    
    const { filtro, params } = aplicarFiltroHierarquico(cargo, usuarioId, 'v');
    const whereClause = filtro || 'WHERE 1=1';
    
    const vendaCheck = await db.query(`
      SELECT id FROM vendas v
      ${whereClause} AND v.id = $${params.length + 1}
    `, [...params, id]);
    
    if (vendaCheck.rows.length === 0) {
      return res.status(403).json({ error: 'Acesso negado a esta venda' });
    }
    
    const result = await db.query(`
      SELECT COALESCE(SUM(total_custo), 0) as custo_total
      FROM venda_itens
      WHERE venda_id = $1 AND fornecedor_id = $2
    `, [id, fornecedorId]);
    
    res.json({
      custo_total: parseFloat(result.rows[0].custo_total || 0)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/contratos/upload', requireAuth, uploadContrato.single('contrato'), async (req, res) => {
  try {
    const { id: vendaId } = req.params;
    const { tipo_contrato } = req.body;
    
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo enviado' });
    }
    
    if (!tipo_contrato || !['agencia', 'fornecedor'].includes(tipo_contrato)) {
      await fs.unlink(req.file.path);
      return res.status(400).json({ error: 'Tipo de contrato inválido. Use "agencia" ou "fornecedor"' });
    }
    
    const caminhoRelativo = `/uploads/contratos/${path.basename(req.file.path)}`;
    const campo = tipo_contrato === 'agencia' ? 'contrato_agencia_url' : 'contrato_fornecedor_url';
    
    const vendaCheck = await db.query('SELECT id FROM vendas WHERE id = $1', [vendaId]);
    if (vendaCheck.rows.length === 0) {
      await fs.unlink(req.file.path);
      return res.status(404).json({ error: 'Venda não encontrada' });
    }
    
    const result = await db.query(`
      UPDATE vendas 
      SET ${campo} = $1, updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING id, contrato_agencia_url, contrato_fornecedor_url
    `, [caminhoRelativo, vendaId]);
    
    const tituloContrato = tipo_contrato === 'agencia' ? 'Contrato de Agência' : 'Contrato do Fornecedor';
    
    await db.query(`
      INSERT INTO venda_anexos (
        venda_id, nome_arquivo, nome_original, caminho_arquivo, 
        tamanho_bytes, tipo_mime, visibilidade, observacoes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [
      vendaId,
      path.basename(req.file.path),
      req.file.originalname,
      caminhoRelativo,
      req.file.size,
      req.file.mimetype,
      'interno',
      tituloContrato
    ]);
    
    res.json({
      message: 'Contrato enviado com sucesso',
      venda: result.rows[0]
    });
  } catch (error) {
    if (req.file) {
      try {
        await fs.unlink(req.file.path);
      } catch (unlinkError) {
        console.error('Erro ao deletar arquivo:', unlinkError);
      }
    }
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/contratos/status', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    // Buscar informações da venda e verificar se algum fornecedor exige contrato
    const result = await db.query(`
      SELECT 
        v.contrato_agencia_url,
        v.contrato_fornecedor_url,
        v.contrato_dispensado,
        v.dispensado_por,
        v.dispensado_em,
        (SELECT COUNT(*) FROM venda_comissoes WHERE venda_id = $1) as total_comissoes,
        COALESCE(
          (SELECT bool_or(f.exige_contrato)
           FROM venda_itens vi
           LEFT JOIN fornecedores f ON vi.fornecedor_id = f.id
           WHERE vi.venda_id = $1),
          false
        ) as algum_fornecedor_exige_contrato
      FROM vendas v
      WHERE v.id = $1
    `, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }
    
    const venda = result.rows[0];
    
    // Verificar assinaturas digitais
    const assinaturasResult = await db.query(`
      SELECT status, assinatura_cliente, assinatura_diretor
      FROM assinaturas_contratos
      WHERE venda_id = $1 AND status = 'completo'
      ORDER BY created_at DESC
      LIMIT 1
    `, [id]);
    
    const assinaturasCompletas = assinaturasResult.rows.length > 0 && 
      assinaturasResult.rows[0].assinatura_cliente && 
      assinaturasResult.rows[0].assinatura_diretor;
    
    const contratos_completos = venda.contrato_dispensado || assinaturasCompletas;
    
    res.json({
      contrato_dispensado: venda.contrato_dispensado,
      dispensado_em: venda.dispensado_em,
      assinaturas_digitais_completas: assinaturasCompletas,
      contratos_completos: contratos_completos,
      total_comissoes: venda.total_comissoes
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id/contratos/:tipo', requireAuth, async (req, res) => {
  try {
    const { id, tipo } = req.params;
    
    if (!['agencia', 'fornecedor'].includes(tipo)) {
      return res.status(400).json({ error: 'Tipo de contrato inválido' });
    }
    
    const usuarioCargo = req.session?.usuarioCargo?.toLowerCase();
    const ehDiretor = usuarioCargo === 'diretor';
    
    const comissoesCheck = await db.query(`
      SELECT COUNT(*) as total FROM venda_comissoes WHERE venda_id = $1
    `, [id]);
    
    if (parseInt(comissoesCheck.rows[0].total) > 0 && !ehDiretor) {
      return res.status(400).json({ 
        error: 'Não é possível excluir contrato após cadastrar comissões' 
      });
    }
    
    const campo = tipo === 'agencia' ? 'contrato_agencia_url' : 'contrato_fornecedor_url';
    
    const vendaResult = await db.query(`
      SELECT ${campo} as contrato_url FROM vendas WHERE id = $1
    `, [id]);
    
    if (vendaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Venda não encontrada' });
    }
    
    const contratoUrl = vendaResult.rows[0].contrato_url;
    
    if (contratoUrl) {
      const caminhoArquivo = path.join(__dirname, '../..', contratoUrl);
      
      try {
        await fs.unlink(caminhoArquivo);
        
        await db.query(`
          DELETE FROM venda_anexos 
          WHERE venda_id = $1 AND caminho_arquivo = $2
        `, [id, contratoUrl]);
        
        await db.query(`
          UPDATE vendas 
          SET ${campo} = NULL, updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
        `, [id]);
        
      } catch (unlinkError) {
        if (unlinkError.code === 'ENOENT') {
          await db.query(`
            DELETE FROM venda_anexos 
            WHERE venda_id = $1 AND caminho_arquivo = $2
          `, [id, contratoUrl]);
          
          await db.query(`
            UPDATE vendas 
            SET ${campo} = NULL, updated_at = CURRENT_TIMESTAMP
            WHERE id = $1
          `, [id]);
        } else {
          console.error('Erro ao deletar arquivo físico:', unlinkError);
          return res.status(500).json({ 
            error: 'Erro ao excluir arquivo físico do contrato. Tente novamente.' 
          });
        }
      }
    } else {
      await db.query(`
        UPDATE vendas 
        SET ${campo} = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
      `, [id]);
    }
    
    res.json({ message: 'Contrato excluído com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/dispensar-contrato', requireAuth, async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const vendaId = req.params.id;
    const usuarioId = req.usuarioId;
    const cargo = req.usuarioCargo?.toLowerCase() || '';
    
    if (cargo !== 'diretor') {
      return res.status(403).json({ 
        error: 'Apenas diretores podem dispensar contratos' 
      });
    }
    
    await client.query('BEGIN');
    
    const vendaCheck = await client.query('SELECT id FROM vendas WHERE id = $1', [vendaId]);
    if (vendaCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Venda não encontrada' });
    }
    
    const result = await client.query(`
      UPDATE vendas 
      SET contrato_dispensado = TRUE,
          dispensado_por = $1,
          dispensado_em = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING id, contrato_dispensado, dispensado_por, dispensado_em
    `, [usuarioId, vendaId]);
    
    await client.query('COMMIT');
    
    res.json({
      success: true,
      message: 'Contrato dispensado com sucesso',
      venda: result.rows[0]
    });
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao dispensar contrato:', error);
    res.status(500).json({ error: 'Erro ao dispensar contrato' });
  } finally {
    client.release();
  }
});

router.get('/:id/total-taxas', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.query(`
      SELECT COALESCE(SUM(valor_taxa), 0) as total
      FROM taxas_cartao
      WHERE venda_id = $1
    `, [id]);
    
    res.json({
      total: parseFloat(result.rows[0].total || 0)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
