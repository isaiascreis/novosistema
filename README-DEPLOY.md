# 📦 Arquivos de Deploy - Mondial Turismo ERP

Este diretório contém todos os arquivos necessários para fazer o deploy do sistema em um servidor cPanel com Node.js e PostgreSQL.

## 📁 Arquivos Incluídos

### 📘 Documentação

1. **DEPLOYMENT.md** 
   - Guia completo passo a passo para iniciantes
   - Linguagem simples e clara
   - Inclui prints/descrições visuais
   - **Use este se for sua primeira vez fazendo deploy**

2. **RESUMO-RAPIDO-DEPLOY.md**
   - Guia rápido em 10 passos
   - Para quem já tem experiência com cPanel
   - **Use este se já fez deploy antes**

3. **CHECKLIST-DEPLOY.md**
   - Checklist completo para não esquecer nada
   - Pode imprimir e marcar conforme avança
   - **Use junto com qualquer guia**

### ⚙️ Arquivos de Configuração

4. **.env.production.template**
   - Template de variáveis de ambiente
   - Copie e preencha com valores reais no cPanel
   - **NÃO coloque senhas reais neste arquivo**

5. **.htaccess**
   - Configuração do Apache/Passenger
   - Otimizações de cache e segurança
   - **Envie junto com os outros arquivos**

6. **package.production.json**
   - Versão otimizada do package.json para produção
   - **Opcional:** Pode usar o package.json normal

7. **server/index.production.js**
   - Versão do servidor otimizada para produção
   - Configurações de HTTPS, CORS, segurança
   - **Opcional:** Pode usar o server/index.js normal

### 🛠️ Scripts Auxiliares

8. **export-database.sh**
   - Script para exportar o banco de dados
   - Gera arquivo .sql pronto para importar
   - **Execute antes do deploy:**
   ```bash
   ./export-database.sh
   ```

## 🚀 Como Usar

### Para Iniciantes (Primeira vez)

1. Leia: `DEPLOYMENT.md` (guia completo)
2. Use: `CHECKLIST-DEPLOY.md` (para não esquecer nada)
3. Execute: `./export-database.sh` (exportar banco)
4. Siga o passo a passo do guia

### Para Experientes (Já fez antes)

1. Leia: `RESUMO-RAPIDO-DEPLOY.md` (10 passos)
2. Execute: `./export-database.sh` (exportar banco)
3. Deploy!

## 📋 Pré-requisitos

Antes de começar, certifique-se de ter:

- ✅ Conta cPanel com PostgreSQL habilitado
- ✅ Node.js 18+ disponível no cPanel
- ✅ Domínio ou subdomínio configurado
- ✅ Acesso FTP ou SSH
- ✅ Credenciais do cPanel

## ⚡ Resumo Rápido (TL;DR)

```bash
# 1. Exportar banco local
./export-database.sh

# 2. No cPanel:
# - Criar banco PostgreSQL
# - Criar aplicação Node.js
# - Upload dos arquivos via FTP
# - Configurar variáveis de ambiente
# - npm install
# - Importar banco via phpPgAdmin
# - Start App

# 3. Testar: https://seu-dominio.com.br
```

## 🆘 Precisa de Ajuda?

### Problemas Comuns

**"Não sei onde está o cPanel"**
→ Entre em contato com seu provedor de hospedagem

**"Não tem PostgreSQL no meu cPanel"**
→ Solicite habilitação ao provedor ou contrate outro plano

**"Erro 503 ao abrir o site"**
→ Ver logs em: Setup Node.js App → View Log

**"Upload de arquivos não funciona"**
→ Ajustar permissões: `chmod -R 755 uploads/`

**"Não consigo conectar no banco"**
→ Verificar DATABASE_URL e credenciais

### Documentação Completa

Consulte `DEPLOYMENT.md` para:
- Solução de problemas detalhada
- Prints e descrições visuais
- Passo a passo completo

## 📊 Estrutura do Deploy

```
/home/seu_usuario/
└── mondial-erp/              ← Pasta da aplicação
    ├── server/               ← Backend Node.js
    ├── client/               ← Frontend
    ├── uploads/              ← Arquivos enviados
    ├── attached_assets/      ← Logos, imagens
    ├── node_modules/         ← Criado automaticamente
    ├── package.json
    ├── .htaccess
    └── .env (configurado via cPanel)
```

## 🔒 Segurança

**IMPORTANTE:**

- ❌ Nunca coloque senhas reais em arquivos .env no repositório
- ✅ Use Environment Variables do cPanel
- ✅ Troque a senha do admin após primeiro login
- ✅ Configure SSL/HTTPS
- ✅ Configure backup automático

## 📞 Suporte

Se seguiu todos os passos e ainda tem problemas:

1. Verifique os logs da aplicação
2. Tire prints dos erros
3. Consulte a seção "Resolução de Problemas" em DEPLOYMENT.md

## 📅 Manutenção

Após o deploy inicial:

- **Atualizações:** Upload dos arquivos novos via FTP + Restart App
- **Backup:** Configure backup automático do banco no cPanel
- **Monitoramento:** Verifique logs regularmente
- **Segurança:** Mantenha dependências atualizadas

## ✅ Checklist Final

Antes de considerar o deploy concluído:

- [ ] Sistema acessível via HTTPS
- [ ] Login funcionando
- [ ] Cadastros funcionando
- [ ] Upload de arquivos funcionando
- [ ] Senha do admin trocada
- [ ] SSL/HTTPS ativo
- [ ] Backup configurado
- [ ] Equipe treinada

---

**Boa sorte com o deploy!** 🚀

Se tudo der certo, seu sistema estará online em 30-45 minutos.
