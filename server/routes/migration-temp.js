const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/fix-constraint-tipo-origem', async (req, res) => {
  try {
    console.log('🔧 Iniciando migração de constraint tipo_origem...');
    
    await db.pool.query(`
      ALTER TABLE contas_pagar 
      DROP CONSTRAINT IF EXISTS contas_pagar_tipo_origem_check;
    `);
    console.log('✅ Constraint antiga removida');

    await db.pool.query(`
      ALTER TABLE contas_pagar
      ADD CONSTRAINT contas_pagar_tipo_origem_check 
      CHECK (tipo_origem IN ('agencia_fornecedor', 'fornecedor_agencia', 'agencia_vendedor', 'repasse_cliente_fornecedor'));
    `);
    console.log('✅ Nova constraint criada com repasse_cliente_fornecedor');

    res.json({ 
      success: true, 
      message: 'Constraint atualizada com sucesso! Você pode deletar este endpoint agora.' 
    });
  } catch (error) {
    console.error('❌ Erro na migração:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
