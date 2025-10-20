// ========== FUNÇÃO NOVA E SIMPLES PARA ABRIR CONVERSAS ==========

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
      conversa: conversa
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
    
    if (chatTitulo) chatTitulo.textContent = nomeExibicao;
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
      
      let conteudo = '';
      
      // Mensagem removida
      if (m.removida) {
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
          conteudo += `<div style="margin-top: 8px;">${m.conteudo}</div>`;
        }
      }
      // Documento
      else if (m.midia_tipo === 'document' && m.midia_url) {
        conteudo = `
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-size: 24px;">📄</span>
            <div>
              <div style="font-size: 13px;">${m.conteudo || 'Documento'}</div>
              <a href="/api/whatsapp/media/${m.midia_url}" download target="_blank" style="font-size: 12px; color: #4a90e2;">
                Baixar
              </a>
            </div>
          </div>
        `;
      }
      // Texto
      else {
        conteudo = `<div style="word-wrap: break-word;">${m.conteudo || ''}</div>`;
      }
      
      return `
        <div style="display: flex; justify-content: ${align}; margin-bottom: 12px;">
          <div style="max-width: 70%; background: ${bg}; color: ${color}; padding: 10px 14px; border-radius: 12px; box-shadow: 0 1px 2px rgba(0,0,0,0.1);">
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
      if (infoNome) infoNome.innerHTML = nomeExibicao;
      if (infoTelefone) infoTelefone.textContent = conversa.numero_whatsapp || '';
      if (infoCelular) infoCelular.textContent = conversa.numero_whatsapp || '';
      
      console.log('✅ Painel lateral exibido e preenchido');
    } else {
      console.warn('⚠️ Elemento painel-info não encontrado');
    }
    
    // 9. Scroll para o final
    setTimeout(() => {
      chatEl.scrollTop = chatEl.scrollHeight;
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

// Exportar para uso global
window.abrirConversaNovo = abrirConversaNovo;
