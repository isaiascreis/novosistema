# ⚡ Guia Rápido de Deploy - 10 Passos

**Para quem tem pressa e já sabe o básico de cPanel**

---

## 1️⃣ Criar Banco PostgreSQL

**cPanel → PostgreSQL Databases**

```
Banco: mondial_erp
Usuário: mondial_user
Senha: [senha forte]
Privilégios: ALL
```

Anote: `cpanelusr_mondial_erp` e `cpanelusr_mondial_user`

---

## 2️⃣ Criar App Node.js

**cPanel → Setup Node.js App → Create**

```
Node version: 18.x ou 20.x
Mode: Production
Root: mondial-erp
URL: seu-dominio.com.br
Startup: server/index.js
```

---

## 3️⃣ Upload dos Arquivos

**FileZilla ou SSH**

Enviar para: `/home/usuario/mondial-erp`

```
✅ server/
✅ client/
✅ uploads/
✅ attached_assets/
✅ package.json
❌ node_modules/ (NÃO enviar)
```

---

## 4️⃣ Configurar Variáveis de Ambiente

**Setup Node.js App → Edit → Environment Variables**

```bash
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://cpanelusr_mondial_user:SENHA@localhost:5432/cpanelusr_mondial_erp
SESSION_SECRET=[gerar senha forte 40+ caracteres]
APP_URL=https://seu-dominio.com.br
```

**Opcional:**
```bash
WHATSAPP_API_URL=https://graph.facebook.com/v17.0
WHATSAPP_ACCESS_TOKEN=seu_token
OPENAI_API_KEY=sk-proj-...
```

---

## 5️⃣ Instalar Dependências

**Setup Node.js App → Run NPM Install**

Aguarde 2-5 minutos.

---

## 6️⃣ Exportar Banco Local

**No Replit:**

```bash
./export-database.sh
```

Baixe o arquivo `.sql` gerado.

---

## 7️⃣ Importar Banco Remoto

**cPanel → phpPgAdmin**

1. Login com credenciais do banco
2. Selecionar banco `cpanelusr_mondial_erp`
3. Aba SQL
4. Colar conteúdo do arquivo `.sql`
5. Execute

Verificar: 20+ tabelas criadas

---

## 8️⃣ Iniciar Aplicação

**Setup Node.js App → Start App**

Status: 🟢 RUNNING

---

## 9️⃣ Testar Sistema

**Abrir:** `https://seu-dominio.com.br`

**Login:**
- CPF: `12345678900`
- Senha: `Admin@123`

**Testar:**
- ✅ Dashboard carrega
- ✅ Criar cliente
- ✅ Criar venda
- ✅ Upload de arquivo

---

## 🔟 Ajustar Permissões (se upload falhar)

**Via SSH:**

```bash
cd ~/mondial-erp
chmod -R 755 uploads/
chmod -R 755 attached_assets/
```

**Via FileZilla:**

Botão direito → File Permissions → 755 → Recurse

---

## ✅ Pronto!

**Sistema no ar em:** `https://seu-dominio.com.br`

**Ações pós-deploy:**
1. Trocar senha do admin
2. Configurar SSL/HTTPS
3. Criar usuários
4. Backup automático

---

## 🆘 Problemas?

**Erro 503:** Ver logs → Setup Node.js App → View Log

**Upload não funciona:** Ajustar permissões (passo 10)

**Banco não conecta:** Verificar DATABASE_URL

**Detalhes completos:** Ler `DEPLOYMENT.md`

---

**Tempo estimado:** 30-45 minutos

**Dificuldade:** ⭐⭐⭐☆☆ (Intermediário)
