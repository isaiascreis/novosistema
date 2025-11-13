const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const pool = require('../db');
const crypto = require('crypto');
const { normalizarCPF, hashSenha, verificarSenha, validarForcaSenha } = require('../utils/auth');
const { gerarAccessToken, gerarRefreshToken, verificarAccessToken, verificarRefreshToken } = require('../utils/jwt');

const MAX_TENTATIVAS = 5;
const TEMPO_BLOQUEIO_MINUTOS = 30;

router.post('/login', [
  body('cpf').notEmpty().withMessage('CPF é obrigatório'),
  body('senha').notEmpty().withMessage('Senha é obrigatória')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { cpf, senha } = req.body;
  const cpfNormalizado = normalizarCPF(cpf);

  try {
    const result = await pool.query(
      'SELECT * FROM usuarios WHERE cpf = $1 AND ativo = true',
      [cpfNormalizado]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'CPF ou senha incorretos' });
    }

    const usuario = result.rows[0];

    if (usuario.bloqueado_at) {
      const tempoBloqueio = new Date(usuario.bloqueado_at);
      tempoBloqueio.setMinutes(tempoBloqueio.getMinutes() + TEMPO_BLOQUEIO_MINUTOS);
      
      if (new Date() < tempoBloqueio) {
        return res.status(403).json({ 
          error: 'Usuário bloqueado devido a múltiplas tentativas incorretas. Tente novamente mais tarde.' 
        });
      } else {
        await pool.query(
          'UPDATE usuarios SET bloqueado_at = NULL, tentativas_login = 0 WHERE id = $1',
          [usuario.id]
        );
      }
    }

    if (!usuario.senha_hash) {
      return res.status(403).json({ 
        error: 'Primeiro acesso detectado. Por favor, defina sua senha.',
        primeiro_acesso: true,
        usuario_id: usuario.id
      });
    }

    const senhaValida = await verificarSenha(senha, usuario.senha_hash);

    if (!senhaValida) {
      const novasTentativas = (usuario.tentativas_login || 0) + 1;
      
      if (novasTentativas >= MAX_TENTATIVAS) {
        await pool.query(
          'UPDATE usuarios SET tentativas_login = $1, bloqueado_at = NOW() WHERE id = $2',
          [novasTentativas, usuario.id]
        );
        return res.status(403).json({ 
          error: 'Usuário bloqueado devido a múltiplas tentativas incorretas. Contate o administrador.' 
        });
      } else {
        await pool.query(
          'UPDATE usuarios SET tentativas_login = $1 WHERE id = $2',
          [novasTentativas, usuario.id]
        );
        return res.status(401).json({ 
          error: 'CPF ou senha incorretos',
          tentativas_restantes: MAX_TENTATIVAS - novasTentativas
        });
      }
    }

    await pool.query(
      'UPDATE usuarios SET ultimo_login_at = NOW(), tentativas_login = 0 WHERE id = $1',
      [usuario.id]
    );

    req.session.usuarioId = usuario.id;
    req.session.usuarioNome = usuario.nome;
    req.session.usuarioCargo = usuario.cargo;

    res.json({
      id: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      cargo: usuario.cargo,
      precisa_redefinir_senha: usuario.precisa_redefinir_senha
    });

  } catch (error) {
    console.error('Erro no login:', error);
    res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ error: 'Erro ao fazer logout' });
    }
    res.clearCookie('connect.sid');
    res.json({ message: 'Logout realizado com sucesso' });
  });
});

router.get('/me', async (req, res) => {
  console.log('🔐 [AUTH/ME] Requisição recebida');
  console.log('🔐 [AUTH/ME] Headers:', {
    cookie: req.headers.cookie ? 'PRESENTE' : 'AUSENTE',
    origin: req.headers.origin,
    referer: req.headers.referer
  });
  console.log('🔐 [AUTH/ME] Session:', {
    sessionID: req.sessionID,
    usuarioId: req.session.usuarioId,
    allKeys: Object.keys(req.session)
  });

  if (!req.session.usuarioId) {
    console.log('❌ [AUTH/ME] Sem usuarioId na sessão');
    return res.status(401).json({ error: 'Não autenticado' });
  }

  try {
    const result = await pool.query(
      'SELECT id, nome, email, cargo, cpf, precisa_redefinir_senha FROM usuarios WHERE id = $1 AND ativo = true',
      [req.session.usuarioId]
    );

    if (result.rows.length === 0) {
      console.log('❌ [AUTH/ME] Usuário não encontrado no banco');
      req.session.destroy();
      return res.status(401).json({ error: 'Usuário não encontrado' });
    }

    console.log('✅ [AUTH/ME] Usuário autenticado:', result.rows[0].nome);
    res.json(result.rows[0]);
  } catch (error) {
    console.error('❌ [AUTH/ME] Erro ao buscar usuário:', error);
    res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

router.post('/first-access', [
  body('usuario_id').isInt().withMessage('ID do usuário inválido'),
  body('cpf').notEmpty().withMessage('CPF é obrigatório'),
  body('senha').notEmpty().withMessage('Senha é obrigatória'),
  body('confirmar_senha').notEmpty().withMessage('Confirmação de senha é obrigatória')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { usuario_id, cpf, senha, confirmar_senha } = req.body;
  const cpfNormalizado = normalizarCPF(cpf);

  if (senha !== confirmar_senha) {
    return res.status(400).json({ error: 'As senhas não conferem' });
  }

  const validacao = validarForcaSenha(senha);
  if (!validacao.valida) {
    return res.status(400).json({ error: validacao.mensagem });
  }

  try {
    const result = await pool.query(
      'SELECT * FROM usuarios WHERE id = $1',
      [usuario_id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    const usuario = result.rows[0];

    if (usuario.cpf !== cpfNormalizado) {
      return res.status(403).json({ 
        error: 'CPF não corresponde ao usuário informado.' 
      });
    }

    if (usuario.senha_hash) {
      return res.status(403).json({ 
        error: 'Este usuário já possui senha definida. Use a opção de alterar senha.' 
      });
    }

    const senhaHash = await hashSenha(senha);

    await pool.query(
      'UPDATE usuarios SET senha_hash = $1, precisa_redefinir_senha = false, tentativas_login = 0, bloqueado_at = NULL WHERE id = $2',
      [senhaHash, usuario_id]
    );

    res.json({ message: 'Senha definida com sucesso' });

  } catch (error) {
    console.error('Erro ao definir senha:', error);
    res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

router.post('/change-password', [
  body('senha_atual').notEmpty().withMessage('Senha atual é obrigatória'),
  body('senha_nova').notEmpty().withMessage('Nova senha é obrigatória'),
  body('confirmar_senha').notEmpty().withMessage('Confirmação de senha é obrigatória')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  if (!req.session.usuarioId) {
    return res.status(401).json({ error: 'Não autenticado' });
  }

  const { senha_atual, senha_nova, confirmar_senha } = req.body;

  if (senha_nova !== confirmar_senha) {
    return res.status(400).json({ error: 'As senhas não conferem' });
  }

  const validacao = validarForcaSenha(senha_nova);
  if (!validacao.valida) {
    return res.status(400).json({ error: validacao.mensagem });
  }

  try {
    const result = await pool.query(
      'SELECT * FROM usuarios WHERE id = $1',
      [req.session.usuarioId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    const usuario = result.rows[0];
    const senhaValida = await verificarSenha(senha_atual, usuario.senha_hash);

    if (!senhaValida) {
      return res.status(401).json({ error: 'Senha atual incorreta' });
    }

    const novaSenhaHash = await hashSenha(senha_nova);

    await pool.query(
      'UPDATE usuarios SET senha_hash = $1, precisa_redefinir_senha = false WHERE id = $2',
      [novaSenhaHash, req.session.usuarioId]
    );

    res.json({ message: 'Senha alterada com sucesso' });

  } catch (error) {
    console.error('Erro ao alterar senha:', error);
    res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

router.post('/token', [
  body('cpf').notEmpty().withMessage('CPF é obrigatório'),
  body('senha').notEmpty().withMessage('Senha é obrigatória')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { cpf, senha } = req.body;
  const cpfNormalizado = normalizarCPF(cpf);

  try {
    const result = await pool.query(
      'SELECT * FROM usuarios WHERE cpf = $1 AND ativo = true',
      [cpfNormalizado]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'CPF ou senha incorretos' });
    }

    const usuario = result.rows[0];

    if (usuario.bloqueado_at) {
      const tempoBloqueio = new Date(usuario.bloqueado_at);
      tempoBloqueio.setMinutes(tempoBloqueio.getMinutes() + TEMPO_BLOQUEIO_MINUTOS);
      
      if (new Date() < tempoBloqueio) {
        return res.status(403).json({ 
          error: 'Usuário bloqueado devido a múltiplas tentativas incorretas. Tente novamente mais tarde.' 
        });
      } else {
        await pool.query(
          'UPDATE usuarios SET bloqueado_at = NULL, tentativas_login = 0 WHERE id = $1',
          [usuario.id]
        );
      }
    }

    if (!usuario.senha_hash) {
      return res.status(403).json({ 
        error: 'Primeiro acesso detectado. Por favor, defina sua senha.',
        primeiro_acesso: true,
        usuario_id: usuario.id
      });
    }

    const senhaValida = await verificarSenha(senha, usuario.senha_hash);

    if (!senhaValida) {
      const novasTentativas = (usuario.tentativas_login || 0) + 1;
      
      if (novasTentativas >= MAX_TENTATIVAS) {
        await pool.query(
          'UPDATE usuarios SET tentativas_login = $1, bloqueado_at = NOW() WHERE id = $2',
          [novasTentativas, usuario.id]
        );
        return res.status(403).json({ 
          error: 'Usuário bloqueado devido a múltiplas tentativas incorretas. Contate o administrador.' 
        });
      } else {
        await pool.query(
          'UPDATE usuarios SET tentativas_login = $1 WHERE id = $2',
          [novasTentativas, usuario.id]
        );
        return res.status(401).json({ 
          error: 'CPF ou senha incorretos',
          tentativas_restantes: MAX_TENTATIVAS - novasTentativas
        });
      }
    }

    await pool.query(
      'UPDATE usuarios SET ultimo_login_at = NOW(), tentativas_login = 0 WHERE id = $1',
      [usuario.id]
    );

    const accessToken = gerarAccessToken(usuario);
    const refreshToken = gerarRefreshToken(usuario);

    res.json({
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: 900,
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        cargo: usuario.cargo
      }
    });

  } catch (error) {
    console.error('Erro no login via token:', error);
    res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

router.post('/token/refresh', [
  body('refresh_token').notEmpty().withMessage('Refresh token é obrigatório')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { refresh_token } = req.body;

  try {
    const tokenHash = crypto.createHash('sha256').update(refresh_token).digest('hex');
    
    const revogado = await pool.query(
      'SELECT * FROM refresh_tokens_revogados WHERE token_hash = $1',
      [tokenHash]
    );

    if (revogado.rows.length > 0) {
      return res.status(401).json({ error: 'Token revogado' });
    }

    const decoded = verificarRefreshToken(refresh_token);

    const result = await pool.query(
      'SELECT * FROM usuarios WHERE id = $1 AND ativo = true',
      [decoded.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Usuário não encontrado' });
    }

    const usuario = result.rows[0];

    const accessToken = gerarAccessToken(usuario);
    const novoRefreshToken = gerarRefreshToken(usuario);

    await pool.query(
      'INSERT INTO refresh_tokens_revogados (token_hash, usuario_id) VALUES ($1, $2)',
      [tokenHash, usuario.id]
    );

    res.json({
      access_token: accessToken,
      refresh_token: novoRefreshToken,
      token_type: 'Bearer',
      expires_in: 900
    });

  } catch (error) {
    console.error('Erro ao renovar token:', error);
    if (error.message.includes('Token inválido')) {
      return res.status(401).json({ error: error.message });
    }
    res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

router.post('/token/revoke', [
  body('refresh_token').notEmpty().withMessage('Refresh token é obrigatório')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { refresh_token } = req.body;

  try {
    const decoded = verificarRefreshToken(refresh_token);
    const tokenHash = crypto.createHash('sha256').update(refresh_token).digest('hex');

    await pool.query(
      'INSERT INTO refresh_tokens_revogados (token_hash, usuario_id) VALUES ($1, $2) ON CONFLICT (token_hash) DO NOTHING',
      [tokenHash, decoded.id]
    );

    res.json({ message: 'Token revogado com sucesso' });

  } catch (error) {
    console.error('Erro ao revogar token:', error);
    res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

module.exports = router;
