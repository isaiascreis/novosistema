// ========== FUNÇÃO NOVA E SIMPLES PARA ABRIR CONVERSAS ==========

function escapeHtml(unsafe) {
  if (!unsafe) return '';
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

async function abrirConversaNovo(conversaId) {
  console.log('✨ [NOVA FUNÇÃO] Abrindo conversa ID:', conversaId);
  
  try {
    // 1. Limpar chat
    const chatEl = document.getElementById('area-chat');
    if (!chatEl) {
      console.error('❌ Elemento area-chat não encontrado');
      return;
    }
    
    chatEl.innerHTML = '<div style="text-align: center; padding: 40px; color: #a0aec0;">📥 Carregando mensagens...</div>';
    
    // 2. Buscar mensagens da conversa
    console.log('🔍 Buscando mensagens da API...');
    const response = await fetch(`/api/whatsapp/conversas/${conversaId}/mensagens`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error(`Erro HTTP: ${response.status}`);
    }
    
    const data = await response.json();
    console.log('✅ Dados recebidos:', data);
    
    const mensagens = data.mensagens || [];
    const conversa = data.conversa || {};
    
    // 3. Validar conversa
    if (!conversa.id) {
      throw new Error('Conversa inválida');
    }
    
    // 4. Atualizar variável global (AMBAS as referências para compatibilidade)
    const conversaAtivaObj = {
      id: conversa.id,
      numeroWhatsapp: conversa.numero_whatsapp,
      conversa: conversa,
      pessoaId: conversa.pessoa_id,
      janela24hExpirada: !conversa.janela24h_ativa
    };
    
    // Atualizar a variável global definida no app.js
    if (typeof conversaAtiva !== 'undefined') {
      conversaAtiva = conversaAtivaObj;
    }
    
    // Também atualizar window para compatibilidade
    window.conversaAtiva = conversaAtivaObj;
    
    // Armazenar informação adicional para mensagens
    window.conversaSelecionadaAtual = {
      nome_cliente: conversa.pessoa_nome || conversa.numero_whatsapp || 'Cliente',
      numero_whatsapp: conversa.numero_whatsapp
    };
    
    console.log('✅ conversaAtiva definida:', window.conversaAtiva);
    
    // 5. Atualizar header do chat
    const nomeExibicao = conversa.pessoa_nome || conversa.numero_whatsapp || 'Contato';
    const iniciais = nomeExibicao.substring(0, 2).toUpperCase();
    
    const chatTitulo = document.getElementById('chat-titulo');
    const chatAvatar = document.getElementById('chat-avatar-header');
    const chatSubtitulo = document.getElementById('chat-subtitulo');
    
    // Atualizar título de forma segura (prevenir XSS)
    if (chatTitulo) {
      chatTitulo.textContent = nomeExibicao; // Seguro contra XSS
      
      // Adicionar badge da linha telefônica (se houver)
      if (conversa.phone_number_id) {
        const linhaInfo = obterInfoLinha(conversa.phone_number_id);
        const badgeElement = document.createElement('span');
        badgeElement.className = `linha-badge ${linhaInfo.classe}`;
        badgeElement.title = linhaInfo.numeroCompleto;
        badgeElement.textContent = linhaInfo.numeroExibicao;
        badgeElement.style.fontSize = '11px';
        badgeElement.style.padding = '3px 10px';
        badgeElement.style.marginLeft = '10px';
        chatTitulo.appendChild(badgeElement);
      }
    }
    
    if (chatAvatar) chatAvatar.textContent = iniciais;
    if (chatSubtitulo) chatSubtitulo.textContent = `💬 ${mensagens.length} mensagens`;
    
    // 6. Marcar conversa como ativa na lista (usando data-id para seleção precisa)
    document.querySelectorAll('.conversa-item').forEach(el => el.classList.remove('active'));
    
    // Tentar selecionar por data-id primeiro (mais confiável)
    let conversaEl = document.querySelector(`.conversa-item[data-conversa-id="${conversaId}"]`);
    
    // Fallback: se não tiver data-id, usar onclick como antes
    if (!conversaEl) {
      conversaEl = document.querySelector(`.conversa-item[onclick*="(${conversaId})"]`);
    }
    
    if (conversaEl) {
      conversaEl.classList.add('active');
      console.log('✅ Conversa marcada como ativa na lista');
    } else {
      console.warn('⚠️ Elemento da conversa não encontrado na lista');
    }
    
    // 7. Renderizar mensagens
    if (mensagens.length === 0) {
      chatEl.innerHTML = '<p style="text-align: center; color: #888; padding: 40px 0;">📭 Nenhuma mensagem ainda</p>';
      return;
    }
    
    // Ordenar mensagens (mais antigas primeiro)
    mensagens.sort((a, b) => new Date(a.enviado_em) - new Date(b.enviado_em));
    
    // 🔥 AGRUPAR MENSAGENS POR DATA (para adicionar separadores HOJE, ONTEM, etc)
    const mensagensAgrupadas = [];
    let dataAtual = null;
    
    mensagens.forEach((msg) => {
      const msgData = new Date(msg.enviado_em);
      msgData.setHours(0, 0, 0, 0);
      const msgDataStr = msgData.toISOString();
      
      // Adicionar separador de data quando mudar o dia
      if (msgDataStr !== dataAtual) {
        dataAtual = msgDataStr;
        
        // Formatar data do separador
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        const ontem = new Date(hoje);
        ontem.setDate(ontem.getDate() - 1);
        
        let textoData = '';
        if (msgData.getTime() === hoje.getTime()) {
          textoData = 'HOJE';
        } else if (msgData.getTime() === ontem.getTime()) {
          textoData = 'ONTEM';
        } else {
          const diffDias = Math.floor((hoje - msgData) / (1000 * 60 * 60 * 24));
          if (diffDias < 7) {
            const diasSemana = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
            textoData = diasSemana[msgData.getDay()].toUpperCase();
          } else {
            textoData = msgData.toLocaleDateString('pt-BR', {
              day: '2-digit',
              month: 'long',
              year: msgData.getFullYear() !== hoje.getFullYear() ? 'numeric' : undefined
            }).toUpperCase();
          }
        }
        
        mensagensAgrupadas.push({
          tipo: 'separador_data',
          data: msgDataStr,
          id: `date-sep-${msgDataStr}`,
          texto: textoData
        });
      }
      
      // Adicionar mensagem
      mensagensAgrupadas.push(msg);
    });
    
    // Renderizar HTML das mensagens agrupadas
    const html = mensagensAgrupadas.map(m => {
      // Separador de data
      if (m.tipo === 'separador_data') {
        return `
          <div id="${m.id}" style="display: flex; justify-content: center; margin: 24px 0 16px 0;" data-separador-data="${m.data}">
            <div style="background: #e2e8f0; color: #4a5568; padding: 6px 16px; border-radius: 16px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
              ${m.texto}
            </div>
          </div>
        `;
      }
      
      // Mensagem normal
      const isRecebida = m.tipo === 'recebida';
      const align = isRecebida ? 'flex-start' : 'flex-end';
      const bg = isRecebida ? '#f7fafc' : '#4a90e2';
      const color = isRecebida ? '#2d3748' : 'white';
      const hora = new Date(m.enviado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      
      // Mensagem citada (reply)
      let mensagemCitadaHtml = '';
      if (m.mensagem_citada_conteudo) {
        const nomeRemetente = m.mensagem_citada_usuario_nome || (m.mensagem_citada_usuario_id ? 'Atendente' : 'Cliente');
        const corBorda = isRecebida ? '#4a90e2' : '#ffffff50';
        const corTexto = isRecebida ? '#64748b' : '#ffffffcc';
        const corNome = isRecebida ? '#4a90e2' : '#ffffff';
        
        // Truncar conteúdo citado se for muito longo
        let conteudoCitado = m.mensagem_citada_conteudo;
        if (conteudoCitado.length > 80) {
          conteudoCitado = conteudoCitado.substring(0, 80) + '...';
        }
        
        mensagemCitadaHtml = `
          <div style="border-left: 3px solid ${corBorda}; padding: 6px 10px; margin-bottom: 8px; background: ${isRecebida ? '#e2e8f0' : '#ffffff15'}; border-radius: 6px;">
            <div style="font-size: 11px; font-weight: 600; color: ${corNome}; margin-bottom: 2px;">${escapeHtml(nomeRemetente)}</div>
            <div style="font-size: 12px; color: ${corTexto}; opacity: 0.9; line-height: 1.3;">${escapeHtml(conteudoCitado)}</div>
          </div>
        `;
      }
      
      let conteudo = '';
      
      // Mensagem deletada (apagada pelo usuário)
      if (m.deletada) {
        conteudo = `<div style="font-style: italic; opacity: 0.7; color: ${isRecebida ? '#94a3b8' : '#ffffff99'};">🗑️ Mensagem apagada</div>`;
      }
      // Mensagem removida
      else if (m.removida) {
        conteudo = `<div style="font-style: italic; opacity: 0.7;">🚫 Mensagem removida</div>`;
      }
      // Áudio
      else if (m.midia_tipo === 'audio' && m.midia_url) {
        conteudo = `
          <div style="display: flex; align-items: center; gap: 8px;">
            <span>🎤</span>
            <audio controls preload="metadata" style="max-width: 250px;">
              <source src="/api/whatsapp/media/${m.midia_url}" type="audio/mpeg">
              Áudio
            </audio>
          </div>
        `;
      }
      // Imagem
      else if (m.midia_tipo === 'image' && m.midia_url) {
        conteudo = `
          <img src="/api/whatsapp/media/${m.midia_url}" 
            alt="Imagem" 
            style="max-width: 280px; max-height: 280px; border-radius: 8px; cursor: pointer;"
            onclick="window.open('/api/whatsapp/media/${m.midia_url}', '_blank')"
          />
        `;
        if (m.conteudo && m.conteudo !== '📷 Imagem') {
          conteudo += `<div style="margin-top: 8px;">${escapeHtml(m.conteudo)}</div>`;
        }
      }
      // Documento
      else if (m.midia_tipo === 'document' && m.midia_url) {
        conteudo = `
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-size: 24px;">📄</span>
            <div>
              <div style="font-size: 13px;">${escapeHtml(m.conteudo || 'Documento')}</div>
              <a href="/api/whatsapp/media/${m.midia_url}" download target="_blank" style="font-size: 12px; color: #4a90e2;">
                Baixar
              </a>
            </div>
          </div>
        `;
      }
      // Texto
      else {
        conteudo = `<div style="word-wrap: break-word;">${escapeHtml(m.conteudo || '')}</div>`;
      }
      
      // ID único da mensagem para evitar duplicação
      const messageId = m.whatsapp_message_id || m.id;
      
      // Botão de responder apenas para mensagens recebidas
      const botaoResponder = isRecebida ? `
        <button 
          class="btn-responder-msg" 
          data-msg-id="${m.id}" 
          data-msg-whatsapp-id="${m.whatsapp_message_id || ''}"
          data-msg-conteudo="${escapeHtml(m.conteudo || '').replace(/"/g, '&quot;')}"
          style="position: absolute; top: 4px; right: 4px; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; font-size: 11px; cursor: pointer; display: none; transition: all 0.2s; color: #4a90e2; box-shadow: 0 2px 4px rgba(0,0,0,0.1);"
          onmouseover="this.style.background='#f7fafc'"
          onmouseout="this.style.background='#fff'"
        >
          ↩️ Responder
        </button>
      ` : '';
      
      // Botão de apagar apenas para mensagens enviadas e não deletadas
      const botaoApagar = (!isRecebida && !m.deletada) ? `
        <button 
          class="btn-apagar-msg" 
          data-msg-id="${m.id}"
          style="position: absolute; top: 4px; right: 4px; background: #fff; border: 1px solid #fee2e2; border-radius: 6px; padding: 4px 8px; font-size: 11px; cursor: pointer; display: none; transition: all 0.2s; color: #dc2626; box-shadow: 0 2px 4px rgba(0,0,0,0.1);"
          onmouseover="this.style.background='#fef2f2'"
          onmouseout="this.style.background='#fff'"
        >
          🗑️ Apagar
        </button>
      ` : '';
      
      return `
        <div style="display: flex; justify-content: ${align}; margin-bottom: 12px;" data-message-id="${messageId}">
          <div style="max-width: 70%; background: ${bg}; color: ${color}; padding: 10px 14px; border-radius: 12px; box-shadow: 0 1px 2px rgba(0,0,0,0.1); position: relative;" class="msg-bubble">
            ${botaoResponder}
            ${botaoApagar}
            ${mensagemCitadaHtml}
            ${conteudo}
            <div style="font-size: 11px; opacity: 0.7; margin-top: 4px; text-align: right;">
              ${hora}
            </div>
          </div>
        </div>
      `;
    }).join('');
    
    chatEl.innerHTML = html;
    
    // 8. Exibir e preencher painel lateral direito
    const painelInfo = document.getElementById('painel-info');
    if (painelInfo) {
      painelInfo.style.display = 'block';
      
      // Preencher informações do painel lateral
      const infoAvatar = document.getElementById('info-avatar');
      const infoNome = document.getElementById('info-nome');
      const infoTelefone = document.getElementById('info-telefone');
      const infoCelular = document.getElementById('info-celular');
      
      if (infoAvatar) infoAvatar.textContent = iniciais;
      if (infoNome) infoNome.textContent = nomeExibicao;
      if (infoTelefone) infoTelefone.textContent = conversa.numero_whatsapp || '';
      if (infoCelular) infoCelular.textContent = conversa.numero_whatsapp || '';
      
      // Atualizar nome do atendente no painel lateral
      const atendenteNomeEl = document.getElementById('info-atendente-nome');
      if (atendenteNomeEl) {
        atendenteNomeEl.textContent = conversa.atendente_nome || 'Sem atribuição';
      }
      
      // Atualizar badge do atendente no header do chat
      const chatAtendenteBadge = document.getElementById('chat-atendente-badge');
      const chatAtendenteNome = document.getElementById('chat-atendente-nome');
      if (chatAtendenteBadge && chatAtendenteNome) {
        if (conversa.atendente_nome) {
          chatAtendenteBadge.style.display = 'inline-flex';
          chatAtendenteNome.textContent = conversa.atendente_nome;
        } else {
          chatAtendenteBadge.style.display = 'none';
        }
      }
      
      // Atualizar badge do telefone no header do chat
      const chatTelefoneBadge = document.getElementById('chat-telefone-badge');
      const chatTelefoneApelido = document.getElementById('chat-telefone-apelido');
      if (chatTelefoneBadge && chatTelefoneApelido) {
        if (conversa.telefone_apelido) {
          chatTelefoneBadge.style.display = 'inline-flex';
          chatTelefoneApelido.textContent = conversa.telefone_apelido;
          
          // Aplicar cor personalizada se disponível
          if (conversa.telefone_cor) {
            chatTelefoneBadge.style.background = conversa.telefone_cor;
          }
        } else {
          chatTelefoneBadge.style.display = 'none';
        }
      }
      
      // Mostrar/ocultar botões de cadastrar e editar cliente
      const btnCadastrar = document.getElementById('btn-cadastrar-cliente-chat');
      const btnEditar = document.getElementById('btn-editar-cliente-chat');
      
      if (btnCadastrar && btnEditar) {
        if (conversa.pessoa_id) {
          btnCadastrar.style.display = 'none';
          btnEditar.style.display = 'inline-block';
        } else {
          btnCadastrar.style.display = 'inline-block';
          btnEditar.style.display = 'none';
        }
      }
      
      console.log('✅ Painel lateral exibido e preenchido');
    } else {
      console.warn('⚠️ Elemento painel-info não encontrado');
    }
    
    // 10. Mostrar botões de ação (resolver/transferir/desmarcar pendência)
    const statusConversa = conversa.status || 'ativa';
    const btnResolver = document.getElementById('btn-resolver');
    const btnReabrir = document.getElementById('btn-reabrir');
    const btnTransferir = document.getElementById('btn-transferir');
    const btnDesmarcarPendencia = document.getElementById('btn-desmarcar-pendencia');
    
    if (statusConversa === 'resolvida') {
      if (btnResolver) btnResolver.style.display = 'none';
      if (btnReabrir) btnReabrir.style.display = 'flex';
    } else {
      if (btnResolver) btnResolver.style.display = 'flex';
      if (btnReabrir) btnReabrir.style.display = 'none';
    }
    
    if (btnTransferir) btnTransferir.style.display = 'flex';
    
    // Mostrar botão de desmarcar pendência se conversa estiver pendente
    if (btnDesmarcarPendencia) {
      if (conversa.pendente_resposta === true) {
        btnDesmarcarPendencia.style.display = 'flex';
      } else {
        btnDesmarcarPendencia.style.display = 'none';
      }
    }
    
    // 11. Verificar e exibir status de janela 24h na barra superior
    const janela24hAtiva = conversa.janela24h_ativa;
    const janela24hExpirada = !janela24hAtiva;
    const indicadorJanela = document.getElementById('notification-metric-janela24h');
    const iconeJanela = document.getElementById('janela24h-icon');
    const textoJanela = document.getElementById('janela24h-texto');
    
    if (janela24hExpirada) {
      // Marcar que a janela expirou
      window.conversaAtiva.janela24hExpirada = true;
      
      // Atualizar indicador na barra superior - AMARELO
      if (indicadorJanela) {
        indicadorJanela.className = 'notification-metric notification-metric-warning';
        iconeJanela.textContent = '⚠️';
        textoJanela.textContent = 'Janela 24h Expirada - Use Templates';
      }
      
      // DESABILITAR envio normal
      const btnEnviar = document.querySelector('.input-btn-send');
      const textarea = document.getElementById('mensagem-texto');
      const btnTemplate = document.querySelector('[onclick="abrirSeletorTemplates()"]');
      
      if (btnEnviar) {
        btnEnviar.disabled = true;
        btnEnviar.style.opacity = '0.5';
        btnEnviar.style.cursor = 'not-allowed';
        btnEnviar.title = 'Janela de 24h expirada - Use templates';
      }
      
      if (textarea) {
        textarea.disabled = true;
        textarea.value = '';
        textarea.placeholder = '🚫 Digitação bloqueada - Use Templates';
        textarea.style.background = '#fef3c7';
        textarea.style.cursor = 'not-allowed';
      }
      
      if (btnTemplate) {
        btnTemplate.style.animation = 'pulse 2s infinite';
        btnTemplate.style.boxShadow = '0 0 10px rgba(72, 187, 120, 0.5)';
      }
    } else {
      // Janela OK
      window.conversaAtiva.janela24hExpirada = false;
      
      // Atualizar indicador na barra superior - VERDE
      if (indicadorJanela) {
        indicadorJanela.className = 'notification-metric notification-metric-success';
        iconeJanela.textContent = '✅';
        textoJanela.textContent = 'Janela 24h Ativa';
      }
      
      // Restaurar envio normal
      const btnEnviar = document.querySelector('.input-btn-send');
      const textarea = document.getElementById('mensagem-texto');
      const btnTemplate = document.querySelector('[onclick="abrirSeletorTemplates()"]');
      
      if (btnEnviar) {
        btnEnviar.disabled = false;
        btnEnviar.style.opacity = '';
        btnEnviar.style.cursor = '';
        btnEnviar.title = 'Enviar (Enter)';
      }
      
      if (textarea) {
        textarea.disabled = false;
        textarea.placeholder = 'Digite sua mensagem...';
        textarea.style.background = '';
        textarea.style.cursor = '';
      }
      
      if (btnTemplate) {
        btnTemplate.style.animation = '';
        btnTemplate.style.boxShadow = '';
      }
    }
    
    // 12. Adicionar event listeners para botões de responder e apagar
    const msgBubbles = document.querySelectorAll('.msg-bubble');
    msgBubbles.forEach(bubble => {
      const btnResponder = bubble.querySelector('.btn-responder-msg');
      const btnApagar = bubble.querySelector('.btn-apagar-msg');
      
      // Event listeners para botão de responder
      if (btnResponder) {
        // Mostrar botão no hover
        bubble.addEventListener('mouseenter', () => {
          btnResponder.style.setProperty('display', 'block', 'important');
        });
        bubble.addEventListener('mouseleave', () => {
          btnResponder.style.setProperty('display', 'none', 'important');
        });
        
        // Click no botão de responder
        btnResponder.addEventListener('click', (e) => {
          e.stopPropagation();
          const msgId = btnResponder.getAttribute('data-msg-id');
          const msgWhatsappId = btnResponder.getAttribute('data-msg-whatsapp-id');
          const msgConteudo = btnResponder.getAttribute('data-msg-conteudo');
          
          // Remover destaque de qualquer mensagem anteriormente selecionada
          document.querySelectorAll('.msg-bubble').forEach(b => {
            b.style.border = '';
            b.style.boxShadow = '';
            b.style.transform = '';
          });
          
          // Destacar a mensagem selecionada
          bubble.style.border = '2px solid #2196f3';
          bubble.style.boxShadow = '0 0 0 3px rgba(33, 150, 243, 0.1)';
          bubble.style.transform = 'scale(1.02)';
          bubble.style.transition = 'all 0.2s ease';
          
          // Armazenar mensagem sendo respondida
          window.mensagemSendoRespondida = {
            id: msgId,
            whatsappMessageId: msgWhatsappId,
            conteudo: msgConteudo,
            bubbleElement: bubble
          };
          
          // Mostrar preview
          mostrarPreviewResposta(msgConteudo);
          
          // Focar no campo de texto
          const textarea = document.getElementById('mensagem-texto');
          if (textarea) textarea.focus();
        });
      }
      
      // Event listeners para botão de apagar
      if (btnApagar) {
        // Mostrar botão no hover
        bubble.addEventListener('mouseenter', () => {
          btnApagar.style.setProperty('display', 'block', 'important');
        });
        bubble.addEventListener('mouseleave', () => {
          btnApagar.style.setProperty('display', 'none', 'important');
        });
        
        // Click no botão de apagar
        btnApagar.addEventListener('click', async (e) => {
          e.stopPropagation();
          const msgId = btnApagar.getAttribute('data-msg-id');
          
          // 🛡️ VALIDAÇÃO DEFENSIVA: Verificar se msgId existe
          console.log('🗑️ [DELETE] Tentativa de deletar mensagem. ID obtido:', msgId);
          
          if (!msgId || msgId === 'undefined' || msgId === 'null') {
            console.error('❌ [DELETE] ID da mensagem inválido:', {
              msgId: msgId,
              tipo: typeof msgId,
              bubble: bubble,
              dataAttribute: btnApagar.getAttribute('data-msg-id')
            });
            
            const errorMsg = 'Erro: ID da mensagem não encontrado. Tente recarregar a conversa (Cmd+Shift+R).';
            
            if (typeof mostrarAlerta === 'function') {
              mostrarAlerta(errorMsg, 'error');
            } else {
              alert(errorMsg);
            }
            return;
          }
          
          // Confirmar antes de apagar
          const confirmacao = confirm('Tem certeza que deseja apagar esta mensagem? Esta ação não pode ser desfeita.');
          
          if (!confirmacao) {
            console.log('🗑️ [DELETE] Usuário cancelou a operação');
            return;
          }
          
          try {
            console.log('🗑️ [DELETE] Iniciando processo de deleção para mensagem ID:', msgId);
            
            // Desabilitar botão durante a requisição
            btnApagar.disabled = true;
            btnApagar.style.opacity = '0.5';
            btnApagar.style.cursor = 'not-allowed';
            btnApagar.textContent = '⏳ Apagando...';
            
            // Chamar endpoint para deletar mensagem
            const url = `/api/whatsapp/mensagens/${msgId}`;
            console.log('🗑️ [DELETE] Chamando endpoint:', url);
            
            const response = await fetch(url, {
              method: 'DELETE',
              credentials: 'include'
            });
            
            console.log('🗑️ [DELETE] Resposta HTTP:', response.status, response.statusText);
            
            if (!response.ok) {
              const errorData = await response.json();
              console.error('❌ [DELETE] Erro retornado pelo servidor:', errorData);
              throw new Error(errorData.error || 'Erro ao apagar mensagem');
            }
            
            const successData = await response.json();
            console.log('✅ [DELETE] Mensagem deletada com sucesso:', successData);
            
            // Sucesso - atualizar a mensagem no frontend
            const conteudoDiv = bubble.querySelector('div[style*="word-wrap"]') || bubble.querySelector('div:not([style*="position"])');
            if (conteudoDiv) {
              conteudoDiv.innerHTML = '<div style="font-style: italic; opacity: 0.7; color: #ffffff99;">🗑️ Mensagem apagada</div>';
            }
            
            // Remover o botão de apagar
            btnApagar.remove();
            
            // Notificar sucesso
            if (typeof mostrarAlerta === 'function') {
              mostrarAlerta('Mensagem apagada com sucesso', 'success');
            }
            
          } catch (error) {
            console.error('❌ [DELETE] Erro ao apagar mensagem:', {
              mensagem: error.message,
              stack: error.stack,
              msgId: msgId,
              erro: error
            });
            
            // Restaurar botão
            btnApagar.disabled = false;
            btnApagar.style.opacity = '1';
            btnApagar.style.cursor = 'pointer';
            btnApagar.textContent = '🗑️ Apagar';
            
            // Notificar erro
            if (typeof mostrarAlerta === 'function') {
              mostrarAlerta(`Erro ao apagar mensagem: ${error.message}`, 'error');
            } else {
              alert(`Erro ao apagar mensagem: ${error.message}`);
            }
          }
        });
      }
    });
    
    // 13. Scroll para o final (respeitando a área protegida de 180px)
    setTimeout(() => {
      const AREA_PROTEGIDA = 180; // Espaço reservado para input + alerta
      chatEl.scrollTop = chatEl.scrollHeight - chatEl.clientHeight - AREA_PROTEGIDA;
    }, 100);
    
    console.log('✅ [NOVA FUNÇÃO] Conversa carregada com sucesso!');
    
  } catch (error) {
    console.error('❌ [NOVA FUNÇÃO] Erro ao abrir conversa:', error);
    console.error('Stack:', error.stack);
    
    const chatEl = document.getElementById('area-chat');
    if (chatEl) {
      chatEl.innerHTML = `
        <div style="text-align: center; padding: 40px; color: #ef4444;">
          <h3>❌ Erro ao carregar conversa</h3>
          <p style="margin-top: 10px; font-size: 14px;">${error.message}</p>
          <button onclick="abrirConversaNovo(${conversaId})" style="margin-top: 20px; padding: 10px 20px; background: #4a90e2; color: white; border: none; border-radius: 6px; cursor: pointer;">
            🔄 Tentar novamente
          </button>
        </div>
      `;
    }
    
    if (typeof mostrarAlerta === 'function') {
      mostrarAlerta(`Erro: ${error.message}`, 'error');
    }
  }
}

// Função para mostrar preview da mensagem sendo respondida
function mostrarPreviewResposta(conteudo) {
  // Remover preview anterior se existir
  const previewExistente = document.getElementById('preview-resposta');
  if (previewExistente) {
    previewExistente.remove();
  }
  
  // Truncar conteúdo se muito longo
  let conteudoTruncado = conteudo;
  if (conteudoTruncado.length > 50) {
    conteudoTruncado = conteudoTruncado.substring(0, 50) + '...';
  }
  
  // Criar preview
  const previewHtml = `
    <div id="preview-resposta" style="background: #e3f2fd; border-left: 3px solid #2196f3; padding: 8px 12px; margin-bottom: 8px; border-radius: 6px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.background='#bbdefb'" onmouseout="this.style.background='#e3f2fd'" title="Clique para ver a mensagem original">
      <div style="flex: 1; pointer-events: none;">
        <div style="font-weight: 600; color: #2196f3; margin-bottom: 2px; font-size: 11px;">↩️ Respondendo (clique para ver):</div>
        <div style="color: #546e7a; line-height: 1.3;">${escapeHtml(conteudoTruncado)}</div>
      </div>
      <button onclick="event.stopPropagation(); cancelarResposta();" style="background: transparent; border: none; color: #78909c; cursor: pointer; font-size: 18px; padding: 4px; margin-left: 8px;" title="Cancelar resposta">
        ✕
      </button>
    </div>
  `;
  
  // Inserir preview antes do textarea
  const inputContainer = document.querySelector('.chat-input');
  if (inputContainer) {
    inputContainer.insertAdjacentHTML('afterbegin', previewHtml);
    
    // Adicionar event listener para scroll até mensagem original
    const preview = document.getElementById('preview-resposta');
    if (preview && window.mensagemSendoRespondida && window.mensagemSendoRespondida.bubbleElement) {
      preview.addEventListener('click', () => {
        const bubble = window.mensagemSendoRespondida.bubbleElement;
        if (bubble) {
          // Fazer scroll até a mensagem
          bubble.scrollIntoView({ behavior: 'smooth', block: 'center' });
          
          // Piscar a mensagem para destacar
          const originalBorder = bubble.style.border;
          bubble.style.border = '2px solid #ff9800';
          setTimeout(() => {
            bubble.style.border = originalBorder;
          }, 500);
        }
      });
    }
  }
}

// Função para cancelar resposta
window.cancelarResposta = function() {
  // Remover destaque visual da mensagem selecionada
  if (window.mensagemSendoRespondida && window.mensagemSendoRespondida.bubbleElement) {
    const bubble = window.mensagemSendoRespondida.bubbleElement;
    bubble.style.border = '';
    bubble.style.boxShadow = '';
    bubble.style.transform = '';
  }
  
  // Limpar estado
  window.mensagemSendoRespondida = null;
  
  // Remover preview
  const preview = document.getElementById('preview-resposta');
  if (preview) {
    preview.remove();
  }
};

// Exportar para uso global
window.abrirConversaNovo = abrirConversaNovo;
