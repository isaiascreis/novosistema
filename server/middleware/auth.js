const pool = require('../db');
const { verificarAccessToken } = require('../utils/jwt');

async function requireAuth(req, res, next) {
  console.log('🔐 requireAuth - Path:', req.path);
  console.log('   Session ID:', req.session?.id || 'NENHUMA');
  console.log('   Session User ID:', req.session?.usuarioId || 'NENHUM');
  console.log('   Cookie header:', req.headers.cookie ? 'PRESENTE' : 'AUSENTE');
  
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);

    try {
      const decoded = verificarAccessToken(token);

      const result = await pool.query(
        'SELECT id, nome, email, cargo FROM usuarios WHERE id = $1 AND ativo = true',
        [decoded.id]
      );

      if (result.rows.length === 0) {
        return res.status(401).json({ error: 'Usuário não encontrado' });
      }

      req.usuario = result.rows[0];
      req.usuarioId = decoded.id;
      req.usuarioNome = decoded.nome;
      req.usuarioCargo = decoded.cargo;

      return next();
    } catch (error) {
      return res.status(401).json({ error: 'Token inválido ou expirado' });
    }
  }

  if (req.session && req.session.usuarioId) {
    // Verificar se o usuário ainda está ativo no banco
    try {
      const result = await pool.query(
        'SELECT id, nome, cargo, ativo FROM usuarios WHERE id = $1',
        [req.session.usuarioId]
      );

      if (result.rows.length === 0) {
        req.session.destroy();
        return res.status(401).json({ error: 'Usuário não encontrado' });
      }

      const usuario = result.rows[0];

      if (!usuario.ativo) {
        req.session.destroy();
        return res.status(403).json({ error: 'Sua conta foi desativada. Entre em contato com o administrador.' });
      }

      req.usuarioId = req.session.usuarioId;
      req.usuarioNome = req.session.usuarioNome;
      req.usuarioCargo = req.session.usuarioCargo;
      req.usuario = {
        id: req.session.usuarioId,
        nome: req.session.usuarioNome,
        cargo: req.session.usuarioCargo
      };
      return next();
    } catch (error) {
      console.error('Erro ao verificar usuário ativo:', error);
      return res.status(500).json({ error: 'Erro ao verificar autenticação' });
    }
  }

  return res.status(401).json({ error: 'Não autenticado' });
}

function optionalAuth(req, res, next) {
  next();
}

module.exports = {
  requireAuth,
  optionalAuth
};
