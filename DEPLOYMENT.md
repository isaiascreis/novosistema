# 🚀 Guia de Publicação - Mondial Turismo ERP

## 📋 Índice
1. [Pré-requisitos](#pré-requisitos)
2. [Passo 1: Preparar Banco de Dados](#passo-1-preparar-banco-de-dados)
3. [Passo 2: Configurar Aplicação Node.js](#passo-2-configurar-aplicação-nodejs)
4. [Passo 3: Fazer Upload dos Arquivos](#passo-3-fazer-upload-dos-arquivos)
5. [Passo 4: Configurar Variáveis de Ambiente](#passo-4-configurar-variáveis-de-ambiente)
6. [Passo 5: Instalar Dependências](#passo-5-instalar-dependências)
7. [Passo 6: Importar Banco de Dados](#passo-6-importar-banco-de-dados)
8. [Passo 7: Iniciar o Sistema](#passo-7-iniciar-o-sistema)
9. [Passo 8: Testar o Sistema](#passo-8-testar-o-sistema)
10. [Resolução de Problemas](#resolução-de-problemas)

---

## Pré-requisitos

Antes de começar, você precisa ter:

- ✅ **Conta cPanel ativa** com acesso ao painel
- ✅ **PostgreSQL habilitado** no seu cPanel
- ✅ **Node.js habilitado** (versão 18 ou superior)
- ✅ **Acesso FTP** ou **SSH** (Terminal)
- ✅ **Domínio ou subdomínio** configurado (exemplo: `erp.suaempresa.com.br`)

> 💡 **Dica:** Se não tiver certeza se seu cPanel tem PostgreSQL ou Node.js, procure no menu por "PostgreSQL Databases" e "Setup Node.js App". Se não encontrar, entre em contato com seu provedor de hospedagem.

---

## Passo 1: Preparar Banco de Dados

### 1.1. Acessar PostgreSQL Databases

1. Entre no seu **cPanel**
2. Role até a seção **DATABASES** (Banco de Dados)
3. Clique em **PostgreSQL Databases**

### 1.2. Criar um Novo Banco de Dados

1. Na seção **"Create Database"** (Criar Banco de Dados):
   - **Nome do banco:** Digite `mondial_erp` (ou outro nome de sua preferência)
   - Clique no botão **"Create Database"**

2. **Anote o nome completo** que aparecerá (geralmente será algo como `cpanelusr_mondial_erp`)

### 1.3. Criar Usuário do Banco de Dados

1. Na seção **"PostgreSQL Users"**:
   - **Username:** Digite `mondial_user` (ou outro nome)
   - **Password:** Crie uma **senha forte** (exemplo: `Mn@2024#Secure!`)
   - Clique em **"Create User"**

2. **Anote o nome completo do usuário** (será algo como `cpanelusr_mondial_user`)

### 1.4. Conectar Usuário ao Banco

1. Na seção **"Add User To Database"**:
   - **User:** Selecione o usuário que você criou (`cpanelusr_mondial_user`)
   - **Database:** Selecione o banco que você criou (`cpanelusr_mondial_erp`)
   - Clique em **"Add"**

2. Na tela de permissões, marque **"ALL PRIVILEGES"** (Todos os Privilégios)
3. Clique em **"Make Changes"**

### ✅ Checkpoint 1

Você deve ter agora:
- ✅ Nome do banco de dados: `cpanelusr_mondial_erp`
- ✅ Nome do usuário: `cpanelusr_mondial_user`
- ✅ Senha do banco: `Mn@2024#Secure!`
- ✅ Host do banco: `localhost`

**Anote essas informações!** Você vai precisar delas no Passo 4.

---

## Passo 2: Configurar Aplicação Node.js

### 2.1. Acessar Setup Node.js App

1. No cPanel, procure por **"Setup Node.js App"** na busca ou na seção **SOFTWARE**
2. Clique em **"Setup Node.js App"**

### 2.2. Criar Nova Aplicação

1. Clique no botão **"Create Application"** (Criar Aplicação)

2. Preencha os campos:

   **Node.js version:** (Versão do Node.js)
   - Selecione: `18.x` ou `20.x` (escolha a mais recente disponível)

   **Application mode:** (Modo da aplicação)
   - Selecione: `Production` (Produção)

   **Application root:** (Pasta raiz da aplicação)
   - Digite: `mondial-erp`
   - Isso criará a pasta `/home/seu_usuario/mondial-erp`

   **Application URL:** (URL da aplicação)
   - Selecione seu domínio ou subdomínio (exemplo: `erp.suaempresa.com.br`)
   - OU deixe em branco se quiser usar a URL principal do domínio

   **Application startup file:** (Arquivo de inicialização)
   - Digite: `server/index.js`

3. Clique em **"Create"** (Criar)

### ✅ Checkpoint 2

Você verá uma mensagem de sucesso e as informações da aplicação criada.

**Anote:**
- ✅ Caminho da aplicação: `/home/seu_usuario/mondial-erp`
- ✅ URL da aplicação: `https://erp.suaempresa.com.br`

---

## Passo 3: Fazer Upload dos Arquivos

Você tem **duas opções** para enviar os arquivos do sistema para o servidor:

### Opção A: Upload via FileZilla (FTP) - **RECOMENDADO PARA INICIANTES**

#### 3.1. Baixar os Arquivos do Sistema

1. No Replit, clique nos 3 pontinhos (...) ao lado de "Files"
2. Clique em **"Download as ZIP"**
3. Salve o arquivo no seu computador
4. Extraia o arquivo ZIP

#### 3.2. Conectar via FileZilla

1. Baixe e instale o **FileZilla** (https://filezilla-project.org/)
2. Abra o FileZilla
3. No topo, preencha:
   - **Host:** `ftp.seudominio.com.br` (ou o endereço FTP do seu cPanel)
   - **Username:** Seu usuário do cPanel
   - **Password:** Sua senha do cPanel
   - **Port:** `21` (FTP normal) ou `22` (SFTP/SSH)
4. Clique em **"Quickconnect"**

#### 3.3. Navegar até a Pasta

1. No lado **direito** (servidor remoto), navegue até: `/home/seu_usuario/mondial-erp`
2. No lado **esquerdo** (seu computador), navegue até a pasta onde você extraiu os arquivos

#### 3.4. Enviar Arquivos

1. Selecione **TODOS os arquivos e pastas** no lado esquerdo
2. Arraste para o lado direito (ou clique com botão direito → Upload)
3. Aguarde o upload completar (pode demorar alguns minutos)

**Importante:** 
- ✅ Envie TODAS as pastas: `server`, `client`, `uploads`, `attached_assets`
- ✅ Envie TODOS os arquivos: `package.json`, `package-lock.json`, etc.
- ❌ **NÃO envie a pasta `node_modules`** (ela será criada automaticamente)

### Opção B: Upload via SSH (Terminal) - Para usuários avançados

```bash
# Conectar via SSH
ssh seu_usuario@seudominio.com.br

# Navegar até a pasta da aplicação
cd mondial-erp

# Fazer upload via Git (se você tem o código no GitHub)
git clone https://github.com/seu-usuario/mondial-erp.git .

# OU fazer upload via SFTP/SCP do seu computador
```

### ✅ Checkpoint 3

Verifique se os arquivos foram enviados:

1. No FileZilla (ou SSH), navegue até `/home/seu_usuario/mondial-erp`
2. Você deve ver as seguintes pastas:
   - ✅ `server/`
   - ✅ `client/`
   - ✅ `uploads/`
   - ✅ `attached_assets/`
3. E os arquivos:
   - ✅ `package.json`
   - ✅ `.env.production`

---

## Passo 4: Configurar Variáveis de Ambiente

As variáveis de ambiente são como "configurações secretas" do sistema (senhas, chaves de API, etc.).

### 4.1. Acessar Configuração da Aplicação

1. Volte para **"Setup Node.js App"** no cPanel
2. Clique no **lápis** (editar) na aplicação que você criou

### 4.2. Adicionar Variáveis de Ambiente

Role até a seção **"Environment Variables"** e adicione cada uma das seguintes variáveis:

#### Variável 1: NODE_ENV
- **Key:** `NODE_ENV`
- **Value:** `production`

#### Variável 2: PORT
- **Key:** `PORT`
- **Value:** `3000`

#### Variável 3: DATABASE_URL (MAIS IMPORTANTE!)
- **Key:** `DATABASE_URL`
- **Value:** `postgresql://USUARIO:SENHA@localhost:5432/BANCO`

**⚠️ ATENÇÃO:** Substitua pelos valores que você anotou no Passo 1:
```
postgresql://cpanelusr_mondial_user:Mn@2024#Secure!@localhost:5432/cpanelusr_mondial_erp
```

> 💡 Formato: `postgresql://USUARIO:SENHA@HOST:PORTA/NOME_DO_BANCO`

#### Variável 4: SESSION_SECRET
- **Key:** `SESSION_SECRET`
- **Value:** Gere uma senha aleatória forte (30+ caracteres)

**Como gerar uma senha forte:**
1. Vá em: https://passwordsgenerator.net/
2. Configure: 40 caracteres, letras maiúsculas, minúsculas, números e símbolos
3. Gere e copie
4. Cole aqui

Exemplo: `mK9$pL2#qR8@vN5&wB3!xC7%yD4^zA6*eF1`

#### Variável 5: WHATSAPP_API_URL (opcional)
- **Key:** `WHATSAPP_API_URL`
- **Value:** URL da API do WhatsApp Business (se você tiver)

Exemplo: `https://graph.facebook.com/v17.0`

#### Variável 6: WHATSAPP_ACCESS_TOKEN (opcional)
- **Key:** `WHATSAPP_ACCESS_TOKEN`
- **Value:** Token de acesso do WhatsApp Business (se você tiver)

#### Variável 7: OPENAI_API_KEY (opcional)
- **Key:** `OPENAI_API_KEY`
- **Value:** Sua chave da API OpenAI (se você tiver)

### 4.3. Salvar

Após adicionar todas as variáveis, role até o final e clique em **"Save"** (Salvar)

### ✅ Checkpoint 4

Você deve ter configurado no mínimo estas variáveis:
- ✅ `NODE_ENV` = `production`
- ✅ `PORT` = `3000`
- ✅ `DATABASE_URL` = `postgresql://...`
- ✅ `SESSION_SECRET` = senha forte

---

## Passo 5: Instalar Dependências

As dependências são as "bibliotecas" que o sistema precisa para funcionar.

### 5.1. Via Interface do cPanel (MAIS FÁCIL)

1. Ainda na página **"Setup Node.js App"**, role até a seção **"Detected configuration files"**
2. Você verá `package.json` listado
3. Clique no botão **"Run NPM Install"**
4. Aguarde (pode demorar 2-5 minutos)
5. Quando aparecer "Success", está pronto!

### 5.2. Via SSH (Terminal) - Alternativa

```bash
# Conectar via SSH
ssh seu_usuario@seudominio.com.br

# Navegar até a pasta
cd mondial-erp

# Ativar o ambiente Node.js
source ~/nodevenv/mondial-erp/18/bin/activate

# Instalar dependências
npm install --production

# Se der erro com argon2, tente:
npm rebuild argon2
```

### ✅ Checkpoint 5

Se tudo deu certo, você verá:
- ✅ Mensagem de sucesso "NPM install completed successfully"
- ✅ Pasta `node_modules/` foi criada (contém milhares de arquivos)

---

## Passo 6: Importar Banco de Dados

Agora vamos criar as tabelas e importar os dados no banco PostgreSQL.

### 6.1. Baixar o Arquivo de Exportação

1. No Replit, procure pelo arquivo: `database-export.sql`
2. Baixe esse arquivo para o seu computador

> 💡 Se você não tem esse arquivo, vá para o terminal do Replit e execute:
> ```bash
> npm run db:export
> ```
> Isso criará o arquivo `database-export.sql`

### 6.2. Acessar phpPgAdmin

1. No cPanel, procure por **"phpPgAdmin"** (gerenciador de PostgreSQL)
2. Clique para abrir
3. Faça login:
   - **Username:** `cpanelusr_mondial_user`
   - **Password:** `Mn@2024#Secure!` (a senha que você criou)

### 6.3. Selecionar o Banco de Dados

1. No menu à esquerda, expanda **"PostgreSQL"**
2. Clique no banco de dados: `cpanelusr_mondial_erp`

### 6.4. Importar o SQL

1. Clique na aba **"SQL"** no topo
2. Você verá uma caixa de texto grande
3. Abra o arquivo `database-export.sql` no Bloco de Notas
4. Copie **TODO o conteúdo** (Ctrl+A, Ctrl+C)
5. Cole na caixa de texto do phpPgAdmin (Ctrl+V)
6. Clique em **"Execute"** (Executar)

**Aguarde alguns segundos.** Você verá mensagens de sucesso para cada tabela criada.

### 6.5. Verificar se Funcionou

1. Ainda no phpPgAdmin, clique em **"Tables"** (Tabelas) no menu à esquerda
2. Você deve ver várias tabelas listadas:
   - ✅ `usuarios`
   - ✅ `clientes`
   - ✅ `vendas`
   - ✅ `venda_itens`
   - ✅ `fornecedores`
   - ✅ `contas_receber`
   - ✅ `contas_pagar`
   - E muitas outras...

### ✅ Checkpoint 6

Se você vê 20+ tabelas listadas, está tudo certo! O banco de dados foi importado com sucesso.

---

## Passo 7: Iniciar o Sistema

### 7.1. Iniciar a Aplicação

1. Volte para **"Setup Node.js App"** no cPanel
2. Encontre sua aplicação na lista
3. Clique no botão **"Start App"** (ou "Restart App" se já estiver rodando)

Você verá um círculo verde indicando que está rodando.

### 7.2. Verificar se Está Rodando

1. Clique em **"Open"** (Abrir) ao lado do nome da aplicação
2. Ou acesse diretamente: `https://erp.suaempresa.com.br`

**Se aparecer a tela de login do sistema, SUCESSO!** 🎉

### 7.3. Se Aparecer Erro 503 ou 500

1. Clique em **"View Log"** na aplicação
2. Leia o erro (geralmente está relacionado a variáveis de ambiente ou banco de dados)
3. Vá para a seção [Resolução de Problemas](#resolução-de-problemas)

### ✅ Checkpoint 7

- ✅ Aplicação está com status "RUNNING" (Rodando)
- ✅ Ao abrir a URL, aparece a tela de login do Mondial Turismo

---

## Passo 8: Testar o Sistema

### 8.1. Fazer Login

1. Acesse: `https://erp.suaempresa.com.br`
2. Use as credenciais padrão:
   - **CPF:** `12345678900`
   - **Senha:** `Admin@123`

> ⚠️ **IMPORTANTE:** Após o primeiro login, vá em **Configurações → Usuários** e troque a senha do administrador!

### 8.2. Testar Funcionalidades Básicas

Teste cada uma dessas funcionalidades:

#### ✅ Teste 1: Navegação
- Clique em "Dashboard"
- Clique em "Vendas"
- Clique em "Clientes"
- Clique em "Financeiro"

**Esperado:** Todas as páginas devem carregar sem erros.

#### ✅ Teste 2: Cadastro de Cliente
1. Vá em "Clientes"
2. Clique em "+ Novo Cliente"
3. Preencha os campos
4. Clique em "Salvar"

**Esperado:** Cliente deve ser criado e aparecer na lista.

#### ✅ Teste 3: Criar Venda
1. Vá em "Vendas"
2. Clique em "+ Nova Venda"
3. Selecione um cliente
4. Adicione um item
5. Salve

**Esperado:** Venda deve ser criada com sucesso.

#### ✅ Teste 4: Upload de Arquivo
1. Vá em "Fornecedores"
2. Clique em um fornecedor (ou crie um novo)
3. Faça upload de um logo
4. Salve

**Esperado:** Logo deve ser salvo e aparecer na lista.

#### ✅ Teste 5: WhatsApp (se configurado)
1. Vá em "CRM 360°"
2. Verifique se as conversas aparecem

**Esperado:** Interface deve carregar (mesmo sem conversas).

### 8.3. Verificar Permissões de Pastas

Se uploads de arquivos **não funcionarem**, você precisa ajustar permissões:

#### Via FileZilla:
1. Conecte via FTP
2. Navegue até `/home/seu_usuario/mondial-erp`
3. Clique com botão direito na pasta `uploads`
4. Clique em "File permissions"
5. Digite: `755` ou marque todas as caixas de leitura/escrita
6. Marque "Recurse into subdirectories"
7. Clique OK

Repita para as pastas:
- ✅ `uploads/`
- ✅ `attached_assets/`
- ✅ `client/public/`

#### Via SSH:
```bash
cd ~/mondial-erp
chmod -R 755 uploads/
chmod -R 755 attached_assets/
chmod -R 755 client/public/
```

### ✅ Checkpoint 8 - FINAL

Se você conseguiu:
- ✅ Fazer login
- ✅ Navegar pelas páginas
- ✅ Criar um cliente
- ✅ Criar uma venda
- ✅ Fazer upload de arquivo

**PARABÉNS! Seu sistema está 100% funcional em produção!** 🎊🚀

---

## Resolução de Problemas

### Problema 1: Erro 503 - Service Unavailable

**Causa:** A aplicação Node.js não está iniciando corretamente.

**Solução:**
1. No cPanel, vá em "Setup Node.js App"
2. Clique em "View Log" ou "Error Log"
3. Leia o erro
4. Erros comuns:
   - **"Cannot find module"** → Execute `npm install` novamente
   - **"ECONNREFUSED"** → Variável `DATABASE_URL` está errada
   - **"password authentication failed"** → Senha do banco está errada

---

### Problema 2: Erro 500 - Internal Server Error

**Causa:** Erro no código ou configuração.

**Solução:**
1. Verificar o log de erros da aplicação
2. Verificar se todas as variáveis de ambiente estão corretas
3. Verificar se o banco de dados foi importado corretamente

---

### Problema 3: Página em Branco ou CSS Quebrado

**Causa:** Arquivos estáticos não estão sendo servidos corretamente.

**Solução:**
1. Verifique se a pasta `client/public/` foi enviada completamente
2. Verifique permissões da pasta (deve ser 755)
3. Limpe o cache do navegador (Ctrl + Shift + Del)

---

### Problema 4: "Cannot connect to database"

**Causa:** Configuração do banco de dados incorreta.

**Solução:**
1. Verifique a variável `DATABASE_URL`:
   - Formato correto: `postgresql://USUARIO:SENHA@localhost:5432/BANCO`
   - Usuário está correto? (exemplo: `cpanelusr_mondial_user`)
   - Senha está correta? (sem espaços extras)
   - Nome do banco está correto? (exemplo: `cpanelusr_mondial_erp`)

2. Testar conexão via SSH:
```bash
psql -h localhost -U cpanelusr_mondial_user -d cpanelusr_mondial_erp
# Digite a senha quando solicitado
# Se conectar, a configuração está correta
```

---

### Problema 5: Upload de Arquivos Não Funciona

**Causa:** Permissões das pastas estão incorretas.

**Solução:**
```bash
# Via SSH
cd ~/mondial-erp
chmod -R 755 uploads/
chmod -R 755 attached_assets/
chown -R seu_usuario:seu_usuario uploads/
chown -R seu_usuario:seu_usuario attached_assets/
```

---

### Problema 6: WhatsApp Não Funciona

**Causa:** Variáveis de ambiente do WhatsApp não configuradas.

**Solução:**
1. Configure as variáveis:
   - `WHATSAPP_API_URL`
   - `WHATSAPP_ACCESS_TOKEN`
   - `WHATSAPP_PHONE_NUMBER_ID`

2. Verifique se o token está válido no Meta Business

---

### Problema 7: Socket.IO Não Conecta (CRM em Tempo Real)

**Causa:** Configuração de proxy/Passenger.

**Solução:**
1. Verifique se o arquivo `.htaccess` está correto
2. Reinicie a aplicação
3. Verifique os logs de erro

---

## Suporte

Se você seguiu todos os passos e ainda está com problemas:

1. **Verifique os logs:**
   - Application Log (cPanel → Setup Node.js App → View Log)
   - Error Log (cPanel → Setup Node.js App → Error Log)

2. **Tire um print do erro** e envie para o suporte técnico

3. **Anote:**
   - Qual passo você está
   - Qual erro aparece
   - O que você já tentou

---

## Próximos Passos

Após colocar o sistema no ar:

### Segurança
- [ ] Trocar senha do usuário administrador
- [ ] Criar usuários para cada vendedor/supervisor
- [ ] Configurar backup automático do banco de dados
- [ ] Configurar SSL/HTTPS (certificado SSL)

### Configuração
- [ ] Adicionar logo da empresa
- [ ] Configurar metas de vendas
- [ ] Cadastrar fornecedores
- [ ] Configurar categorias do plano de contas
- [ ] Configurar contas bancárias

### WhatsApp Business
- [ ] Criar conta no Meta Business
- [ ] Configurar WhatsApp Business API
- [ ] Adicionar número de telefone
- [ ] Gerar Access Token
- [ ] Configurar Webhook

### Treinamento
- [ ] Treinar equipe de vendas
- [ ] Treinar equipe financeira
- [ ] Documentar processos internos

---

## Checklist Rápido

Use este checklist para garantir que fez tudo:

### Banco de Dados
- [ ] Banco PostgreSQL criado
- [ ] Usuário do banco criado
- [ ] Privilégios concedidos
- [ ] Dados importados (20+ tabelas)

### Aplicação Node.js
- [ ] Aplicação criada no cPanel
- [ ] Arquivos enviados via FTP/SSH
- [ ] Variáveis de ambiente configuradas
- [ ] Dependências instaladas (npm install)
- [ ] Aplicação iniciada (status: running)

### Testes
- [ ] Login funciona
- [ ] Páginas carregam
- [ ] Cadastro de cliente funciona
- [ ] Criação de venda funciona
- [ ] Upload de arquivos funciona

### Segurança
- [ ] Senha do admin trocada
- [ ] SSL/HTTPS ativo
- [ ] Backup configurado

---

**Última atualização:** Novembro 2025  
**Versão do Sistema:** 1.0.0  
**Compatibilidade:** cPanel 11.102+, Node.js 18+, PostgreSQL 12+
