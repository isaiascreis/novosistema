# ✅ Checklist de Deploy - Mondial Turismo ERP

Use este checklist para garantir que não esqueceu nenhum passo importante.

---

## 📋 ANTES DO DEPLOY

### Preparação Local (Replit)

- [ ] Sistema está funcionando 100% localmente
- [ ] Todos os testes foram realizados
- [ ] Não há erros no console
- [ ] Login está funcionando
- [ ] Cadastros estão funcionando
- [ ] Vendas estão funcionando
- [ ] Financeiro está funcionando

### Exportar Banco de Dados

- [ ] Executei o comando de exportação:
  ```bash
  ./export-database.sh
  ```
- [ ] Arquivo `.sql` foi gerado
- [ ] Baixei o arquivo para meu computador

### Baixar Arquivos do Sistema

- [ ] Baixei todos os arquivos do Replit (Download as ZIP)
- [ ] Extraí o arquivo ZIP no meu computador
- [ ] Conferi que todas as pastas estão presentes:
  - [ ] `server/`
  - [ ] `client/`
  - [ ] `uploads/`
  - [ ] `attached_assets/`
  - [ ] `package.json`

---

## 🎯 CONFIGURAÇÃO DO CPANEL

### Passo 1: PostgreSQL

- [ ] Acessei "PostgreSQL Databases" no cPanel
- [ ] Criei um novo banco de dados
- [ ] **Anotei o nome completo:** `___________________________`
- [ ] Criei um usuário do banco
- [ ] **Anotei o usuário:** `___________________________`
- [ ] **Anotei a senha:** `___________________________`
- [ ] Adicionei o usuário ao banco
- [ ] Concedi privilégio "ALL PRIVILEGES"

### Passo 2: Aplicação Node.js

- [ ] Acessei "Setup Node.js App" no cPanel
- [ ] Cliquei em "Create Application"
- [ ] Configurei:
  - [ ] **Node.js version:** 18.x ou 20.x
  - [ ] **Application mode:** Production
  - [ ] **Application root:** `mondial-erp`
  - [ ] **Application URL:** `___________________________`
  - [ ] **Application startup file:** `server/index.js`
- [ ] Cliquei em "Create"
- [ ] **Anotei o caminho da aplicação:** `___________________________`

### Passo 3: Upload dos Arquivos

- [ ] Conectei via FileZilla (ou SSH)
- [ ] Naveguei até `/home/meu_usuario/mondial-erp`
- [ ] Enviei TODAS as pastas e arquivos
- [ ] **EXCLUÍ a pasta `node_modules` antes do upload** (será criada automaticamente)
- [ ] Confirmei que todas as pastas foram enviadas:
  - [ ] `server/` ✅
  - [ ] `client/` ✅
  - [ ] `uploads/` ✅
  - [ ] `attached_assets/` ✅
  - [ ] `package.json` ✅

### Passo 4: Variáveis de Ambiente

- [ ] Voltei para "Setup Node.js App"
- [ ] Cliquei em "Edit" na minha aplicação
- [ ] Adicionei as seguintes variáveis:

#### Variáveis Obrigatórias:

- [ ] **NODE_ENV** = `production`
- [ ] **PORT** = `3000`
- [ ] **DATABASE_URL** = `postgresql://USUARIO:SENHA@localhost:5432/BANCO`
  - Substituí pelos valores reais:
  - Usuário: `___________________________`
  - Senha: `___________________________`
  - Banco: `___________________________`
- [ ] **SESSION_SECRET** = `___________________________`
  - Gerei em: https://passwordsgenerator.net/
  - Usei 40+ caracteres

#### Variáveis Opcionais (se aplicável):

- [ ] **WHATSAPP_API_URL** = `https://graph.facebook.com/v17.0`
- [ ] **WHATSAPP_ACCESS_TOKEN** = `___________________________`
- [ ] **WHATSAPP_PHONE_NUMBER_ID** = `___________________________`
- [ ] **OPENAI_API_KEY** = `___________________________`
- [ ] **APP_URL** = `https://meu-dominio.com.br`

- [ ] Cliquei em "Save"

### Passo 5: Instalar Dependências

- [ ] Na página "Setup Node.js App", rolei até "Detected configuration files"
- [ ] Cliquei em "Run NPM Install"
- [ ] Aguardei a conclusão (2-5 minutos)
- [ ] Vi mensagem de sucesso: "NPM install completed successfully"

### Passo 6: Importar Banco de Dados

- [ ] Acessei "phpPgAdmin" no cPanel
- [ ] Fiz login com as credenciais do banco
- [ ] Selecionei o banco de dados criado
- [ ] Cliquei na aba "SQL"
- [ ] Abri o arquivo `database-export-XXXXXX.sql` no Bloco de Notas
- [ ] Copiei TODO o conteúdo
- [ ] Colei na caixa de texto do phpPgAdmin
- [ ] Cliquei em "Execute"
- [ ] Vi mensagens de sucesso
- [ ] Cliquei em "Tables" e confirmei que há 20+ tabelas

### Passo 7: Iniciar Aplicação

- [ ] Voltei para "Setup Node.js App"
- [ ] Cliquei em "Start App" (ou "Restart App")
- [ ] Status mudou para "RUNNING" (círculo verde)

---

## 🧪 TESTES PÓS-DEPLOY

### Teste 1: Acesso ao Sistema

- [ ] Acessei a URL: `https://___________________________`
- [ ] Página de login carregou corretamente
- [ ] CSS/Design está correto (sem elementos quebrados)

### Teste 2: Login

- [ ] Fiz login com CPF: `12345678900`
- [ ] Usei a senha: `Admin@123`
- [ ] Login foi bem-sucedido
- [ ] Dashboard carregou

### Teste 3: Navegação

- [ ] Cliquei em "Dashboard" → Funcionou ✅
- [ ] Cliquei em "Vendas" → Funcionou ✅
- [ ] Cliquei em "Clientes" → Funcionou ✅
- [ ] Cliquei em "Fornecedores" → Funcionou ✅
- [ ] Cliquei em "Financeiro" → Funcionou ✅

### Teste 4: Cadastro de Cliente

- [ ] Fui em "Clientes" → "+ Novo Cliente"
- [ ] Preenchi os campos
- [ ] Cliquei em "Salvar"
- [ ] Cliente foi criado com sucesso
- [ ] Cliente aparece na lista

### Teste 5: Criar Venda

- [ ] Fui em "Vendas" → "+ Nova Venda"
- [ ] Selecionei um cliente
- [ ] Adicionei um item de venda
- [ ] Salvei a venda
- [ ] Venda foi criada com sucesso
- [ ] Venda #X aparece na lista

### Teste 6: Upload de Arquivo

- [ ] Fui em "Fornecedores"
- [ ] Selecionei um fornecedor
- [ ] Fiz upload de um logo (imagem)
- [ ] Salvei
- [ ] Logo aparece corretamente

**Se upload NÃO funcionou:**
- [ ] Ajustei permissões via FTP/SSH:
  ```bash
  chmod -R 755 uploads/
  chmod -R 755 attached_assets/
  ```

### Teste 7: Financeiro

- [ ] Fui em "Financeiro" → "Contas a Receber"
- [ ] Registrei um lançamento
- [ ] Lançamento foi salvo
- [ ] Aparece na listagem

### Teste 8: WhatsApp (se configurado)

- [ ] Fui em "CRM 360°"
- [ ] Interface carregou sem erros
- [ ] (Se tiver conversas) Conversas aparecem

### Teste 9: Performance

- [ ] Páginas carregam rapidamente (< 3 segundos)
- [ ] Não há erros no console do navegador (F12)
- [ ] Não há erros no log da aplicação (cPanel → View Log)

---

## 🔒 SEGURANÇA PÓS-DEPLOY

### Ações Obrigatórias

- [ ] Troquei a senha do usuário administrador
  - Fui em: **Configurações → Usuários**
  - Editei o usuário "Admin Master"
  - Defini senha forte nova

- [ ] Verifiquei se SSL/HTTPS está ativo
  - URL começa com `https://` ✅
  - Cadeado aparece no navegador ✅

- [ ] Configurei backup automático do banco de dados
  - cPanel → Backup → Configurar backup automático

### Ações Recomendadas

- [ ] Criei usuários para cada vendedor/supervisor
- [ ] Configurei permissões de cada cargo
- [ ] Revisei logs de erro
- [ ] Documentei credenciais em local seguro

---

## 📊 CONFIGURAÇÃO DO SISTEMA

### Dados Mestres

- [ ] Cadastrei categorias do plano de contas
- [ ] Cadastrei contas bancárias da empresa
- [ ] Cadastrei fornecedores principais
- [ ] Cadastrei clientes iniciais

### Metas e Comissões

- [ ] Configurei metas de vendas
- [ ] Defini regras de comissão
- [ ] Configurei bônus escalonados

### WhatsApp Business (se aplicável)

- [ ] Criei conta no Meta Business Manager
- [ ] Configurei WhatsApp Business API
- [ ] Adicionei número de telefone
- [ ] Gerei Access Token
- [ ] Configurei Webhook
- [ ] Testei envio de mensagem

---

## 📱 TREINAMENTO DA EQUIPE

- [ ] Agendei treinamento com equipe de vendas
- [ ] Agendei treinamento com equipe financeira
- [ ] Criei manual de usuário básico
- [ ] Documentei processos principais:
  - [ ] Como criar uma venda
  - [ ] Como registrar pagamento
  - [ ] Como gerar contrato
  - [ ] Como usar WhatsApp CRM

---

## 🎉 DEPLOY CONCLUÍDO!

**Data do Deploy:** ___/___/20___

**URL do Sistema:** https://___________________________

**Responsável:** ___________________________

### Observações:

_________________________________________________________________

_________________________________________________________________

_________________________________________________________________

---

## 📞 SUPORTE

Se encontrar problemas:

1. **Verifique os logs:**
   - cPanel → Setup Node.js App → View Log
   - cPanel → Setup Node.js App → Error Log

2. **Problemas comuns:**
   - Erro 503 → Aplicação não está rodando (verificar logs)
   - Erro 500 → Erro no código ou configuração
   - Upload não funciona → Verificar permissões das pastas
   - Banco não conecta → Verificar DATABASE_URL

3. **Tire prints dos erros** e guarde para análise

---

**Sistema:** Mondial Turismo ERP v1.0.0  
**Última atualização:** Novembro 2025
