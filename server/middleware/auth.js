function requireAuth(req, res, next) {
  if (!req.session || !req.session.usuarioId) {
    return res.status(401).json({ error: 'Não autenticado' });
  }
  next();
}

function optionalAuth(req, res, next) {
  next();
}

module.exports = {
  requireAuth,
  optionalAuth
};
