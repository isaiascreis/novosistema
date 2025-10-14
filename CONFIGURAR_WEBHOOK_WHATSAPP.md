# 🔧 Como Configurar o Webhook do WhatsApp Business

## 🎯 Problema Identificado

As mensagens do WhatsApp **NÃO estão chegando neste servidor Replit**. 

Verificamos os logs e **não há nenhuma** chamada ao webhook. Isso significa que o webhook do WhatsApp Business está configurado para apontar para **outro servidor**, não para este.

---

## ✅ Solução: Atualizar o Webhook no Meta Business Manager

### 📍 URL do Webhook deste Servidor

```
https://4500d1c3-50f8-435b-88e1-60b1c9e2758f-00-2snmt8b1ak22a.worf.replit.dev/api/whatsapp/webhook
```

### 🔑 Token de Verificação

```
mondial_turismo_2024
```

---

## 📋 Passo a Passo para Configurar

### 1️⃣ Acessar o Meta Business Manager

1. Acesse: https://business.facebook.com/
2. Vá em **"Configurações do Negócio"**
3. No menu lateral, clique em **"WhatsApp Business"**
4. Selecione sua conta do WhatsApp

### 2️⃣ Configurar o Webhook

1. Clique na aba **"Configuração"** (ou "Configuration")
2. Role até a seção **"Webhooks"**
3. Clique em **"Editar"** ou **"Configurar Webhook"**

### 3️⃣ Preencher os Dados

**URL de Callback:**
```
https://4500d1c3-50f8-435b-88e1-60b1c9e2758f-00-2snmt8b1ak22a.worf.replit.dev/api/whatsapp/webhook
```

**Token de Verificação:**
```
mondial_turismo_2024
```

**Campos de Assinatura (Subscription Fields):**
Marque pelo menos:
- ✅ `messages` (obrigatório)
- ✅ `message_status` (recomendado - para status de entrega/leitura)

### 4️⃣ Verificar e Salvar

1. Clique em **"Verificar e Salvar"** (ou "Verify and Save")
2. O Meta vai fazer uma chamada GET para verificar o webhook
3. Se tudo estiver correto, aparecerá **"Webhook verificado com sucesso"** ✅

---

## 🧪 Como Testar se Funcionou

### Teste 1: Enviar Mensagem

1. Envie uma mensagem de teste pelo WhatsApp para o número configurado
2. Abra os logs do servidor (no console do Replit)
3. Você DEVE ver:

```
🔔 ========== WEBHOOK RECEBIDO ==========
📅 Timestamp: [data e hora]
✅ Objeto WhatsApp Business reconhecido
📨 1 entrada(s) no webhook
🔄 1 mudança(s) encontrada(s)
✉️ Campo "messages" detectado
📬 1 mensagem(ns), 0 status
📥 Processando mensagem [ID] de [número]
Mensagem salva: Conversa [ID], De: [número]
🔊 Emitindo eventos para X usuário(s)
  📤 Emitindo "nova_mensagem" para usuario_X
  📤 Emitindo "conversa_atualizada" para usuario_X
✅ Webhook processado com sucesso
```

### Teste 2: Verificar na Interface

Após enviar a mensagem:
1. ✅ A conversa deve **subir para o topo** da lista
2. ✅ O **badge de mensagens não lidas** deve incrementar
3. ✅ A mensagem deve aparecer **instantaneamente** (sem precisar atualizar)

---

## ⚠️ Problemas Comuns

### Webhook não verifica
- ❌ URL incorreta → Copie exatamente a URL acima
- ❌ Token errado → Use exatamente `mondial_turismo_2024`
- ❌ Servidor offline → Verifique se o servidor Replit está rodando

### Mensagens não chegam
- ❌ Campos de assinatura não marcados → Marque `messages`
- ❌ Webhook apontando para outro servidor → Atualize a URL
- ❌ Token do WhatsApp expirado → Verifique se `WHATSAPP_TOKEN` está válido

### Eventos não atualizam na interface
- ❌ Usuário não está logado → Faça login
- ❌ Modo Atendimento desativado → Ative o botão no canto superior
- ❌ Socket.IO desconectado → Recarregue a página

---

## 📊 Verificação Final

Execute este checklist:

- [ ] URL do webhook configurada no Meta Business Manager
- [ ] Token de verificação correto
- [ ] Campos `messages` marcados
- [ ] Servidor Replit rodando (sem erros)
- [ ] Usuário logado no sistema
- [ ] Modo Atendimento ativado
- [ ] Mensagem de teste enviada
- [ ] Logs mostram "WEBHOOK RECEBIDO"
- [ ] Conversa aparece/atualiza na interface

---

## 🆘 Se Ainda Não Funcionar

1. **Verifique os Logs do Servidor:**
   - Deve aparecer `🔔 WEBHOOK RECEBIDO` quando enviar mensagem
   - Se não aparecer, o webhook NÃO está configurado corretamente

2. **Teste o Endpoint Manualmente:**
   ```bash
   curl https://4500d1c3-50f8-435b-88e1-60b1c9e2758f-00-2snmt8b1ak22a.worf.replit.dev/api/whatsapp/webhook
   ```
   Deve retornar status 200

3. **Verifique as Credenciais:**
   - `WHATSAPP_TOKEN` está definido e válido?
   - `WHATSAPP_PHONE_ID` está correto?

---

## ✅ Próximos Passos

Depois de configurar o webhook:

1. Envie uma mensagem de teste
2. Verifique os logs
3. Confirme que a conversa atualiza em tempo real
4. Se funcionar, **você está pronto!** 🎉

---

**Criado em:** 14 de Outubro de 2025, 20:29  
**URL do Webhook:** https://4500d1c3-50f8-435b-88e1-60b1c9e2758f-00-2snmt8b1ak22a.worf.replit.dev/api/whatsapp/webhook  
**Token:** mondial_turismo_2024
