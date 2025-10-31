const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { aplicarFiltroHierarquicoAND } = require('../middleware/permissions');

router.get('/', requireAuth, async (req, res) => {
  try {
    const { cargo, id: usuarioId } = req.usuario;
    const { filtro, params } = aplicarFiltroHierarquicoAND(cargo, usuarioId, 'v', 1);
    
    const hoje = new Date();
    const em2Dias = new Date();
    em2Dias.setDate(hoje.getDate() + 2);

    const proximasViagens = await db.pool.query(
      `SELECT COUNT(*) as count
       FROM vendas v
       WHERE v.data_inicio_viagem >= CURRENT_DATE
       AND v.data_inicio_viagem <= CURRENT_DATE + INTERVAL '2 days'
       AND v.status NOT IN ('cancelada', 'reembolsada')
       ${filtro}`,
      params
    );

    const proximosRetornos = await db.pool.query(
      `SELECT COUNT(*) as count
       FROM vendas v
       WHERE v.data_fim_viagem >= CURRENT_DATE
       AND v.data_fim_viagem <= CURRENT_DATE + INTERVAL '2 days'
       AND v.status NOT IN ('cancelada', 'reembolsada', 'concluida')
       ${filtro}`,
      params
    );

    const comissoesPendentes = await db.pool.query(
      `SELECT COALESCE(SUM(cp.valor), 0) as total
       FROM contas_pagar cp
       LEFT JOIN vendas v ON cp.venda_id = v.id
       WHERE cp.tipo_origem = 'agencia_vendedor'
       AND cp.status IN ('pendente', 'parcial')
       ${filtro.replace(/v\./g, 'v.')}`,
      params
    );

    const vencimentosProximos = await db.pool.query(
      `SELECT COUNT(*) as count
       FROM (
         SELECT cr.id FROM contas_receber cr
         LEFT JOIN vendas v ON cr.venda_id = v.id
         WHERE cr.data_vencimento <= CURRENT_DATE + INTERVAL '3 days'
         AND cr.status != 'liquidado'
         ${filtro}
         UNION ALL
         SELECT cp.id FROM contas_pagar cp
         LEFT JOIN vendas v ON cp.venda_id = v.id
         WHERE cp.data_vencimento <= CURRENT_DATE + INTERVAL '3 days'
         AND cp.status != 'liquidado'
         ${filtro}
       ) as combined`,
      params
    );

    const totalNotificacoes = 
      parseInt(proximasViagens.rows[0].count) +
      parseInt(proximosRetornos.rows[0].count) +
      parseInt(vencimentosProximos.rows[0].count);

    res.json({
      proximasViagens: parseInt(proximasViagens.rows[0].count),
      comissoesPendentes: parseFloat(comissoesPendentes.rows[0].total),
      proximosRetornos: parseInt(proximosRetornos.rows[0].count),
      notificacoes: totalNotificacoes
    });
  } catch (error) {
    console.error('Erro ao buscar widgets:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/proximas-viagens', requireAuth, async (req, res) => {
  try {
    const { cargo, id: usuarioId } = req.usuario;
    const { filtro, params } = aplicarFiltroHierarquicoAND(cargo, usuarioId, 'v');
    
    const result = await db.pool.query(
      `SELECT 
        v.id,
        v.numero_venda,
        v.data_inicio_viagem,
        v.total_venda as valor_total,
        p.nome as pagante_nome
       FROM vendas v
       LEFT JOIN pessoas p ON v.pagante_id = p.id
       WHERE v.data_inicio_viagem >= CURRENT_DATE
       AND v.data_inicio_viagem <= CURRENT_DATE + INTERVAL '2 days'
       AND v.status NOT IN ('cancelada', 'reembolsada')
       ${filtro}
       ORDER BY v.data_inicio_viagem`,
      params
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar próximas viagens:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/proximos-retornos', requireAuth, async (req, res) => {
  try {
    const { cargo, id: usuarioId } = req.usuario;
    const { filtro, params } = aplicarFiltroHierarquicoAND(cargo, usuarioId, 'v');
    
    const result = await db.pool.query(
      `SELECT 
        v.id,
        v.numero_venda,
        v.data_fim_viagem,
        v.total_venda as valor_total,
        p.nome as pagante_nome
       FROM vendas v
       LEFT JOIN pessoas p ON v.pagante_id = p.id
       WHERE v.data_fim_viagem >= CURRENT_DATE
       AND v.data_fim_viagem <= CURRENT_DATE + INTERVAL '2 days'
       AND v.status NOT IN ('cancelada', 'reembolsada', 'concluida')
       ${filtro}
       ORDER BY v.data_fim_viagem`,
      params
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar próximos retornos:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/comissoes-pendentes', requireAuth, async (req, res) => {
  try {
    const { cargo, id: usuarioId } = req.usuario;
    const cargoLower = (cargo || '').toLowerCase();
    
    let filtroComissao = '';
    let params = [];
    
    if (cargoLower === 'vendedor') {
      filtroComissao = `AND (
        cp.vendedor_id = $1 
        OR vc.usuario_id = $1 
        OR vc.pessoa_id IN (SELECT id FROM pessoas WHERE usuario_responsavel_id = $1)
      )`;
      params = [usuarioId];
    } else if (cargoLower === 'supervisor') {
      filtroComissao = `AND (
        cp.vendedor_id IN (SELECT id FROM usuarios WHERE supervisor_id = $1)
        OR vc.usuario_id IN (SELECT id FROM usuarios WHERE supervisor_id = $1)
        OR cp.vendedor_id = $1
        OR vc.usuario_id = $1
      )`;
      params = [usuarioId];
    }
    
    const result = await db.pool.query(
      `SELECT 
        cp.id,
        cp.descricao,
        cp.valor,
        cp.saldo_em_aberto,
        cp.data_vencimento,
        cp.id as conta_pagar_id,
        cp.venda_id as venda_id,
        COALESCE(vc.tipo, 'comissao') as tipo,
        CASE 
          WHEN vc.usuario_id IS NOT NULL THEN CAST(vc.usuario_id AS TEXT)
          WHEN cp.vendedor_id IS NOT NULL THEN CAST(cp.vendedor_id AS TEXT)
          WHEN vc.pessoa_id IS NOT NULL THEN CONCAT('pessoa_', vc.pessoa_id)
          ELSE 'sem_id'
        END as beneficiario_id,
        COALESCE(u2.nome, u.nome, p.nome, 'Beneficiário não identificado') as beneficiario_nome,
        COALESCE(u2.cargo, u.cargo) as cargo,
        v.numero_venda as venda_numero
       FROM contas_pagar cp
       LEFT JOIN venda_comissoes vc ON cp.id = vc.conta_pagar_id
       LEFT JOIN usuarios u ON cp.vendedor_id = u.id
       LEFT JOIN usuarios u2 ON vc.usuario_id = u2.id
       LEFT JOIN pessoas p ON vc.pessoa_id = p.id
       LEFT JOIN vendas v ON cp.venda_id = v.id
       WHERE cp.tipo_origem = 'agencia_vendedor'
       AND cp.status IN ('pendente', 'parcial')
       ${filtroComissao}
       ORDER BY COALESCE(vc.tipo, 'comissao'), COALESCE(u2.nome, u.nome, p.nome), cp.data_vencimento`,
      params
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar comissões pendentes:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/notificacoes', async (req, res) => {
  try {
    // TODO: Quando implementar autenticação, aplicar filtros hierárquicos em todas as queries abaixo
    // Por enquanto, mostra TODAS as notificações da empresa
    
    const notificacoes = [];

    const proximasViagens = await db.pool.query(
      `SELECT 
        v.id,
        v.numero_venda,
        v.data_inicio_viagem,
        p.nome as pagante_nome
       FROM vendas v
       LEFT JOIN pessoas p ON v.pagante_id = p.id
       WHERE v.data_inicio_viagem >= CURRENT_DATE
       AND v.data_inicio_viagem <= CURRENT_DATE + INTERVAL '2 days'
       AND v.status NOT IN ('Cancelado', 'Reembolsado')
       ORDER BY v.data_inicio_viagem`
    );

    proximasViagens.rows.forEach(v => {
      const diasRestantes = Math.ceil((new Date(v.data_inicio_viagem) - new Date()) / (1000 * 60 * 60 * 24));
      notificacoes.push({
        tipo: 'viagem',
        titulo: `Viagem ${v.numero_venda} se inicia em breve`,
        mensagem: `Cliente: ${v.pagante_nome} - Início: ${new Date(v.data_inicio_viagem).toLocaleDateString('pt-BR')}`,
        data: diasRestantes === 0 ? 'Hoje' : diasRestantes === 1 ? 'Amanhã' : `Em ${diasRestantes} dias`
      });
    });

    const proximosRetornos = await db.pool.query(
      `SELECT 
        v.id,
        v.numero_venda,
        v.data_fim_viagem,
        p.nome as pagante_nome
       FROM vendas v
       LEFT JOIN pessoas p ON v.pagante_id = p.id
       WHERE v.data_fim_viagem >= CURRENT_DATE
       AND v.data_fim_viagem <= CURRENT_DATE + INTERVAL '2 days'
       AND v.status NOT IN ('Cancelado', 'Reembolsado', 'Concluído')
       ORDER BY v.data_fim_viagem`
    );

    proximosRetornos.rows.forEach(v => {
      const diasRestantes = Math.ceil((new Date(v.data_fim_viagem) - new Date()) / (1000 * 60 * 60 * 24));
      notificacoes.push({
        tipo: 'retorno',
        titulo: `Retorno da viagem ${v.numero_venda}`,
        mensagem: `Cliente: ${v.pagante_nome} - Retorno: ${new Date(v.data_fim_viagem).toLocaleDateString('pt-BR')}`,
        data: diasRestantes === 0 ? 'Hoje' : diasRestantes === 1 ? 'Amanhã' : `Em ${diasRestantes} dias`
      });
    });

    const vencimentosReceitas = await db.pool.query(
      `SELECT 
        cr.id,
        cr.descricao,
        cr.valor,
        cr.data_vencimento,
        p.nome as pessoa_nome
       FROM contas_receber cr
       LEFT JOIN pessoas p ON cr.pessoa_id = p.id
       WHERE cr.data_vencimento <= CURRENT_DATE + INTERVAL '3 days'
       AND cr.status != 'liquidado'
       ORDER BY cr.data_vencimento`
    );

    vencimentosReceitas.rows.forEach(cr => {
      const diasRestantes = Math.ceil((new Date(cr.data_vencimento) - new Date()) / (1000 * 60 * 60 * 24));
      const status = diasRestantes < 0 ? 'VENCIDO' : diasRestantes === 0 ? 'Vence hoje' : diasRestantes === 1 ? 'Vence amanhã' : `Vence em ${diasRestantes} dias`;
      notificacoes.push({
        tipo: 'vencimento',
        titulo: `Conta a receber ${diasRestantes < 0 ? 'vencida' : 'a vencer'}`,
        mensagem: `${cr.pessoa_nome || cr.descricao} - R$ ${parseFloat(cr.valor).toFixed(2).replace('.', ',')}`,
        data: status
      });
    });

    const vencimentosDespesas = await db.pool.query(
      `SELECT 
        cp.id,
        cp.descricao,
        cp.valor,
        cp.data_vencimento,
        f.nome as fornecedor_nome,
        u.nome as usuario_nome
       FROM contas_pagar cp
       LEFT JOIN fornecedores f ON cp.fornecedor_id = f.id
       LEFT JOIN usuarios u ON cp.vendedor_id = u.id
       WHERE cp.data_vencimento <= CURRENT_DATE + INTERVAL '3 days'
       AND cp.status != 'liquidado'
       ORDER BY cp.data_vencimento`
    );

    vencimentosDespesas.rows.forEach(cp => {
      const diasRestantes = Math.ceil((new Date(cp.data_vencimento) - new Date()) / (1000 * 60 * 60 * 24));
      const status = diasRestantes < 0 ? 'VENCIDO' : diasRestantes === 0 ? 'Vence hoje' : diasRestantes === 1 ? 'Vence amanhã' : `Vence em ${diasRestantes} dias`;
      const destinatario = cp.fornecedor_nome || cp.usuario_nome || cp.descricao;
      notificacoes.push({
        tipo: 'vencimento',
        titulo: `Conta a pagar ${diasRestantes < 0 ? 'vencida' : 'a vencer'}`,
        mensagem: `${destinatario} - R$ ${parseFloat(cp.valor).toFixed(2).replace('.', ',')}`,
        data: status
      });
    });

    notificacoes.sort((a, b) => {
      if (a.data === 'VENCIDO') return -1;
      if (b.data === 'VENCIDO') return 1;
      if (a.data === 'Hoje') return -1;
      if (b.data === 'Hoje') return 1;
      if (a.data === 'Amanhã') return -1;
      if (b.data === 'Amanhã') return 1;
      return 0;
    });

    res.json(notificacoes);
  } catch (error) {
    console.error('Erro ao buscar notificações:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/ranking-vendedores', requireAuth, async (req, res) => {
  try {
    const usuarioId = req.usuario.id;
    const usuarioCargo = req.usuario.cargo ? req.usuario.cargo.toLowerCase() : '';
    
    const hoje = new Date();
    const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    const inicioProximoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1);

    let filtroUsuarios = '';
    let params = [inicioMes, inicioProximoMes];
    
    if (usuarioCargo === 'vendedor') {
      filtroUsuarios = 'AND u.id = $3';
      params.push(usuarioId);
    } else if (usuarioCargo === 'supervisor') {
      filtroUsuarios = 'AND (u.supervisor_id = $3 OR u.id = $3)';
      params.push(usuarioId);
    }

    const result = await db.pool.query(
      `SELECT 
        u.id,
        u.nome,
        COUNT(v.id) as total_vendas,
        COALESCE(SUM(v.markup_valor), 0) as total_lucro,
        COALESCE(SUM(v.total_venda), 0) as total_bruto
       FROM usuarios u
       LEFT JOIN vendas v ON u.id = v.vendedor_id 
         AND v.data_venda >= $1 
         AND v.data_venda < $2
         AND v.status NOT IN ('cancelada', 'reembolsada')
       WHERE u.cargo IS NOT NULL
       ${filtroUsuarios}
       GROUP BY u.id, u.nome
       HAVING COUNT(v.id) > 0
       ORDER BY total_lucro DESC
       LIMIT 10`,
      params
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Erro ao buscar ranking de vendedores:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
