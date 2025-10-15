-- ============================================================
-- FIX: Constraint mensagens_tipo_check para Produção
-- ============================================================
-- Este script corrige a constraint que está causando erro nas 
-- transferências de conversas no ambiente de produção.
-- 
-- ERRO: "new row for relation mensagens violates check constraint 
--        mensagens_tipo_check"
--
-- CAUSA: A constraint não aceita o tipo 'sistema' em produção
-- ============================================================

-- 1. Remover a constraint antiga
ALTER TABLE mensagens 
DROP CONSTRAINT IF EXISTS mensagens_tipo_check;

-- 2. Adicionar a constraint corrigida (aceita 'recebida', 'enviada' e 'sistema')
ALTER TABLE mensagens 
ADD CONSTRAINT mensagens_tipo_check 
CHECK (tipo IN ('recebida', 'enviada', 'sistema'));

-- 3. Verificar se a constraint foi criada corretamente
SELECT 
  conname AS constraint_name,
  pg_get_constraintdef(oid) AS constraint_definition
FROM pg_constraint
WHERE conrelid = 'mensagens'::regclass
  AND contype = 'c'
  AND conname = 'mensagens_tipo_check';

-- ============================================================
-- INSTRUÇÕES PARA EXECUTAR NA PRODUÇÃO:
-- ============================================================
-- 1. Acesse o painel do Replit
-- 2. Vá em "Database" > "Production"
-- 3. Execute este script SQL
-- 4. Após executar, teste a transferência novamente
-- ============================================================
