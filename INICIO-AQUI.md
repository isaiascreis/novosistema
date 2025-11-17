# 👋 BEM-VINDO AO DEPLOY DO MONDIAL TURISMO ERP!

## 🎯 Por onde começar?

Escolha o guia adequado ao seu nível de experiência:

---

## 🆕 **PRIMEIRA VEZ FAZENDO DEPLOY?**

### 👉 Leia: [DEPLOYMENT.md](./DEPLOYMENT.md)

**O que você vai encontrar:**
- ✅ Explicações super detalhadas
- ✅ Cada passo explicado em linguagem simples
- ✅ Descrições visuais de onde clicar
- ✅ Soluções para problemas comuns
- ✅ **Tempo estimado:** 1-2 horas

**Comece por aqui se:**
- É sua primeira vez com cPanel
- Nunca fez deploy de Node.js antes
- Quer entender cada etapa em detalhes
- Prefere ter certeza de cada passo

---

## ⚡ **JÁ FEZ DEPLOY ANTES?**

### 👉 Leia: [RESUMO-RAPIDO-DEPLOY.md](./RESUMO-RAPIDO-DEPLOY.md)

**O que você vai encontrar:**
- ✅ 10 passos diretos ao ponto
- ✅ Sem explicações desnecessárias
- ✅ Comandos prontos para copiar/colar
- ✅ **Tempo estimado:** 30-45 minutos

**Comece por aqui se:**
- Já usou cPanel antes
- Conhece os conceitos básicos
- Quer fazer rápido
- Sabe resolver problemas sozinho

---

## 📋 **QUER GARANTIR QUE NÃO VAI ESQUECER NADA?**

### 👉 Use: [CHECKLIST-DEPLOY.md](./CHECKLIST-DEPLOY.md)

**O que você vai encontrar:**
- ✅ Checklist completo passo a passo
- ✅ Pode imprimir e marcar conforme avança
- ✅ Campos para anotar informações importantes
- ✅ Seção de testes pós-deploy

**Use junto com qualquer dos guias acima!**

---

## 🛠️ **ANTES DE COMEÇAR**

### Passo 1: Exportar o Banco de Dados

No terminal do Replit, execute:

```bash
./export-database.sh
```

Isso vai criar um arquivo `.sql` que você precisará no deploy.

### Passo 2: Baixar os Arquivos

1. No Replit, clique nos 3 pontinhos (...) ao lado de "Files"
2. Clique em "Download as ZIP"
3. Salve no seu computador
4. Extraia o arquivo ZIP

### Passo 3: Verificar Pré-requisitos

Certifique-se de que você tem:

- [ ] Conta cPanel ativa
- [ ] PostgreSQL habilitado no cPanel
- [ ] Node.js habilitado no cPanel (versão 18+)
- [ ] Acesso FTP ou SSH
- [ ] Domínio ou subdomínio configurado

**Não tem certeza?** Entre em contato com seu provedor de hospedagem.

---

## 📚 **OUTROS ARQUIVOS ÚTEIS**

### Para Configuração

- **`.env.production.template`** - Template de variáveis de ambiente
  - Copie os valores para o cPanel
  - NÃO coloque senhas reais aqui

### Para Upload

- **`.htaccess`** - Configuração do servidor
  - Envie junto com os outros arquivos
  - Não precisa editar

### Para Referência

- **`README-DEPLOY.md`** - Índice completo de todos os arquivos
  - Consulte se estiver perdido
  - Lista todos os arquivos e suas funções

---

## 🎓 **NÍVEIS DE DIFICULDADE**

### ⭐☆☆☆☆ Muito Fácil
- Fazer login no cPanel
- Criar banco de dados
- Fazer upload via FileZilla

### ⭐⭐⭐☆☆ Intermediário
- Configurar aplicação Node.js
- Adicionar variáveis de ambiente
- Importar banco via phpPgAdmin

### ⭐⭐⭐⭐☆ Avançado (Opcional)
- Usar SSH/Terminal
- Ajustar permissões manualmente
- Configurar WhatsApp Business API

---

## ⏱️ **QUANTO TEMPO VAI DEMORAR?**

**Iniciante:** 1-2 horas
- Inclui tempo para ler e entender cada passo
- Tempo para resolver dúvidas
- Tempo para configurar tudo corretamente

**Intermediário:** 30-60 minutos
- Já sabe usar cPanel
- Precisa apenas seguir os passos

**Avançado:** 20-30 minutos
- Fez isso várias vezes
- Conhece todos os atalhos

---

## 🆘 **PRECISA DE AJUDA?**

### Problemas Comuns

**"Não encontro PostgreSQL no meu cPanel"**
→ Entre em contato com seu provedor e solicite habilitação

**"Não encontro Setup Node.js App"**
→ Seu plano pode não ter Node.js. Verifique com o provedor

**"Deu erro 503"**
→ Veja os logs: cPanel → Setup Node.js App → View Log

**"Upload de arquivos não funciona"**
→ Ajuste permissões das pastas (explicado nos guias)

### Onde Encontrar Ajuda

1. **Seção "Resolução de Problemas"** em [DEPLOYMENT.md](./DEPLOYMENT.md)
2. **Logs da aplicação** no cPanel
3. **Suporte do seu provedor** de hospedagem

---

## ✅ **CHECKLIST RÁPIDO**

Antes de começar, confirme que tem tudo:

- [ ] Arquivo `.sql` exportado (executou `./export-database.sh`)
- [ ] Arquivos do sistema baixados e extraídos
- [ ] Credenciais do cPanel em mãos
- [ ] Domínio configurado
- [ ] 1-2 horas disponíveis
- [ ] Café preparado ☕

---

## 🚀 **PRONTO PARA COMEÇAR?**

### Iniciante → [DEPLOYMENT.md](./DEPLOYMENT.md)

### Experiente → [RESUMO-RAPIDO-DEPLOY.md](./RESUMO-RAPIDO-DEPLOY.md)

### Organizado → [CHECKLIST-DEPLOY.md](./CHECKLIST-DEPLOY.md)

---

## 💡 **DICA IMPORTANTE**

**Não tenha pressa!** 

É melhor seguir cada passo com calma do que ter que refazer tudo depois. 

Leia com atenção, marque os checkboxes conforme avança, e anote as informações importantes.

---

## 🎉 **O QUE ESPERAR NO FINAL**

Se tudo der certo, você terá:

✅ Sistema 100% funcional online
✅ Acessível via `https://seu-dominio.com.br`
✅ Login funcionando
✅ Todas as funcionalidades operacionais
✅ Sistema em produção para sua equipe usar

---

**Boa sorte! 🍀**

Qualquer dúvida, consulte a documentação completa em [DEPLOYMENT.md](./DEPLOYMENT.md)
