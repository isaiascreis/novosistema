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
    
    // 2.5 Buscar histórico de chamadas
    console.log('📞 Buscando histórico de chamadas...');
    const chamadasResponse = await fetch(`/api/whatsapp/conversas/${conversaId}/chamadas`, {
      credentials: 'include'
    });
    
    let chamadas = [];
    if (chamadasResponse.ok) {
      chamadas = await chamadasResponse.json();
      console.log('✅ Chamadas encontradas:', chamadas.length);
    }
    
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
    
    // Atualizar avatar com foto ou iniciais
    if (chatAvatar) {
      chatAvatar.innerHTML = ''; // Limpar conteúdo anterior
      
      if (conversa.foto_perfil_url && conversa.foto_perfil_url.trim() !== '') {
        // Mostrar foto de perfil
        const img = document.createElement('img');
        img.src = conversa.foto_perfil_url;
        img.alt = nomeExibicao;
        img.style.cssText = 'width: 100%; height: 100%; object-fit: cover; border-radius: 50%;';
        img.onerror = function() {
          // Se a foto falhar, mostrar iniciais
          this.parentElement.innerHTML = '';
          this.parentElement.textContent = iniciais;
          this.parentElement.style.backgroundImage = '';
        };
        chatAvatar.appendChild(img);
        chatAvatar.style.backgroundImage = 'none'; // Remover background de iniciais
      } else {
        // Mostrar iniciais (comportamento padrão)
        chatAvatar.textContent = iniciais;
      }
    }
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
    
    // 7. Carregar dados do painel lateral (ANTES de verificar mensagens vazias)
    // Carregar histórico de transferências
    carregarHistoricoTransferencias(conversaId);
    
    // Carregar etiquetas da conversa
    if (typeof atualizarEtiquetasVisuaisConversa === 'function') {
      atualizarEtiquetasVisuaisConversa();
    }
    
    // 8. Renderizar mensagens e chamadas
    // Mesclar mensagens e chamadas em uma única timeline
    const eventos = [...mensagens];
    
    // Adicionar chamadas ao array de eventos
    chamadas.forEach(chamada => {
      eventos.push({
        tipo: 'chamada',
        enviado_em: chamada.iniciada_em,
        chamada: chamada
      });
    });
    
    if (eventos.length === 0) {
      chatEl.innerHTML = '<p style="text-align: center; color: #888; padding: 40px 0;">📭 Nenhuma mensagem ainda</p>';
      return;
    }
    
    // Ordenar eventos (mais antigos primeiro)
    eventos.sort((a, b) => new Date(a.enviado_em) - new Date(b.enviado_em));
    
    // 🔥 LIMPAR CHAT e usar função consistente de renderização
    chatEl.innerHTML = '';
    
    // Agrupar eventos por data (usando função do app.js se disponível)
    const eventosAgrupados = typeof agruparMensagensPorData === 'function' 
      ? agruparMensagensPorData(eventos)
      : agruparMensagensPorDataLocal(eventos);
    
    // Renderizar cada evento usando a mesma função que Socket.IO usa
    eventosAgrupados.forEach(m => {
      // Separador de data
      if (m.tipo === 'separador_data') {
        const msgData = new Date(m.data);
        msgData.setHours(0, 0, 0, 0);
        const msgDataStr = msgData.toISOString();
        const separadorId = `date-sep-${msgDataStr}`;
        
        // Verificar se separador já existe
        if (!chatEl.querySelector(`#${CSS.escape(separadorId)}`)) {
          const separador = document.createElement('div');
          separador.id = separadorId;
          separador.style.cssText = 'display: flex; justify-content: center; margin: 24px 0 16px 0;';
          separador.setAttribute('data-separador-data', msgDataStr);
          separador.innerHTML = `
            <div style="background: #e2e8f0; color: #4a5568; padding: 6px 16px; border-radius: 16px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
              ${m.texto}
            </div>
          `;
          chatEl.appendChild(separador);
        }
        return;
      }
      
      // Renderizar chamada
      if (m.tipo === 'chamada') {
        renderizarChamadaNoChat(m.chamada);
        return;
      }
      
      // ✅ Usar a mesma função que Socket.IO usa para mensagens normais
      if (typeof adicionarMensagemNoChat === 'function') {
        adicionarMensagemNoChat(m);
      }
    });
    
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
    
    // 9. Mostrar botões de ação (resolver/transferir/desmarcar pendência)
    const statusConversa = conversa.status || 'ativa';
    const btnResolver = document.getElementById('btn-resolver');
    const btnReabrir = document.getElementById('btn-reabrir');
    const btnTransferir = document.getElementById('btn-transferir');
    const btnLigar = document.getElementById('btn-ligar');
    const btnDesmarcarPendencia = document.getElementById('btn-desmarcar-pendencia');
    
    if (statusConversa === 'resolvida') {
      if (btnResolver) btnResolver.style.display = 'none';
      if (btnReabrir) btnReabrir.style.display = 'flex';
    } else {
      if (btnResolver) btnResolver.style.display = 'flex';
      if (btnReabrir) btnReabrir.style.display = 'none';
    }
    
    if (btnTransferir) btnTransferir.style.display = 'flex';
    if (btnLigar) btnLigar.style.display = 'flex';
    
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
    
    // 12. Adicionar event listeners para botão de responder
    const msgBubbles = document.querySelectorAll('.msg-bubble');
    msgBubbles.forEach(bubble => {
      const btnResponder = bubble.querySelector('.btn-responder-msg');
      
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

// Função para carregar histórico de transferências
async function carregarHistoricoTransferencias(conversaId) {
  const historicoEl = document.getElementById('historico-transferencias');
  
  if (!historicoEl) {
    console.warn('⚠️ Elemento historico-transferencias não encontrado');
    return;
  }
  
  try {
    const response = await fetch(`/api/whatsapp/conversas/${conversaId}/transferencias`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao carregar histórico');
    }
    
    const transferencias = await response.json();
    
    if (transferencias.length === 0) {
      historicoEl.innerHTML = `
        <div style="padding: 12px; text-align: center; color: #718096; font-size: 12px;">
          Nenhuma transferência registrada
        </div>
      `;
      return;
    }
    
    const html = transferencias.map(t => {
      const data = new Date(t.created_at);
      const dataFormatada = `${data.getDate().toString().padStart(2, '0')}/${(data.getMonth() + 1).toString().padStart(2, '0')}/${data.getFullYear()}`;
      const horaFormatada = `${data.getHours().toString().padStart(2, '0')}:${data.getMinutes().toString().padStart(2, '0')}`;
      
      const atendenteAnterior = t.atendente_anterior_nome || 'Não atribuído';
      const atendenteNovo = t.atendente_novo_nome || 'Não atribuído';
      const transferidoPor = t.transferido_por_nome || 'Sistema';
      
      return `
        <div style="padding: 10px; border-left: 3px solid #2563eb; background: #f7fafc; border-radius: 6px; margin-bottom: 8px;">
          <div style="font-size: 11px; color: #2d3748; margin-bottom: 4px;">
            <strong>${atendenteAnterior}</strong> → <strong style="color: #2563eb;">${atendenteNovo}</strong>
          </div>
          <div style="font-size: 10px; color: #718096;">
            Por: ${transferidoPor}
          </div>
          <div style="font-size: 10px; color: #a0aec0; margin-top: 2px;">
            ${dataFormatada} às ${horaFormatada}
          </div>
        </div>
      `;
    }).join('');
    
    historicoEl.innerHTML = html;
    console.log(`✅ Carregado histórico de ${transferencias.length} transferência(s)`);
    
  } catch (error) {
    console.error('❌ Erro ao carregar histórico de transferências:', error);
    historicoEl.innerHTML = `
      <div style="padding: 12px; text-align: center; color: #e53e3e; font-size: 12px;">
        Erro ao carregar histórico
      </div>
    `;
  }
}

// Função fallback local para agrupar mensagens por data
function agruparMensagensPorDataLocal(mensagens) {
  const grupos = [];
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
      
      grupos.push({
        tipo: 'separador_data',
        data: msg.enviado_em,
        texto: textoData
      });
    }
    
    // Adicionar mensagem individual
    grupos.push(msg);
  });
  
  return grupos;
}

// ==========================================
// GERENCIAMENTO DE ETIQUETAS DA CONVERSA
// ==========================================

let etiquetasDisponiveisGlobal = [];

async function abrirModalGerenciarEtiquetasConversa() {
  if (!conversaAtiva || !conversaAtiva.id) {
    alert('Nenhuma conversa ativa');
    return;
  }
  
  try {
    const response = await fetch('/api/etiquetas', {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar etiquetas');
    
    etiquetasDisponiveisGlobal = await response.json();
    
    const responseEtiquetasConversa = await fetch(`/api/whatsapp/conversas/${conversaAtiva.id}/etiquetas`, {
      credentials: 'include'
    });
    
    const etiquetasDaConversa = await responseEtiquetasConversa.json();
    const idsEtiquetasAtivas = new Set(etiquetasDaConversa.map(e => e.id));
    
    const listaEtiquetas = document.getElementById('lista-etiquetas-disponiveis');
    listaEtiquetas.innerHTML = etiquetasDisponiveisGlobal.map(etiqueta => {
      const ativo = idsEtiquetasAtivas.has(etiqueta.id);
      const icone = etiqueta.icone || '🏷️';
      
      return `
        <div onclick="toggleEtiquetaConversa(${etiqueta.id})" style="display: flex; align-items: center; gap: 12px; padding: 12px; background: ${ativo ? etiqueta.cor + '15' : 'white'}; border: 2px solid ${ativo ? etiqueta.cor : '#e2e8f0'}; border-radius: 8px; cursor: pointer; transition: all 0.2s;" data-etiqueta-item="${etiqueta.id}">
          <div style="width: 24px; height: 24px; border-radius: 50%; background: ${etiqueta.cor}; display: flex; align-items: center; justify-content: center; font-size: 14px; flex-shrink: 0;">
            ${ativo ? '✓' : ''}
          </div>
          <div style="flex: 1;">
            <div style="font-size: 13px; font-weight: 600; color: #2d3748; display: flex; align-items: center; gap: 6px;">
              <span>${icone}</span>
              <span>${etiqueta.nome}</span>
            </div>
          </div>
        </div>
      `;
    }).join('');
    
    document.getElementById('modal-etiquetas-conversa').style.display = 'flex';
  } catch (error) {
    console.error('Erro ao abrir modal de etiquetas:', error);
    alert('Erro ao carregar etiquetas');
  }
}

async function toggleEtiquetaConversa(etiquetaId) {
  if (!conversaAtiva || !conversaAtiva.id) return;
  
  try {
    const responseAtual = await fetch(`/api/whatsapp/conversas/${conversaAtiva.id}/etiquetas`, {
      credentials: 'include'
    });
    const etiquetasAtuais = await responseAtual.json();
    const jaTemEtiqueta = etiquetasAtuais.some(e => e.id === etiquetaId);
    
    let response;
    if (jaTemEtiqueta) {
      response = await fetch(`/api/whatsapp/conversas/${conversaAtiva.id}/etiquetas/${etiquetaId}`, {
        method: 'DELETE',
        credentials: 'include'
      });
    } else {
      response = await fetch(`/api/whatsapp/conversas/${conversaAtiva.id}/etiquetas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ etiquetaId })
      });
    }
    
    if (!response.ok) throw new Error('Erro ao atualizar etiqueta');
    
    await atualizarEtiquetasVisuaisConversa();
    
    const etiqueta = etiquetasDisponiveisGlobal.find(e => e.id === etiquetaId);
    const itemEtiqueta = document.querySelector(`[data-etiqueta-item="${etiquetaId}"]`);
    if (itemEtiqueta && etiqueta) {
      const ativo = !jaTemEtiqueta;
      itemEtiqueta.style.background = ativo ? etiqueta.cor + '15' : 'white';
      itemEtiqueta.style.borderColor = ativo ? etiqueta.cor : '#e2e8f0';
      itemEtiqueta.querySelector('div:first-child').innerHTML = ativo ? '✓' : '';
    }
    
    if (typeof renderizarListaConversas === 'function') {
      const conversaIndex = todasConversas.findIndex(c => c.id === conversaAtiva.id);
      if (conversaIndex !== -1) {
        const responseConversa = await fetch(`/api/whatsapp/conversas`, {
          credentials: 'include'
        });
        if (responseConversa.ok) {
          const conversasAtualizadas = await responseConversa.json();
          const conversaAtualizada = conversasAtualizadas.find(c => c.id === conversaAtiva.id);
          if (conversaAtualizada) {
            todasConversas[conversaIndex] = conversaAtualizada;
            conversaAtiva.etiquetas = conversaAtualizada.etiquetas;
            renderizarListaConversas();
          }
        }
      }
    }
    
  } catch (error) {
    console.error('Erro ao atualizar etiqueta:', error);
    alert('Erro ao atualizar etiqueta da conversa');
  }
}

async function atualizarEtiquetasVisuaisConversa() {
  if (!conversaAtiva || !conversaAtiva.id) return;
  
  try {
    const response = await fetch(`/api/whatsapp/conversas/${conversaAtiva.id}/etiquetas`, {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar etiquetas');
    
    const etiquetas = await response.json();
    const containerEtiquetas = document.getElementById('etiquetas-conversa-atual');
    
    if (!containerEtiquetas) return;
    
    if (etiquetas.length === 0) {
      containerEtiquetas.innerHTML = '<p style="color: #a0aec0; font-size: 11px; margin: 0;">Nenhuma etiqueta</p>';
    } else {
      containerEtiquetas.innerHTML = etiquetas.map(etiqueta => {
        const icone = etiqueta.icone ? etiqueta.icone + ' ' : '';
        return `<span style="display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 12px; font-size: 10px; font-weight: 600; color: white; background: ${etiqueta.cor}; text-shadow: 0 1px 2px rgba(0,0,0,0.2);">${icone}${etiqueta.nome}</span>`;
      }).join('');
    }
  } catch (error) {
    console.error('Erro ao atualizar etiquetas visuais:', error);
  }
}

function fecharModalEtiquetasConversa() {
  document.getElementById('modal-etiquetas-conversa').style.display = 'none';
}

function renderizarChamadaNoChat(chamada) {
  const chatEl = document.getElementById('area-chat');
  if (!chatEl) return;
  
  const statusInfo = {
    ringing: { icone: '📞', texto: 'Chamada não atendida', cor: '#f59e0b' },
    accepted: { icone: '📞', texto: 'Chamada', cor: '#10b981' },
    rejected: { icone: '📵', texto: 'Chamada recusada', cor: '#ef4444' },
    ended: { icone: '📞', texto: 'Chamada', cor: '#10b981' }
  };
  
  const status = statusInfo[chamada.status] || statusInfo.ringing;
  
  let duracao = '';
  if (chamada.duracao_segundos && chamada.status === 'ended') {
    const minutos = Math.floor(chamada.duracao_segundos / 60);
    const segundos = chamada.duracao_segundos % 60;
    duracao = ` • ${minutos}:${segundos.toString().padStart(2, '0')}`;
  }
  
  const hora = new Date(chamada.iniciada_em).toLocaleTimeString('pt-BR', { 
    hour: '2-digit', 
    minute: '2-digit' 
  });
  
  const tipo = chamada.tipo === 'incoming' ? 'Recebida' : 'Realizada';
  
  const chamadaEl = document.createElement('div');
  chamadaEl.style.cssText = `
    display: flex;
    justify-content: center;
    margin: 12px 0;
  `;
  
  chamadaEl.innerHTML = `
    <div style="
      background: #f7fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 10px 16px;
      max-width: 280px;
      text-align: center;
      box-shadow: 0 1px 3px rgba(0,0,0,0.05);
    ">
      <div style="font-size: 24px; margin-bottom: 6px;">${status.icone}</div>
      <div style="font-size: 12px; color: ${status.cor}; font-weight: 600; margin-bottom: 4px;">
        ${status.texto} • ${tipo}
      </div>
      <div style="font-size: 11px; color: #718096;">
        ${hora}${duracao}
      </div>
      ${chamada.atendente_nome ? `<div style="font-size: 10px; color: #a0aec0; margin-top: 4px;">Por: ${escapeHtml(chamada.atendente_nome)}</div>` : ''}
    </div>
  `;
  
  chatEl.appendChild(chamadaEl);
}

// Exportar para uso global
window.abrirConversaNovo = abrirConversaNovo;
window.carregarHistoricoTransferencias = carregarHistoricoTransferencias;
window.abrirModalGerenciarEtiquetasConversa = abrirModalGerenciarEtiquetasConversa;
window.toggleEtiquetaConversa = toggleEtiquetaConversa;
window.fecharModalEtiquetasConversa = fecharModalEtiquetasConversa;
window.atualizarEtiquetasVisuaisConversa = atualizarEtiquetasVisuaisConversa;
window.renderizarChamadaNoChat = renderizarChamadaNoChat;
