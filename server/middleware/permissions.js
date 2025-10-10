const PERMISSIONS = {
  ver_dre: ['diretor'],
  ver_financeiro: ['diretor'],
  criar_usuario: ['diretor'],
  editar_usuario: ['diretor'],
  desativar_usuario: ['diretor'],
  criar_fornecedor: ['supervisor', 'diretor'],
  editar_fornecedor: ['supervisor', 'diretor'],
  aprovar_cancelamento: ['supervisor', 'diretor'],
  configurar_empresa: ['diretor'],
  configurar_sistema: ['diretor'],
  editar_plano_contas: ['diretor'],
  editar_formas_pagamento: ['diretor'],
  editar_contas_bancarias: ['diretor']
};

function requirePermission(action) {
  return (req, res, next) => {
    if (!req.usuario) {
      return res.status(401).json({ error: 'Não autenticado' });
    }
    
    if (!req.usuario.cargo) {
      return res.status(401).json({ error: 'Usuário sem cargo definido' });
    }
    
    const cargoNorm = req.usuario.cargo.toLowerCase();
    
    if (!PERMISSIONS[action]) {
      return res.status(500).json({ error: `Permissão não definida: ${action}` });
    }
    
    if (!PERMISSIONS[action].includes(cargoNorm)) {
      return res.status(403).json({ 
        error: 'Sem permissão para esta ação',
        action,
        required: PERMISSIONS[action],
        current: cargoNorm
      });
    }
    
    next();
  };
}

function aplicarFiltroHierarquico(cargo, usuarioId, alias = 'v') {
  const cargoNorm = cargo ? cargo.toLowerCase() : '';
  
  if (cargoNorm === 'diretor') {
    return { filtro: '', params: [] };
  }
  
  if (cargoNorm === 'supervisor') {
    return {
      filtro: `WHERE ${alias}.vendedor_id IN (
        SELECT id FROM usuarios 
        WHERE supervisor_id = $1 OR id = $1
      )`,
      params: [usuarioId]
    };
  }
  
  if (cargoNorm === 'vendedor') {
    return {
      filtro: `WHERE ${alias}.vendedor_id = $1`,
      params: [usuarioId]
    };
  }
  
  return { filtro: 'WHERE 1=0', params: [] };
}

function aplicarFiltroHierarquicoAND(cargo, usuarioId, alias = 'v', startIndex = 1) {
  const cargoNorm = cargo ? cargo.toLowerCase() : '';
  
  if (cargoNorm === 'diretor') {
    return { filtro: '', params: [] };
  }
  
  if (cargoNorm === 'supervisor') {
    return {
      filtro: `AND ${alias}.vendedor_id IN (
        SELECT id FROM usuarios 
        WHERE supervisor_id = $${startIndex} OR id = $${startIndex}
      )`,
      params: [usuarioId]
    };
  }
  
  if (cargoNorm === 'vendedor') {
    return {
      filtro: `AND ${alias}.vendedor_id = $${startIndex}`,
      params: [usuarioId]
    };
  }
  
  return { filtro: 'AND 1=0', params: [] };
}

function podeEditarVenda(usuarioCargo, usuarioId, vendedorId) {
  const cargoNorm = usuarioCargo ? usuarioCargo.toLowerCase() : '';
  
  if (cargoNorm === 'diretor') return true;
  if (cargoNorm === 'vendedor' && usuarioId === vendedorId) return true;
  if (cargoNorm === 'supervisor') {
    return true;
  }
  return false;
}

module.exports = {
  requirePermission,
  aplicarFiltroHierarquico,
  aplicarFiltroHierarquicoAND,
  podeEditarVenda,
  PERMISSIONS
};
