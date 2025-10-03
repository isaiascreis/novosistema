-- Execute este SQL na ferramenta Database do Replit (selecione PRODUCTION)
-- Este script cria o usuário Master Admin com todas as permissões

-- Primeiro, verifica se o usuário já existe e deleta se necessário
DELETE FROM usuarios WHERE cpf = '00000000000';

-- Cria o usuário Master com senha hash (senha: Master2025!)
-- Hash gerado com Argon2: Master2025!
INSERT INTO usuarios (
  nome, 
  cpf, 
  cargo, 
  email, 
  senha_hash,
  ativo, 
  comissao_percentual,
  tentativas_login,
  precisa_redefinir_senha,
  created_at
) VALUES (
  'Master Admin',
  '00000000000',
  'diretor',
  'master@mondialturismo.com.br',
  '$argon2id$v=19$m=65536,t=3,p=2$QXQYs4ERZ06K8Qp/oyZy9g$xAi+qwX9w2adWh3HiYa5311t09A3VrNHZD0Wgilw7Hg',
  true,
  0,
  0,
  false,
  NOW()
);

-- Confirma que o usuário foi criado
SELECT id, nome, cpf, cargo, email, ativo FROM usuarios WHERE cpf = '00000000000';
