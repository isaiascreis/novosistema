const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

// Endpoint específico para busca rápida de pessoas por nome ou CPF
router.get('/buscar', requireAuth, async (req, res) => {
  try {
    const { termo } = req.query;
    
    console.log('🔍 [BUSCAR PESSOAS] Termo recebido:', termo);
    
    if (!termo || termo.trim().length < 2) {
      console.log('⚠️ [BUSCAR PESSOAS] Termo vazio ou muito curto, retornando array vazio');
      return res.json([]);
    }
    
    const termoLimpo = termo.trim();
    const cpfLimpo = termoLimpo.replace(/[^0-9]/g, '');
    
    console.log('🔍 [BUSCAR PESSOAS] Termo limpo:', termoLimpo);
    console.log('🔍 [BUSCAR PESSOAS] CPF limpo:', cpfLimpo);
    
    // Buscar por nome OU CPF (somente se houver números)
    let query;
    let params;
    
    if (cpfLimpo.length > 0) {
      // Se tem números, busca por nome OU CPF
      query = `
        SELECT 
          id,
          nome,
          cpf_cnpj,
          telefone,
          email,
          data_nascimento,
          EXTRACT(YEAR FROM AGE(CURRENT_DATE, data_nascimento))::int AS idade
        FROM pessoas
        WHERE 
          nome ILIKE $1
          OR REGEXP_REPLACE(cpf_cnpj, '[^0-9]', '', 'g') LIKE $2
        ORDER BY nome
        LIMIT 20
      `;
      params = [`%${termoLimpo}%`, `%${cpfLimpo}%`];
      console.log('🔍 [BUSCAR PESSOAS] Buscando por nome E CPF:', params);
    } else {
      // Se não tem números, busca SOMENTE por nome
      query = `
        SELECT 
          id,
          nome,
          cpf_cnpj,
          telefone,
          email,
          data_nascimento,
          EXTRACT(YEAR FROM AGE(CURRENT_DATE, data_nascimento))::int AS idade
        FROM pessoas
        WHERE 
          nome ILIKE $1
        ORDER BY nome
        LIMIT 20
      `;
      params = [`%${termoLimpo}%`];
      console.log('🔍 [BUSCAR PESSOAS] Buscando SOMENTE por nome:', params);
    }
    
    const result = await db.query(query, params);
    
    console.log('✅ [BUSCAR PESSOAS] Resultados encontrados:', result.rows.length);
    
    res.json(result.rows);
  } catch (error) {
    console.error('❌ [BUSCAR PESSOAS] Erro:', error);
    res.status(500).json({ error: 'Erro ao buscar pessoas' });
  }
});


router.get('/', requireAuth, async (req, res) => {
  try {
    const { tipo, nome, cpf, telefone, ids } = req.query;
    const usuarioLogado = req.usuario;
    const cargoNorm = usuarioLogado.cargo ? usuarioLogado.cargo.toLowerCase() : '';
    
    const whereClauses = [];
    const params = [];
    let paramCount = 0;
    
    if (ids) {
      const idsArray = ids.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id));
      if (idsArray.length > 0) {
        paramCount++;
        params.push(idsArray);
        whereClauses.push(`p.id = ANY($${paramCount})`);
      }
    }
    
    if (nome) {
      paramCount++;
      params.push(`%${nome}%`);
      whereClauses.push(`p.nome ILIKE $${paramCount}`);
    }
    
    if (cpf) {
      paramCount++;
      params.push(`%${cpf}%`);
      whereClauses.push(`REGEXP_REPLACE(p.cpf_cnpj, '[^0-9]', '', 'g') ILIKE $${paramCount}`);
    }
    
    if (telefone) {
      paramCount++;
      params.push(`%${telefone}%`);
      whereClauses.push(`REGEXP_REPLACE(p.telefone, '[^0-9]', '', 'g') ILIKE $${paramCount}`);
    }

    if (cargoNorm === 'vendedor') {
      paramCount++;
      params.push(usuarioLogado.id);
      whereClauses.push(`(p.usuario_atribuido_id = $${paramCount} OR p.usuario_atribuido_id IS NULL)`);
    } else if (cargoNorm === 'supervisor') {
      paramCount++;
      params.push(usuarioLogado.id);
      whereClauses.push(`(p.usuario_atribuido_id IN (
        SELECT id FROM usuarios 
        WHERE supervisor_id = $${paramCount} OR id = $${paramCount}
      ) OR p.usuario_atribuido_id IS NULL)`);
    }
    
    const whereClause = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    
    let query = `
      SELECT DISTINCT p.*,
        ARRAY_AGG(DISTINCT vp.papel) FILTER (WHERE vp.papel IS NOT NULL) as papeis,
        u.nome as usuario_responsavel_nome,
        u.cargo as usuario_responsavel_cargo
      FROM pessoas p
      LEFT JOIN venda_pessoas vp ON p.id = vp.pessoa_id
      LEFT JOIN usuarios u ON p.usuario_atribuido_id = u.id
      ${whereClause}
      GROUP BY p.id, u.nome, u.cargo
    `;
    
    if (tipo === 'pagantes') {
      query += ` HAVING 'pagante' = ANY(ARRAY_AGG(DISTINCT vp.papel)) OR 'pagante_passageiro' = ANY(ARRAY_AGG(DISTINCT vp.papel))`;
    } else if (tipo === 'passageiros') {
      query += ` HAVING 'passageiro' = ANY(ARRAY_AGG(DISTINCT vp.papel)) OR 'pagante_passageiro' = ANY(ARRAY_AGG(DISTINCT vp.papel))`;
    } else if (tipo === 'corporativo') {
      query += ` HAVING p.is_corporativo = true`;
    }
    
    query += ` ORDER BY p.id DESC`;
    
    const result = await db.query(query, params);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', requireAuth, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT p.*,
        ARRAY_AGG(DISTINCT vp.papel) FILTER (WHERE vp.papel IS NOT NULL) as papeis,
        u.nome as usuario_responsavel_nome,
        u.cargo as usuario_responsavel_cargo
      FROM pessoas p
      LEFT JOIN venda_pessoas vp ON p.id = vp.pessoa_id
      LEFT JOIN usuarios u ON p.usuario_atribuido_id = u.id
      WHERE p.id = $1
      GROUP BY p.id, u.nome, u.cargo
    `, [req.params.id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pessoa não encontrada' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const {
      nome,
      cpf_cnpj,
      data_nascimento,
      sexo,
      email,
      telefone,
      endereco,
      passaporte_numero,
      passaporte_validade,
      passaporte_pais,
      vistos,
      rg,
      preferencias_bagagem,
      preferencias_assento,
      preferencias_alimentacao,
      preferencias_assistencia,
      programas_fidelidade,
      is_corporativo,
      razao_social,
      cnpj_empresa,
      contrato,
      aprovadores,
      observacoes
    } = req.body;
    
    const result = await db.query(
      `INSERT INTO pessoas (
        nome, cpf_cnpj, data_nascimento, sexo, email, telefone, endereco,
        passaporte_numero, passaporte_validade, passaporte_pais, vistos, rg,
        preferencias_bagagem, preferencias_assento, preferencias_alimentacao, preferencias_assistencia,
        programas_fidelidade,
        is_corporativo, razao_social, cnpj_empresa, contrato, aprovadores,
        observacoes
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23
      ) RETURNING *`,
      [
        nome, cpf_cnpj, data_nascimento, sexo, email, telefone, endereco,
        passaporte_numero, passaporte_validade, passaporte_pais, vistos, rg,
        preferencias_bagagem, preferencias_assento, preferencias_alimentacao, preferencias_assistencia,
        JSON.stringify(programas_fidelidade || []),
        is_corporativo || false, razao_social, cnpj_empresa, contrato, aprovadores,
        observacoes
      ]
    );
    
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', requireAuth, async (req, res) => {
  try {
    // Se vem apenas o campo nome, fazer update simples
    if (req.body.nome && Object.keys(req.body).length === 1) {
      const result = await db.query(
        `UPDATE pessoas SET nome = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *`,
        [req.body.nome, req.params.id]
      );
      
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Pessoa não encontrada' });
      }
      return res.json(result.rows[0]);
    }
    
    // Update completo
    const {
      nome,
      cpf_cnpj,
      data_nascimento,
      sexo,
      email,
      telefone,
      endereco,
      passaporte_numero,
      passaporte_validade,
      passaporte_pais,
      vistos,
      rg,
      preferencias_bagagem,
      preferencias_assento,
      preferencias_alimentacao,
      preferencias_assistencia,
      programas_fidelidade,
      is_corporativo,
      razao_social,
      cnpj_empresa,
      contrato,
      aprovadores,
      observacoes
    } = req.body;
    
    const result = await db.query(
      `UPDATE pessoas SET
        nome = $1, cpf_cnpj = $2, data_nascimento = $3, sexo = $4, email = $5, telefone = $6, endereco = $7,
        passaporte_numero = $8, passaporte_validade = $9, passaporte_pais = $10, vistos = $11, rg = $12,
        preferencias_bagagem = $13, preferencias_assento = $14, preferencias_alimentacao = $15, preferencias_assistencia = $16,
        programas_fidelidade = $17,
        is_corporativo = $18, razao_social = $19, cnpj_empresa = $20, contrato = $21, aprovadores = $22,
        observacoes = $23,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $24 RETURNING *`,
      [
        nome, cpf_cnpj, data_nascimento, sexo, email, telefone, endereco,
        passaporte_numero, passaporte_validade, passaporte_pais, vistos, rg,
        preferencias_bagagem, preferencias_assento, preferencias_alimentacao, preferencias_assistencia,
        JSON.stringify(programas_fidelidade || []),
        is_corporativo || false, razao_social, cnpj_empresa, contrato, aprovadores,
        observacoes,
        req.params.id
      ]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pessoa não encontrada' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await db.query('DELETE FROM pessoas WHERE id = $1 RETURNING *', [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pessoa não encontrada' });
    }
    res.json({ message: 'Pessoa excluída com sucesso' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/perfil', requireAuth, async (req, res) => {
  try {
    const pessoaId = req.params.id;
    
    const pessoaResult = await db.query(`
      SELECT p.*, p.created_at as data_cadastro,
        u.nome as usuario_responsavel_nome,
        u.cargo as usuario_responsavel_cargo
      FROM pessoas p
      LEFT JOIN usuarios u ON p.usuario_atribuido_id = u.id
      WHERE p.id = $1
    `, [pessoaId]);
    
    if (pessoaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Pessoa não encontrada' });
    }
    
    const pessoa = pessoaResult.rows[0];
    
    const reservasResult = await db.query(`
      SELECT 
        v.id,
        v.numero_venda,
        v.status,
        v.data_inicio_viagem,
        v.data_fim_viagem,
        v.total_venda,
        v.created_at,
        ARRAY_AGG(DISTINCT vp.papel) as papeis,
        (SELECT nome FROM pessoas WHERE id = (
          SELECT pessoa_id FROM venda_pessoas WHERE venda_id = v.id AND papel IN ('pagante', 'pagante_passageiro') LIMIT 1
        )) as pagante_nome
      FROM vendas v
      INNER JOIN venda_pessoas vp ON v.id = vp.venda_id
      WHERE vp.pessoa_id = $1
        AND v.status != 'cancelada'
      GROUP BY v.id, v.numero_venda, v.status, v.data_inicio_viagem, v.data_fim_viagem, v.total_venda, v.created_at
      ORDER BY v.data_inicio_viagem DESC
    `, [pessoaId]);
    
    const proximasViagensResult = await db.query(`
      SELECT 
        v.id,
        v.numero_venda,
        v.status,
        v.data_inicio_viagem,
        v.data_fim_viagem,
        v.total_venda,
        ARRAY_AGG(DISTINCT vp.papel) as papeis
      FROM vendas v
      INNER JOIN venda_pessoas vp ON v.id = vp.venda_id
      WHERE vp.pessoa_id = $1
        AND v.data_inicio_viagem >= CURRENT_DATE
        AND v.status NOT IN ('cancelada', 'concluida')
      GROUP BY v.id, v.numero_venda, v.status, v.data_inicio_viagem, v.data_fim_viagem, v.total_venda
      ORDER BY v.data_inicio_viagem ASC
      LIMIT 5
    `, [pessoaId]);
    
    const passageirosResult = await db.query(`
      SELECT DISTINCT 
        p.id,
        p.nome,
        p.cpf_cnpj,
        p.data_nascimento,
        COUNT(DISTINCT vp.venda_id) as total_viagens
      FROM pessoas p
      INNER JOIN venda_pessoas vp ON p.id = vp.pessoa_id
      WHERE vp.venda_id IN (
        SELECT DISTINCT venda_id 
        FROM venda_pessoas 
        WHERE pessoa_id = $1
      )
      AND p.id != $1
      AND vp.papel IN ('passageiro', 'pagante_passageiro')
      GROUP BY p.id, p.nome, p.cpf_cnpj, p.data_nascimento
      ORDER BY total_viagens DESC, p.nome
      LIMIT 10
    `, [pessoaId]);
    
    res.json({
      pessoa,
      reservas: reservasResult.rows,
      proximasViagens: proximasViagensResult.rows,
      passageirosVinculados: passageirosResult.rows,
      totalReservas: reservasResult.rows.length,
      totalProximasViagens: proximasViagensResult.rows.length
    });
  } catch (error) {
    console.error('Erro ao buscar perfil:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/transferir', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { usuario_destino_id } = req.body;
    const usuarioLogado = req.usuario;

    if (!usuario_destino_id) {
      return res.status(400).json({ error: 'Usuário destino é obrigatório' });
    }

    const pessoaResult = await db.query('SELECT * FROM pessoas WHERE id = $1', [id]);
    
    if (pessoaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Cliente não encontrado' });
    }

    const usuarioDestinoResult = await db.query('SELECT * FROM usuarios WHERE id = $1', [usuario_destino_id]);
    
    if (usuarioDestinoResult.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário destino não encontrado' });
    }

    const cargoNorm = usuarioLogado.cargo ? usuarioLogado.cargo.toLowerCase() : '';

    if (cargoNorm === 'vendedor') {
      return res.status(403).json({ error: 'Vendedores não podem transferir clientes' });
    }

    if (cargoNorm === 'supervisor') {
      const equipeResult = await db.query(
        'SELECT id FROM usuarios WHERE supervisor_id = $1 OR id = $1',
        [usuarioLogado.id]
      );
      
      const idsEquipe = equipeResult.rows.map(u => u.id);
      
      if (!idsEquipe.includes(usuario_destino_id)) {
        return res.status(403).json({ error: 'Supervisor só pode transferir para membros da sua equipe' });
      }
    }

    const updateResult = await db.query(
      'UPDATE pessoas SET usuario_atribuido_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
      [usuario_destino_id, id]
    );

    res.json({
      message: 'Cliente transferido com sucesso',
      pessoa: updateResult.rows[0]
    });
  } catch (error) {
    console.error('Erro ao transferir cliente:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
