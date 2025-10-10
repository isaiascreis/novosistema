const PERMISSIONS = {
  ver_dre: ['Diretor'],
  ver_financeiro: ['Diretor'],
  criar_usuario: ['Diretor'],
  editar_usuario: ['Diretor'],
  desativar_usuario: ['Diretor'],
  criar_fornecedor: ['Supervisor', 'Diretor'],
  editar_fornecedor: ['Supervisor', 'Diretor'],
  aprovar_cancelamento: ['Supervisor', 'Diretor'],
  configurar_empresa: ['Diretor'],
  configurar_sistema: ['Diretor'],
  editar_plano_contas: ['Diretor'],
  editar_formas_pagamento: ['Diretor'],
  editar_contas_bancarias: ['Diretor']
};

function requirePermission(action) {
  return (req, res, next) => {
    if (!req.usuario || !req.usuario.cargo) {
      return res.status(401).json({ error: 'Não autenticado' });
    }
    
    const { cargo } = req.usuario;
    
    if (!PERMISSIONS[action]) {
      return res.status(500).json({ error: `Permissão não definida: ${action}` });
    }
    
    if (!PERMISSIONS[action].includes(cargo)) {
      return res.status(403).json({ 
        error: 'Sem permissão para esta ação',
        action,
        required: PERMISSIONS[action],
        current: cargo
      });
    }
    
    next();
  };
}

function aplicarFiltroHierarquico(cargo, usuarioId, alias = 'v') {
  if (cargo === 'Diretor') {
    return { filtro: '', params: [] };
  }
  
  if (cargo === 'Supervisor') {
    return {
      filtro: `WHERE ${alias}.vendedor_id IN (
        SELECT id FROM usuarios 
        WHERE supervisor_id = $1 OR id = $1
      )`,
      params: [usuarioId]
    };
  }
  
  if (cargo === 'Vendedor') {
    return {
      filtro: `WHERE ${alias}.vendedor_id = $1`,
      params: [usuarioId]
    };
  }
  
  return { filtro: 'WHERE 1=0', params: [] };
}

function aplicarFiltroHierarquicoAND(cargo, usuarioId, alias = 'v', startIndex = 1) {
  if (cargo === 'Diretor') {
    return { filtro: '', params: [] };
  }
  
  if (cargo === 'Supervisor') {
    return {
      filtro: `AND ${alias}.vendedor_id IN (
        SELECT id FROM usuarios 
        WHERE supervisor_id = $${startIndex} OR id = $${startIndex}
      )`,
      params: [usuarioId]
    };
  }
  
  if (cargo === 'Vendedor') {
    return {
      filtro: `AND ${alias}.vendedor_id = $${startIndex}`,
      params: [usuarioId]
    };
  }
  
  return { filtro: 'AND 1=0', params: [] };
}

function podeEditarVenda(usuarioCargo, usuarioId, vendedorId) {
  if (usuarioCargo === 'Diretor') return true;
  if (usuarioCargo === 'Vendedor' && usuarioId === vendedorId) return true;
  if (usuarioCargo === 'Supervisor') {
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
