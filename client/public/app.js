const API_URL = '/api';

let usuarioLogado = null;
let modoAtual = 'erp';
let socket = null;
let conversaAtiva = null;
let pollingInterval = null; // Intervalo de polling para novas mensagens
let mensagensProntas = []; // Mensagens prontas para autocomplete
let enviandoMensagem = false; // Flag para bloquear polling durante envio
let audioTocando = false; // Flag para pausar polling quando áudio está tocando
let autocompleteCliente = null; // Autocomplete de cliente na nova venda
let autocompleteClienteEdicao = null; // Autocomplete de cliente na edição de venda

// 📞 Variáveis para sistema de alerta de chamada
let ringtoneAudio = null; // Áudio do toque
let tituloPiscanteInterval = null; // Intervalo para piscar o título
let tituloOriginal = document.title; // Título original da página

// Função para escapar HTML e prevenir XSS
function escapeHtml(unsafe) {
  if (!unsafe) return '';
  return String(unsafe)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Função para formatar CPF ou CNPJ
function formatarCPF(cpfCnpj) {
  if (!cpfCnpj) return '';
  const cleaned = String(cpfCnpj).replace(/\D/g, '');
  
  // CPF (11 dígitos)
  if (cleaned.length === 11) {
    return cleaned.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  }
  
  // CNPJ (14 dígitos)
  if (cleaned.length === 14) {
    return cleaned.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  }
  
  // Retorna o valor original se não for CPF nem CNPJ
  return cpfCnpj;
}

// Função para normalizar texto para busca (remove acentos e converte para lowercase)
function normalizarTexto(texto) {
  if (!texto) return '';
  return String(texto)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

// Função para criar autocomplete de busca de clientes
function criarAutocompleteCliente(inputId, clientes, onSelect) {
  const input = document.getElementById(inputId);
  if (!input) {
    console.warn(`Campo ${inputId} não encontrado`);
    return null;
  }

  // Criar container do autocomplete se não existir
  let container = input.parentElement.querySelector('.autocomplete-cliente-container');
  if (!container) {
    // Substituir select por input se necessário
    if (input.tagName === 'SELECT') {
      const newInput = document.createElement('input');
      newInput.type = 'text';
      newInput.id = input.id;
      newInput.className = input.className;
      newInput.placeholder = 'Digite o nome ou CPF do cliente...';
      newInput.style.cssText = input.style.cssText;
      
      // Preservar todos os atributos do select original
      Array.from(input.attributes).forEach(attr => {
        if (!['type', 'id', 'class', 'style'].includes(attr.name)) {
          newInput.setAttribute(attr.name, attr.value);
        }
      });
      
      input.replaceWith(newInput);
      // Atualizar referência
      return criarAutocompleteCliente(inputId, clientes, onSelect);
    }

    // Criar estrutura do autocomplete
    const wrapper = document.createElement('div');
    wrapper.className = 'autocomplete-cliente-wrapper';
    wrapper.style.position = 'relative';
    wrapper.style.width = '100%';
    
    input.parentElement.insertBefore(wrapper, input);
    wrapper.appendChild(input);
    
    container = document.createElement('div');
    container.className = 'autocomplete-cliente-container';
    container.style.cssText = `
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      max-height: 300px;
      overflow-y: auto;
      background: white;
      border: 1px solid #e2e8f0;
      border-radius: 0.375rem;
      box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
      z-index: 1000;
      display: none;
      margin-top: 4px;
    `;
    wrapper.appendChild(container);
  }

  // Estado do autocomplete
  let clienteSelecionado = null;
  let listaPessoas = clientes || [];

  // Atualizar lista de clientes
  const atualizarLista = (novaLista) => {
    listaPessoas = novaLista || [];
  };

  // Função para filtrar e mostrar sugestões
  const mostrarSugestoes = (termoBusca) => {
    const termo = normalizarTexto(termoBusca.trim());
    
    console.log('🔍 [AUTOCOMPLETE] Termo de busca:', termoBusca);
    console.log('🔍 [AUTOCOMPLETE] Termo normalizado:', termo);
    console.log('📋 [AUTOCOMPLETE] Total de pessoas na lista:', listaPessoas.length);
    
    if (termo.length === 0) {
      container.style.display = 'none';
      return;
    }

    // Filtrar clientes por nome ou CPF
    const sugestoes = listaPessoas.filter(pessoa => {
      const nome = normalizarTexto(pessoa.nome || '');
      const cpf = String(pessoa.cpf_cnpj || '').replace(/\D/g, '');
      const termoLimpo = termo.replace(/\D/g, '');
      
      console.log('🔍 [AUTOCOMPLETE] Comparando:', { 
        pessoaNome: pessoa.nome, 
        nomeNormalizado: nome, 
        cpf: pessoa.cpf_cnpj,
        cpfLimpo: cpf,
        incluiNome: nome.includes(termo),
        incluiCPF: cpf.includes(termoLimpo)
      });
      
      return nome.includes(termo) || cpf.includes(termoLimpo);
    });
    
    console.log('✅ [AUTOCOMPLETE] Sugestões encontradas:', sugestoes.length);

    // Limpar container
    container.innerHTML = '';

    if (sugestoes.length === 0) {
      container.innerHTML = '<div style="padding: 12px; color: #718096; font-size: 14px;">Nenhum cliente encontrado</div>';
      container.style.display = 'block';
      return;
    }

    // Criar itens de sugestão
    sugestoes.forEach(pessoa => {
      const item = document.createElement('div');
      item.className = 'autocomplete-cliente-item';
      item.style.cssText = `
        padding: 10px 12px;
        cursor: pointer;
        border-bottom: 1px solid #f7fafc;
        transition: background 0.2s;
      `;
      
      const cpfFormatado = pessoa.cpf_cnpj ? formatarCPF(pessoa.cpf_cnpj) : 'Sem CPF';
      item.innerHTML = `
        <div style="font-weight: 500; color: #2d3748; font-size: 14px;">${escapeHtml(pessoa.nome)}</div>
        <div style="color: #718096; font-size: 12px; margin-top: 2px;">CPF: ${cpfFormatado}</div>
      `;

      item.addEventListener('mouseenter', () => {
        item.style.backgroundColor = '#f7fafc';
      });

      item.addEventListener('mouseleave', () => {
        item.style.backgroundColor = 'white';
      });

      item.addEventListener('click', () => {
        clienteSelecionado = pessoa;
        input.value = `${pessoa.nome}${pessoa.cpf_cnpj ? ` (CPF: ${formatarCPF(pessoa.cpf_cnpj)})` : ''}`;
        container.style.display = 'none';
        
        if (onSelect) {
          onSelect(pessoa);
        }
      });

      container.appendChild(item);
    });

    container.style.display = 'block';
  };

  // Event listeners
  input.addEventListener('input', (e) => {
    clienteSelecionado = null;
    mostrarSugestoes(e.target.value);
  });

  input.addEventListener('focus', () => {
    if (input.value) {
      mostrarSugestoes(input.value);
    }
  });

  // Fechar ao clicar fora
  document.addEventListener('click', (e) => {
    if (!input.contains(e.target) && !container.contains(e.target)) {
      container.style.display = 'none';
    }
  });

  // API pública
  return {
    setClientes: atualizarLista,
    getClienteSelecionado: () => clienteSelecionado,
    setCliente: (pessoa) => {
      clienteSelecionado = pessoa;
      if (pessoa) {
        input.value = `${pessoa.nome}${pessoa.cpf_cnpj ? ` (CPF: ${formatarCPF(pessoa.cpf_cnpj)})` : ''}`;
      } else {
        input.value = '';
      }
    },
    limpar: () => {
      clienteSelecionado = null;
      input.value = '';
      container.style.display = 'none';
    }
  };
}

// Mapeamento de phone_number_ids para informações das linhas
function obterInfoLinha(phoneNumberId) {
  const linhas = {
    '837596492770358': {
      numeroCompleto: '+55 64 9 8103-5472',
      numeroExibicao: '5472',
      classe: 'linha-5472',
      cor: '#2563eb' // Azul
    },
    '823281037535923': {
      numeroCompleto: '+55 64 9 9291-1106',
      numeroExibicao: '1106',
      classe: 'linha-1106',
      cor: '#f97316' // Laranja
    }
  };
  
  return linhas[phoneNumberId] || {
    numeroCompleto: 'Desconhecido',
    numeroExibicao: '????',
    classe: 'linha-desconhecida',
    cor: '#718096'
  };
}

window.toggleMode360 = function() {
  console.log('🎬 toggleMode360 chamado. Modo atual:', modoAtual);
  const body = document.body;
  const toggleText = document.getElementById('toggle-text');
  const iconEl = document.querySelector('#btn-toggle-360 .icon');
  
  if (modoAtual === 'erp') {
    console.log('🎬 Entrando no modo atendimento - iniciando tela de loading...');
    
    // Mostrar tela de loading com novo ID
    const loadingScreen = document.getElementById('loading-atendimento-screen');
    console.log('🎬 Elemento loading-atendimento-screen encontrado:', loadingScreen);
    
    if (loadingScreen) {
      console.log('✅ Exibindo tela de loading...');
      
      // Forçar exibição
      loadingScreen.style.setProperty('display', 'block', 'important');
      loadingScreen.style.setProperty('position', 'fixed', 'important');
      loadingScreen.style.setProperty('top', '0', 'important');
      loadingScreen.style.setProperty('left', '0', 'important');
      loadingScreen.style.setProperty('width', '100vw', 'important');
      loadingScreen.style.setProperty('height', '100vh', 'important');
      loadingScreen.style.setProperty('z-index', '999999', 'important');
      
      // Forçar scroll para topo e bloquear body
      window.scrollTo(0, 0);
      document.body.style.overflow = 'hidden';
      
      console.log('📏 Display atual:', window.getComputedStyle(loadingScreen).display);
      console.log('📏 Z-index atual:', window.getComputedStyle(loadingScreen).zIndex);
      
      // Resetar barra de progresso
      const progressBar = document.getElementById('loading-progress-bar');
      if (progressBar) {
        progressBar.style.animation = 'none';
        setTimeout(() => {
          progressBar.style.animation = 'loading-bar 3s linear forwards';
        }, 10);
      }
      
      // Após 3 segundos, esconder loading e mostrar atendimento
      setTimeout(() => {
        console.log('⏰ 3 segundos passados - escondendo loading');
        loadingScreen.style.display = 'none';
        document.body.style.overflow = ''; // Restaurar scroll
        body.classList.add('mode-atendimento');
        toggleText.textContent = 'ERP';
        iconEl.textContent = '📊';
        modoAtual = 'atendimento';
        inicializarAtendimento();
      }, 3000);
    } else {
      console.error('❌ Elemento loading-atendimento-screen NÃO encontrado no DOM!');
      alert('ERRO: Tela de loading não encontrada!');
    }
  } else {
    console.log('🎬 Saindo do modo atendimento - voltando para ERP');
    body.classList.remove('mode-atendimento');
    toggleText.textContent = 'Atendimento';
    iconEl.textContent = '📞';
    modoAtual = 'erp';
    pararPolling(); // Parar polling ao sair do modo atendimento
    pararVerificacaoAlertas(); // Parar verificação de alertas
  }
}

function inicializarAtendimento() {
  console.log('Modo Atendimento ativado');
  
  // Atualizar informações do usuário no CRM
  atualizarInfoUsuarioCRM();
  
  if (!socket) {
    socket = io();
    
    socket.on('connect', () => {
      console.log('Socket.IO conectado');
      if (usuarioLogado && usuarioLogado.id) {
        socket.emit('entrar_atendimento', usuarioLogado.id);
        console.log('Usuário entrou no atendimento:', usuarioLogado.id);
      }
    });
    
    socket.on('nova_mensagem', async (data) => {
      console.log('Nova mensagem recebida:', data);
      console.log('Conversa ativa:', conversaAtiva ? conversaAtiva.id : 'nenhuma');
      console.log('Data conversaId:', data.conversaId);
      
      if (conversaAtiva && String(conversaAtiva.id) === String(data.conversaId)) {
        console.log('✅ Adicionando mensagem ao chat da conversa ATIVA');
        
        // 🎯 NOVA LÓGICA: Adicionar mensagem incrementalmente SEMPRE (incluindo imagens)
        // Preservar scroll durante adição
        const chatEl = document.getElementById('area-chat');
        const scrollAntes = chatEl.scrollTop;
        const scrollHeightAntes = chatEl.scrollHeight;
        const clientHeight = chatEl.clientHeight;
        const estaNoFundo = scrollAntes >= (scrollHeightAntes - clientHeight - 150);
        
        adicionarMensagemNoChat(data.mensagem);
        
        // Preservar scroll intelligent (respeitando área protegida de 180px)
        if (estaNoFundo) {
          const AREA_PROTEGIDA = 180;
          chatEl.scrollTop = chatEl.scrollHeight - chatEl.clientHeight - AREA_PROTEGIDA;
        } else {
          const scrollHeightDepois = chatEl.scrollHeight;
          const diferencaAltura = scrollHeightDepois - scrollHeightAntes;
          chatEl.scrollTop = scrollAntes + diferencaAltura;
        }
      } else {
        console.log('⚠️ Mensagem de conversa diferente - não adicionando ao chat');
        
        // Mostrar toast para mensagens de outras conversas
        if (data.mensagem && !data.mensagem.enviada_por_usuario) {
          const clienteNome = data.clienteNome || 'Cliente';
          const mensagemTexto = data.mensagem.conteudo || data.mensagem.texto || 'Nova mensagem';
          mostrarToastMensagem(data.conversaId, clienteNome, mensagemTexto);
        }
      }
      
      // ✅ Tocar som se for mensagem recebida (conversa ativa OU inativa)
      if (data.mensagem && !data.mensagem.enviada_por_usuario) {
        tocarSomNotificacao();
      }
      
      // ✅ CORREÇÃO: Atualizar dados em memória ANTES de renderizar
      atualizarConversaEmMemoria(data);
    });
    
    socket.on('conversa_atualizada', (data) => {
      console.log('Conversa atualizada:', data);
      // ✅ CORREÇÃO: Atualizar dados em memória ANTES de renderizar
      if (data.conversa) {
        atualizarConversaCompleta(data.conversa);
      } else {
        renderizarListaConversas();
      }
    });

    socket.on('atendente_digitando', (data) => {
      if (conversaAtiva && conversaAtiva.id === data.conversaId) {
        mostrarIndicadorDigitando(data.usuarioNome, data.digitando);
      }
    });

    socket.on('status_mensagem_atualizado', (data) => {
      console.log('📊 Status atualizado:', data);
      atualizarStatusMensagem(data.whatsappMessageId, data.status);
    });

    socket.on('conversa_excluida', (data) => {
      console.log('🗑️ Conversa excluída:', data);
      // Remover da memória
      todasConversas = todasConversas.filter(c => c.id !== data.conversaId);
      
      // Se era a conversa ativa, limpar
      if (conversaAtiva && conversaAtiva.id === data.conversaId) {
        conversaAtiva = null;
        document.getElementById('chat-titulo').textContent = 'Selecione uma conversa';
        document.getElementById('chat-subtitulo').textContent = '';
        document.getElementById('btn-resolver').style.display = 'none';
        document.getElementById('btn-transferir').style.display = 'none';
        document.getElementById('painel-info').style.display = 'none';
        document.getElementById('area-chat').innerHTML = '<p style="text-align: center; color: #888; padding: 40px 0;">Selecione uma conversa para iniciar</p>';
        
        // Resetar indicador de janela 24h
        const indicadorJanela = document.getElementById('notification-metric-janela24h');
        const iconeJanela = document.getElementById('janela24h-icon');
        const textoJanela = document.getElementById('janela24h-texto');
        if (indicadorJanela) {
          indicadorJanela.className = 'notification-metric';
          iconeJanela.textContent = '⏰';
          textoJanela.textContent = 'Selecione uma conversa';
        }
      }
      
      // Re-renderizar
      renderizarListaConversas();
    });
    
    // 🟢 Listener para atualização de status online dos usuários
    socket.on('usuarios_online_atualizado', (data) => {
      console.log('🟢 Usuários online atualizados:', data.usuariosOnline);
      window.usuariosOnline = data.usuariosOnline || [];
      
      // Atualizar indicadores visuais na lista de conversas
      atualizarIndicadoresOnline();
    });
    
    socket.on('chamada_recebida', (data) => {
      console.log('📞 Chamada recebida:', data);
      
      const nomeCliente = data.cliente || data.from;
      
      // 🔔 TOCAR RINGTONE EM LOOP
      tocarRingtone();
      
      // ✨ PISCAR TÍTULO DA ABA
      piscarTitulo(`📞 ${nomeCliente} ligando!`);
      
      // 🎯 FOCAR JANELA
      focarJanela();
      
      // 📢 EXIBIR NOTIFICAÇÃO DESKTOP
      exibirNotificacaoDesktop(
        'Chamada WhatsApp Recebida',
        `${nomeCliente} está ligando agora!`,
        '/favicon.ico'
      );
      
      // 🚀 NAVEGAR AUTOMATICAMENTE PARA CRM 360° E ABRIR CONVERSA
      if (data.conversaId) {
        navegarParaConversaChamada(data.conversaId);
      }
      
      // Som de notificação curto (mantém compatibilidade)
      tocarSomNotificacao();
      
      mostrarToast('info', 'Chamada Recebida', `${nomeCliente} está ligando...`);
      
      // Armazenar dados da chamada recebida
      window.chamadaRecebida = {
        callId: data.callId,
        conversaId: data.conversaId,
        cliente: nomeCliente,
        from: data.from
      };
      
      // Exibir modal de chamada recebida
      mostrarModalChamadaRecebida(nomeCliente, data.from);
    });
    
    socket.on('chamada_atualizada', (data) => {
      console.log('📞 Chamada atualizada:', data);
      
      const chamada = data.chamada;
      
      // 🔇 PARAR RINGTONE E PISCAR quando aceitar/rejeitar/encerrar
      if (chamada.status === 'accepted' || chamada.status === 'rejected' || chamada.status === 'ended') {
        pararRingtone();
        pararPiscarTitulo();
        console.log('🔇 Ringtone e título piscante parados (status:', chamada.status + ')');
      }
      
      // Se for a conversa ativa, atualizar modal
      if (conversaAtiva && conversaAtiva.id === data.conversaId) {
        const nomeCliente = conversaAtiva.pessoaNome || conversaAtiva.numero_whatsapp || 'Cliente';
        
        let duracao = null;
        if (chamada.status === 'ended' && chamada.duracao_segundos) {
          const minutos = Math.floor(chamada.duracao_segundos / 60);
          const segundos = chamada.duracao_segundos % 60;
          duracao = `${minutos}:${segundos.toString().padStart(2, '0')}`;
        }
        
        exibirModalChamada({
          status: chamada.status,
          cliente: nomeCliente,
          callId: chamada.call_id,
          duracao: duracao
        });
        
        // Auto-fechar modal após 2 segundos se chamada encerrada
        if (chamada.status === 'ended' || chamada.status === 'rejected') {
          // 🔊 Parar áudio bidirecional
          pararAudioBidirecional();
          
          setTimeout(() => {
            fecharModalChamada();
          }, 2000);
        }
      }
    });
    
    // 📥 Listener para áudio recebido do WhatsApp
    let pacotesRecebidos = 0;
    socket.on('whatsapp_audio_incoming', (data) => {
      const { callId, samples, sampleRate } = data;
      pacotesRecebidos++;
      
      if (pacotesRecebidos === 1) {
        console.log('🎧 [AUDIO] Primeiro pacote de áudio recebido do WhatsApp');
      }
      
      // Tocar áudio recebido
      if (currentCallId === callId) {
        tocarAudioRecebido(samples, sampleRate);
      } else if (pacotesRecebidos % 50 === 0) {
        console.warn(`⚠️ [AUDIO] callId diferente: esperado ${currentCallId}, recebido ${callId}`);
      }
    });
    
    socket.on('disconnect', () => {
      console.log('Socket.IO desconectado');
    });
  }
  
  carregarConversas();
  carregarAtendentesNoFiltro(); // Carregar lista de atendentes no filtro
  carregarEstatisticasPorAtendente(); // Carregar tabs de atendentes
  carregarConversasCriticasJanela24h(); // Carregar alertas urgentes (janela 24h)
  iniciarPolling(); // Iniciar polling de 5 em 5 segundos
  carregarMetricasSLA(); // Carregar métricas SLA
  iniciarVerificacaoAlertas(); // Iniciar verificação de alertas de tempo de resposta
  
  // Atualizar métricas a cada 30 segundos
  setInterval(carregarMetricasSLA, 30000);
  setInterval(carregarEstatisticasPorAtendente, 30000); // Atualizar tabs de atendentes
}

// ========== DASHBOARD DE MÉTRICAS SLA ==========

function toggleDashboardSLA() {
  const content = document.getElementById('dashboard-sla-content');
  const arrow = document.getElementById('dashboard-sla-arrow');
  
  if (content.style.display === 'none') {
    content.style.display = 'block';
    arrow.textContent = '▲';
  } else {
    content.style.display = 'none';
    arrow.textContent = '▼';
  }
}

async function carregarMetricasSLA() {
  try {
    const response = await fetch('/api/whatsapp/metricas/sla', {
      credentials: 'include'
    });
    
    if (!response.ok) {
      console.error('Erro ao carregar métricas SLA:', response.status);
      return;
    }
    
    const metricas = await response.json();
    
    // Atualizar cards principais
    const tempoMedio = metricas.tempoMedioResposta || 0;
    if (tempoMedio < 60) {
      document.getElementById('sla-tempo-medio').textContent = `${Math.round(tempoMedio)}s`;
    } else if (tempoMedio < 3600) {
      document.getElementById('sla-tempo-medio').textContent = `${Math.round(tempoMedio / 60)} min`;
    } else {
      document.getElementById('sla-tempo-medio').textContent = `${Math.round(tempoMedio / 3600)}h`;
    }
    
    document.getElementById('sla-pendentes').textContent = metricas.conversasPendentes || '0';
    document.getElementById('sla-taxa').textContent = `${Math.round(metricas.taxaSLA || 0)}%`;
    
    // Atualizar distribuição
    document.getElementById('sla-dist-ok').textContent = metricas.slaDistribuicao?.ok || '0';
    document.getElementById('sla-dist-alerta').textContent = metricas.slaDistribuicao?.alerta || '0';
    document.getElementById('sla-dist-critico').textContent = metricas.slaDistribuicao?.critico || '0';
    
  } catch (error) {
    console.error('Erro ao carregar métricas SLA:', error);
  }
}

function filtrarConversasPorSLA(filtro) {
  filtroSLAAtivo = filtro;
  
  // Atualizar botões ativos
  document.querySelectorAll('.filtro-btn').forEach(btn => {
    btn.classList.remove('active');
    if (btn.dataset.filtro === filtro) {
      btn.classList.add('active');
    }
  });
  
  // Re-renderizar lista com filtro aplicado
  renderizarListaConversas();
}

function filtrarConversasPorAtendente(atendenteId) {
  filtroAtendenteAtivo = atendenteId;
  renderizarListaConversas();
}

// ✅ SISTEMA DE ALERTAS PARA CONVERSAS CRÍTICAS
function verificarConversasCriticas() {
  if (!todasConversas || todasConversas.length === 0) return;
  
  const agora = Date.now();
  const conversasCriticasAtuais = new Set();
  let totalCriticas = 0;
  
  todasConversas.forEach(c => {
    // Ignorar conversas já respondidas
    if (c.primeira_resposta_em) return;
    
    const ultimaMensagemData = new Date(c.ultima_mensagem_em || c.criado_em);
    const tempoDesdeUltima = Math.floor((agora - ultimaMensagemData.getTime()) / 1000);
    
    // Conversa é crítica se passou de 30 min sem resposta
    if (tempoDesdeUltima >= 1800) { // 30 min
      conversasCriticasAtuais.add(c.id);
      totalCriticas++;
      
      // Emitir alerta sonoro apenas para novas conversas críticas
      if (!conversasCriticasAnteriores.has(c.id)) {
        emitirAlertaSonoro();
        console.log(`🔴 ALERTA: Conversa ${c.id} (${c.pessoa_nome || c.numero_whatsapp}) está atrasada há ${Math.floor(tempoDesdeUltima / 60)} minutos`);
      }
    }
  });
  
  // Atualizar conjunto de conversas críticas
  conversasCriticasAnteriores = conversasCriticasAtuais;
  
  // Atualizar indicador visual no filtro "Atrasadas"
  const btnAtrasadas = document.querySelector('.filtro-btn[data-filtro="critico"]');
  if (btnAtrasadas) {
    if (totalCriticas > 0) {
      btnAtrasadas.style.animation = 'pulse-sla 2s ease-in-out infinite';
      btnAtrasadas.innerHTML = `🔴 Atrasadas <span style="background: #ef4444; color: white; padding: 2px 6px; border-radius: 10px; margin-left: 4px; font-size: 10px;">${totalCriticas}</span>`;
    } else {
      btnAtrasadas.style.animation = 'none';
      btnAtrasadas.innerHTML = '🔴 Atrasadas';
    }
  }
}

// ✅ Emitir alerta sonoro (usando Web Audio API)
function emitirAlertaSonoro() {
  // Verificar se o usuário está logado e no modo atendimento
  if (!usuarioLogado) return;
  
  // Verificar se está no modo atendimento (interface WhatsApp ativa)
  const modoAtendimentoAtivo = document.body.classList.contains('mode-atendimento');
  if (!modoAtendimentoAtivo) return;
  
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    // Tom de urgência (frequências alternadas)
    oscillator.frequency.value = 900;
    oscillator.type = 'sine';
    
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
    
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.5);
    
    // Segunda nota após 0.2s
    setTimeout(() => {
      const oscillator2 = audioContext.createOscillator();
      const gainNode2 = audioContext.createGain();
      
      oscillator2.connect(gainNode2);
      gainNode2.connect(audioContext.destination);
      
      oscillator2.frequency.value = 700;
      oscillator2.type = 'sine';
      
      gainNode2.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode2.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
      
      oscillator2.start(audioContext.currentTime);
      oscillator2.stop(audioContext.currentTime + 0.5);
    }, 200);
  } catch (error) {
    console.error('Erro ao emitir alerta sonoro:', error);
  }
}

// ========== SISTEMA DE ALERTAS JANELA 24H (< 4h RESTANTES) ==========

let conversasCriticasJanela24h = [];
let modalExpirandoAberto = false;

window.carregarConversasCriticasJanela24h = async function() {
  try {
    const response = await fetch('/api/whatsapp/conversas-criticas', {
      credentials: 'include'
    });
    if (!response.ok) throw new Error('Erro ao carregar conversas críticas');
    
    conversasCriticasJanela24h = await response.json();
    atualizarIndicadorJanela24h();
  } catch (error) {
    console.error('Erro ao carregar conversas críticas (janela 24h):', error);
  }
}

function atualizarIndicadorJanela24h() {
  const total = conversasCriticasJanela24h.length;
  const indicador = document.getElementById('notification-metric-janela24h');
  const icone = document.getElementById('janela24h-icon');
  const texto = document.getElementById('janela24h-texto');
  const count = document.getElementById('janela24h-count');
  
  if (!indicador) return;
  
  if (total === 0) {
    // Tudo OK
    indicador.className = 'notification-metric notification-metric-success';
    icone.textContent = '✅';
    texto.textContent = 'Tudo OK';
    count.style.display = 'none';
  } else {
    // Conversas expirando
    indicador.className = 'notification-metric notification-metric-warning';
    icone.textContent = '⚠️';
    texto.textContent = `${total} Expirando`;
    count.textContent = total;
    count.style.display = 'inline-block';
  }
}

window.toggleModalConversasExpirando = function() {
  const modal = document.getElementById('modal-conversas-expirando');
  if (!modal) return;
  
  if (modal.style.display === 'none') {
    renderizarModalExpirando();
    modal.style.display = 'block';
    modalExpirandoAberto = true;
  } else {
    modal.style.display = 'none';
    modalExpirandoAberto = false;
  }
}

function renderizarModalExpirando() {
  const content = document.getElementById('modal-expirando-content');
  const countEl = document.getElementById('modal-expirando-count');
  const header = document.getElementById('modal-expirando-header');
  const titulo = document.getElementById('modal-expirando-titulo');
  
  if (!content || !countEl || !header || !titulo) return;
  
  const total = conversasCriticasJanela24h.length;
  countEl.textContent = total;
  
  if (total === 0) {
    header.style.background = '#10b981';
    titulo.textContent = '✅ Tudo OK';
    content.innerHTML = '<div style="padding: 20px; text-align: center; color: #10b981; font-size: 12px;">🎉 Nenhuma conversa expirando nas próximas 4 horas</div>';
    return;
  }
  
  titulo.textContent = `${total} Expirando`;
  
  // Determinar cor baseado na mais urgente
  const maisUrgente = conversasCriticasJanela24h[0];
  const cor = getCor24hPorUrgencia(maisUrgente?.horas_restantes || 4);
  header.style.background = cor;
  
  // Renderizar lista
  let html = '';
  conversasCriticasJanela24h.forEach(conversa => {
    const nome = conversa.pessoa_nome || conversa.numero_whatsapp || 'Sem nome';
    const tempoRestante = formatarTempoRestante(conversa.horas_restantes);
    const corBorda = getCor24hPorUrgencia(conversa.horas_restantes);
    
    html += `
      <div 
        onclick="abrirConversaCritica(${conversa.id})" 
        style="
          padding: 12px 16px; 
          border-bottom: 1px solid #f0f0f0; 
          cursor: pointer; 
          transition: background 0.2s;
          border-left: 4px solid ${corBorda};
        "
        onmouseover="this.style.background='#f9fafb'"
        onmouseout="this.style.background='white'"
      >
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div style="flex: 1;">
            <div style="font-weight: 600; font-size: 12px; color: #2d3748; margin-bottom: 4px;">${nome}</div>
            <div style="font-size: 11px; color: #718096;">
              ${conversa.atendente_nome ? `👤 ${conversa.atendente_nome}` : '⚪ Não atribuída'}
            </div>
          </div>
          <div style="text-align: right;">
            <div style="font-weight: 700; font-size: 12px; color: ${corBorda};">⏰ ${tempoRestante}</div>
            <div style="font-size: 10px; color: #a0aec0;">restantes</div>
          </div>
        </div>
      </div>
    `;
  });
  
  content.innerHTML = html;
}

function formatarTempoRestante(horas) {
  if (!horas || horas <= 0) return '0min';
  
  const horasInteiras = Math.floor(horas);
  const minutos = Math.round((horas - horasInteiras) * 60);
  
  if (horasInteiras === 0) {
    return `${minutos}min`;
  }
  
  return `${horasInteiras}h${minutos > 0 ? minutos + 'min' : ''}`;
}

function getCor24hPorUrgencia(horasRestantes) {
  if (horasRestantes < 1) {
    return '#ef4444'; // Vermelho crítico
  } else if (horasRestantes < 2) {
    return '#f97316'; // Laranja urgente
  } else {
    return '#eab308'; // Amarelo atenção
  }
}

async function abrirConversaCritica(conversaId) {
  // Fechar modal
  toggleModalConversasExpirando();
  
  // Abrir a conversa
  await abrirConversaNovo(conversaId);
}

// ========== SISTEMA DE PERFORMANCE DOS ATENDENTES ==========

let metricasAtendentes = [];
let modalPerformanceAberto = false;

async function carregarMetricasAtendentes() {
  try {
    const response = await fetch('/api/whatsapp/metricas-atendentes', {
      credentials: 'include'
    });
    if (!response.ok) throw new Error('Erro ao carregar métricas de atendentes');
    
    metricasAtendentes = await response.json();
    
    if (modalPerformanceAberto) {
      renderizarTabelaPerformance();
    }
  } catch (error) {
    console.error('Erro ao carregar métricas de atendentes:', error);
  }
}

window.toggleModalPerformance = function() {
  const modal = document.getElementById('modal-performance');
  const overlay = document.getElementById('modal-overlay');
  
  if (!modal || !overlay) return;
  
  if (modal.style.display === 'none') {
    modal.style.display = 'block';
    overlay.style.display = 'block';
    modalPerformanceAberto = true;
    renderizarTabelaPerformance();
  } else {
    modal.style.display = 'none';
    overlay.style.display = 'none';
    modalPerformanceAberto = false;
  }
}

function renderizarTabelaPerformance() {
  const tbody = document.getElementById('performance-table-body');
  if (!tbody) return;
  
  if (metricasAtendentes.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="padding: 40px; text-align: center; color: #a0aec0;">
          <div style="font-size: 14px;">📊 Nenhum atendente encontrado</div>
        </td>
      </tr>
    `;
    return;
  }
  
  let html = '';
  metricasAtendentes.forEach((atendente, index) => {
    const backgroundColor = index % 2 === 0 ? '#ffffff' : '#f7fafc';
    const tempoHoje = formatarTempoResposta(atendente.tempo_medio_hoje_segundos);
    const tempo2Dias = formatarTempoResposta(atendente.tempo_medio_2dias_segundos);
    const ultimaMsg = formatarTempoDesde(atendente.segundos_desde_ultima_msg);
    
    const cargoEmoji = {
      'diretor': '👔',
      'supervisor': '👨‍💼',
      'vendedor': '👤'
    };
    
    const tempoHojeCor = getCorPorTempo(atendente.tempo_medio_hoje_segundos);
    const tempo2DiasCor = getCorPorTempo(atendente.tempo_medio_2dias_segundos);
    
    html += `
      <tr style="background: ${backgroundColor}; border-bottom: 1px solid #e2e8f0; transition: background 0.2s;" onmouseover="this.style.background='#edf2f7'" onmouseout="this.style.background='${backgroundColor}'">
        <td style="padding: 12px;">
          <div style="font-weight: 600; color: #2d3748; font-size: 13px;">${atendente.nome || 'Sem nome'}</div>
        </td>
        <td style="padding: 12px; text-align: center;">
          <div style="display: inline-flex; align-items: center; gap: 4px; background: #f0f4f8; padding: 4px 10px; border-radius: 12px; font-size: 11px; color: #4a5568;">
            <span>${cargoEmoji[atendente.cargo?.toLowerCase()] || '👤'}</span>
            <span style="text-transform: capitalize;">${atendente.cargo || 'N/A'}</span>
          </div>
        </td>
        <td style="padding: 12px; text-align: center;">
          <div style="font-weight: 600; color: ${tempoHojeCor}; font-size: 13px;">${tempoHoje}</div>
        </td>
        <td style="padding: 12px; text-align: center;">
          <div style="font-size: 12px; color: #718096;">${ultimaMsg}</div>
        </td>
        <td style="padding: 12px; text-align: center;">
          <div style="font-weight: 600; color: ${tempo2DiasCor}; font-size: 13px;">${tempo2Dias}</div>
        </td>
      </tr>
    `;
  });
  
  tbody.innerHTML = html;
}

function formatarTempoResposta(segundos) {
  if (!segundos || segundos === 0) return '-';
  
  const minutos = Math.floor(segundos / 60);
  const seg = Math.floor(segundos % 60);
  
  if (minutos < 1) {
    return `${seg}s`;
  }
  
  if (minutos < 60) {
    return `${minutos}min ${seg}s`;
  }
  
  const horas = Math.floor(minutos / 60);
  const min = minutos % 60;
  return `${horas}h ${min}min`;
}

function formatarTempoDesde(segundos) {
  if (!segundos || segundos === null) return 'Nunca';
  
  const minutos = Math.floor(segundos / 60);
  
  if (minutos < 1) {
    return 'Agora mesmo';
  }
  
  if (minutos < 60) {
    return `há ${minutos}min`;
  }
  
  const horas = Math.floor(minutos / 60);
  if (horas < 24) {
    return `há ${horas}h`;
  }
  
  const dias = Math.floor(horas / 24);
  return `há ${dias}d`;
}

function getCorPorTempo(segundos) {
  if (!segundos || segundos === 0) return '#a0aec0';
  
  const minutos = segundos / 60;
  
  if (minutos <= 2) {
    return '#10b981';
  } else if (minutos <= 5) {
    return '#3b82f6';
  } else if (minutos <= 10) {
    return '#eab308';
  } else {
    return '#ef4444';
  }
}

window.fecharTodosModais = function() {
  const modalPerformance = document.getElementById('modal-performance');
  const modalDistribuicao = document.getElementById('modal-distribuicao');
  const overlay = document.getElementById('modal-overlay');
  
  if (modalPerformance) modalPerformance.style.display = 'none';
  if (modalDistribuicao) modalDistribuicao.style.display = 'none';
  if (overlay) overlay.style.display = 'none';
  
  modalPerformanceAberto = false;
}

// ========== SISTEMA DE POLLING (Auto-refresh de 5 em 5 segundos) ==========

function iniciarPolling() {
  // Limpar intervalo anterior se existir
  if (pollingInterval) {
    clearInterval(pollingInterval);
  }
  
  // Criar novo intervalo de 5 segundos
  pollingInterval = setInterval(async () => {
    try {
      // 🛡️ NÃO atualizar se estiver enviando mensagem (evita race condition)
      if (enviandoMensagem) {
        console.log('⏸️ Polling pausado - Enviando mensagem...');
        return;
      }
      
      // 🎵 NÃO atualizar se um áudio estiver tocando (evita interrupção)
      if (audioTocando) {
        console.log('⏸️ Polling pausado - Áudio tocando...');
        return;
      }
      
      // Atualizar lista de conversas
      await carregarConversas();
      
      // Se houver conversa ativa, buscar novas mensagens
      if (conversaAtiva && conversaAtiva.id) {
        await atualizarMensagensConversaAtiva();
      }
      
      // ✅ Verificar conversas críticas para alertas sonoros/visuais
      verificarConversasCriticas();
      
      // ✅ Atualizar conversas expirando (janela 24h)
      await carregarConversasCriticasJanela24h();
      
      // ✅ Atualizar métricas de performance dos atendentes
      await carregarMetricasAtendentes();
    } catch (error) {
      console.error('Erro no polling:', error);
    }
  }, 5000); // 5000ms = 5 segundos
  
  console.log('✅ Polling iniciado - atualizando a cada 5 segundos');
}

function pararPolling() {
  if (pollingInterval) {
    clearInterval(pollingInterval);
    pollingInterval = null;
    console.log('⏹️ Polling parado');
  }
}

async function atualizarInfoUsuarioCRM() {
  if (!usuarioLogado) return;
  
  const nomeEl = document.getElementById('user-name-crm');
  const avatarEl = document.getElementById('user-avatar-crm');
  const timeEl = document.getElementById('user-last-message-time');
  
  if (nomeEl && avatarEl) {
    nomeEl.textContent = usuarioLogado.nome || 'Usuário';
    const iniciais = usuarioLogado.nome ? usuarioLogado.nome.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'U';
    avatarEl.textContent = iniciais;
  }
  
  async function atualizarTempo() {
    try {
      const response = await fetch('/api/whatsapp/ultima-mensagem-usuario', {
        credentials: 'include'
      });
      
      if (response.ok) {
        const data = await response.json();
        
        if (data.ultimaMensagem && timeEl) {
          const agora = new Date();
          const ultimaMensagem = new Date(data.ultimaMensagem);
          const diferencaMs = agora - ultimaMensagem;
          const minutos = Math.floor(diferencaMs / 60000);
          
          if (minutos < 1) {
            timeEl.textContent = 'Enviou mensagem agora';
            timeEl.style.color = '#48bb78';
          } else if (minutos === 1) {
            timeEl.textContent = '1 minuto sem enviar mensagem';
            timeEl.style.color = '#718096';
          } else if (minutos < 60) {
            timeEl.textContent = `${minutos} minutos sem enviar mensagem`;
            timeEl.style.color = '#718096';
          } else {
            const horas = Math.floor(minutos / 60);
            if (horas === 1) {
              timeEl.textContent = '1 hora sem enviar mensagem';
            } else if (horas < 24) {
              timeEl.textContent = `${horas} horas sem enviar mensagem`;
            } else {
              const dias = Math.floor(horas / 24);
              timeEl.textContent = dias === 1 ? '1 dia sem enviar mensagem' : `${dias} dias sem enviar mensagem`;
            }
            timeEl.style.color = '#ed8936';
          }
        } else if (timeEl) {
          timeEl.textContent = 'Nenhuma mensagem enviada ainda';
          timeEl.style.color = '#a0aec0';
        }
      }
    } catch (error) {
      console.error('Erro ao buscar última mensagem:', error);
    }
  }
  
  atualizarTempo();
  setInterval(atualizarTempo, 30000);
}

async function atualizarMensagensConversaAtiva() {
  if (!conversaAtiva || !conversaAtiva.id) return;
  
  try {
    const response = await fetch(`/api/whatsapp/conversas/${conversaAtiva.id}/mensagens`, {
      credentials: 'include'
    });
    
    if (!response.ok) return;
    
    const data = await response.json();
    const novasMensagens = data.mensagens || data;
    
    // 🔧 GARANTIR ordenação cronológica CORRETA antes de processar
    novasMensagens.sort((a, b) => {
      const dataA = new Date(a.enviado_em);
      const dataB = new Date(b.enviado_em);
      return dataA - dataB; // ASC: mais antigas PRIMEIRO
    });
    
    // Buscar mensagens atuais do chat
    const chatEl = document.getElementById('area-chat');
    const mensagensAtuais = chatEl.querySelectorAll('[data-message-id]');
    const idsAtuais = Array.from(mensagensAtuais).map(el => el.dataset.messageId);
    
    // Verificar se há mensagens novas
    const mensagensNovas = novasMensagens.filter(m => 
      !idsAtuais.includes(m.whatsapp_message_id || String(m.id))
    );
    
    // Se houver mensagens novas, adicionar incrementalmente
    if (mensagensNovas.length > 0) {
      console.log(`📨 ${mensagensNovas.length} nova(s) mensagem(ns) detectada(s)`);
      
      // 🎯 NOVA LÓGICA: Capturar posição do scroll ANTES de adicionar mensagens
      const scrollAntesDaAtualizacao = chatEl.scrollTop;
      const scrollHeightAntes = chatEl.scrollHeight;
      const clientHeight = chatEl.clientHeight;
      const estaNoFundo = scrollAntesDaAtualizacao >= (scrollHeightAntes - clientHeight - 150); // 150px de margem
      
      console.log(`📏 [SCROLL] Antes: scrollTop=${scrollAntesDaAtualizacao}, scrollHeight=${scrollHeightAntes}, estaNoFundo=${estaNoFundo}`);
      
      // Processar todas as mensagens novas incrementalmente
      mensagensNovas.forEach(mensagem => {
        adicionarMensagemNoChat(mensagem);
        
        // Tocar som se for mensagem recebida
        if (mensagem.tipo === 'recebida') {
          tocarSomNotificacao();
        }
      });
      
      // 🎯 PRESERVAÇÃO INTELIGENTE DE SCROLL
      // Se o usuário estava no fundo, rolar para o final
      // Se estava lendo mensagens antigas, manter a posição relativa
      if (estaNoFundo) {
        console.log('📍 [SCROLL] Usuário estava no fundo - rolando para o final');
        const AREA_PROTEGIDA = 180;
        chatEl.scrollTop = chatEl.scrollHeight - chatEl.clientHeight - AREA_PROTEGIDA;
      } else {
        // Ajustar scroll para compensar o crescimento do conteúdo
        const scrollHeightDepois = chatEl.scrollHeight;
        const diferencaAltura = scrollHeightDepois - scrollHeightAntes;
        const novoScrollTop = scrollAntesDaAtualizacao + diferencaAltura;
        
        console.log(`📍 [SCROLL] Usuário estava lendo - ajustando posição: ${scrollAntesDaAtualizacao} + ${diferencaAltura} = ${novoScrollTop}`);
        chatEl.scrollTop = novoScrollTop;
      }
    }
  } catch (error) {
    console.error('Erro ao atualizar mensagens:', error);
  }
}

// ========== ATUALIZAÇÃO MANUAL DE MENSAGENS ==========

async function atualizarMensagensManual() {
  const btn = document.getElementById('btn-atualizar-mensagens');
  const textoOriginal = btn.innerHTML;
  
  try {
    // Feedback visual
    btn.innerHTML = '⏳ Atualizando...';
    btn.disabled = true;
    
    console.log('🔄 [MANUAL] Atualização manual solicitada');
    
    // Atualizar lista de conversas
    await carregarConversas();
    
    // Atualizar mensagens da conversa ativa
    await atualizarMensagensConversaAtiva();
    
    // Feedback de sucesso
    btn.innerHTML = '✅ Atualizado!';
    setTimeout(() => {
      btn.innerHTML = textoOriginal;
      btn.disabled = false;
    }, 1500);
    
    console.log('✅ [MANUAL] Atualização concluída');
  } catch (error) {
    console.error('❌ [MANUAL] Erro ao atualizar:', error);
    btn.innerHTML = '❌ Erro';
    setTimeout(() => {
      btn.innerHTML = textoOriginal;
      btn.disabled = false;
    }, 2000);
  }
}

// ========== SISTEMA DE NOTIFICAÇÕES (REMOVIDO - AGORA USA MODAL) ==========

function abrirConversaPorId(conversaId) {
  console.log('🔵 [DEBUG] abrirConversaPorId chamada com ID:', conversaId);
  
  // Se não estiver no modo atendimento, mudar
  if (modoAtual !== 'atendimento') {
    console.log('🔄 Mudando para modo atendimento...');
    toggleMode360();
  }
  
  // Pequeno delay para garantir que a interface mudou
  setTimeout(() => {
    console.log('✅ Chamando abrirConversaNovo (função simplificada) com ID:', conversaId);
    // Usar a nova função simplificada
    if (typeof window.abrirConversaNovo === 'function') {
      window.abrirConversaNovo(conversaId);
    } else {
      console.error('❌ Função abrirConversaNovo não encontrada!');
      abrirConversa(conversaId); // Fallback para função antiga
    }
  }, 100);
}

// ========== SISTEMA DE ALERTA DE CHAMADA (RINGTONE + NOTIFICAÇÃO) ==========

// 🔔 Tocar ringtone em loop (som de telefone) - ESCANDALOSO!
async function tocarRingtone() {
  try {
    // Parar toque anterior se existir
    pararRingtone();
    
    // Criar novo áudio context
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    
    // 🔊 IMPORTANTE: Resumir AudioContext para navegadores que bloqueiam autoplay
    if (audioContext.state === 'suspended') {
      await audioContext.resume();
      console.log('✅ AudioContext resumido (estava suspenso)');
    }
    
    // Função para criar um "ring" ALTO e CHAMATIVO (três tons)
    function criarRing(tempoInicio) {
      // Tom 1: 880 Hz (mais agudo) - FORTE
      const osc1 = audioContext.createOscillator();
      const gain1 = audioContext.createGain();
      osc1.connect(gain1);
      gain1.connect(audioContext.destination);
      osc1.frequency.value = 880; // Oitava acima para mais atenção
      osc1.type = 'square'; // Onda quadrada é mais "agressiva"
      gain1.gain.setValueAtTime(0.6, tempoInicio); // Volume ALTO (era 0.2)
      gain1.gain.exponentialRampToValueAtTime(0.01, tempoInicio + 0.3);
      osc1.start(tempoInicio);
      osc1.stop(tempoInicio + 0.3);
      
      // Tom 2: 1046 Hz (ainda mais agudo) - FORTE
      const osc2 = audioContext.createOscillator();
      const gain2 = audioContext.createGain();
      osc2.connect(gain2);
      gain2.connect(audioContext.destination);
      osc2.frequency.value = 1046; // Dó agudo
      osc2.type = 'square';
      gain2.gain.setValueAtTime(0.6, tempoInicio + 0.3);
      gain2.gain.exponentialRampToValueAtTime(0.01, tempoInicio + 0.6);
      osc2.start(tempoInicio + 0.3);
      osc2.stop(tempoInicio + 0.6);
      
      // Tom 3: 880 Hz novamente - FORTE (terceiro "bipe")
      const osc3 = audioContext.createOscillator();
      const gain3 = audioContext.createGain();
      osc3.connect(gain3);
      gain3.connect(audioContext.destination);
      osc3.frequency.value = 880;
      osc3.type = 'square';
      gain3.gain.setValueAtTime(0.6, tempoInicio + 0.6);
      gain3.gain.exponentialRampToValueAtTime(0.01, tempoInicio + 0.9);
      osc3.start(tempoInicio + 0.6);
      osc3.stop(tempoInicio + 0.9);
    }
    
    // Criar vários rings (loop de 2 segundos - mais frequente!)
    const numRings = 15; // Tocar por 30 segundos
    for (let i = 0; i < numRings; i++) {
      criarRing(audioContext.currentTime + (i * 2)); // A cada 2 segundos
    }
    
    // Armazenar context para poder parar depois
    ringtoneAudio = audioContext;
    
    console.log('📞 Ringtone ESCANDALOSO iniciado (em loop)');
    console.log('   - Estado do AudioContext:', audioContext.state);
    
    // Auto-parar após 30 segundos (segurança)
    setTimeout(() => {
      pararRingtone();
    }, 30000);
    
  } catch (error) {
    console.error('❌ Erro ao tocar ringtone:', error);
  }
}

// 🔇 Parar ringtone
function pararRingtone() {
  if (ringtoneAudio) {
    try {
      ringtoneAudio.close();
      ringtoneAudio = null;
      console.log('🔇 Ringtone parado');
    } catch (error) {
      console.error('Erro ao parar ringtone:', error);
    }
  }
}

// ✨ Piscar título da aba
function piscarTitulo(mensagem) {
  // Parar piscar anterior se existir
  pararPiscarTitulo();
  
  let mostrarMensagem = true;
  tituloPiscanteInterval = setInterval(() => {
    document.title = mostrarMensagem ? mensagem : tituloOriginal;
    mostrarMensagem = !mostrarMensagem;
  }, 1000);
  
  console.log('✨ Título piscando:', mensagem);
}

// 🛑 Parar piscar título
function pararPiscarTitulo() {
  if (tituloPiscanteInterval) {
    clearInterval(tituloPiscanteInterval);
    tituloPiscanteInterval = null;
    document.title = tituloOriginal;
    console.log('🛑 Título restaurado');
  }
}

// 🎯 Focar janela/aba
function focarJanela() {
  try {
    window.focus();
    console.log('🎯 Janela focada');
  } catch (error) {
    console.error('Erro ao focar janela:', error);
  }
}

// 🚀 Navegar para CRM 360° e abrir conversa
function navegarParaConversaChamada(conversaId) {
  console.log('🚀 Navegando para conversa:', conversaId);
  
  // Se não estiver no modo atendimento, mudar
  if (modoAtual !== 'atendimento') {
    console.log('🔄 Mudando para modo CRM 360°...');
    toggleMode360();
  }
  
  // Aguardar um momento para UI carregar
  setTimeout(() => {
    // Abrir a conversa específica
    abrirConversaPorId(conversaId);
  }, 500);
}

// 🔔 Solicitar permissão para notificações desktop
function solicitarNotificacaoDesktop() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().then(permission => {
      console.log('🔔 Permissão de notificação:', permission);
    });
  }
}

// 📢 Exibir notificação desktop
function exibirNotificacaoDesktop(titulo, corpo, icone) {
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const notification = new Notification(titulo, {
        body: corpo,
        icon: icone || '/favicon.ico',
        badge: '/favicon.ico',
        tag: 'chamada-whatsapp',
        requireInteraction: true // Notificação fica visível até interação
      });
      
      // Focar janela quando clicar na notificação
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
      
      console.log('📢 Notificação desktop exibida');
    } catch (error) {
      console.error('Erro ao exibir notificação:', error);
    }
  }
}

// Solicitar permissão ao carregar a página (apenas uma vez)
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', solicitarNotificacaoDesktop);
} else {
  solicitarNotificacaoDesktop();
}

// ========== SISTEMA DE SOM DE NOTIFICAÇÃO ==========

let ultimoSomNotificacao = 0;
const DEBOUNCE_SOM_MS = 2000;

function tocarSomNotificacao() {
  const agora = Date.now();
  
  if (agora - ultimoSomNotificacao < DEBOUNCE_SOM_MS) {
    console.log('🔇 Som bloqueado por debounce');
    return;
  }
  
  if (!usuarioLogado || modoAtual !== 'atendimento') {
    console.log('🔇 Som bloqueado - usuário não logado ou não está no modo atendimento');
    return;
  }
  
  ultimoSomNotificacao = agora;
  
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    oscillator.frequency.setValueAtTime(800, audioContext.currentTime);
    oscillator.type = 'sine';
    
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.15);
    
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.15);
    
    console.log('🔔 Som de notificação tocado');
    
    setTimeout(() => {
      audioContext.close();
    }, 200);
    
  } catch (error) {
    console.error('Erro ao tocar som de notificação:', error);
  }
}

// ========== FIM DO SISTEMA DE SOM DE NOTIFICAÇÃO ==========

// ========== SISTEMA DE ALERTAS DE TEMPO DE RESPOSTA ==========

let alertasJaExibidos = new Set();
let intervaloAlerta = null;
let timestampInicioMonitoramento = null;
let alertasAtuais = [];

function tocarSomAlerta30Min() {
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    oscillator.frequency.setValueAtTime(600, audioContext.currentTime);
    oscillator.type = 'sine';
    
    gainNode.gain.setValueAtTime(0.2, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.3);
    
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.3);
    
    console.log('⚠️ Som de alerta 30min tocado');
    
    setTimeout(() => audioContext.close(), 400);
  } catch (error) {
    console.error('Erro ao tocar som de alerta 30min:', error);
  }
}

function tocarSomAlerta60Min() {
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    
    [0, 0.2, 0.4].forEach((delay) => {
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      
      oscillator.frequency.setValueAtTime(900, audioContext.currentTime + delay);
      oscillator.type = 'square';
      
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime + delay);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + delay + 0.15);
      
      oscillator.start(audioContext.currentTime + delay);
      oscillator.stop(audioContext.currentTime + delay + 0.15);
    });
    
    console.log('🔴 Som de alerta URGENTE (60min) tocado');
    
    setTimeout(() => audioContext.close(), 700);
  } catch (error) {
    console.error('Erro ao tocar som de alerta 60min:', error);
  }
}

function mostrarModalAlerta() {
  if (alertasAtuais.length === 0) return;
  
  const modal = document.getElementById('modal-alertas-tempo');
  const lista = document.getElementById('lista-alertas-tempo');
  
  if (!modal || !lista) return;
  
  lista.innerHTML = '';
  
  alertasAtuais.forEach(alerta => {
    const item = document.createElement('div');
    item.className = 'alerta-item';
    item.setAttribute('data-urgencia', alerta.urgencia);
    
    const clienteNome = alerta.conversa.pessoa_nome || alerta.conversa.numero_whatsapp || 'Cliente';
    const tempo = alerta.minutos >= 60 
      ? `${Math.floor(alerta.minutos / 60)}h${alerta.minutos % 60 > 0 ? ' ' + (alerta.minutos % 60) + 'min' : ''}` 
      : `${alerta.minutos} min`;
    
    item.innerHTML = `
      <div class="alerta-icone">${alerta.urgencia === 'urgente' ? '🔴' : '⚠️'}</div>
      <div class="alerta-info">
        <div class="alerta-cliente">${clienteNome}</div>
        <div class="alerta-tempo">Aguardando há ${tempo}</div>
      </div>
      <button class="alerta-btn-ver" onclick="abrirConversaAlerta(${alerta.conversa.id})">
        Ver conversa
      </button>
    `;
    
    lista.appendChild(item);
  });
  
  modal.style.display = 'flex';
}

function fecharModalAlerta() {
  const modal = document.getElementById('modal-alertas-tempo');
  if (modal) {
    modal.style.display = 'none';
  }
  alertasAtuais = [];
}

function abrirConversaAlerta(conversaId) {
  fecharModalAlerta();
  abrirConversaPorId(conversaId);
}

function verificarTempoResposta() {
  if (!todasConversas || todasConversas.length === 0) return;
  if (modoAtual !== 'atendimento') return;
  if (!timestampInicioMonitoramento) return;
  
  const agora = new Date();
  const inicioMonitoramento = new Date(timestampInicioMonitoramento);
  alertasAtuais = [];
  
  todasConversas.forEach(conversa => {
    if (conversa.nao_requer_resposta) return;
    if (!conversa.ultima_mensagem_em) return;
    
    const ultimaMensagemEm = new Date(conversa.ultima_mensagem_em);
    
    // Só alertar se a mensagem foi recebida ANTES do início do monitoramento
    // E continua sem resposta
    if (ultimaMensagemEm < inicioMonitoramento) {
      return;
    }
    
    const minutosPassados = Math.floor((agora - ultimaMensagemEm) / 1000 / 60);
    
    if (minutosPassados >= 60 && !alertasJaExibidos.has(`${conversa.id}-60`)) {
      tocarSomAlerta60Min();
      alertasAtuais.push({ conversa, minutos: minutosPassados, urgencia: 'urgente' });
      alertasJaExibidos.add(`${conversa.id}-60`);
      console.log(`🔴 Alerta URGENTE para conversa ${conversa.id} (${minutosPassados} min)`);
    } else if (minutosPassados >= 30 && minutosPassados < 60 && !alertasJaExibidos.has(`${conversa.id}-30`)) {
      tocarSomAlerta30Min();
      alertasAtuais.push({ conversa, minutos: minutosPassados, urgencia: 'normal' });
      alertasJaExibidos.add(`${conversa.id}-30`);
      console.log(`⚠️ Alerta para conversa ${conversa.id} (${minutosPassados} min)`);
    }
  });
  
  if (alertasAtuais.length > 0) {
    mostrarModalAlerta();
  }
}

function iniciarVerificacaoAlertas() {
  if (intervaloAlerta) {
    clearInterval(intervaloAlerta);
  }
  
  // Definir timestamp de início do monitoramento
  timestampInicioMonitoramento = new Date().toISOString();
  alertasJaExibidos.clear();
  
  console.log('✅ Monitoramento de alertas iniciado em:', timestampInicioMonitoramento);
  console.log('ℹ️ Apenas mensagens recebidas APÓS este horário gerarão alertas');
  
  verificarTempoResposta();
  intervaloAlerta = setInterval(verificarTempoResposta, 60000);
}

// ========== SISTEMA DE TOAST NOTIFICATIONS ==========

function mostrarToastMensagem(conversaId, clienteNome, mensagem) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  
  const toastId = `toast-${Date.now()}`;
  const toast = document.createElement('div');
  toast.className = 'toast-notification';
  toast.id = toastId;
  
  const mensagemTexto = mensagem || 'Nova mensagem';
  const textoLimpo = mensagemTexto.length > 40 
    ? mensagemTexto.substring(0, 40) + '...' 
    : mensagemTexto;
  
  const clienteNomeSafe = escapeHtml(clienteNome);
  const mensagemSafe = escapeHtml(textoLimpo);
  
  toast.innerHTML = `
    <div class="toast-icon">💬</div>
    <div class="toast-content">
      <div class="toast-cliente">${clienteNomeSafe}</div>
      <div class="toast-mensagem">${mensagemSafe}</div>
    </div>
    <button class="toast-close" onclick="fecharToast('${toastId}')">✕</button>
  `;
  
  toast.onclick = (e) => {
    if (e.target.className !== 'toast-close') {
      fecharToast(toastId);
      abrirConversaPorId(conversaId);
    }
  };
  
  container.appendChild(toast);
  
  setTimeout(() => {
    fecharToast(toastId);
  }, 5000);
}

function fecharToast(toastId) {
  const toast = document.getElementById(toastId);
  if (toast) {
    toast.style.animation = 'slideInRight 0.3s ease-out reverse';
    setTimeout(() => {
      toast.remove();
    }, 300);
  }
}

function pararVerificacaoAlertas() {
  if (intervaloAlerta) {
    clearInterval(intervaloAlerta);
    intervaloAlerta = null;
    console.log('🛑 Verificação de alertas de tempo parada');
  }
}

// ========== FIM DO SISTEMA DE ALERTAS DE TEMPO DE RESPOSTA ==========

// ========== FIM DO SISTEMA DE NOTIFICAÇÕES ==========

function resetarFormularioSeguro(formId) {
  const form = document.getElementById(formId);
  if (form && typeof form.reset === 'function') {
    form.reset();
    return true;
  }
  return false;
}

async function verificarAutenticacao() {
  try {
    const response = await fetch('/api/auth/me', {
      credentials: 'include'
    });

    if (!response.ok) {
      window.location.href = '/login.html';
      return false;
    }

    usuarioLogado = await response.json();
    
    // Salvar no localStorage para acesso em outras funções
    localStorage.setItem('usuario', JSON.stringify(usuarioLogado));
    
    atualizarInfoUsuario();
    return true;
  } catch (error) {
    console.error('Erro ao verificar autenticação:', error);
    window.location.href = '/login.html';
    return false;
  }
}

function atualizarInfoUsuario() {
  const usuarioNomeEl = document.getElementById('usuarioNome');
  const usuarioCargoEl = document.getElementById('usuarioCargo');
  
  if (usuarioNomeEl && usuarioLogado) {
    usuarioNomeEl.textContent = usuarioLogado.nome;
  }
  
  if (usuarioCargoEl && usuarioLogado) {
    usuarioCargoEl.textContent = usuarioLogado.cargo || 'Usuário';
  }
  
  aplicarPermissoesInterface();
}

function aplicarPermissoesInterface() {
  if (!usuarioLogado) return;
  
  const cargo = (usuarioLogado.cargo || '').toLowerCase();
  
  const navFinanceiro = document.getElementById('nav-financeiro');
  const navRelatorios = document.getElementById('nav-relatorios');
  const navConfiguracoes = document.getElementById('nav-configuracoes');
  const widgetAlertas = document.getElementById('widget-alertas');
  const navDashboardMetas = document.getElementById('nav-dashboard-metas');
  
  if (cargo === 'diretor') {
    if (navFinanceiro) navFinanceiro.style.display = 'block';
    if (navRelatorios) navRelatorios.style.display = 'block';
    if (navConfiguracoes) navConfiguracoes.style.display = 'block';
    if (widgetAlertas) widgetAlertas.style.display = 'flex';
    if (navDashboardMetas) navDashboardMetas.style.display = 'block';
  } else {
    if (navFinanceiro) navFinanceiro.style.display = 'none';
    if (navRelatorios) navRelatorios.style.display = 'none';
    if (navConfiguracoes) navConfiguracoes.style.display = 'none';
    if (widgetAlertas) widgetAlertas.style.display = 'none';
    if (navDashboardMetas) navDashboardMetas.style.display = 'none';
  }
}

async function logout() {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include'
    });
    window.location.href = '/login.html';
  } catch (error) {
    console.error('Erro ao fazer logout:', error);
    window.location.href = '/login.html';
  }
}

const TIPO_SERVICO_MAP = {
  'Aéreo': 'aereo',
  'Hotel': 'hotel',
  'Transfer': 'transfer',
  'Aluguel de Carro': 'aluguel-carro',
  'Carro': 'aluguel-carro',
  'Pacote': 'pacote',
  'Ingresso': 'ingresso',
  'Seguro Viagem': 'seguro',
  'Taxa': 'taxa'
};

const TIPO_MODAL_TO_SERVICO = {
  'aereo': 'Aéreo',
  'hotel': 'Hotel',
  'transfer': 'Transfer',
  'aluguel-carro': 'Carro',
  'pacote': 'Pacote',
  'ingresso': 'Ingresso',
  'seguro': 'Seguro Viagem',
  'taxa': 'Taxa'
};

let pessoas = [];
let fornecedores = [];
let formasPagamento = [];
let vendedores = [];
let canais = [];
let moedas = [];
let itemCount = 0;
let itensVenda = [];
let itemEditandoIndex = null;
let itemEditandoId = null;
let itemAdicionandoAVenda = false;
let pessoaEditandoId = null;

function formatarPeriodoViagem(venda) {
  function formatarDataSemTimezone(dataStr) {
    if (!dataStr) return null;
    const dataLimpa = dataStr.split('T')[0];
    const [ano, mes, dia] = dataLimpa.split('-');
    return `${dia}/${mes}/${ano}`;
  }
  
  if (venda.data_inicio_viagem && venda.data_fim_viagem) {
    const inicio = formatarDataSemTimezone(venda.data_inicio_viagem);
    const fim = formatarDataSemTimezone(venda.data_fim_viagem);
    if (inicio === fim) {
      return inicio;
    }
    return `${inicio} até ${fim}`;
  }
  if (venda.data_viagem) {
    return formatarDataSemTimezone(venda.data_viagem);
  }
  return 'N/A';
}

window.showPage = function(pageName) {
  document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
  const pages = ['dashboard', 'vendas', 'nova-venda', 'detalhes-venda', 'pessoas', 'perfil-cliente', 'novo-lancamento', 'fornecedores', 'usuarios', 'contas-bancarias', 'extrato-bancario', 'plano-contas', 'dre', 'analise-despesas', 'contas-receber-pagar', 'detalhes-lancamento', 'projecao-financeira', 'canais-venda', 'moedas', 'clausulas', 'metas', 'dashboard-metas', 'comissoes', 'configuracoes-empresa', 'taxas-cartao', 'calendario-reservas', 'gerador-pacotes', 'leads-blackfriday'];
  
  pages.forEach(page => {
    const pageEl = document.getElementById(`${page}-page`);
    if (pageEl) {
      if (page === pageName) {
        pageEl.classList.remove('page-hidden');
      } else {
        pageEl.classList.add('page-hidden');
      }
    }
  });

  const navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(item => {
    if (item.textContent.toLowerCase().includes(pageName.replace('-', ' '))) {
      item.classList.add('active');
    }
  });

  if (pageName === 'dashboard') {
    carregarDashboard();
  } else if (pageName === 'vendas') {
    carregarVendas();
    carregarFiltrosVendas();
  } else if (pageName === 'pessoas') {
    carregarPessoas();
  } else if (pageName === 'taxas-cartao') {
    carregarTaxasCartao();
  } else if (pageName === 'fornecedores') {
    carregarFornecedores();
  } else if (pageName === 'usuarios') {
    carregarUsuarios();
  } else if (pageName === 'contas-bancarias') {
    carregarContasBancarias();
  } else if (pageName === 'plano-contas') {
    carregarCategorias();
  } else if (pageName === 'contas-receber-pagar') {
    carregarContasReceber();
  } else if (pageName === 'projecao-financeira') {
    carregarContasProjecao();
  } else if (pageName === 'canais-venda') {
    carregarCanaisVenda();
  } else if (pageName === 'moedas') {
    carregarMoedas();
  } else if (pageName === 'clausulas') {
    carregarClausulas();
  } else if (pageName === 'metas') {
    carregarMetas();
  } else if (pageName === 'dashboard-metas') {
    carregarDashboardMetas();
  } else if (pageName === 'comissoes') {
    carregarVendedoresComissoes();
    carregarComissoes();
  } else if (pageName === 'configuracoes-empresa') {
    carregarConfiguracoes();
  } else if (pageName === 'dre') {
    carregarDRE();
  } else if (pageName === 'analise-despesas') {
    atualizarDatasAnalise();
  } else if (pageName === 'nova-venda') {
    carregarDadosFormulario();
    itensVenda = [];
    renderizarItensResumo();
  } else if (pageName === 'extrato-bancario') {
    carregarContasParaExtrato();
    if (extratoContaAtual) {
      carregarExtrato(extratoContaAtual);
    }
  } else if (pageName === 'calendario-reservas') {
    carregarVendedoresCalendario();
    carregarCalendarioReservas();
  } else if (pageName === 'leads-blackfriday') {
    carregarLeadsBlackFriday();
  }
}

async function carregarContasParaExtrato() {
  try {
    const response = await fetch(`${API_URL}/contas-bancarias`);
    const contas = await response.json();
    
    const select = document.getElementById('extrato-select-conta');
    select.innerHTML = '<option value="">Selecione uma conta...</option>' + 
      contas.map(c => `<option value="${c.id}" ${extratoContaAtual == c.id ? 'selected' : ''}>${c.nome}${c.banco ? ' - ' + c.banco : ''}</option>`).join('');
  } catch (error) {
    console.error('Erro ao carregar contas:', error);
  }
}

window.selecionarContaExtrato = function() {
  const select = document.getElementById('extrato-select-conta');
  const contaId = select.value;
  
  if (contaId) {
    extratoContaAtual = parseInt(contaId);
    carregarExtrato(contaId);
    document.getElementById('btn-ajustar-saldo').style.display = 'inline-block';
  } else {
    extratoContaAtual = null;
    document.getElementById('extrato-movimentacoes').innerHTML = '<div style="text-align: center; padding: 40px; color: #a0aec0;">Selecione uma conta para visualizar o extrato</div>';
    document.getElementById('btn-ajustar-saldo').style.display = 'none';
  }
}

window.abrirModalAjusteSaldo = async function() {
  if (!extratoContaAtual) {
    mostrarAlerta('Selecione uma conta bancária primeiro', 'error');
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/contas-bancarias/${extratoContaAtual}`, {
      credentials: 'include'
    });
    const conta = await response.json();
    
    document.getElementById('ajuste-conta-nome').value = conta.nome + (conta.banco ? ' - ' + conta.banco : '');
    const dataHoje = new Date().toISOString().split('T')[0];
    document.getElementById('ajuste-data').value = dataHoje;
    document.getElementById('ajuste-saldo-real').value = '';
    document.getElementById('ajuste-descricao').value = '';
    document.getElementById('ajuste-diferenca-container').style.display = 'none';
    document.getElementById('btn-confirmar-ajuste').disabled = true;
    
    await atualizarSaldoSistemaAjuste(dataHoje);
    
    document.getElementById('modal-ajuste-saldo').style.display = 'flex';
  } catch (error) {
    mostrarAlerta('Erro ao carregar dados da conta: ' + error.message, 'error');
  }
}

async function atualizarSaldoSistemaAjuste(dataAjuste) {
  if (!extratoContaAtual || !dataAjuste) return;
  
  try {
    const response = await fetch(`${API_URL}/financeiro/saldo-calculado?conta_id=${extratoContaAtual}&data=${dataAjuste}`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao calcular saldo');
    }
    
    const data = await response.json();
    window.saldoSistemaAtual = parseFloat(data.saldo_calculado || 0);
    
    document.getElementById('ajuste-saldo-sistema').textContent = `R$ ${window.saldoSistemaAtual.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    
    calcularDiferencaAjuste();
  } catch (error) {
    console.error('Erro ao atualizar saldo do sistema:', error);
    mostrarAlerta('Erro ao calcular saldo do sistema', 'error');
  }
}

window.fecharModalAjusteSaldo = function() {
  document.getElementById('modal-ajuste-saldo').style.display = 'none';
}

window.calcularDiferencaAjuste = function() {
  const saldoSistema = window.saldoSistemaAtual || 0;
  const saldoReal = parseFloat(document.getElementById('ajuste-saldo-real').value) || 0;
  
  const diferenca = saldoReal - saldoSistema;
  
  if (Math.abs(diferenca) < 0.01) {
    document.getElementById('ajuste-diferenca-container').style.display = 'none';
    document.getElementById('btn-confirmar-ajuste').disabled = true;
    return;
  }
  
  const container = document.getElementById('ajuste-diferenca-container');
  const label = document.getElementById('ajuste-diferenca-label');
  const descricao = document.getElementById('ajuste-diferenca-descricao');
  const valor = document.getElementById('ajuste-diferenca-valor');
  
  container.style.display = 'block';
  document.getElementById('btn-confirmar-ajuste').disabled = false;
  
  if (diferenca > 0) {
    container.style.background = '#d1fae5';
    container.style.border = '1px solid #10b981';
    label.textContent = '💰 Receita a ser criada';
    label.style.color = '#065f46';
    descricao.textContent = 'O saldo real é maior que o calculado. Será criada uma conta a receber.';
    valor.textContent = `+R$ ${diferenca.toFixed(2)}`;
    valor.style.color = '#10b981';
  } else {
    container.style.background = '#fee2e2';
    container.style.border = '1px solid #ef4444';
    label.textContent = '💸 Despesa a ser criada';
    label.style.color = '#991b1b';
    descricao.textContent = 'O saldo real é menor que o calculado. Será criada uma conta a pagar.';
    valor.textContent = `R$ ${Math.abs(diferenca).toFixed(2)}`;
    valor.style.color = '#ef4444';
  }
}

window.confirmarAjusteSaldo = async function() {
  const saldoReal = parseFloat(document.getElementById('ajuste-saldo-real').value);
  const dataAjuste = document.getElementById('ajuste-data').value;
  const descricao = document.getElementById('ajuste-descricao').value;
  
  if (!dataAjuste) {
    mostrarAlerta('Informe a data do ajuste', 'error');
    return;
  }
  
  if (isNaN(saldoReal)) {
    mostrarAlerta('Informe o saldo real', 'error');
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/financeiro/ajuste-saldo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        conta_bancaria_id: extratoContaAtual,
        data_ajuste: dataAjuste,
        saldo_real: saldoReal,
        descricao: descricao || null
      })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao criar ajuste');
    }
    
    const result = await response.json();
    mostrarAlerta(result.message || 'Ajuste de saldo realizado com sucesso!', 'success');
    fecharModalAjusteSaldo();
    carregarExtrato(extratoContaAtual);
  } catch (error) {
    mostrarAlerta('Erro ao realizar ajuste: ' + error.message, 'error');
  }
}

async function carregarDashboard() {
  try {
    const [vendasRes, pessoasRes, fornecedoresRes] = await Promise.all([
      fetch(`${API_URL}/vendas`),
      fetch(`${API_URL}/pessoas`),
      fetch(`${API_URL}/fornecedores`)
    ]);

    const vendas = await vendasRes.json();
    const pessoasData = await pessoasRes.json();
    const fornecedoresData = await fornecedoresRes.json();

    document.getElementById('total-vendas').textContent = Array.isArray(vendas) ? vendas.length : 0;
    
    const valorTotal = Array.isArray(vendas) ? vendas.reduce((sum, v) => sum + parseFloat(v.total_venda || 0), 0) : 0;
    document.getElementById('valor-total').textContent = `R$ ${valorTotal.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    
    document.getElementById('total-clientes').textContent = pessoasData.length;
    document.getElementById('total-fornecedores').textContent = fornecedoresData.length;

    carregarMetasAtivas();
    carregarRankingVendedores();
    
    const ehDiretor = usuarioLogado && usuarioLogado.cargo && usuarioLogado.cargo.toLowerCase() === 'diretor';
    const secaoEvolucao = document.getElementById('secao-evolucao-vendas');
    if (secaoEvolucao) {
      secaoEvolucao.style.display = ehDiretor ? 'block' : 'none';
    }
    
    if (ehDiretor) {
      inicializarGraficosEvolucao();
    }

    const container = document.getElementById('vendas-recentes-list');
    
    if (!Array.isArray(vendas) || vendas.length === 0) {
      container.innerHTML = '<p style="color: #a0aec0;">Nenhuma venda registrada ainda.</p>';
      return;
    }

    const vendasRecentes = vendas.slice(0, 5);
    
    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Número</th>
            <th>Cliente</th>
            <th>Tipo</th>
            <th>Data</th>
            <th>Valor</th>
            <th>Status</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${vendasRecentes.map(v => `
            <tr>
              <td style="font-weight: 500;">${extrairNumeroReserva(v.numero_venda)}</td>
              <td>${v.cliente_nome || 'N/A'}</td>
              <td style="text-transform: capitalize;">${v.tipo}</td>
              <td>${formatarPeriodoViagem(v)}</td>
              <td style="font-weight: 600;">R$ ${parseFloat(v.total_venda || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
              <td><span class="status-badge status-${v.status}">${v.status}</span></td>
              <td>
                <button class="btn btn-primary btn-sm" onclick="verDetalhes(${v.id})">Ver</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    console.error('Erro ao carregar dashboard:', error);
  }
}

async function carregarMetasAtivas() {
  try {
    console.log('[DEBUG] Iniciando carregamento de metas individuais...');
    const response = await fetch(`${API_URL}/metas/meu-progresso/individual`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      console.error('[ERRO] Erro ao carregar metas:', response.status);
      return;
    }
    
    const metas = await response.json();
    console.log('[DEBUG] Metas individuais recebidas:', metas);
    
    const widgetMetas = document.getElementById('widget-metas');
    
    if (!widgetMetas) {
      console.error('[ERRO] Elemento widget-metas não encontrado');
      return;
    }
    
    if (metas.length === 0) {
      console.log('[DEBUG] Nenhuma meta ativa encontrada');
      widgetMetas.style.display = 'none';
      return;
    }
    
    console.log('[DEBUG] Renderizando widget com meta:', metas[0]);
    
    const meta = metas[0];
    const percentual = Math.min(meta.percentual || 0, 100);
    const valorAtual = meta.valor_atual || 0;
    const valorAlvo = parseFloat(meta.valor_alvo);
    const falta = Math.max(valorAlvo - valorAtual, 0);
    
    const tipoLabel = meta.tipo === 'vendas' ? 'Vendas' : meta.tipo === 'lucro' ? 'Lucro' : 'Reservas';
    const isMoeda = meta.tipo !== 'reservas';
    
    const formatarValor = (valor) => {
      if (isMoeda) {
        return `R$ ${parseFloat(valor).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
      }
      return `${Math.round(valor)} reserva${Math.round(valor) !== 1 ? 's' : ''}`;
    };
    
    let statusBadge = '';
    let statusColor = '';
    
    if (meta.atingida) {
      statusBadge = '✅ Meta Atingida!';
      statusColor = '#10b981';
    } else if (percentual >= 80) {
      statusBadge = '🔥 Quase lá!';
      statusColor = '#f59e0b';
    } else if (percentual >= 50) {
      statusBadge = '📈 No caminho';
      statusColor = '#3b82f6';
    } else {
      statusBadge = '🎯 Em andamento';
      statusColor = '#6366f1';
    }
    
    const incentivos = [];
    if (meta.dobra_comissao && meta.dobra_ativa) {
      incentivos.push('🔥 Comissão em dobro ativada!');
    } else if (meta.dobra_comissao && !meta.dobra_ativa) {
      const faltaDobra = parseFloat(meta.dobra_valor_minimo) - valorAtual;
      if (faltaDobra > 0) {
        incentivos.push(`📈 Faltam ${formatarValor(faltaDobra)} para dobrar comissão`);
      }
    }
    
    if (meta.bonus_fixo && meta.bonus_conquistado) {
      incentivos.push(`💰 Bônus de ${formatarValor(meta.bonus_valor)} conquistado!`);
    } else if (meta.bonus_fixo && !meta.bonus_conquistado) {
      const faltaBonus = parseFloat(meta.bonus_valor_minimo) - valorAtual;
      if (faltaBonus > 0) {
        incentivos.push(`💰 Faltam ${formatarValor(faltaBonus)} para ganhar bônus de ${formatarValor(meta.bonus_valor)}`);
      }
    }
    
    if (meta.premiacao_folga && meta.atingida) {
      incentivos.push(`🎁 ${meta.premiacao_folga_descricao}`);
    }
    
    widgetMetas.innerHTML = `
      <div class="content-card" style="background: linear-gradient(135deg, #2563eb 0%, #1e40af 100%); color: white; box-shadow: 0 4px 16px rgba(37, 99, 235, 0.2);">
        <div style="background: rgba(255,255,255,0.15); padding: 16px; border-radius: 12px; margin-bottom: 24px; backdrop-filter: blur(10px);">
          <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 8px;">
            <span style="font-size: 24px;">👤</span>
            <h3 style="margin: 0; font-size: 18px; font-weight: 700; color: white; letter-spacing: 0.5px;">SEU PROGRESSO INDIVIDUAL</h3>
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <h2 style="margin: 0; font-size: 20px; font-weight: 700; color: white;">🎯 ${meta.titulo}</h2>
              <p style="margin: 4px 0 0 0; opacity: 0.9; font-size: 13px;">
                ${new Date(meta.data_inicio).toLocaleDateString('pt-BR')} até ${new Date(meta.data_fim).toLocaleDateString('pt-BR')}
              </p>
            </div>
            <div style="background: ${statusColor}; padding: 8px 16px; border-radius: 20px; font-weight: 600; font-size: 13px; box-shadow: 0 2px 8px rgba(0,0,0,0.2);">
              ${statusBadge}
            </div>
          </div>
        </div>
        
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px;">
          <div style="background: #f7fafc; padding: 20px; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.05);">
            <div style="font-size: 12px; color: #718096; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600;">💰 Você já vendeu</div>
            <div style="font-size: 28px; font-weight: 700; color: #2d3748;">${formatarValor(valorAtual)}</div>
          </div>
          <div style="background: #f7fafc; padding: 20px; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.05);">
            <div style="font-size: 12px; color: #718096; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600;">🎯 Sua meta individual</div>
            <div style="font-size: 28px; font-weight: 700; color: #2d3748;">${formatarValor(valorAlvo)}</div>
          </div>
        </div>
        
        <div style="background: #e2e8f0; border-radius: 12px; padding: 6px; margin-bottom: 12px; box-shadow: inset 0 2px 4px rgba(0,0,0,0.1);">
          <div style="background: linear-gradient(90deg, ${percentual >= 100 ? '#10b981' : '#2563eb'} 0%, ${percentual >= 100 ? '#34d399' : '#3b82f6'} 100%); height: 40px; border-radius: 8px; width: ${percentual}%; display: flex; align-items: center; justify-content: center; min-width: 50px; transition: width 0.5s ease; box-shadow: 0 2px 8px rgba(37, 99, 235, 0.3);">
            <span style="font-weight: 700; font-size: 16px; color: white;">${percentual.toFixed(1)}%</span>
          </div>
        </div>
        
        <div style="background: #f7fafc; padding: 16px; border-radius: 12px; margin-bottom: 16px;">
          <div style="font-size: 13px; color: #718096; margin-bottom: 4px; font-weight: 600;">📊 Faltam para você atingir sua meta:</div>
          <div style="font-size: 24px; font-weight: 700; color: ${falta > 0 ? '#2563eb' : '#10b981'};">
            ${falta > 0 ? formatarValor(falta) : '🎉 Meta atingida!'}
          </div>
        </div>
        
        ${incentivos.length > 0 ? `
          <div style="margin-bottom: 16px;">
            <h3 style="font-size: 14px; font-weight: 700; color: white; margin-bottom: 12px; text-align: center;">🎁 SEUS PRÊMIOS</h3>
            <div style="display: grid; gap: 12px;">
              ${incentivos.map(inc => {
                const isDobra = inc.includes('dobrar');
                const isConquistado = inc.includes('ativada') || inc.includes('conquistado');
                return `
                  <div style="background: ${isConquistado ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'rgba(255,255,255,0.95)'}; padding: 16px; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,${isConquistado ? '0.2' : '0.08'});">
                    <div style="display: flex; align-items: center; gap: 12px;">
                      <div style="font-size: 32px; min-width: 40px; text-align: center;">
                        ${isDobra ? '💎' : '💰'}
                      </div>
                      <div style="flex: 1;">
                        <div style="font-size: 13px; font-weight: 600; color: ${isConquistado ? 'white' : '#2d3748'}; margin-bottom: 4px;">
                          ${isDobra ? 'Dobra de Comissão' : 'Bônus Fixo'}
                        </div>
                        <div style="font-size: 14px; font-weight: 700; color: ${isConquistado ? 'white' : '#2563eb'};">
                          ${inc.replace('📈 ', '').replace('💰 ', '').replace('🔥 ', '').replace('Faltam', 'Faltam').replace('para ganhar', 'para ganhar')}
                        </div>
                      </div>
                      ${isConquistado ? '<div style="font-size: 24px;">✅</div>' : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        ` : ''}
        
        <div style="margin-top: 20px; text-align: center;">
          <button onclick="window.location.href='ranking-meta.html?meta_id=${meta.id}'" 
                  style="background: white; color: #2563eb; padding: 14px 32px; border: none; border-radius: 8px; font-weight: 700; font-size: 14px; cursor: pointer; transition: all 0.3s; box-shadow: 0 4px 12px rgba(0,0,0,0.1); width: 100%;"
                  onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 16px rgba(0,0,0,0.15)'"
                  onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 12px rgba(0,0,0,0.1)'">
            🏆 Ver Ranking Completo
          </button>
        </div>
      </div>
    `;
    
    widgetMetas.style.display = 'block';
    console.log('[DEBUG] Widget de metas exibido com sucesso!');
  } catch (error) {
    console.error('[ERRO] Erro ao carregar metas:', error);
  }
}

async function carregarRankingVendedores() {
  try {
    const response = await fetch(`${API_URL}/widgets/ranking-vendedores`, {
      credentials: 'include'
    });
    if (!response.ok) return;
    const ranking = await response.json();
    
    const widgetRanking = document.getElementById('widget-ranking-vendedores');
    const container = document.getElementById('ranking-vendedores-list');
    
    widgetRanking.style.display = 'block';
    
    if (ranking.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 40px 20px;">
          <img src="https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExcjN0bXV6bnFxYzJkdWt5ajBzZWt0MXBscWw0bGI0dGM2Y3FndmhtZiZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3o7btPCcdNniyf0ArS/giphy.gif" 
               alt="Bora Vender" 
               style="max-width: 300px; width: 100%; border-radius: 12px; margin-bottom: 20px; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
          <h3 style="color: #2d3748; font-size: 24px; font-weight: 700; margin-bottom: 8px;">🚀 Bora Vender!</h3>
          <p style="color: #718096; font-size: 16px;">Nenhuma venda registrada neste mês ainda. Vamos começar!</p>
        </div>
      `;
      return;
    }

    const medalhas = ['🥇', '🥈', '🥉'];
    
    container.innerHTML = `
      <div style="display: grid; gap: 12px;">
        ${ranking.map((vendedor, index) => `
          <div style="background: ${index === 0 ? 'linear-gradient(135deg, #fef5e7 0%, #fff9e6 100%)' : '#f7fafc'}; padding: 16px; border-radius: 8px; border: ${index === 0 ? '2px solid #f0b429' : '1px solid #e2e8f0'}; display: flex; align-items: center; gap: 16px;">
            <div style="font-size: 32px; min-width: 40px; text-align: center;">
              ${index < 3 ? medalhas[index] : `<span style="color: #a0aec0; font-size: 20px; font-weight: 600;">#${index + 1}</span>`}
            </div>
            <div style="flex: 1;">
              <div style="font-weight: 600; font-size: 16px; color: #2d3748; margin-bottom: 4px;">${vendedor.nome}</div>
              <div style="font-size: 12px; color: #718096;">
                ${vendedor.total_vendas} ${vendedor.total_vendas === '1' ? 'venda' : 'vendas'} no mês
              </div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 11px; color: #718096; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 2px;">Lucro</div>
              <div style="font-size: 18px; font-weight: 700; color: #38a169;">R$ ${parseFloat(vendedor.total_lucro).toFixed(2).replace('.', ',')}</div>
            </div>
            <div style="text-align: right; padding-left: 16px; border-left: 1px solid #e2e8f0;">
              <div style="font-size: 11px; color: #718096; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 2px;">Valor Bruto</div>
              <div style="font-size: 16px; font-weight: 600; color: #4299e1;">R$ ${parseFloat(vendedor.total_bruto).toFixed(2).replace('.', ',')}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  } catch (error) {
    console.error('Erro ao carregar ranking de vendedores:', error);
    document.getElementById('ranking-vendedores-list').innerHTML = '<p style="color: #e53e3e;">Erro ao carregar ranking.</p>';
  }
}

let chartEvolucao = null;
let chartRankingVendedores = null;

window.carregarGraficosEvolucao = async function() {
  try {
    const mes = document.getElementById('evolucao-mes').value;
    const ano = document.getElementById('evolucao-ano').value;
    
    const [evolucaoRes, rankingRes] = await Promise.all([
      fetch(`${API_URL}/analytics/evolucao-mensal?mes=${mes}&ano=${ano}`, {
        credentials: 'include'
      }),
      fetch(`${API_URL}/analytics/ranking-vendedores-mes?mes=${mes}&ano=${ano}`, {
        credentials: 'include'
      })
    ]);
    
    const evolucaoData = await evolucaoRes.json();
    const rankingData = await rankingRes.json();
    
    document.getElementById('total-lucro-bruto').textContent = 
      `R$ ${evolucaoData.totais.lucro_bruto.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    document.getElementById('total-taxas-cartao').textContent = 
      `-R$ ${evolucaoData.totais.total_taxas.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    document.getElementById('total-lucro-liquido').textContent = 
      `R$ ${evolucaoData.totais.lucro_liquido.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    
    const ctxEvolucao = document.getElementById('grafico-evolucao-diaria').getContext('2d');
    if (chartEvolucao) {
      chartEvolucao.destroy();
    }
    chartEvolucao = new Chart(ctxEvolucao, {
      type: 'bar',
      data: {
        labels: evolucaoData.dias.map(d => `Dia ${d.dia}`),
        datasets: [{
          label: 'Lucro Líquido',
          data: evolucaoData.dias.map(d => d.lucro_liquido),
          backgroundColor: '#3b82f6',
          borderColor: '#2563eb',
          borderWidth: 1,
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            callbacks: {
              label: function(context) {
                return `R$ ${context.parsed.y.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
              }
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              callback: function(value) {
                return 'R$ ' + value.toLocaleString('pt-BR');
              }
            }
          },
          x: {
            ticks: {
              maxRotation: 45,
              minRotation: 45,
              font: {
                size: 9
              }
            }
          }
        }
      }
    });
    
    const ctxRanking = document.getElementById('grafico-ranking-vendedores').getContext('2d');
    if (chartRankingVendedores) {
      chartRankingVendedores.destroy();
    }
    
    const topVendedores = rankingData.vendedores.slice(0, 5);
    
    chartRankingVendedores = new Chart(ctxRanking, {
      type: 'bar',
      data: {
        labels: topVendedores.map(v => v.nome),
        datasets: [{
          label: 'Lucro Líquido',
          data: topVendedores.map(v => v.lucro_liquido),
          backgroundColor: ['#f59e0b', '#6366f1', '#ec4899', '#10b981', '#8b5cf6'],
          borderRadius: 4
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            callbacks: {
              label: function(context) {
                const vendedor = topVendedores[context.dataIndex];
                return [
                  `Lucro: R$ ${context.parsed.x.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`,
                  `Vendas: ${vendedor.total_vendas}`
                ];
              }
            }
          }
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: {
              callback: function(value) {
                return 'R$ ' + value.toLocaleString('pt-BR');
              }
            }
          }
        }
      }
    });
    
  } catch (error) {
    console.error('Erro ao carregar gráficos de evolução:', error);
  }
};

window.inicializarGraficosEvolucao = async function() {
  const today = new Date();
  const mesSelect = document.getElementById('evolucao-mes');
  const anoSelect = document.getElementById('evolucao-ano');
  
  if (!mesSelect || !anoSelect) {
    console.log('[DEBUG] Elementos de filtro de evolução não encontrados, aguardando...');
    return;
  }
  
  mesSelect.value = today.getMonth() + 1;
  anoSelect.value = today.getFullYear();
  await carregarGraficosEvolucao();
};

async function carregarDadosFormulario() {
  try {
    const [pessoasRes, fornecedoresRes, formasRes, usuariosRes, canaisRes, moedasRes] = await Promise.all([
      fetch(`${API_URL}/pessoas`),
      fetch(`${API_URL}/fornecedores`),
      fetch(`${API_URL}/pagamentos/formas`),
      fetch(`${API_URL}/usuarios`),
      fetch(`${API_URL}/canais`),
      fetch(`${API_URL}/moedas`)
    ]);

    pessoas = await pessoasRes.json();
    fornecedores = await fornecedoresRes.json();
    formasPagamento = await formasRes.json();
    vendedores = await usuariosRes.json();
    canais = await canaisRes.json();
    moedas = await moedasRes.json();

    // Inicializar autocomplete de cliente
    autocompleteCliente = criarAutocompleteCliente('cliente-select', pessoas, (cliente) => {
      console.log('Cliente selecionado:', cliente);
    });

    const vendedorSelect = document.getElementById('vendedor-select');
    const vendedoresAtivos = vendedores.filter(v => v.ativo !== false);
    vendedorSelect.innerHTML = '<option value="">Selecione um vendedor</option>' +
      vendedoresAtivos.map(v => `<option value="${v.id}">${v.nome} (${v.cargo || v.cargos?.map(c => c.cargo).join(', ') || 'sem cargo'})</option>`).join('');

    const canalSelect = document.getElementById('canal-select');
    canalSelect.innerHTML = '<option value="">Selecione o canal</option>' +
      canais.map(c => `<option value="${c.id}">${c.nome}</option>`).join('');

    const moedaSelect = document.getElementById('moeda-select');
    moedaSelect.innerHTML = '<option value="">Selecione a moeda</option>' +
      moedas.map(m => `<option value="${m.id}">${m.simbolo} ${m.nome}</option>`).join('');
    
    const periodoInput = document.getElementById('periodo-viagem');
    if (periodoInput && typeof flatpickr !== 'undefined') {
      flatpickr(periodoInput, {
        mode: 'range',
        dateFormat: 'd/m/Y',
        locale: {
          firstDayOfWeek: 0,
          weekdays: {
            shorthand: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
            longhand: ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
          },
          months: {
            shorthand: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
            longhand: ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
          },
          rangeSeparator: ' até '
        },
        minDate: 'today'
      });
    }
    
    const dataVendaInput = document.getElementById('data-venda');
    if (dataVendaInput && typeof flatpickr !== 'undefined') {
      flatpickr(dataVendaInput, {
        dateFormat: 'd/m/Y',
        defaultDate: new Date(),
        locale: {
          firstDayOfWeek: 0,
          weekdays: {
            shorthand: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
            longhand: ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
          },
          months: {
            shorthand: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
            longhand: ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
          }
        }
      });
    }
  } catch (error) {
    console.error('Erro ao carregar dados:', error);
  }
}

window.abrirModalItem = async function(tipo) {
  const modal = document.getElementById('modal-item');
  const title = document.getElementById('modal-item-title');
  const body = document.getElementById('modal-item-body');
  
  const icones = {
    aereo: '✈️',
    hotel: '🏨',
    transfer: '🚐',
    'aluguel-carro': '🚙',
    pacote: '📦',
    ingresso: '🎫',
    seguro: '🛡️',
    taxa: '💰'
  };

  const titulos = {
    aereo: 'Serviço Aéreo',
    hotel: 'Hotel/Hospedagem',
    transfer: 'Transfer/Locação',
    'aluguel-carro': 'Aluguel de Carro',
    pacote: 'Pacote',
    ingresso: 'Ingresso/Experiência',
    seguro: 'Seguro Viagem',
    taxa: 'Taxa'
  };

  title.innerHTML = `<span>${icones[tipo]}</span> ${titulos[tipo]}`;
  body.innerHTML = gerarFormularioItem(tipo);
  modal.style.display = 'flex';
  
  modal.dataset.tipo = tipo;
  
  passageirosSelecionados = [];
  atualizarListaPassageirosSelecionados();
  
  await carregarPassageirosExistentes();
};

window.fecharModalItem = function() {
  const modal = document.getElementById('modal-item');
  modal.style.display = 'none';
  itemEditandoIndex = null;
  itemEditandoId = null;
  itemAdicionandoAVenda = false;
};

function gerarFormularioItem(tipo) {
  const tipoServico = TIPO_MODAL_TO_SERVICO[tipo];
  const fornecedoresFiltrados = fornecedores.filter(f => 
    f.servicos && f.servicos.some(s => s.tipo_servico === tipoServico)
  );
  
  const camposComuns = `
    <div class="modal-section">
      <div class="modal-section-title">📝 Dados do Serviço</div>
      <div class="form-group">
        <label>Fornecedor *</label>
        <select id="item-fornecedor" required>
          <option value="">Selecione o fornecedor</option>
          ${fornecedoresFiltrados.map(f => `<option value="${f.id}">${f.nome}</option>`).join('')}
        </select>
        ${fornecedoresFiltrados.length === 0 ? '<small style="color: #e53e3e; font-size: 12px;">⚠️ Nenhum fornecedor atende este tipo de serviço. <a href="#" onclick="showPage(\'fornecedores\'); return false;">Cadastre um fornecedor</a></small>' : ''}
      </div>
      <div class="form-group">
        <label>Descrição do Serviço *</label>
        <input type="text" id="item-descricao" placeholder="Ex: Voo GRU-MAD" required>
      </div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">👥 Passageiros</div>
      <div class="passengers-section">
        <div class="passengers-header">
          <span style="font-size: 13px; color: #4a5568; font-weight: 500;">Selecione os passageiros</span>
          <button type="button" class="btn btn-primary btn-sm" onclick="mostrarFormPessoa()" style="padding: 4px 10px; font-size: 12px;">
            + Cadastrar
          </button>
        </div>
        
        <div id="passageiros-existentes-container" style="margin-bottom: 16px; display: none;">
          <div style="font-size: 13px; color: #4a5568; font-weight: 500; margin-bottom: 8px;">✅ Passageiros já cadastrados nesta venda:</div>
          <div id="passageiros-existentes-lista" style="display: flex; flex-direction: column; gap: 8px; padding: 12px; background: #f7fafc; border-radius: 6px; border: 2px dashed #cbd5e0;">
          </div>
        </div>
        
        <div class="search-box" style="position: relative;">
          <span class="search-icon">🔍</span>
          <input type="text" id="search-passageiros" placeholder="Buscar pessoa por nome..." oninput="buscarPassageiros()" autocomplete="off">
          <div id="passageiros-resultados" class="passageiros-dropdown" style="display: none;"></div>
        </div>
        
        <div id="passageiros-selecionados-container" style="margin-top: 16px;">
          <div style="font-size: 13px; color: #4a5568; font-weight: 500; margin-bottom: 8px;">Passageiros selecionados:</div>
          <div id="passageiros-selecionados-lista" class="passageiros-selecionados" style="min-height: 60px;">
            <div style="color: #a0aec0; text-align: center; padding: 20px; font-size: 13px;">
              Nenhum passageiro selecionado
            </div>
          </div>
        </div>
        
        <input type="hidden" id="item-passageiros" required>
      </div>
    </div>
  `;

  const camposFinanceiros = `
    <div class="modal-section">
      <div class="modal-section-title">💰 Valores (por pessoa)</div>
      
      <div class="form-group">
        <label>Moeda</label>
        <select id="item-moeda">
          ${moedas.map(m => `<option value="${m.id}" ${m.is_base ? 'selected' : ''}>${m.simbolo} ${m.codigo}</option>`).join('')}
        </select>
      </div>

      <div class="grid-2">
        <div class="form-group">
          <label>💸 Custo (pago ao fornecedor) *</label>
          <input type="number" id="item-custo" step="0.01" min="0" required onchange="calcularLucroModal()" placeholder="0.00">
        </div>
        <div class="form-group">
          <label>💵 Venda (cobrado do cliente) *</label>
          <input type="number" id="item-preco" step="0.01" min="0" required onchange="calcularLucroModal()" placeholder="0.00">
        </div>
      </div>

      <div style="background: #f0fff4; border: 2px solid #48bb78; border-radius: 8px; padding: 16px; margin-top: 12px;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-weight: 600; color: #22543d; font-size: 15px;">💰 Lucro por pessoa:</span>
          <span id="lucro-por-pessoa" style="font-size: 20px; font-weight: 700; color: #22543d;">R$ 0,00</span>
        </div>
        <div style="margin-top: 8px; font-size: 13px; color: #2d3748;">
          <span style="font-weight: 500;">Total do item:</span>
          <span id="item-total" style="font-weight: 600; margin-left: 8px;">R$ 0,00</span>
        </div>
      </div>
      
      <div id="alerta-margem" style="margin-top: 12px;"></div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">📌 Observações</div>
      <div class="form-group">
        <label>Observações Internas</label>
        <textarea id="item-observacoes" rows="3" placeholder="Informações que não aparecerão no documento do cliente"></textarea>
      </div>
    </div>
  `;

  let camposEspecificos = '';

  switch(tipo) {
    case 'aereo':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">✈️ Identificação</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Localizador/PNR *</label>
              <input type="text" id="item-pnr" placeholder="Ex: ABC123" required>
            </div>
            <div class="form-group">
              <label>Companhia(s) Aérea(s) *</label>
              <input type="text" id="item-cia" placeholder="Ex: LATAM, GOL" required>
            </div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Código/Family Tarifária</label>
              <input type="text" id="item-family" placeholder="Ex: Light, Plus">
            </div>
            <div class="form-group">
              <label>Classe de Reserva</label>
              <input type="text" id="item-classe-reserva" placeholder="Ex: Y, J">
            </div>
          </div>
          <div class="form-group">
            <label>Bilhetes Eletrônicos (um por linha)</label>
            <textarea id="item-bilhetes" rows="2" placeholder="Ex: 123-1234567890&#10;123-1234567891"></textarea>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">✈️ Trechos/Voos *</div>
          <div id="trechos-container">
            <div class="trecho-item" style="border: 1px solid #e2e8f0; padding: 12px; border-radius: 6px; margin-bottom: 12px; position: relative;">
              <button type="button" onclick="removerTrecho(this)" style="position: absolute; top: 8px; right: 8px; background: #fed7d7; color: #742a2a; border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 14px;">✕ Remover</button>
              <div class="grid-3">
                <div class="form-group">
                  <label>Origem (IATA)</label>
                  <input type="text" class="trecho-origem" placeholder="Ex: GRU" maxlength="3">
                </div>
                <div class="form-group">
                  <label>Destino (IATA)</label>
                  <input type="text" class="trecho-destino" placeholder="Ex: MAD" maxlength="3">
                </div>
                <div class="form-group">
                  <label>Nº do Voo</label>
                  <input type="text" class="trecho-voo" placeholder="Ex: LA8010">
                </div>
              </div>
              <div class="grid-3">
                <div class="form-group">
                  <label>Data/Hora Partida</label>
                  <input type="datetime-local" class="trecho-partida">
                </div>
                <div class="form-group">
                  <label>Data/Hora Chegada</label>
                  <input type="datetime-local" class="trecho-chegada">
                </div>
                <div class="form-group">
                  <label>Duração</label>
                  <input type="text" class="trecho-duracao" placeholder="Ex: 10h30m" readonly style="background: #f7fafc;">
                </div>
              </div>
            </div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" onclick="adicionarTrecho()">+ Adicionar Trecho</button>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">🧳 Franquia de Bagagem</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Bagagem de Mão</label>
              <input type="text" id="item-franquia-mao" placeholder="Ex: 1x10kg">
            </div>
            <div class="form-group">
              <label>Bagagem de Porão</label>
              <input type="text" id="item-franquia-porao" placeholder="Ex: 2x23kg">
            </div>
          </div>
          <div class="form-group">
            <label>Assentos/SSR</label>
            <textarea id="item-assentos" rows="2" placeholder="Ex: Assentos 12A/12B - Refeição vegetariana"></textarea>
          </div>
        </div>
      `;
      break;
    
    case 'hotel':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">🏨 Identificação</div>
          <div class="form-group">
            <label>Hotel/Estabelecimento *</label>
            <input type="text" id="item-hotel-nome" placeholder="Ex: Hotel Paraíso" required>
          </div>
          <div class="grid-3">
            <div class="form-group">
              <label>Cidade/UF</label>
              <input type="text" id="item-cidade-uf" placeholder="Ex: Rio de Janeiro/RJ">
            </div>
            <div class="form-group">
              <label>Localizador/Código Reserva</label>
              <input type="text" id="item-localizador-hotel" placeholder="Ex: HTL123456">
            </div>
            <div class="form-group">
              <label>Categoria</label>
              <input type="text" id="item-categoria" placeholder="Ex: 4*, 5*">
            </div>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">📅 Estadia</div>
          <div class="grid-3">
            <div class="form-group">
              <label>Check-in *</label>
              <input type="date" id="item-checkin" onchange="calcularNoites()" required>
            </div>
            <div class="form-group">
              <label>Check-out *</label>
              <input type="date" id="item-checkout" onchange="calcularNoites()" required>
            </div>
            <div class="form-group">
              <label>Noites</label>
              <input type="number" id="item-noites" readonly style="background: #f7fafc; font-weight: 600;">
            </div>
          </div>
          <div class="grid-3">
            <div class="form-group">
              <label>Regime *</label>
              <select id="item-regime" required>
                <option value="">Selecione</option>
                <option value="cafe">Café da Manhã</option>
                <option value="meia_pensao">Meia Pensão</option>
                <option value="pensao_completa">Pensão Completa</option>
                <option value="all_inclusive">All Inclusive</option>
                <option value="sem_refeicao">Sem Refeição</option>
              </select>
            </div>
            <div class="form-group">
              <label>Tipo de Quarto *</label>
              <input type="text" id="item-tipo-apto" placeholder="Ex: Standard Duplo" required>
            </div>
            <div class="form-group">
              <label>Qtd de Apartamentos *</label>
              <input type="number" id="item-qtd-aptos" min="1" value="1" required>
            </div>
          </div>
          <div class="form-group">
            <label>Rooming List *</label>
            <textarea id="item-rooming" rows="3" placeholder="Ex: Quarto 1: João Silva + Maria Silva&#10;Quarto 2: Pedro Santos (Adulto) + Ana Santos (6 anos)" required></textarea>
            <small style="color: #a0aec0;">Distribuição de hóspedes por quarto, incluindo idades de crianças</small>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Cama Extra</label>
              <input type="text" id="item-cama-extra" placeholder="Ex: 1 cama extra no quarto 2">
            </div>
            <div class="form-group">
              <label>Berço</label>
              <input type="text" id="item-berco" placeholder="Ex: 1 berço no quarto 1">
            </div>
          </div>
        </div>
      `;
      break;

    case 'transfer':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">🚐 Tipo & Operação</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Tipo *</label>
              <select id="item-tipo-transfer" onchange="toggleTipoTransfer()" required>
                <option value="">Selecione</option>
                <option value="transfer_privado">Transfer Privado</option>
                <option value="transfer_compartilhado">Transfer Compartilhado</option>
                <option value="locacao">Locação de Veículo</option>
              </select>
            </div>
            <div class="form-group">
              <label>Veículo/Categoria *</label>
              <input type="text" id="item-veiculo" placeholder="Ex: Van, Carro Executivo, SUV" required>
            </div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Capacidade</label>
              <input type="text" id="item-capacidade" placeholder="Ex: até 6 passageiros">
            </div>
            <div class="form-group">
              <label>Empresa/Motorista</label>
              <input type="text" id="item-empresa-motorista" placeholder="Ex: Transfer Premium - João">
            </div>
          </div>
        </div>

        <div id="transfer-section" class="modal-section">
          <div class="modal-section-title">📍 Trechos</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Origem *</label>
              <input type="text" id="item-origem" placeholder="Ex: Aeroporto GRU - Terminal 3" required>
            </div>
            <div class="form-group">
              <label>Destino *</label>
              <input type="text" id="item-destino" placeholder="Ex: Hotel Copacabana Palace" required>
            </div>
          </div>
          <div class="grid-3">
            <div class="form-group">
              <label>Data Pick-up *</label>
              <input type="date" id="item-data-servico" required>
            </div>
            <div class="form-group">
              <label>Hora Pick-up *</label>
              <input type="time" id="item-hora-servico" required>
            </div>
            <div class="form-group">
              <label>Janela de Espera</label>
              <input type="text" id="item-janela-espera" placeholder="Ex: 30min">
            </div>
          </div>
          <div class="form-group">
            <label>Voo de Chegada/Saída (se aplicável)</label>
            <input type="text" id="item-voo-relacionado" placeholder="Ex: LA8010 - Chegada 08:45">
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Extras</label>
              <input type="text" id="item-extras-transfer" placeholder="Ex: Cadeirinha, Bagagem extra">
            </div>
            <div class="form-group">
              <label>Contato</label>
              <input type="text" id="item-contato-transfer" placeholder="Ex: +55 11 98888-8888">
            </div>
          </div>
          <div class="form-group">
            <label>Instruções para voucher</label>
            <textarea id="item-obs-passageiro-transfer" rows="2" placeholder="Ex: Ponto de encontro: Portão 5, placa TRAVEL PREMIUM"></textarea>
          </div>
        </div>

        <div id="locacao-section" class="modal-section" style="display:none;">
          <div class="modal-section-title">🚗 Dados da Locação</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Retirada: Local *</label>
              <input type="text" id="item-local-retirada" placeholder="Ex: Aeroporto GRU">
            </div>
            <div class="form-group">
              <label>Devolução: Local *</label>
              <input type="text" id="item-local-devolucao" placeholder="Ex: Aeroporto SDU">
            </div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Retirada: Data/Hora *</label>
              <input type="datetime-local" id="item-datetime-retirada">
            </div>
            <div class="form-group">
              <label>Devolução: Data/Hora *</label>
              <input type="datetime-local" id="item-datetime-devolucao">
            </div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>KM Livre?</label>
              <select id="item-km-livre">
                <option value="sim">Sim</option>
                <option value="nao">Não - Limite especificado</option>
              </select>
            </div>
            <div class="form-group">
              <label>Condutor Principal (idade mín.)</label>
              <input type="text" id="item-condutor" placeholder="Ex: 25 anos">
            </div>
          </div>
          <div class="form-group">
            <label>Seguros & Franquias</label>
            <textarea id="item-seguros-locacao" rows="2" placeholder="Ex: CDW/LDW incluído, Franquia R$ 3.000, Caução R$ 500"></textarea>
          </div>
        </div>
      `;
      break;

    case 'pacote':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">📦 Identificação</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Nome do Pacote *</label>
              <input type="text" id="item-nome-pacote" placeholder="Ex: Pacote Disney Completo" required>
            </div>
            <div class="form-group">
              <label>Operadora/Fornecedor *</label>
              <input type="text" id="item-operadora" placeholder="Ex: CVC, Decolar" required>
            </div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Código/OS do Pacote</label>
              <input type="text" id="item-codigo-pacote" placeholder="Ex: PKG-2025-001">
            </div>
            <div class="form-group">
              <label>Destino(s) *</label>
              <input type="text" id="item-destinos" placeholder="Ex: Orlando, Miami" required>
            </div>
          </div>
          <div class="grid-3">
            <div class="form-group">
              <label>Data Inicial *</label>
              <input type="date" id="item-data-inicial" required>
            </div>
            <div class="form-group">
              <label>Data Final *</label>
              <input type="date" id="item-data-final" required>
            </div>
            <div class="form-group">
              <label>Noites</label>
              <input type="number" id="item-noites-pacote" placeholder="Auto" readonly style="background: #f7fafc;">
            </div>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">📋 Composição</div>
          <div class="form-group">
            <label>Inclui *</label>
            <div style="display: flex; gap: 12px; flex-wrap: wrap; margin-top: 8px;">
              <label style="display: flex; align-items: center; gap: 6px;">
                <input type="checkbox" id="pacote-aereo"> Aéreo
              </label>
              <label style="display: flex; align-items: center; gap: 6px;">
                <input type="checkbox" id="pacote-hotel"> Hotel
              </label>
              <label style="display: flex; align-items: center; gap: 6px;">
                <input type="checkbox" id="pacote-transfer"> Transfer
              </label>
              <label style="display: flex; align-items: center; gap: 6px;">
                <input type="checkbox" id="pacote-ingressos"> Ingressos
              </label>
              <label style="display: flex; align-items: center; gap: 6px;">
                <input type="checkbox" id="pacote-seguro"> Seguro
              </label>
              <label style="display: flex; align-items: center; gap: 6px;">
                <input type="checkbox" id="pacote-taxas"> Taxas
              </label>
            </div>
          </div>
          <div class="form-group">
            <label>Inclusões (detalhadas)</label>
            <textarea id="item-inclusoes" rows="3" placeholder="Ex: Passagem aérea ida/volta, 7 noites em hotel 4*, café da manhã, transfer aeroporto/hotel/aeroporto"></textarea>
          </div>
          <div class="form-group">
            <label>Não Inclui</label>
            <textarea id="item-exclusoes" rows="2" placeholder="Ex: Refeições não mencionadas, despesas pessoais, gorjetas"></textarea>
          </div>
          <div class="form-group">
            <label>Regime (se aplicável)</label>
            <select id="item-regime-pacote">
              <option value="">Não aplicável</option>
              <option value="cafe">Café da Manhã</option>
              <option value="meia_pensao">Meia Pensão</option>
              <option value="pensao_completa">Pensão Completa</option>
              <option value="all_inclusive">All Inclusive</option>
            </select>
          </div>
          <div class="form-group">
            <label>Passeios Listados</label>
            <textarea id="item-passeios" rows="2" placeholder="Ex: City tour, visita ao museu, cruzeiro noturno"></textarea>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">💰 Tabela de Preços</div>
          <div class="grid-4">
            <div class="form-group">
              <label>Base SGL</label>
              <input type="number" id="item-base-sgl" step="0.01" placeholder="0.00">
            </div>
            <div class="form-group">
              <label>Base DBL</label>
              <input type="number" id="item-base-dbl" step="0.01" placeholder="0.00">
            </div>
            <div class="form-group">
              <label>Base TRPL</label>
              <input type="number" id="item-base-trpl" step="0.01" placeholder="0.00">
            </div>
            <div class="form-group">
              <label>Base CHD</label>
              <input type="number" id="item-base-chd" step="0.01" placeholder="0.00">
            </div>
          </div>
          <div class="form-group">
            <label>Upgrades Disponíveis</label>
            <textarea id="item-upgrades" rows="2" placeholder="Ex: Upgrade quarto luxo: +R$ 500; Upgrade classe executiva: +R$ 2.000"></textarea>
          </div>
        </div>
      `;
      break;

    case 'ingresso':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">🎫 Identificação</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Evento/Parque/Atividade *</label>
              <input type="text" id="item-local-experiencia" placeholder="Ex: Disney Magic Kingdom" required>
            </div>
            <div class="form-group">
              <label>Categoria/Setor</label>
              <input type="text" id="item-categoria-ingresso" placeholder="Ex: Pista, VIP, Camarote">
            </div>
          </div>
          <div class="form-group">
            <label>Tipo de Ticket *</label>
            <select id="item-tipo-ticket" required>
              <option value="">Selecione</option>
              <option value="inteira">Inteira</option>
              <option value="meia">Meia</option>
              <option value="infantil">Infantil</option>
              <option value="senior">Sênior</option>
              <option value="cortesia">Cortesia</option>
            </select>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">📅 Agendamento</div>
          <div class="grid-3">
            <div class="form-group">
              <label>Data *</label>
              <input type="date" id="item-data-ingresso" required>
            </div>
            <div class="form-group">
              <label>Horário/Slot *</label>
              <input type="time" id="item-horario-ingresso" required>
            </div>
            <div class="form-group">
              <label>Duração</label>
              <input type="text" id="item-duracao-ingresso" placeholder="Ex: 3h">
            </div>
          </div>
        </div>
      `;
      break;

    case 'seguro':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">🛡️ Identificação</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Seguradora *</label>
              <input type="text" id="item-seguradora" placeholder="Ex: Assist Card, Travel Ace" required>
            </div>
            <div class="form-group">
              <label>Plano *</label>
              <input type="text" id="item-plano-seguro" placeholder="Ex: Premium 100, Mundial" required>
            </div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Nº da Apólice/Reserva</label>
              <input type="text" id="item-apolice" placeholder="Ex: SEG-2025-123456">
            </div>
            <div class="form-group">
              <label>Destino(s)/Área de Cobertura</label>
              <input type="text" id="item-area-cobertura" placeholder="Ex: Europa, América do Sul">
            </div>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">📅 Vigência</div>
          <div class="grid-3">
            <div class="form-group">
              <label>Início *</label>
              <input type="date" id="item-vigencia-inicio" required>
            </div>
            <div class="form-group">
              <label>Fim *</label>
              <input type="date" id="item-vigencia-fim" required>
            </div>
            <div class="form-group">
              <label>Dias Cobertos</label>
              <input type="number" id="item-dias-cobertos" readonly style="background: #f7fafc;">
            </div>
          </div>
          <small style="color: #a0aec0;">Vigência pode variar por passageiro. Ajustar individualmente se necessário.</small>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">🏥 Coberturas</div>
          <div class="grid-3">
            <div class="form-group">
              <label>Assistência Médica</label>
              <input type="text" id="item-cobertura-medica" placeholder="Ex: USD 100.000">
            </div>
            <div class="form-group">
              <label>Bagagem</label>
              <input type="text" id="item-cobertura-bagagem" placeholder="Ex: USD 1.000">
            </div>
            <div class="form-group">
              <label>Odonto</label>
              <input type="text" id="item-cobertura-odonto" placeholder="Ex: USD 500">
            </div>
          </div>
          <div class="form-group">
            <label>Outras Coberturas</label>
            <textarea id="item-coberturas-outras" rows="2" placeholder="Ex: Repatriação, Cancelamento de viagem, Atraso de bagagem"></textarea>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Franquias/Carências</label>
              <input type="text" id="item-franquias" placeholder="Ex: Sem franquia, Carência 48h">
            </div>
            <div class="form-group">
              <label>Elegibilidade (idades/preexistências)</label>
              <input type="text" id="item-elegibilidade" placeholder="Ex: Até 75 anos, exceto preexistências">
            </div>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">📞 Canais de Atendimento 24h</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Telefones</label>
              <input type="text" id="item-telefones-24h" placeholder="Ex: +1 800 123 4567 (USA), +55 11 3000-1234 (BR)">
            </div>
            <div class="form-group">
              <label>App/WhatsApp</label>
              <input type="text" id="item-app-whatsapp" placeholder="Ex: App Assist Card, WhatsApp +1 305 123 4567">
            </div>
          </div>
          <div class="form-group">
            <label>Instruções de Acionamento (para voucher)</label>
            <textarea id="item-obs-passageiro-seguro" rows="2" placeholder="Ex: Em caso de emergência, ligar imediatamente para central 24h. Não efetuar pagamentos sem autorização."></textarea>
          </div>
        </div>
      `;
      break;

    case 'aluguel-carro':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">🚗 Identificação</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Localizador/Código Reserva</label>
              <input type="text" id="item-localizador-carro" placeholder="Ex: CAR123456">
            </div>
            <div class="form-group">
              <label>Locadora *</label>
              <input type="text" id="item-locadora" placeholder="Ex: Localiza, Movida" required>
            </div>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">🚙 Veículo</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Categoria do Veículo *</label>
              <select id="item-categoria-veiculo" required>
                <option value="">Selecione</option>
                <option value="economico">Econômico</option>
                <option value="compacto">Compacto</option>
                <option value="sedan">Sedan</option>
                <option value="suv">SUV</option>
                <option value="van">Van/Minivan</option>
                <option value="luxo">Luxo</option>
                <option value="esportivo">Esportivo</option>
              </select>
            </div>
            <div class="form-group">
              <label>Modelo do Veículo</label>
              <input type="text" id="item-modelo-veiculo" placeholder="Ex: Onix, HB20">
            </div>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">📍 Retirada e Devolução</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Local de Retirada *</label>
              <input type="text" id="item-local-retirada" placeholder="Ex: Aeroporto GRU" required>
            </div>
            <div class="form-group">
              <label>Data/Hora Retirada *</label>
              <input type="datetime-local" id="item-data-retirada" required>
            </div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Local de Devolução *</label>
              <input type="text" id="item-local-devolucao" placeholder="Ex: Aeroporto GRU" required>
            </div>
            <div class="form-group">
              <label>Data/Hora Devolução *</label>
              <input type="datetime-local" id="item-data-devolucao" required>
            </div>
          </div>
          <div class="form-group">
            <label>Quantidade de Diárias</label>
            <input type="number" id="item-diarias-carro" min="1" placeholder="Ex: 5">
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">🛡️ Proteções e Adicionais</div>
          <div class="form-group">
            <label>Proteção/Seguro</label>
            <select id="item-protecao-carro">
              <option value="">Nenhuma</option>
              <option value="basica">Básica</option>
              <option value="completa">Completa</option>
              <option value="premium">Premium</option>
            </select>
          </div>
          <div class="form-group">
            <label>Adicionais</label>
            <textarea id="item-adicionais-carro" rows="2" placeholder="Ex: GPS, Cadeirinha Infantil, Motorista Adicional"></textarea>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">📋 Políticas e Observações</div>
          <div class="form-group">
            <label>Política de Combustível</label>
            <select id="item-politica-combustivel">
              <option value="">Selecione</option>
              <option value="cheio_cheio">Cheio/Cheio</option>
              <option value="cheio_vazio">Cheio/Vazio</option>
              <option value="tanque_pago">Tanque Pago</option>
            </select>
          </div>
          <div class="form-group">
            <label>Quilometragem</label>
            <input type="text" id="item-km-carro" placeholder="Ex: Livre, 300km/dia">
          </div>
          <div class="form-group">
            <label>Observações</label>
            <textarea id="item-obs-carro" rows="2" placeholder="Informações adicionais"></textarea>
          </div>
        </div>
      `;
      break;

    case 'taxa':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">💰 Tipo de Taxa</div>
          <div class="form-group">
            <label>Tipo de Taxa *</label>
            <select id="item-tipo-taxa" required>
              <option value="">Selecione</option>
              <option value="du">DU (Despesa Única)</option>
              <option value="servico">Taxa de Serviço da Agência</option>
              <option value="embarque">Taxa de Embarque</option>
              <option value="turistica">Taxa Turística</option>
              <option value="resort">Resort Fee</option>
              <option value="outros">Outros</option>
            </select>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">📊 Base de Cálculo</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Base de Cálculo *</label>
              <select id="item-base-calculo" onchange="calcularQuantidadeTaxa()" required>
                <option value="">Selecione</option>
                <option value="por_passageiro">Por Passageiro</option>
                <option value="por_reserva">Por Reserva</option>
                <option value="por_noite">Por Noite</option>
                <option value="por_quarto">Por Quarto</option>
                <option value="por_trecho">Por Trecho</option>
              </select>
            </div>
            <div class="form-group">
              <label>Quantidade Base</label>
              <input type="number" id="item-qtd-base-taxa" min="1" value="1" placeholder="Auto">
              <small style="color: #a0aec0;">Calculado automaticamente conforme a base</small>
            </div>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">🔗 Incidência</div>
          <div class="grid-2">
            <div class="form-group">
              <label>Vincular a Item Principal</label>
              <select id="item-vinculo-taxa">
                <option value="">Não vincular</option>
                <option value="aereo">Item Aéreo</option>
                <option value="hotel">Item Hotel</option>
                <option value="pacote">Item Pacote</option>
              </select>
            </div>
            <div class="form-group">
              <label>Comissionável?</label>
              <select id="item-comissionavel">
                <option value="nao">Não</option>
                <option value="sim">Sim</option>
              </select>
            </div>
          </div>
        </div>

        <div class="modal-section">
          <div class="modal-section-title">📄 Exibição</div>
          <div class="form-group">
            <label>Como aparecerá no Voucher/Proposta</label>
            <textarea id="item-exibicao-taxa" rows="2" placeholder="Ex: Taxa de serviço da agência - R$ 150 por pessoa"></textarea>
          </div>
        </div>
      `;
      break;
  }

  return camposComuns + camposEspecificos + camposFinanceiros;
}

window.calcularLucroModal = function() {
  const custo = parseFloat(document.getElementById('item-custo')?.value) || 0;
  const venda = parseFloat(document.getElementById('item-preco')?.value) || 0;
  
  const numPassageiros = passageirosSelecionados.length || 1;
  
  const lucroPorPessoa = venda - custo;
  const totalItem = venda * numPassageiros;
  
  const lucroEl = document.getElementById('lucro-por-pessoa');
  if (lucroEl) {
    const cor = lucroPorPessoa >= 0 ? '#22543d' : '#742a2a';
    const bg = lucroPorPessoa >= 0 ? '#f0fff4' : '#fff5f5';
    lucroEl.textContent = `R$ ${lucroPorPessoa.toFixed(2).replace('.', ',')}`;
    lucroEl.style.color = cor;
    lucroEl.parentElement.parentElement.style.background = bg;
    lucroEl.parentElement.parentElement.style.borderColor = lucroPorPessoa >= 0 ? '#48bb78' : '#fc8181';
  }
  
  const totalEl = document.getElementById('item-total');
  if (totalEl) {
    totalEl.textContent = `R$ ${totalItem.toFixed(2).replace('.', ',')}`;
  }
  
  const alertaEl = document.getElementById('alerta-margem');
  if (alertaEl) {
    if (lucroPorPessoa < 0) {
      alertaEl.innerHTML = `
        <div style="background: #fff5f5; border-left: 4px solid #fc8181; padding: 12px; border-radius: 6px; color: #742a2a;">
          <strong>⚠️ Atenção:</strong> O valor de venda é menor que o custo! Você terá prejuízo de R$ ${Math.abs(lucroPorPessoa).toFixed(2).replace('.', ',')} por pessoa.
        </div>
      `;
    } else if (lucroPorPessoa === 0) {
      alertaEl.innerHTML = `
        <div style="background: #fffbeb; border-left: 4px solid #f59e0b; padding: 12px; border-radius: 6px; color: #78350f;">
          <strong>💡 Informação:</strong> Este serviço está sendo vendido pelo preço de custo (sem lucro).
        </div>
      `;
    } else {
      alertaEl.innerHTML = '';
    }
  }
};

window.calcularTotaisModal = function() {
  calcularLucroModal();
};

window.adicionarTrecho = function(dadosVoo = null) {
  const container = document.getElementById('trechos-container');
  const novoTrecho = document.createElement('div');
  novoTrecho.className = 'trecho-item';
  novoTrecho.style.cssText = 'border: 1px solid #e2e8f0; padding: 12px; border-radius: 6px; margin-bottom: 12px; position: relative;';
  novoTrecho.innerHTML = `
    <button type="button" onclick="removerTrecho(this)" style="position: absolute; top: 8px; right: 8px; background: #fed7d7; color: #742a2a; border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 14px;">✕ Remover</button>
    <div class="grid-3">
      <div class="form-group">
        <label>Origem (IATA)</label>
        <input type="text" class="trecho-origem" placeholder="Ex: GRU" maxlength="3" value="${dadosVoo?.origem || ''}">
      </div>
      <div class="form-group">
        <label>Destino (IATA)</label>
        <input type="text" class="trecho-destino" placeholder="Ex: MAD" maxlength="3" value="${dadosVoo?.destino || ''}">
      </div>
      <div class="form-group">
        <label>Nº do Voo</label>
        <input type="text" class="trecho-voo" placeholder="Ex: LA8010" value="${dadosVoo?.numero_voo || ''}">
      </div>
    </div>
    <div class="grid-3">
      <div class="form-group">
        <label>Data/Hora Partida</label>
        <input type="datetime-local" class="trecho-partida" value="${dadosVoo?.data_partida || ''}">
      </div>
      <div class="form-group">
        <label>Data/Hora Chegada</label>
        <input type="datetime-local" class="trecho-chegada" value="${dadosVoo?.data_chegada || ''}">
      </div>
      <div class="form-group">
        <label>Duração</label>
        <input type="text" class="trecho-duracao" placeholder="Ex: 10h30m" readonly style="background: #f7fafc;">
      </div>
    </div>
  `;
  container.appendChild(novoTrecho);
  
  if (dadosVoo) {
    console.log('[DEBUG] Trecho adicionado com dados:', dadosVoo);
  }
};

window.removerTrecho = function(btn) {
  const container = document.getElementById('trechos-container');
  const trechos = container.querySelectorAll('.trecho-item');
  
  if (trechos.length > 1) {
    btn.parentElement.remove();
  } else {
    alert('É necessário manter pelo menos um trecho!');
  }
};

window.calcularNoites = function() {
  const checkin = document.getElementById('item-checkin')?.value;
  const checkout = document.getElementById('item-checkout')?.value;
  const noitesEl = document.getElementById('item-noites');
  
  if (checkin && checkout && noitesEl) {
    const dataCheckin = new Date(checkin);
    const dataCheckout = new Date(checkout);
    const diffTime = Math.abs(dataCheckout - dataCheckin);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    noitesEl.value = diffDays;
  }
};

window.toggleTipoTransfer = function() {
  const tipo = document.getElementById('item-tipo-transfer')?.value;
  const transferSection = document.getElementById('transfer-section');
  const locacaoSection = document.getElementById('locacao-section');
  
  if (tipo === 'locacao') {
    transferSection.style.display = 'none';
    locacaoSection.style.display = 'block';
  } else {
    transferSection.style.display = 'block';
    locacaoSection.style.display = 'none';
  }
};

window.calcularQuantidadeTaxa = function() {
  const base = document.getElementById('item-base-calculo')?.value;
  const qtdEl = document.getElementById('item-qtd-base-taxa');
  
  if (base && qtdEl) {
    switch(base) {
      case 'por_passageiro':
        qtdEl.value = passageiros.length || 1;
        break;
      case 'por_reserva':
        qtdEl.value = 1;
        break;
      default:
        qtdEl.value = 1;
    }
  }
};

window.salvarItem = function() {
  const modal = document.getElementById('modal-item');
  const tipo = modal.dataset.tipo;

  const fornecedorId = document.getElementById('item-fornecedor').value;
  const descricao = document.getElementById('item-descricao').value;
  const passageirosIds = document.getElementById('item-passageiros').value.split(',').filter(id => id).map(id => parseInt(id));

  if (!fornecedorId || !descricao || passageirosIds.length === 0) {
    alert('Por favor, preencha todos os campos obrigatórios!');
    return;
  }

  const item = {
    tipo_servico: tipo,
    descricao: descricao,
    fornecedor_id: parseInt(fornecedorId),
    fornecedor_nome: fornecedores.find(f => f.id == fornecedorId)?.nome,
    quantidade: passageirosIds.length,
    moeda_id: parseInt(document.getElementById('item-moeda').value),
    custo_unitario: parseFloat(document.getElementById('item-custo').value),
    preco_venda_unitario: parseFloat(document.getElementById('item-preco').value),
    comissao: 0,
    passageiros: passageirosIds,
    observacoes: document.getElementById('item-observacoes').value,
    
    forma_liquidacao: 'via_agencia',
    origem_comissao: 'fornecedor',
    percentual_misto: null,
    valor_agencia_misto: null,
    valor_direto_misto: null
  };

  switch(tipo) {
    case 'aereo':
      item.localizador_pnr = document.getElementById('item-pnr')?.value;
      item.cia_aerea = document.getElementById('item-cia')?.value;
      item.family_tarifaria = document.getElementById('item-family')?.value;
      item.classe_reserva = document.getElementById('item-classe-reserva')?.value;
      item.bilhetes_eletronicos = document.getElementById('item-bilhetes')?.value;
      
      const trechos = [];
      const trechosElements = document.querySelectorAll('.trecho-item');
      console.log('[DEBUG Frontend] Encontrados', trechosElements.length, 'trechos no DOM');
      
      trechosElements.forEach((trechoEl, index) => {
        const trecho = {
          origem: trechoEl.querySelector('.trecho-origem')?.value,
          destino: trechoEl.querySelector('.trecho-destino')?.value,
          numero_voo: trechoEl.querySelector('.trecho-voo')?.value,
          data_partida: trechoEl.querySelector('.trecho-partida')?.value,
          data_chegada: trechoEl.querySelector('.trecho-chegada')?.value
        };
        console.log('[DEBUG Frontend] Trecho', index, ':', trecho);
        trechos.push(trecho);
      });
      
      item.trechos = trechos;
      console.log('[DEBUG Frontend] Total de trechos coletados:', item.trechos.length);
      console.log('[DEBUG Frontend] Trechos completos:', JSON.stringify(item.trechos, null, 2));
      
      item.franquia_mao = document.getElementById('item-franquia-mao')?.value;
      item.franquia_porao = document.getElementById('item-franquia-porao')?.value;
      item.assentos_ssr = document.getElementById('item-assentos')?.value;
      item.tarifa_base = document.getElementById('item-tarifa-base')?.value;
      item.taxas_aereo = document.getElementById('item-taxas-aereo')?.value;
      item.servicos_emd = document.getElementById('item-emd')?.value;
      item.politicas_aereo = document.getElementById('item-politicas-aereo')?.value;
      item.obs_passageiro = document.getElementById('item-obs-passageiro-aereo')?.value;
      break;
      
    case 'hotel':
      item.nome_hotel = document.getElementById('item-hotel-nome')?.value;
      item.cidade_uf = document.getElementById('item-cidade-uf')?.value;
      item.localizador_hotel = document.getElementById('item-localizador-hotel')?.value;
      item.categoria = document.getElementById('item-categoria')?.value;
      item.data_checkin = document.getElementById('item-checkin')?.value;
      item.data_checkout = document.getElementById('item-checkout')?.value;
      item.noites = document.getElementById('item-noites')?.value;
      item.regime_hospedagem = document.getElementById('item-regime')?.value;
      item.tipo_apto = document.getElementById('item-tipo-apto')?.value;
      item.qtd_apartamentos = document.getElementById('item-qtd-aptos')?.value;
      item.rooming_list = document.getElementById('item-rooming')?.value;
      item.cama_extra = document.getElementById('item-cama-extra')?.value;
      item.berco = document.getElementById('item-berco')?.value;
      item.politica_hotel = document.getElementById('item-politica-hotel')?.value;
      item.taxas_hotel = document.getElementById('item-taxas-hotel')?.value;
      item.inclusoes_hotel = document.getElementById('item-inclusoes-hotel')?.value;
      item.obs_passageiro = document.getElementById('item-obs-passageiro-hotel')?.value;
      break;
      
    case 'transfer':
      item.tipo_transfer = document.getElementById('item-tipo-transfer')?.value;
      item.veiculo = document.getElementById('item-veiculo')?.value;
      item.capacidade = document.getElementById('item-capacidade')?.value;
      item.empresa_motorista = document.getElementById('item-empresa-motorista')?.value;
      
      if (item.tipo_transfer === 'locacao') {
        item.local_retirada = document.getElementById('item-local-retirada')?.value;
        item.local_devolucao = document.getElementById('item-local-devolucao')?.value;
        item.datetime_retirada = document.getElementById('item-datetime-retirada')?.value;
        item.datetime_devolucao = document.getElementById('item-datetime-devolucao')?.value;
        item.km_livre = document.getElementById('item-km-livre')?.value;
        item.condutor = document.getElementById('item-condutor')?.value;
        item.seguros_locacao = document.getElementById('item-seguros-locacao')?.value;
        item.politicas_locacao = document.getElementById('item-politicas-locacao')?.value;
      } else {
        item.origem = document.getElementById('item-origem')?.value;
        item.destino = document.getElementById('item-destino')?.value;
        item.data_servico = document.getElementById('item-data-servico')?.value;
        item.hora_servico = document.getElementById('item-hora-servico')?.value;
        item.janela_espera = document.getElementById('item-janela-espera')?.value;
        item.voo_relacionado = document.getElementById('item-voo-relacionado')?.value;
        item.extras_transfer = document.getElementById('item-extras-transfer')?.value;
        item.contato_transfer = document.getElementById('item-contato-transfer')?.value;
        item.obs_passageiro = document.getElementById('item-obs-passageiro-transfer')?.value;
      }
      
      item.politica_transfer = document.getElementById('item-politica-transfer')?.value;
      break;
      
    case 'pacote':
      item.nome_pacote = document.getElementById('item-nome-pacote')?.value;
      item.operadora = document.getElementById('item-operadora')?.value;
      item.codigo_pacote = document.getElementById('item-codigo-pacote')?.value;
      item.destinos = document.getElementById('item-destinos')?.value;
      item.data_inicial = document.getElementById('item-data-inicial')?.value;
      item.data_final = document.getElementById('item-data-final')?.value;
      item.noites_pacote = document.getElementById('item-noites-pacote')?.value;
      
      item.composicao = {
        aereo: document.getElementById('pacote-aereo')?.checked,
        hotel: document.getElementById('pacote-hotel')?.checked,
        transfer: document.getElementById('pacote-transfer')?.checked,
        ingressos: document.getElementById('pacote-ingressos')?.checked,
        seguro: document.getElementById('pacote-seguro')?.checked,
        taxas: document.getElementById('pacote-taxas')?.checked
      };
      
      item.inclusoes = document.getElementById('item-inclusoes')?.value;
      item.exclusoes = document.getElementById('item-exclusoes')?.value;
      item.regime_pacote = document.getElementById('item-regime-pacote')?.value;
      item.passeios = document.getElementById('item-passeios')?.value;
      item.base_sgl = document.getElementById('item-base-sgl')?.value;
      item.base_dbl = document.getElementById('item-base-dbl')?.value;
      item.base_trpl = document.getElementById('item-base-trpl')?.value;
      item.base_chd = document.getElementById('item-base-chd')?.value;
      item.upgrades = document.getElementById('item-upgrades')?.value;
      item.politicas_pacote = document.getElementById('item-politicas-pacote')?.value;
      break;
      
    case 'ingresso':
      item.local_experiencia = document.getElementById('item-local-experiencia')?.value;
      item.categoria_ingresso = document.getElementById('item-categoria-ingresso')?.value;
      item.tipo_ticket = document.getElementById('item-tipo-ticket')?.value;
      item.data_ingresso = document.getElementById('item-data-ingresso')?.value;
      item.horario_ingresso = document.getElementById('item-horario-ingresso')?.value;
      item.duracao_ingresso = document.getElementById('item-duracao-ingresso')?.value;
      item.idade_minima = document.getElementById('item-idade-minima')?.value;
      item.docs_exigidos = document.getElementById('item-docs-exigidos')?.value;
      item.politica_ingresso = document.getElementById('item-politica-ingresso')?.value;
      item.voucher_ingresso = document.getElementById('item-voucher-ingresso')?.value;
      item.local_retirada_ingresso = document.getElementById('item-local-retirada-ingresso')?.value;
      item.obs_passageiro = document.getElementById('item-obs-passageiro-ingresso')?.value;
      break;
      
    case 'seguro':
      item.seguradora = document.getElementById('item-seguradora')?.value;
      item.plano_seguro = document.getElementById('item-plano-seguro')?.value;
      item.apolice = document.getElementById('item-apolice')?.value;
      item.area_cobertura = document.getElementById('item-area-cobertura')?.value;
      item.vigencia_inicio = document.getElementById('item-vigencia-inicio')?.value;
      item.vigencia_fim = document.getElementById('item-vigencia-fim')?.value;
      item.dias_cobertos = document.getElementById('item-dias-cobertos')?.value;
      item.cobertura_medica = document.getElementById('item-cobertura-medica')?.value;
      item.cobertura_bagagem = document.getElementById('item-cobertura-bagagem')?.value;
      item.cobertura_odonto = document.getElementById('item-cobertura-odonto')?.value;
      item.coberturas_outras = document.getElementById('item-coberturas-outras')?.value;
      item.franquias = document.getElementById('item-franquias')?.value;
      item.elegibilidade = document.getElementById('item-elegibilidade')?.value;
      item.telefones_24h = document.getElementById('item-telefones-24h')?.value;
      item.app_whatsapp = document.getElementById('item-app-whatsapp')?.value;
      item.obs_passageiro = document.getElementById('item-obs-passageiro-seguro')?.value;
      break;
      
    case 'aluguel-carro':
      item.localizador_carro = document.getElementById('item-localizador-carro')?.value;
      item.locadora = document.getElementById('item-locadora')?.value;
      item.categoria_veiculo = document.getElementById('item-categoria-veiculo')?.value;
      item.modelo_veiculo = document.getElementById('item-modelo-veiculo')?.value;
      item.local_retirada = document.getElementById('item-local-retirada')?.value;
      item.data_retirada = document.getElementById('item-data-retirada')?.value;
      item.local_devolucao = document.getElementById('item-local-devolucao')?.value;
      item.data_devolucao = document.getElementById('item-data-devolucao')?.value;
      item.diarias_carro = document.getElementById('item-diarias-carro')?.value;
      item.protecao_carro = document.getElementById('item-protecao-carro')?.value;
      item.adicionais_carro = document.getElementById('item-adicionais-carro')?.value;
      item.politica_combustivel = document.getElementById('item-politica-combustivel')?.value;
      item.km_carro = document.getElementById('item-km-carro')?.value;
      item.obs_carro = document.getElementById('item-obs-carro')?.value;
      break;

    case 'taxa':
      item.tipo_taxa = document.getElementById('item-tipo-taxa')?.value;
      item.base_calculo = document.getElementById('item-base-calculo')?.value;
      item.qtd_base_taxa = document.getElementById('item-qtd-base-taxa')?.value;
      item.vinculo_taxa = document.getElementById('item-vinculo-taxa')?.value;
      item.comissionavel = document.getElementById('item-comissionavel')?.value;
      item.exibicao_taxa = document.getElementById('item-exibicao-taxa')?.value;
      break;
  }

  if (itemEditandoId) {
    salvarItemEditado(itemEditandoId, item);
    return;
  }

  if (itemAdicionandoAVenda) {
    salvarNovoItemVenda(item);
    return;
  }

  if (itemEditandoIndex !== null) {
    itensVenda[itemEditandoIndex] = item;
    itemEditandoIndex = null;
  } else {
    itensVenda.push(item);
  }

  renderizarItensResumo();
  fecharModalItem();
};

async function salvarItemEditado(itemId, item) {
  try {
    const response = await fetch(`${API_URL}/vendas/itens/${itemId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item)
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao atualizar item');
    }
    
    mostrarAlerta('Item atualizado com sucesso!', 'success');
    itemEditandoId = null;
    fecharModalItem();
    
    await verDetalhes(vendaAtualId);
    trocarAba('itens');
    
  } catch (error) {
    mostrarAlerta('Erro ao atualizar item: ' + error.message, 'error');
  }
}

async function salvarNovoItemVenda(item) {
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/itens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item)
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao adicionar item');
    }
    
    mostrarAlerta('Serviço adicionado com sucesso!', 'success');
    itemAdicionandoAVenda = false;
    fecharModalItem();
    
    await verDetalhes(vendaAtualId);
    trocarAba('itens');
    
  } catch (error) {
    mostrarAlerta('Erro ao adicionar serviço: ' + error.message, 'error');
  }
}

function renderizarItensResumo() {
  const container = document.getElementById('itens-resumo-container');
  
  if (itensVenda.length === 0) {
    container.innerHTML = '<p style="color: #a0aec0; font-size: 14px;">Nenhum item adicionado ainda.</p>';
    return;
  }

  const icones = {
    aereo: '✈️',
    hotel: '🏨',
    transfer: '🚐',
    pacote: '📦',
    ingresso: '🎫',
    seguro: '🛡️',
    taxa: '💰'
  };

  container.innerHTML = itensVenda.map((item, index) => {
    const totalCusto = item.custo_unitario * item.quantidade;
    const totalVenda = item.preco_venda_unitario * item.quantidade;
    const totalComissao = item.comissao * item.quantidade;
    const lucro = totalVenda - totalCusto - totalComissao;
    const margemNegativa = item.preco_venda_unitario < item.custo_unitario;

    return `
      <div class="item-card">
        <div class="item-card-header">
          <span class="item-tipo-badge">${icones[item.tipo_servico]} ${item.tipo_servico.toUpperCase()}</span>
          <div class="item-actions">
            <button class="btn btn-secondary btn-sm" onclick="editarItem(${index})">✏️ Editar</button>
            <button class="btn btn-secondary btn-sm" onclick="duplicarItem(${index})">📋 Duplicar</button>
            <button class="btn btn-secondary btn-sm" onclick="removerItem(${index})" style="background: #fed7d7; color: #742a2a;">🗑️ Remover</button>
          </div>
        </div>
        
        <div class="item-info">
          <div class="item-info-item">
            <div class="item-info-label">Descrição</div>
            <div class="item-info-value">${item.descricao}</div>
          </div>
          <div class="item-info-item">
            <div class="item-info-label">Fornecedor</div>
            <div class="item-info-value">${item.fornecedor_nome}</div>
          </div>
          <div class="item-info-item">
            <div class="item-info-label">Quantidade</div>
            <div class="item-info-value">${item.quantidade}</div>
          </div>
        </div>

        <div class="item-totais">
          <div>
            <span style="color: #a0aec0;">Custo Total:</span> 
            <strong>R$ ${totalCusto.toFixed(2)}</strong>
          </div>
          <div>
            <span style="color: #a0aec0;">Venda Total:</span> 
            <strong style="color: #4fd1c5;">R$ ${totalVenda.toFixed(2)}</strong>
          </div>
          <div>
            <span style="color: #a0aec0;">Lucro:</span> 
            <strong style="color: ${lucro < 0 ? '#f56565' : '#48bb78'};">R$ ${lucro.toFixed(2)}</strong>
          </div>
        </div>

        ${margemNegativa ? '<div class="alerta-margem" style="margin-top: 12px;">⚠️ Margem negativa neste item!</div>' : ''}
      </div>
    `;
  }).join('');
}

window.editarItem = function(index) {
  const item = itensVenda[index];
  itemEditandoIndex = index;
  abrirModalItem(item.tipo_servico);
  
  setTimeout(() => {
    document.getElementById('item-fornecedor').value = item.fornecedor_id;
    document.getElementById('item-descricao').value = item.descricao;
    document.getElementById('item-moeda').value = item.moeda_id;
    document.getElementById('item-custo').value = item.custo_unitario;
    document.getElementById('item-preco').value = item.preco_venda_unitario;
    document.getElementById('item-observacoes').value = item.observacoes || '';
    
    const passageirosSelect = document.getElementById('item-passageiros');
    Array.from(passageirosSelect.options).forEach(opt => {
      opt.selected = item.passageiros.includes(parseInt(opt.value));
    });

    calcularLucroModal();
  }, 100);
};

window.duplicarItem = function(index) {
  const item = {...itensVenda[index]};
  itensVenda.push(item);
  renderizarItensResumo();
};

window.removerItem = function(index) {
  if (confirm('Deseja realmente remover este item?')) {
    itensVenda.splice(index, 1);
    renderizarItensResumo();
  }
};

document.getElementById('venda-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  if (itensVenda.length === 0) {
    alert('Adicione pelo menos um item à venda!');
    return;
  }

  const vendedorId = document.getElementById('vendedor-select').value;
  const canalId = document.getElementById('canal-select').value;
  const moedaId = document.getElementById('moeda-select').value;
  const validadeProposta = document.getElementById('validade-proposta').value;
  
  const parseData = (str) => {
    const [dia, mes, ano] = str.trim().split('/');
    return `${ano}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
  };
  
  const dataVendaStr = document.getElementById('data-venda').value;
  let dataVenda = null;
  if (dataVendaStr) {
    dataVenda = parseData(dataVendaStr);
  }
  
  const periodoViagem = document.getElementById('periodo-viagem').value;
  let dataInicioViagem = null;
  let dataFimViagem = null;
  
  if (periodoViagem && periodoViagem.includes(' até ')) {
    const [inicio, fim] = periodoViagem.split(' até ');
    if (inicio && fim) {
      dataInicioViagem = parseData(inicio);
      dataFimViagem = parseData(fim);
    }
  }

  const passageirosUnicos = new Set();
  itensVenda.forEach(item => {
    if (item.passageiros && Array.isArray(item.passageiros)) {
      item.passageiros.forEach(p => {
        const id = typeof p === 'object' ? p.id : p;
        if (id && !isNaN(parseInt(id))) {
          passageirosUnicos.add(parseInt(id));
        }
      });
    }
  });
  
  // Obter cliente selecionado do autocomplete
  const clienteSelecionado = autocompleteCliente?.getClienteSelecionado();
  if (!clienteSelecionado || !clienteSelecionado.id) {
    mostrarAlerta('Por favor, selecione um cliente válido', 'warning');
    return;
  }

  const vendaData = {
    pagante_id: parseInt(clienteSelecionado.id),
    vendedor_id: vendedorId ? parseInt(vendedorId) : null,
    canal_venda_id: canalId ? parseInt(canalId) : null,
    moeda_base_id: moedaId ? parseInt(moedaId) : null,
    tipo: document.getElementById('tipo-viagem').value,
    data_venda: dataVenda,
    data_inicio_viagem: dataInicioViagem,
    data_fim_viagem: dataFimViagem,
    validade_proposta: validadeProposta || null,
    tarifa_reembolsavel: document.getElementById('tarifa-reembolsavel').value,
    itens: itensVenda,
    passageiros: Array.from(passageirosUnicos).map(id => ({ pessoa_id: id })),
    observacoes: document.getElementById('observacoes').value
  };

  try {
    const response = await fetch(`${API_URL}/vendas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(vendaData)
    });

    if (response.ok) {
      mostrarAlerta('Venda criada com sucesso!', 'success');
      resetarFormularioSeguro('venda-form');
      itensVenda = [];
      renderizarItensResumo();
      setTimeout(() => showPage('vendas'), 2000);
    } else {
      const errorData = await response.json().catch(() => ({}));
      const errorMsg = errorData.error || errorData.message || 'Erro desconhecido ao criar venda';
      console.error('Erro do servidor:', errorData);
      mostrarAlerta('Erro ao criar venda: ' + errorMsg, 'error');
    }
  } catch (error) {
    console.error('Erro ao criar venda:', error);
    mostrarAlerta('Erro ao criar venda: ' + error.message, 'error');
  }
});

function extrairNumeroReserva(numeroCompleto) {
  if (!numeroCompleto) return '';
  const match = numeroCompleto.match(/\d+/);
  return match ? `#${match[0]}` : numeroCompleto;
}

async function carregarVendas(filtros = {}) {
  try {
    console.log('🔍 [DEBUG] Filtros recebidos:', filtros);
    const params = new URLSearchParams();
    
    if (filtros.numero) params.append('numero', filtros.numero);
    if (filtros.cliente) params.append('cliente', filtros.cliente);
    if (filtros.vendedor_id) params.append('vendedor_id', filtros.vendedor_id);
    if (filtros.data_embarque) params.append('data_embarque', filtros.data_embarque);
    if (filtros.data_retorno) params.append('data_retorno', filtros.data_retorno);
    if (filtros.fornecedor_id) params.append('fornecedor_id', filtros.fornecedor_id);
    if (filtros.data_venda_inicio) params.append('data_venda_inicio', filtros.data_venda_inicio);
    if (filtros.data_venda_fim) params.append('data_venda_fim', filtros.data_venda_fim);
    if (filtros.auditada) params.append('auditada', filtros.auditada);
    
    const url = `${API_URL}/vendas${params.toString() ? '?' + params.toString() : ''}`;
    console.log('📡 [DEBUG] URL da requisição:', url);
    const response = await fetch(url);
    const vendas = await response.json();
    
    renderizarListaVendas(vendas);
  } catch (error) {
    console.error('Erro ao carregar vendas:', error);
  }
}

function renderizarListaVendas(vendas) {
  const container = document.getElementById('vendas-list');
  
  if (vendas.length === 0) {
    container.innerHTML = '<p style="color: #a0aec0;">Nenhuma venda encontrada.</p>';
    return;
  }

  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Número</th>
          <th>Cliente</th>
          <th>Vendedor</th>
          <th>Canal</th>
          <th>Tipo</th>
          <th>Data</th>
          <th>Valor Total</th>
          <th>Status</th>
          <th title="Venda auditada">Auditada</th>
          <th>Cadastrada Em</th>
          <th>Ações</th>
        </tr>
      </thead>
      <tbody>
        ${vendas.map(v => `
          <tr>
            <td style="font-weight: 500;">${extrairNumeroReserva(v.numero_venda)}</td>
            <td>${v.cliente_nome || 'N/A'}</td>
            <td>${v.vendedor_nome || '-'}</td>
            <td>${v.canal_nome || '-'}</td>
            <td style="text-transform: capitalize;">${v.tipo}</td>
            <td>${formatarPeriodoViagem(v)}</td>
            <td style="font-weight: 600; color: #4fd1c5;">R$ ${parseFloat(v.total_venda || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
            <td><span class="status-badge status-${v.status}">${v.status}</span></td>
            <td style="text-align: center; font-size: 1.3em;" title="${v.auditada ? 'Venda auditada - somente leitura' : 'Venda não auditada - editável'}">
              ${v.auditada ? '<span style="color: #10b981;">✅</span>' : '<span style="color: #f59e0b;">⚠️</span>'}
            </td>
            <td style="font-size: 0.9em; color: #a0aec0;">
              ${v.created_at ? new Date(v.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'N/A'}
            </td>
            <td>
              <button class="btn btn-primary btn-sm" onclick="verDetalhes(${v.id})">Ver Detalhes</button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function aplicarFiltrosVendas() {
  const filtros = {};
  
  const numero = document.getElementById('filtro-numero').value.trim().replace(/[#\s]/g, '');
  const cliente = document.getElementById('filtro-cliente').value.trim();
  const vendedorId = document.getElementById('filtro-vendedor').value;
  const dataEmbarque = document.getElementById('filtro-data-embarque').value;
  const dataRetorno = document.getElementById('filtro-data-retorno').value;
  const fornecedorId = document.getElementById('filtro-fornecedor').value;
  const dataVendaInicio = document.getElementById('filtro-data-venda-inicio').value;
  const dataVendaFim = document.getElementById('filtro-data-venda-fim').value;
  const auditada = document.getElementById('filtro-auditada').value;
  
  if (numero) filtros.numero = numero;
  if (cliente) filtros.cliente = cliente;
  if (vendedorId) filtros.vendedor_id = vendedorId;
  if (dataEmbarque) filtros.data_embarque = dataEmbarque;
  if (dataRetorno) filtros.data_retorno = dataRetorno;
  if (fornecedorId) filtros.fornecedor_id = fornecedorId;
  if (dataVendaInicio) filtros.data_venda_inicio = dataVendaInicio;
  if (dataVendaFim) filtros.data_venda_fim = dataVendaFim;
  if (auditada) filtros.auditada = auditada;
  
  carregarVendas(filtros);
}

function limparFiltrosVendas() {
  document.getElementById('filtro-numero').value = '';
  document.getElementById('filtro-cliente').value = '';
  document.getElementById('filtro-vendedor').value = '';
  document.getElementById('filtro-data-embarque').value = '';
  document.getElementById('filtro-data-retorno').value = '';
  document.getElementById('filtro-fornecedor').value = '';
  document.getElementById('filtro-data-venda-inicio').value = '';
  document.getElementById('filtro-data-venda-fim').value = '';
  document.getElementById('filtro-auditada').value = '';
  
  carregarVendas();
}

async function carregarFiltrosVendas() {
  try {
    const [vendedoresRes, fornecedoresRes] = await Promise.all([
      fetch(`${API_URL}/usuarios`),
      fetch(`${API_URL}/fornecedores`)
    ]);
    
    const vendedores = await vendedoresRes.json();
    const fornecedores = await fornecedoresRes.json();
    
    const filtroVendedor = document.getElementById('filtro-vendedor');
    const filtroFornecedor = document.getElementById('filtro-fornecedor');
    
    if (filtroVendedor) {
      filtroVendedor.innerHTML = '<option value="">Todos os vendedores</option>' +
        vendedores.map(v => `<option value="${v.id}">${v.nome}</option>`).join('');
    }
    
    if (filtroFornecedor) {
      filtroFornecedor.innerHTML = '<option value="">Todos os fornecedores</option>' +
        fornecedores.map(f => `<option value="${f.id}">${f.nome}</option>`).join('');
    }
  } catch (error) {
    console.error('Erro ao carregar filtros:', error);
  }
}

async function carregarPessoas(filtros = {}) {
  console.log('🔍 [DEBUG] carregarPessoas() chamada com filtros:', filtros);
  
  try {
    const params = new URLSearchParams();
    
    if (filtros.nome) params.append('nome', filtros.nome);
    if (filtros.cpf) params.append('cpf', filtros.cpf);
    if (filtros.telefone) params.append('telefone', filtros.telefone);
    
    const url = `${API_URL}/pessoas${params.toString() ? '?' + params.toString() : ''}`;
    console.log('📡 [DEBUG] Fazendo requisição para:', url);
    
    const response = await fetch(url, {
      credentials: 'include'
    });
    
    console.log('📊 [DEBUG] Resposta status:', response.status);
    
    if (!response.ok) {
      throw new Error(`Erro ao carregar pessoas: ${response.status}`);
    }
    
    console.log('🔄 [DEBUG] Processando JSON...');
    const pessoas = await response.json();
    console.log('📋 [DEBUG] Pessoas recebidas:', pessoas);
    console.log('📊 [DEBUG] Total de pessoas:', pessoas.length);
    
    const container = document.getElementById('pessoas-list');
    console.log('📦 [DEBUG] Container encontrado:', !!container);
    
    if (pessoas.length === 0) {
      container.innerHTML = '<p style="color: #a0aec0;">Nenhuma pessoa encontrada.</p>';
      return;
    }
    
    console.log('🎨 [DEBUG] Renderizando tabela...');

    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Email</th>
            <th>Telefone</th>
            <th>CPF/CNPJ</th>
            <th>Responsável</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${pessoas.map(c => `
            <tr>
              <td style="font-weight: 500;">${c.nome}</td>
              <td>${c.email || '-'}</td>
              <td>${c.telefone || '-'}</td>
              <td>${c.cpf_cnpj || '-'}</td>
              <td>${c.usuario_responsavel_nome || '<span style="color: #a0aec0;">Não atribuído</span>'}</td>
              <td>
                <button class="btn btn-primary btn-sm" onclick="verPerfilPessoa(${c.id})" style="margin-right: 6px;">👤 Ver Perfil</button>
                <button class="btn btn-secondary btn-sm" onclick="editarPessoa(${c.id})" style="margin-right: 6px;">Editar</button>
                ${usuarioLogado && (usuarioLogado.cargo === 'Diretor' || usuarioLogado.cargo === 'Supervisor') ? `
                  <button class="btn btn-warning btn-sm" onclick="abrirTransferirCliente(${c.id}, '${c.nome.replace(/'/g, "\\'")}')">🔄 Transferir</button>
                ` : ''}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    console.error('Erro ao carregar clientes:', error);
  }
}

function aplicarFiltrosPessoas() {
  const filtros = {};
  
  const nome = document.getElementById('filtro-pessoa-nome').value.trim();
  const cpf = document.getElementById('filtro-pessoa-cpf').value.trim().replace(/[.\-/]/g, '');
  const telefone = document.getElementById('filtro-pessoa-telefone').value.trim().replace(/[\s()\-]/g, '');
  
  if (nome) filtros.nome = nome;
  if (cpf) filtros.cpf = cpf;
  if (telefone) filtros.telefone = telefone;
  
  carregarPessoas(filtros);
}

function limparFiltrosPessoas() {
  document.getElementById('filtro-pessoa-nome').value = '';
  document.getElementById('filtro-pessoa-cpf').value = '';
  document.getElementById('filtro-pessoa-telefone').value = '';
  carregarPessoas();
}

async function abrirTransferirCliente(pessoaId, pessoaNome) {
  try {
    const response = await fetch(`${API_URL}/usuarios`, {
      credentials: 'include'
    });
    const usuarios = await response.json();

    const dialogHtml = `
      <div id="transferir-dialog" style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 9999;">
        <div style="background: white; border-radius: 8px; padding: 24px; max-width: 500px; width: 90%; box-shadow: 0 10px 40px rgba(0,0,0,0.2);">
          <h3 style="margin: 0 0 16px 0; color: #2d3748;">Transferir Cliente</h3>
          <p style="margin: 0 0 20px 0; color: #718096;">Cliente: <strong>${pessoaNome}</strong></p>
          
          <label style="display: block; margin-bottom: 8px; color: #4a5568; font-weight: 500;">Transferir para:</label>
          <select id="usuario-destino-select" style="width: 100%; padding: 10px; border: 1px solid #e2e8f0; border-radius: 6px; margin-bottom: 20px; font-size: 14px;">
            <option value="">Selecione um usuário...</option>
            ${usuarios.filter(u => u.id !== pessoaId).map(u => `
              <option value="${u.id}">${u.nome} - ${u.cargo}</option>
            `).join('')}
          </select>

          <div style="display: flex; gap: 10px; justify-content: flex-end;">
            <button onclick="fecharTransferirDialog()" class="btn btn-secondary">Cancelar</button>
            <button onclick="confirmarTransferencia(${pessoaId})" class="btn btn-primary">Confirmar</button>
          </div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', dialogHtml);
  } catch (error) {
    console.error('Erro ao abrir diálogo de transferência:', error);
    alert('Erro ao carregar lista de usuários');
  }
}

function fecharTransferirDialog() {
  const dialog = document.getElementById('transferir-dialog');
  if (dialog) {
    dialog.remove();
  }
}

async function confirmarTransferencia(pessoaId) {
  try {
    const usuarioDestinoId = document.getElementById('usuario-destino-select').value;
    
    if (!usuarioDestinoId) {
      alert('Selecione um usuário para transferir');
      return;
    }

    const response = await fetch(`${API_URL}/pessoas/${pessoaId}/transferir`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({
        usuario_destino_id: parseInt(usuarioDestinoId)
      })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao transferir cliente');
    }

    alert('Cliente transferido com sucesso!');
    fecharTransferirDialog();
    carregarPessoas();
  } catch (error) {
    console.error('Erro ao transferir cliente:', error);
    alert(error.message || 'Erro ao transferir cliente');
  }
}

async function carregarFornecedores() {
  try {
    const response = await fetch(`${API_URL}/fornecedores`);
    const fornecedores = await response.json();
    
    const container = document.getElementById('fornecedores-list');
    
    if (fornecedores.length === 0) {
      container.innerHTML = '<p style="color: #a0aec0;">Nenhum fornecedor cadastrado ainda.</p>';
      return;
    }

    const icones = {
      'Aéreo': '✈️',
      'Hotel': '🏨',
      'Transfer': '🚐',
      'Aluguel de Carro': '🚗',
      'Carro': '🚙',
      'Pacote': '📦',
      'Ingresso': '🎫',
      'Seguro Viagem': '🛡️',
      'Taxa': '💰'
    };

    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Tipos de Serviço</th>
            <th>Contato</th>
            <th>Comissão Padrão</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${fornecedores.map(f => `
            <tr>
              <td style="font-weight: 500;">${f.nome}</td>
              <td>
                <div style="display: flex; flex-wrap: wrap; gap: 4px;">
                  ${f.servicos && f.servicos.length > 0 
                    ? f.servicos.map(s => {
                        const comissaoInfo = s.comissao_especifica 
                          ? ` (${s.comissao_especifica}%)` 
                          : '';
                        return `<span style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 3px 8px; border-radius: 12px; font-size: 11px; white-space: nowrap;">${icones[s.tipo_servico] || ''} ${s.tipo_servico}${comissaoInfo}</span>`;
                      }).join('')
                    : '<span style="color: #a0aec0; font-size: 12px;">-</span>'
                  }
                </div>
              </td>
              <td>${f.contato || '-'}</td>
              <td>${f.comissao_padrao || 0}%</td>
              <td>
                <button class="btn btn-secondary btn-sm" onclick="editarFornecedor(${f.id})">Editar</button>
                <button class="btn btn-danger btn-sm" onclick="excluirFornecedor(${f.id})">Excluir</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    console.error('Erro ao carregar fornecedores:', error);
  }
}

let fornecedorEditandoId = null;

window.editarFornecedor = async function(fornecedorId) {
  try {
    const response = await fetch(`${API_URL}/fornecedores/${fornecedorId}`);
    if (!response.ok) throw new Error('Erro ao carregar fornecedor');
    
    const fornecedor = await response.json();
    fornecedorEditandoId = fornecedorId;
    
    document.getElementById('modal-fornecedor').style.display = 'flex';
    
    document.getElementById('fornecedor-nome').value = fornecedor.nome || '';
    document.getElementById('fornecedor-contato').value = fornecedor.contato || '';
    document.getElementById('fornecedor-comissao').value = fornecedor.comissao_padrao || 0;
    document.getElementById('fornecedor-exige-contrato').checked = fornecedor.exige_contrato !== false;
    
    const tiposServico = fornecedor.servicos?.map(s => s.tipo_servico) || [];
    document.querySelectorAll('.servico-checkbox').forEach(checkbox => {
      checkbox.checked = tiposServico.includes(checkbox.value);
    });
    
    const comissoesEspecificas = {};
    fornecedor.servicos?.forEach(s => {
      if (s.comissao_especifica) {
        comissoesEspecificas[s.tipo_servico] = s.comissao_especifica;
      }
    });
    
    window.comissoesEspecificas = comissoesEspecificas;
    atualizarComissoesEspecificas();
    
    document.querySelector('#modal-fornecedor h2').textContent = 'Editar Fornecedor';
  } catch (error) {
    alert('Erro ao carregar fornecedor: ' + error.message);
  }
};

window.excluirFornecedor = async function(fornecedorId) {
  if (!confirm('Deseja realmente excluir este fornecedor? Esta ação não pode ser desfeita.')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/fornecedores/${fornecedorId}`, {
      method: 'DELETE'
    });
    
    if (response.ok) {
      alert('Fornecedor excluído com sucesso!');
      carregarFornecedores();
      carregarDadosFormulario();
    } else {
      let errorMessage = 'Erro ao excluir fornecedor';
      try {
        const error = await response.json();
        errorMessage = error.error || errorMessage;
      } catch (e) {
        console.error('Erro ao fazer parse da resposta:', e);
        errorMessage = `Erro ${response.status}: ${response.statusText}`;
      }
      alert(errorMessage);
    }
  } catch (error) {
    alert('Erro ao excluir fornecedor: ' + error.message);
  }
};

async function carregarPassageiros() {
  try {
    const response = await fetch(`${API_URL}/passageiros`);
    const passageiros = await response.json();
    
    const container = document.getElementById('passageiros-list');
    
    if (passageiros.length === 0) {
      container.innerHTML = '<p style="color: #a0aec0;">Nenhum passageiro cadastrado ainda.</p>';
      return;
    }

    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>CPF</th>
            <th>RG</th>
            <th>Passaporte</th>
            <th>Data Nascimento</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${passageiros.map(p => `
            <tr>
              <td style="font-weight: 500;">${p.nome}</td>
              <td>${p.cpf || '-'}</td>
              <td>${p.rg || '-'}</td>
              <td>${p.passaporte || '-'}</td>
              <td>${p.data_nascimento ? new Date(p.data_nascimento).toLocaleDateString('pt-BR') : '-'}</td>
              <td>
                <button class="btn btn-secondary btn-sm">Editar</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    console.error('Erro ao carregar passageiros:', error);
  }
}

window.mostrarFormCliente = function() {
  document.getElementById('modal-cliente').style.display = 'flex';
}

window.mostrarFormFornecedor = function() {
  fornecedorEditandoId = null;
  resetarFormularioSeguro('fornecedor-form');
  const title = document.querySelector('#modal-fornecedor h2');
  if (title) title.textContent = 'Novo Fornecedor';
  const modal = document.getElementById('modal-fornecedor');
  if (modal) modal.style.display = 'flex';
  
  window.comissoesEspecificas = {};
  
  const checkboxes = document.querySelectorAll('.servico-checkbox');
  checkboxes.forEach(checkbox => {
    checkbox.checked = false;
    checkbox.addEventListener('change', atualizarComissoesEspecificas);
  });
  
  atualizarComissoesEspecificas();
}

function atualizarComissoesEspecificas() {
  const checkboxes = document.querySelectorAll('.servico-checkbox:checked');
  const servicosSelecionados = Array.from(checkboxes).map(cb => cb.value);
  
  const comissoesSection = document.getElementById('comissoes-especificas');
  const comissoesGrid = document.getElementById('comissoes-grid');
  
  if (servicosSelecionados.length === 0) {
    comissoesSection.style.display = 'none';
    comissoesGrid.innerHTML = '';
    return;
  }
  
  comissoesSection.style.display = 'block';
  
  const icones = {
    'Aéreo': '✈️',
    'Hotel': '🏨',
    'Transfer': '🚐',
    'Aluguel de Carro': '🚗',
    'Carro': '🚙',
    'Pacote': '📦',
    'Ingresso': '🎫',
    'Seguro Viagem': '🛡️',
    'Taxa': '💰'
  };
  
  comissoesGrid.innerHTML = servicosSelecionados.map(servico => `
    <div style="display: flex; flex-direction: column; gap: 4px;">
      <label style="font-size: 13px; font-weight: 500; color: #4A5568;">
        ${icones[servico]} ${servico}
      </label>
      <input 
        type="number" 
        class="comissao-especifica" 
        data-servico="${servico}"
        step="0.01" 
        min="0" 
        max="100" 
        placeholder="Ex: 5.00"
        style="padding: 8px; border: 1px solid #E2E8F0; border-radius: 4px; font-size: 14px;"
      >
    </div>
  `).join('');
}

window.mostrarFormPassageiro = function() {
  document.getElementById('modal-passageiro').style.display = 'flex';
}

window.mostrarFormPessoa = function() {
  document.getElementById('modal-cliente').style.display = 'flex';
};

let passageirosSelecionados = [];

window.buscarPassageiros = function() {
  const searchInput = document.getElementById('search-passageiros');
  const resultadosDiv = document.getElementById('passageiros-resultados');
  
  if (!searchInput || !resultadosDiv) return;
  
  const searchTerm = searchInput.value.toLowerCase().trim();
  
  if (searchTerm.length < 2) {
    resultadosDiv.style.display = 'none';
    return;
  }
  
  const pessoasFiltradas = pessoas.filter(p => 
    p.nome.toLowerCase().includes(searchTerm) && 
    !passageirosSelecionados.some(ps => ps.id === p.id)
  );
  
  if (pessoasFiltradas.length === 0) {
    resultadosDiv.innerHTML = '<div class="passageiro-resultado-item" style="color: #a0aec0; cursor: default;">Nenhum resultado encontrado</div>';
    resultadosDiv.style.display = 'block';
    return;
  }
  
  resultadosDiv.innerHTML = pessoasFiltradas.map(p => `
    <div class="passageiro-resultado-item" onclick="adicionarPassageiro(${p.id}, '${p.nome.replace(/'/g, "\\'")}')">
      <span>👤 ${p.nome}</span>
    </div>
  `).join('');
  
  resultadosDiv.style.display = 'block';
};

async function carregarPassageirosExistentes() {
  if (!vendaAtual || !vendaAtual.id) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtual.id}/passageiros`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      console.error('Erro ao carregar passageiros existentes');
      return;
    }
    
    const passageiros = await response.json();
    
    if (passageiros.length === 0) {
      return;
    }
    
    const container = document.getElementById('passageiros-existentes-container');
    const lista = document.getElementById('passageiros-existentes-lista');
    
    if (!container || !lista) return;
    
    lista.innerHTML = passageiros.map(p => {
      const idade = p.idade ? ` <span style="color: #718096; font-size: 12px;">(${p.idade} anos)</span>` : '';
      const estaSelecionado = passageirosSelecionados.some(ps => ps.id === p.id);
      
      return `
        <label style="display: flex; align-items: center; gap: 10px; padding: 8px 12px; background: white; border-radius: 6px; border: 2px solid ${estaSelecionado ? '#48bb78' : '#e2e8f0'}; cursor: pointer; transition: all 0.2s;">
          <input 
            type="checkbox" 
            ${estaSelecionado ? 'checked' : ''}
            onchange="togglePassageiroExistente(${p.id}, '${p.nome.replace(/'/g, "\\'")}')"
            style="width: 18px; height: 18px; cursor: pointer;"
          >
          <span style="flex: 1; font-weight: 500; color: #2d3748;">👤 ${p.nome}${idade}</span>
        </label>
      `;
    }).join('');
    
    container.style.display = 'block';
  } catch (error) {
    console.error('Erro ao carregar passageiros existentes:', error);
  }
}

window.togglePassageiroExistente = function(id, nome) {
  const jaSelecionado = passageirosSelecionados.some(p => p.id === id);
  
  if (jaSelecionado) {
    passageirosSelecionados = passageirosSelecionados.filter(p => p.id !== id);
  } else {
    passageirosSelecionados.push({ id, nome });
  }
  
  atualizarListaPassageirosSelecionados();
  carregarPassageirosExistentes();
  calcularLucroModal();
};

window.adicionarPassageiro = function(id, nome) {
  if (passageirosSelecionados.some(p => p.id === id)) return;
  
  passageirosSelecionados.push({ id, nome });
  atualizarListaPassageirosSelecionados();
  carregarPassageirosExistentes();
  
  document.getElementById('search-passageiros').value = '';
  document.getElementById('passageiros-resultados').style.display = 'none';
  
  calcularLucroModal();
};

window.removerPassageiro = function(id) {
  passageirosSelecionados = passageirosSelecionados.filter(p => p.id !== id);
  atualizarListaPassageirosSelecionados();
  carregarPassageirosExistentes();
  calcularLucroModal();
};

function atualizarListaPassageirosSelecionados() {
  const listaDiv = document.getElementById('passageiros-selecionados-lista');
  const hiddenInput = document.getElementById('item-passageiros');
  
  if (passageirosSelecionados.length === 0) {
    listaDiv.innerHTML = `
      <div style="color: #a0aec0; text-align: center; padding: 20px; font-size: 13px;">
        Nenhum passageiro selecionado
      </div>
    `;
    hiddenInput.value = '';
    return;
  }
  
  listaDiv.innerHTML = passageirosSelecionados.map(p => `
    <div class="passageiro-selecionado-item">
      <span>👤 ${p.nome}</span>
      <button type="button" class="btn-remover-passageiro" onclick="removerPassageiro(${p.id})" title="Remover">
        ✕
      </button>
    </div>
  `).join('');
  
  hiddenInput.value = passageirosSelecionados.map(p => p.id).join(',');
}

document.addEventListener('click', function(e) {
  const resultadosDiv = document.getElementById('passageiros-resultados');
  const searchInput = document.getElementById('search-passageiros');
  
  if (resultadosDiv && searchInput && !e.target.closest('.search-box')) {
    resultadosDiv.style.display = 'none';
  }
});

function abrirModal(modalId) {
  document.getElementById(modalId).style.display = 'flex';
}

function fecharModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  
  const modaisEstaticos = [
    'modal-cliente', 
    'modal-fornecedor', 
    'modal-usuario',
    'modal-categoria',
    'modal-conta-bancaria',
    'modal-passageiro',
    'modal-clausula'
  ];
  
  if (modaisEstaticos.includes(modalId)) {
    modal.style.display = 'none';
  } else {
    modal.remove();
  }
  
  if (modalId === 'modal-cliente') {
    pessoaEditandoId = null;
  }
  
  if (modalId === 'modal-categoria') {
    window.todasCategorias = null;
  }
  
  if (modalId === 'modal-fornecedor') {
    fornecedorEditandoId = null;
  }
}

window.editarPessoa = async function(pessoaId) {
  try {
    const response = await fetch(`${API_URL}/pessoas/${pessoaId}`);
    if (!response.ok) throw new Error('Erro ao carregar pessoa');
    
    const pessoa = await response.json();
    
    pessoaEditandoId = pessoaId;
    
    document.getElementById('cliente-nome').value = pessoa.nome || '';
    document.getElementById('cliente-email').value = pessoa.email || '';
    document.getElementById('cliente-telefone').value = pessoa.telefone || '';
    document.getElementById('cliente-cpf').value = pessoa.cpf_cnpj || '';
    document.getElementById('cliente-data-nasc').value = pessoa.data_nascimento ? pessoa.data_nascimento.split('T')[0] : '';
    document.getElementById('cliente-endereco').value = pessoa.endereco || '';
    
    if (pessoa.data_nascimento) {
      calcularIdadeCliente();
    }
    
    document.querySelector('#modal-cliente .modal-title').textContent = 'Editar Cliente';
    document.getElementById('modal-cliente').style.display = 'flex';
  } catch (error) {
    alert('Erro ao carregar pessoa: ' + error.message);
  }
}

window.verPerfilPessoa = async function(pessoaId) {
  try {
    const response = await fetch(`${API_URL}/pessoas/${pessoaId}/perfil`);
    if (!response.ok) throw new Error('Erro ao carregar perfil');
    
    const data = await response.json();
    const pessoa = data.pessoa;
    
    const calcularIdade = (dataNasc) => {
      if (!dataNasc) return null;
      const hoje = new Date();
      const nascimento = new Date(dataNasc);
      let idade = hoje.getFullYear() - nascimento.getFullYear();
      const mes = hoje.getMonth() - nascimento.getMonth();
      if (mes < 0 || (mes === 0 && hoje.getDate() < nascimento.getDate())) {
        idade--;
      }
      return idade;
    };
    
    const getStatusBadge = (status) => {
      const badges = {
        'orcamento': '<span style="background: #edf2f7; color: #4a5568; padding: 2px 8px; border-radius: 12px; font-size: 11px;">Orçamento</span>',
        'proposta_enviada': '<span style="background: #e0e7ff; color: #4338ca; padding: 2px 8px; border-radius: 12px; font-size: 11px;">Proposta Enviada</span>',
        'pedido': '<span style="background: #fef3c7; color: #d97706; padding: 2px 8px; border-radius: 12px; font-size: 11px;">Pedido</span>',
        'confirmada': '<span style="background: #dbeafe; color: #1e40af; padding: 2px 8px; border-radius: 12px; font-size: 11px;">Confirmada</span>',
        'em_viagem': '<span style="background: #d1fae5; color: #065f46; padding: 2px 8px; border-radius: 12px; font-size: 11px;">Em Viagem</span>',
        'concluida': '<span style="background: #d1fae5; color: #065f46; padding: 2px 8px; border-radius: 12px; font-size: 11px;">Concluída</span>',
        'cancelada': '<span style="background: #fee2e2; color: #dc2626; padding: 2px 8px; border-radius: 12px; font-size: 11px;">Cancelada</span>'
      };
      return badges[status] || status;
    };
    
    const idade = calcularIdade(pessoa.data_nascimento);
    const dataCadastro = pessoa.data_cadastro ? new Date(pessoa.data_cadastro).toLocaleDateString('pt-BR') : '-';
    
    document.getElementById('perfil-cliente-titulo').textContent = `👤 ${pessoa.nome}`;
    document.getElementById('perfil-cliente-subtitulo').textContent = `Cliente desde ${dataCadastro}`;
    
    const dadosCadastrais = document.getElementById('perfil-dados-cadastrais');
    dadosCadastrais.innerHTML = `
      <div>
        <div style="font-size: 12px; color: #a0aec0; text-transform: uppercase; margin-bottom: 6px;">Nome</div>
        <div style="font-weight: 600; color: #2d3748; font-size: 16px;">${pessoa.nome}</div>
      </div>
      <div>
        <div style="font-size: 12px; color: #a0aec0; text-transform: uppercase; margin-bottom: 6px;">CPF/CNPJ</div>
        <div style="font-weight: 500; color: #2d3748; font-size: 16px;">${pessoa.cpf_cnpj || '-'}</div>
      </div>
      <div>
        <div style="font-size: 12px; color: #a0aec0; text-transform: uppercase; margin-bottom: 6px;">Email</div>
        <div style="font-weight: 500; color: #2d3748; font-size: 16px;">${pessoa.email || '-'}</div>
      </div>
      <div>
        <div style="font-size: 12px; color: #a0aec0; text-transform: uppercase; margin-bottom: 6px;">Telefone</div>
        <div style="font-weight: 500; color: #2d3748; font-size: 16px;">${pessoa.telefone || '-'}</div>
      </div>
      ${idade ? `
      <div>
        <div style="font-size: 12px; color: #a0aec0; text-transform: uppercase; margin-bottom: 6px;">Idade</div>
        <div style="font-weight: 500; color: #2d3748; font-size: 16px;">${idade} anos</div>
      </div>` : ''}
      <div>
        <div style="font-size: 12px; color: #a0aec0; text-transform: uppercase; margin-bottom: 6px;">Cliente desde</div>
        <div style="font-weight: 500; color: #2d3748; font-size: 16px;">${dataCadastro}</div>
      </div>
      <div>
        <div style="font-size: 12px; color: #a0aec0; text-transform: uppercase; margin-bottom: 6px;">Responsável</div>
        <div style="font-weight: 500; color: #2d3748; font-size: 16px;">
          ${pessoa.usuario_responsavel_nome ? `${pessoa.usuario_responsavel_nome} <span style="color: #805ad5;">(${pessoa.usuario_responsavel_cargo})</span>` : '<span style="color: #a0aec0;">Não atribuído</span>'}
        </div>
      </div>
    `;
    
    document.getElementById('perfil-proximas-count').textContent = data.totalProximasViagens;
    const proximasViagens = document.getElementById('perfil-proximas-viagens');
    proximasViagens.innerHTML = data.proximasViagens.length === 0 ? 
      '<p style="color: #a0aec0; text-align: center; padding: 20px;">Nenhuma viagem futura agendada</p>' :
      data.proximasViagens.map(v => `
        <div style="background: #f7fafc; padding: 16px; margin-bottom: 12px; border-radius: 8px; border: 1px solid #e2e8f0; cursor: pointer;" onclick="verDetalhes(${v.id}); showPage('vendas');">
          <div style="display: flex; justify-content: space-between; align-items: start;">
            <div style="flex: 1;">
              <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                <span style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600;">#${v.numero_venda.replace('VND-', '')}</span>
                ${getStatusBadge(v.status)}
              </div>
              <div style="font-size: 14px; color: #718096;">
                📅 ${new Date(v.data_inicio_viagem).toLocaleDateString('pt-BR')} até ${new Date(v.data_fim_viagem).toLocaleDateString('pt-BR')}
              </div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 18px; font-weight: 600; color: #38a169;">R$ ${parseFloat(v.total_venda).toFixed(2).replace('.', ',')}</div>
            </div>
          </div>
        </div>
      `).join('');
    
    document.getElementById('perfil-historico-count').textContent = data.totalReservas;
    const historicoReservas = document.getElementById('perfil-historico-reservas');
    historicoReservas.innerHTML = data.reservas.length === 0 ? 
      '<p style="color: #a0aec0; text-align: center; padding: 20px;">Nenhuma reserva encontrada</p>' :
      data.reservas.slice(0, 10).map(v => {
        const papeis = v.papeis || [];
        const isPagante = papeis.includes('pagante') || papeis.includes('pagante_passageiro');
        const isPassageiro = papeis.includes('passageiro') || papeis.includes('pagante_passageiro');
        return `
        <div style="background: #f7fafc; padding: 14px; margin-bottom: 10px; border-radius: 8px; border: 1px solid #e2e8f0; cursor: pointer;" onclick="verDetalhes(${v.id}); showPage('vendas');">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div style="flex: 1;">
              <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
                <span style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 600;">#${v.numero_venda.replace('VND-', '')}</span>
                ${getStatusBadge(v.status)}
                ${isPagante ? '<span style="background: #fef3c7; color: #d97706; padding: 2px 8px; border-radius: 12px; font-size: 10px;">PAGANTE</span>' : ''}
                ${isPassageiro ? '<span style="background: #dbeafe; color: #1e40af; padding: 2px 8px; border-radius: 12px; font-size: 10px;">PASSAGEIRO</span>' : ''}
              </div>
              <div style="font-size: 13px; color: #718096;">
                ${v.data_inicio_viagem ? new Date(v.data_inicio_viagem).toLocaleDateString('pt-BR') : '-'}
              </div>
            </div>
            <div style="font-size: 16px; font-weight: 600; color: #4a5568;">R$ ${parseFloat(v.total_venda).toFixed(2).replace('.', ',')}</div>
          </div>
        </div>
      `;}).join('');
    
    const passageirosVinculados = document.getElementById('perfil-passageiros-vinculados');
    passageirosVinculados.innerHTML = data.passageirosVinculados.length === 0 ? 
      '<p style="color: #a0aec0; text-align: center; padding: 20px;">Nenhum passageiro vinculado</p>' :
      `<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px;">
        ${data.passageirosVinculados.map(p => `
          <div style="background: #f7fafc; padding: 16px; border-radius: 8px; border: 1px solid #e2e8f0;">
            <div style="font-weight: 600; color: #2d3748; margin-bottom: 6px; font-size: 15px;">${p.nome}</div>
            <div style="font-size: 13px; color: #718096; margin-bottom: 8px;">${p.cpf_cnpj || 'CPF não informado'}</div>
            <div style="background: #e0e7ff; color: #4338ca; padding: 4px 10px; border-radius: 12px; font-size: 12px; display: inline-block; font-weight: 500;">
              ${p.total_viagens} viagem${p.total_viagens > 1 ? 'ns' : ''} juntos
            </div>
          </div>
        `).join('')}
      </div>`;
    
    showPage('perfil-cliente');
    
  } catch (error) {
    alert('Erro ao carregar perfil: ' + error.message);
  }
}

function voltarParaListaPessoas() {
  showPage('pessoas');
}

function atualizarCamposPagamento() {
  const metodo = document.getElementById('pagamento-metodo').value;
  
  document.getElementById('campos-pix').style.display = 'none';
  document.getElementById('campos-cartao').style.display = 'none';
  document.getElementById('campos-boleto').style.display = 'none';
  
  if (metodo === 'pix') {
    document.getElementById('campos-pix').style.display = 'block';
  } else if (metodo === 'cartao') {
    document.getElementById('campos-cartao').style.display = 'block';
  } else if (metodo === 'boleto') {
    document.getElementById('campos-boleto').style.display = 'block';
  }
}

async function abrirModalPagamento(tipo, conta) {
  const modal = document.getElementById('modal-pagamento');
  if (!modal) {
    console.error('Modal de pagamento não encontrado');
    return;
  }
  
  const elementos = {
    tipo: document.getElementById('pagamento-tipo'),
    contaId: document.getElementById('pagamento-conta-id'),
    descricao: document.getElementById('pagamento-descricao'),
    valorTotal: document.getElementById('pagamento-valor-total'),
    valorNumerico: document.getElementById('pagamento-valor-numerico'),
    data: document.getElementById('pagamento-data'),
    metodo: document.getElementById('pagamento-metodo'),
    observacao: document.getElementById('pagamento-observacao'),
    comprovante: document.getElementById('pagamento-comprovante'),
    tipoLiquidacao: document.getElementById('pagamento-tipo-liquidacao'),
    contaBancaria: document.getElementById('pagamento-conta-bancaria')
  };
  
  if (!elementos.tipo || !elementos.contaId) {
    console.error('Elementos do modal não encontrados');
    return;
  }
  
  try {
    const contasBancRes = await fetch(`${API_URL}/contas-bancarias`);
    const contasBanc = await contasBancRes.json();
    
    if (elementos.contaBancaria) {
      elementos.contaBancaria.innerHTML = '<option value="">Selecione a conta...</option>';
      contasBanc.forEach(cb => {
        const option = document.createElement('option');
        option.value = cb.id;
        option.textContent = cb.nome;
        elementos.contaBancaria.appendChild(option);
      });
    }
  } catch (error) {
    console.error('Erro ao carregar contas bancárias:', error);
    if (elementos.contaBancaria) {
      elementos.contaBancaria.innerHTML = '<option value="">Erro ao carregar contas</option>';
    }
  }
  
  const valorConta = parseFloat(conta.saldo_em_aberto || conta.valor || 0);
  
  elementos.tipo.value = tipo;
  elementos.contaId.value = conta.id;
  if (elementos.descricao) elementos.descricao.value = conta.descricao || '';
  if (elementos.valorTotal) elementos.valorTotal.value = `R$ ${valorConta.toFixed(2).replace('.', ',')}`;
  if (elementos.valorNumerico) elementos.valorNumerico.value = valorConta.toFixed(2);
  if (elementos.data) elementos.data.value = new Date().toISOString().split('T')[0];
  if (elementos.tipoLiquidacao) elementos.tipoLiquidacao.value = 'total';
  
  if (elementos.metodo) elementos.metodo.value = '';
  if (elementos.observacao) elementos.observacao.value = '';
  if (elementos.comprovante) elementos.comprovante.value = '';
  if (elementos.contaBancaria) elementos.contaBancaria.value = '';
  
  const pixChave = document.getElementById('pix-chave');
  const pixE2e = document.getElementById('pix-e2e');
  const cartaoBandeira = document.getElementById('cartao-bandeira');
  const cartaoNsu = document.getElementById('cartao-nsu');
  const cartaoMdr = document.getElementById('cartao-mdr');
  const boletoCodigo = document.getElementById('boleto-codigo');
  const valorParcial = document.getElementById('pagamento-valor-parcial');
  
  if (pixChave) pixChave.value = '';
  if (pixE2e) pixE2e.value = '';
  if (cartaoBandeira) cartaoBandeira.value = '';
  if (cartaoNsu) cartaoNsu.value = '';
  if (cartaoMdr) cartaoMdr.value = '';
  if (boletoCodigo) boletoCodigo.value = '';
  if (valorParcial) valorParcial.value = '';
  
  document.getElementById('campo-valor-parcial').style.display = 'none';
  document.getElementById('info-saldo-restante').style.display = 'none';
  
  atualizarCamposPagamento();
  modal.style.display = 'flex';
}

window.atualizarTipoPagamento = function() {
  const tipo = document.getElementById('pagamento-tipo-liquidacao').value;
  const campoParcial = document.getElementById('campo-valor-parcial');
  const valorParcialInput = document.getElementById('pagamento-valor-parcial');
  
  if (tipo === 'parcial') {
    campoParcial.style.display = 'block';
    valorParcialInput.required = true;
    valorParcialInput.addEventListener('input', calcularSaldoRestante);
  } else {
    campoParcial.style.display = 'none';
    valorParcialInput.required = false;
    document.getElementById('info-saldo-restante').style.display = 'none';
  }
};

function calcularSaldoRestante() {
  const valorTotal = parseFloat(document.getElementById('pagamento-valor-numerico').value) || 0;
  const valorPago = parseFloat(document.getElementById('pagamento-valor-parcial').value) || 0;
  
  if (valorPago > 0 && valorPago < valorTotal) {
    const saldoRestante = valorTotal - valorPago;
    
    document.getElementById('resumo-valor-total').textContent = `R$ ${valorTotal.toFixed(2).replace('.', ',')}`;
    document.getElementById('resumo-valor-pago').textContent = `R$ ${valorPago.toFixed(2).replace('.', ',')}`;
    document.getElementById('resumo-saldo-restante').textContent = `R$ ${saldoRestante.toFixed(2).replace('.', ',')}`;
    document.getElementById('info-saldo-restante').style.display = 'block';
  } else {
    document.getElementById('info-saldo-restante').style.display = 'none';
  }
  
  if (valorPago >= valorTotal) {
    document.getElementById('pagamento-valor-parcial').value = valorTotal.toFixed(2);
    mostrarAlerta('O valor pago não pode ser maior ou igual ao total. Para pagamento total, selecione "Pagamento Total".', 'warning');
  }
}

window.abrirModalNovoLancamento = async function() {
  if (!vendaAtualId) {
    mostrarAlerta('Erro: Nenhuma venda selecionada', 'error');
    return;
  }
  
  const elementos = {
    tipo: document.getElementById('novo-tipo-lancamento'),
    descricao: document.getElementById('novo-descricao'),
    valor: document.getElementById('novo-valor'),
    vencimento: document.getElementById('novo-vencimento'),
    dataPagamento: document.getElementById('novo-data-pagamento'),
    observacao: document.getElementById('novo-observacao'),
    campoFornecedor: document.getElementById('campo-fornecedor'),
    campoVendedor: document.getElementById('campo-vendedor'),
    modal: document.getElementById('modal-novo-lancamento')
  };
  
  if (!elementos.tipo || !elementos.modal) {
    mostrarAlerta('Erro ao carregar modal. Por favor, atualize a página (Ctrl+Shift+R)', 'error');
    console.error('Elementos do modal não encontrados. Pode ser necessário limpar o cache do navegador.');
    return;
  }
  
  if (elementos.tipo) elementos.tipo.value = '';
  if (elementos.descricao) elementos.descricao.value = '';
  if (elementos.valor) elementos.valor.value = '';
  if (elementos.vencimento) elementos.vencimento.value = '';
  if (elementos.dataPagamento) elementos.dataPagamento.value = '';
  if (elementos.observacao) elementos.observacao.value = '';
  
  if (elementos.campoFornecedor) elementos.campoFornecedor.style.display = 'none';
  if (elementos.campoVendedor) elementos.campoVendedor.style.display = 'none';
  
  await carregarFornecedoresVenda();
  
  elementos.modal.style.display = 'flex';
};

async function carregarFornecedoresVenda() {
  try {
    const fornecedorSelect = document.getElementById('novo-fornecedor');
    fornecedorSelect.innerHTML = '<option value="">Carregando...</option>';
    fornecedorSelect.disabled = true;
    
    const response = await fetch(`${API_URL}/fornecedores`);
    if (!response.ok) throw new Error('Erro ao carregar fornecedores');
    
    const fornecedores = await response.json();
    fornecedorSelect.innerHTML = '<option value="">Selecione o fornecedor...</option>';
    
    if (fornecedores && fornecedores.length > 0) {
      fornecedores.forEach(fornecedor => {
        const option = document.createElement('option');
        option.value = fornecedor.id;
        option.textContent = fornecedor.nome;
        fornecedorSelect.appendChild(option);
      });
      fornecedorSelect.disabled = false;
    } else {
      fornecedorSelect.innerHTML = '<option value="">Nenhum fornecedor cadastrado</option>';
      fornecedorSelect.disabled = true;
    }
  } catch (error) {
    console.error('Erro ao carregar fornecedores:', error);
    const fornecedorSelect = document.getElementById('novo-fornecedor');
    fornecedorSelect.innerHTML = '<option value="">Erro ao carregar fornecedores</option>';
    fornecedorSelect.disabled = true;
    mostrarAlerta('Erro ao carregar lista de fornecedores', 'error');
  }
}

window.calcularValorAberto = function() {
  const valorTotal = parseFloat(document.getElementById('novo-valor').value) || 0;
  const valorLiquidado = parseFloat(document.getElementById('novo-valor-liquidado').value) || 0;
  const valorAberto = Math.max(0, valorTotal - valorLiquidado);
  document.getElementById('novo-valor-aberto').value = valorAberto.toFixed(2);
};

window.atualizarCamposLancamento = function() {
  const tipo = document.getElementById('novo-tipo-lancamento').value;
  const campoFornecedor = document.getElementById('campo-fornecedor');
  const campoVendedor = document.getElementById('campo-vendedor');
  
  campoFornecedor.style.display = 'none';
  campoVendedor.style.display = 'none';
  document.getElementById('novo-fornecedor').required = false;
  document.getElementById('novo-vendedor').required = false;
  
  if (tipo === 'pagar_agencia_fornecedor' || tipo === 'informativo_cliente_fornecedor') {
    campoFornecedor.style.display = 'block';
    document.getElementById('novo-fornecedor').required = true;
  } else if (tipo === 'pagar_agencia_vendedor') {
    campoVendedor.style.display = 'block';
    document.getElementById('novo-vendedor').required = true;
  }
};

// ==================== NOVA PÁGINA DE LANÇAMENTO FINANCEIRO ====================

let anexosNovoLancamento = [];

window.abrirPaginaNovoLancamento = async function() {
  if (!vendaAtualId) {
    mostrarAlerta('Erro: Nenhuma venda selecionada', 'error');
    return;
  }
  
  // Navegar para a página primeiro
  showPage('novo-lancamento');
  
  // Depois limpar formulário (agora os elementos existem)
  limparFormularioNovoLancamento();
  
  // Carregar dados necessários
  await Promise.all([
    carregarFornecedoresNovoLancamento(),
    carregarVendedoresNovoLancamento(),
    carregarContasBancariasNovoLancamento()
  ]);
};

window.voltarParaVenda = async function() {
  if (vendaAtualId) {
    await verDetalhes(vendaAtualId);
    // Ir direto para a aba de Lançamentos Financeiros após carregar
    const abaLancamentos = document.querySelector('[data-tab="lancamentos-financeiros"]');
    if (abaLancamentos) {
      abaLancamentos.click();
    }
    // Atualizar cards de resumo financeiro
    await carregarLancamentosVenda();
  } else {
    showPage('vendas');
  }
};

window.atualizarCamposNovoLancamento = function() {
  const tipo = document.getElementById('novo-lanc-tipo').value;
  const campoFornecedor = document.getElementById('novo-lanc-campo-fornecedor');
  const campoVendedor = document.getElementById('novo-lanc-campo-vendedor');
  const infoFornecedor = document.getElementById('novo-lanc-info-fornecedor');
  const custoCard = document.getElementById('novo-lanc-custo-referencia');
  
  // Resetar campos
  campoFornecedor.style.display = 'none';
  campoVendedor.style.display = 'none';
  infoFornecedor.style.display = 'none';
  custoCard.style.display = 'none';
  custoFornecedorAtual = 0;
  
  document.getElementById('novo-lanc-fornecedor').required = false;
  document.getElementById('novo-lanc-vendedor').required = false;
  
  // Mostrar campos baseado no tipo
  if (tipo === 'pagar_agencia_fornecedor' || tipo === 'informativo_cliente_fornecedor') {
    campoFornecedor.style.display = 'block';
    document.getElementById('novo-lanc-fornecedor').required = true;
  } else if (tipo === 'pagar_agencia_vendedor') {
    campoVendedor.style.display = 'block';
    document.getElementById('novo-lanc-vendedor').required = true;
  }
  
  atualizarStatusPagamento();
  atualizarCamposBoleto();
};

window.atualizarCamposBoleto = function() {
  const tipo = document.getElementById('novo-lanc-tipo').value;
  const metodoPagamento = document.getElementById('novo-lanc-metodo-pagamento').value;
  const camposBoleto = document.getElementById('novo-lanc-campos-boleto');
  
  if (tipo === 'informativo_cliente_fornecedor' && metodoPagamento && metodoPagamento.toLowerCase() === 'boleto') {
    camposBoleto.style.display = 'block';
    document.getElementById('novo-lanc-boleto-banco').required = true;
    document.getElementById('novo-lanc-boleto-parcelas').required = true;
    document.getElementById('novo-lanc-boleto-valor-parcela').required = true;
    document.getElementById('novo-lanc-boleto-primeira-data').required = true;
    document.getElementById('novo-lanc-boleto-ultima-data').required = true;
  } else {
    camposBoleto.style.display = 'none';
    document.getElementById('novo-lanc-boleto-banco').required = false;
    document.getElementById('novo-lanc-boleto-parcelas').required = false;
    document.getElementById('novo-lanc-boleto-valor-parcela').required = false;
    document.getElementById('novo-lanc-boleto-primeira-data').required = false;
    document.getElementById('novo-lanc-boleto-ultima-data').required = false;
  }
};

window.calcularSaldoAberto = function() {
  const valorTotal = parseFloat(document.getElementById('novo-lanc-valor-total').value) || 0;
  const valorLiquidado = parseFloat(document.getElementById('novo-lanc-valor-liquidado').value) || 0;
  const saldoAberto = Math.max(0, valorTotal - valorLiquidado);
  
  document.getElementById('novo-lanc-saldo-aberto').value = saldoAberto.toFixed(2);
  
  // Atualizar resumo
  document.getElementById('resumo-valor-total').textContent = `R$ ${valorTotal.toFixed(2)}`;
  document.getElementById('resumo-valor-pago').textContent = `R$ ${valorLiquidado.toFixed(2)}`;
  document.getElementById('resumo-saldo-aberto').textContent = `R$ ${saldoAberto.toFixed(2)}`;
  
  atualizarStatusPagamento();
};

function atualizarStatusPagamento() {
  const valorTotal = parseFloat(document.getElementById('novo-lanc-valor-total').value) || 0;
  const valorLiquidado = parseFloat(document.getElementById('novo-lanc-valor-liquidado').value) || 0;
  const badge = document.getElementById('status-pagamento-badge');
  
  if (valorTotal === 0) {
    badge.style.background = '#fef5e7';
    badge.style.color = '#d35400';
    badge.innerHTML = '⏳ Aguardando Informações';
  } else if (valorLiquidado === 0) {
    badge.style.background = '#fee';
    badge.style.color = '#c53030';
    badge.innerHTML = '❌ Não Pago';
  } else if (valorLiquidado < valorTotal) {
    badge.style.background = '#fef5e7';
    badge.style.color = '#d68910';
    badge.innerHTML = '⚠️ Pago Parcialmente';
  } else {
    badge.style.background = '#e6fffa';
    badge.style.color = '#38a169';
    badge.innerHTML = '✅ Totalmente Pago';
  }
}

let custoFornecedorAtual = 0;

window.carregarDetalhesFornecedor = async function() {
  const fornecedorId = document.getElementById('novo-lanc-fornecedor').value;
  const infoCard = document.getElementById('novo-lanc-info-fornecedor');
  const custoCard = document.getElementById('novo-lanc-custo-referencia');
  const tipo = document.getElementById('novo-lanc-tipo').value;
  // Priorizar campo de edição se existir, senão usar vendaAtualId (novo lançamento)
  const vendaId = document.getElementById('detalhes-venda-id')?.value || vendaAtualId;
  
  if (!fornecedorId) {
    infoCard.style.display = 'none';
    custoCard.style.display = 'none';
    custoFornecedorAtual = 0;
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/fornecedores/${fornecedorId}`);
    if (!response.ok) throw new Error('Erro ao carregar fornecedor');
    
    const fornecedor = await response.json();
    
    document.getElementById('fornecedor-nome-display').textContent = fornecedor.nome || '-';
    document.getElementById('fornecedor-cpf-cnpj').textContent = fornecedor.cpf_cnpj || '-';
    document.getElementById('fornecedor-telefone').textContent = fornecedor.telefone || '-';
    document.getElementById('fornecedor-email').textContent = fornecedor.email || '-';
    document.getElementById('fornecedor-tipo').textContent = fornecedor.tipo_servico || '-';
    
    infoCard.style.display = 'block';
    
    // Buscar saldo em aberto se venda e fornecedor estiverem selecionados
    if (vendaId && fornecedorId) {
      try {
        const saldoResponse = await fetch(`${API_URL}/financeiro/saldo-operadora/${vendaId}/${fornecedorId}`);
        if (saldoResponse.ok) {
          const saldoData = await saldoResponse.json();
          const saldoAberto = parseFloat(saldoData.saldo_aberto || 0);
          
          // Atualizar campo "Saldo em Aberto" com valor da operadora (só se existir)
          const saldoField = document.getElementById('novo-lanc-saldo-aberto');
          if (saldoField) {
            saldoField.value = saldoAberto.toFixed(2);
            
            // Mostrar informação visual
            if (saldoAberto > 0) {
              saldoField.style.background = '#fef5e7';
              saldoField.style.color = '#d35400';
              saldoField.title = `Saldo em aberto com ${fornecedor.nome} nesta reserva: R$ ${saldoAberto.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
            } else {
              // Limpar estilo se saldo for zero
              saldoField.style.background = '';
              saldoField.style.color = '';
              saldoField.title = '';
            }
          }
          
          console.log(`💰 Saldo em aberto com ${fornecedor.nome} na venda ${vendaId}: R$ ${saldoAberto.toFixed(2)}`);
        }
      } catch (error) {
        console.error('Erro ao buscar saldo operadora:', error);
      }
    } else {
      // Limpar campo se não houver venda ou fornecedor
      const saldoField = document.getElementById('novo-lanc-saldo-aberto');
      if (saldoField) {
        saldoField.value = '';
        saldoField.style.background = '';
        saldoField.style.color = '';
        saldoField.title = '';
      }
    }
    
    if (tipo === 'pagar_agencia_fornecedor' && vendaAtualId) {
      try {
        const custoResponse = await fetch(`${API_URL}/vendas/${vendaAtualId}/fornecedor/${fornecedorId}/custo`);
        if (custoResponse.ok) {
          const custoData = await custoResponse.json();
          custoFornecedorAtual = custoData.custo_total;
          
          document.getElementById('novo-lanc-custo-valor').textContent = 
            `R$ ${custoFornecedorAtual.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
          
          custoCard.style.display = 'block';
        } else {
          custoCard.style.display = 'none';
          custoFornecedorAtual = 0;
          if (custoResponse.status === 403) {
            mostrarAlerta('⚠️ Você não tem permissão para ver o custo deste fornecedor nesta venda', 'error');
          } else {
            mostrarAlerta('⚠️ Não foi possível carregar o custo do fornecedor (erro ' + custoResponse.status + ')', 'error');
          }
        }
      } catch (error) {
        custoCard.style.display = 'none';
        custoFornecedorAtual = 0;
        console.error('Erro ao carregar custo do fornecedor:', error);
        mostrarAlerta('⚠️ Erro ao carregar custo do fornecedor: ' + error.message, 'error');
      }
    } else {
      custoCard.style.display = 'none';
      custoFornecedorAtual = 0;
    }
  } catch (error) {
    console.error('Erro ao carregar detalhes do fornecedor:', error);
    mostrarAlerta('Erro ao carregar detalhes do fornecedor', 'error');
  }
};

async function carregarFornecedoresNovoLancamento() {
  try {
    const select = document.getElementById('novo-lanc-fornecedor');
    select.innerHTML = '<option value="">Carregando...</option>';
    select.disabled = true;
    
    const response = await fetch(`${API_URL}/fornecedores`);
    if (!response.ok) throw new Error('Erro ao carregar fornecedores');
    
    const fornecedores = await response.json();
    select.innerHTML = '<option value="">Selecione o fornecedor...</option>';
    
    if (fornecedores && fornecedores.length > 0) {
      fornecedores.forEach(fornecedor => {
        const option = document.createElement('option');
        option.value = fornecedor.id;
        option.textContent = fornecedor.nome;
        select.appendChild(option);
      });
      select.disabled = false;
    } else {
      select.innerHTML = '<option value="">Nenhum fornecedor cadastrado</option>';
    }
  } catch (error) {
    console.error('Erro ao carregar fornecedores:', error);
    mostrarAlerta('Erro ao carregar fornecedores', 'error');
  }
}

async function carregarVendedoresNovoLancamento() {
  try {
    const select = document.getElementById('novo-lanc-vendedor');
    select.innerHTML = '<option value="">Carregando...</option>';
    select.disabled = true;
    
    const response = await fetch(`${API_URL}/usuarios?tipo=vendedor`);
    if (!response.ok) throw new Error('Erro ao carregar vendedores');
    
    const vendedores = await response.json();
    const vendedoresAtivos = vendedores.filter(v => v.ativo !== false);
    select.innerHTML = '<option value="">Selecione o vendedor...</option>';
    
    if (vendedoresAtivos && vendedoresAtivos.length > 0) {
      vendedoresAtivos.forEach(vendedor => {
        const option = document.createElement('option');
        option.value = vendedor.id;
        option.textContent = vendedor.nome;
        select.appendChild(option);
      });
      select.disabled = false;
    } else {
      select.innerHTML = '<option value="">Nenhum vendedor ativo cadastrado</option>';
    }
  } catch (error) {
    console.error('Erro ao carregar vendedores:', error);
  }
}

async function carregarCategoriasNovoLancamento() {
  try {
    const select = document.getElementById('novo-lanc-categoria');
    const response = await fetch(`${API_URL}/categorias-plano-contas`);
    
    if (!response.ok) {
      throw new Error(`Erro ao carregar categorias: ${response.status}`);
    }
    
    const categorias = await response.json();
    select.innerHTML = '<option value="">Selecione uma categoria...</option>';
    
    // Filtrar apenas categorias do tipo despesa (para contas a pagar)
    const categoriasDespesa = categorias.filter(cat => cat.tipo === 'despesa' && cat.ativo !== false);
    
    categoriasDespesa.forEach(cat => {
      const option = document.createElement('option');
      option.value = cat.id;
      option.textContent = `${cat.codigo} - ${cat.descricao}`;
      select.appendChild(option);
    });
  } catch (error) {
    console.error('Erro ao carregar categorias:', error);
    mostrarAlerta('Erro ao carregar categorias do plano de contas', 'error');
  }
}

async function carregarContasBancariasNovoLancamento() {
  try {
    const select = document.getElementById('novo-lanc-conta-bancaria');
    const response = await fetch(`${API_URL}/contas-bancarias`);
    if (!response.ok) throw new Error('Erro ao carregar contas');
    
    const contas = await response.json();
    select.innerHTML = '<option value="">Selecione uma conta...</option>';
    
    contas.forEach(conta => {
      const option = document.createElement('option');
      option.value = conta.id;
      option.textContent = `${conta.banco} - ${conta.tipo} (${conta.conta})`;
      select.appendChild(option);
    });
  } catch (error) {
    console.error('Erro ao carregar contas bancárias:', error);
  }
}

// Upload de anexos
document.addEventListener('DOMContentLoaded', function() {
  const uploadInput = document.getElementById('novo-lanc-upload-anexo');
  if (uploadInput) {
    uploadInput.addEventListener('change', handleAnexosUpload);
  }
});

function handleAnexosUpload(event) {
  const files = Array.from(event.target.files);
  const listaAnexos = document.getElementById('novo-lanc-lista-anexos');
  
  files.forEach(file => {
    if (file.size > 10 * 1024 * 1024) {
      mostrarAlerta(`Arquivo ${file.name} excede 10MB`, 'error');
      return;
    }
    
    anexosNovoLancamento.push(file);
    
    const anexoDiv = document.createElement('div');
    anexoDiv.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 12px; background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 8px;';
    anexoDiv.innerHTML = `
      <div style="display: flex; align-items: center; gap: 12px;">
        <span style="font-size: 24px;">${file.type.includes('pdf') ? '📄' : '🖼️'}</span>
        <div>
          <div style="font-weight: 600; color: #2d3748;">${file.name}</div>
          <div style="font-size: 12px; color: #718096;">${(file.size / 1024).toFixed(2)} KB</div>
        </div>
      </div>
      <button type="button" onclick="removerAnexoLancamento('${file.name}')" style="background: #f56565; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer;">
        🗑️ Remover
      </button>
    `;
    listaAnexos.appendChild(anexoDiv);
  });
  
  event.target.value = '';
}

window.removerAnexoLancamento = function(fileName) {
  anexosNovoLancamento = anexosNovoLancamento.filter(f => f.name !== fileName);
  const listaAnexos = document.getElementById('novo-lanc-lista-anexos');
  listaAnexos.innerHTML = '';
  anexosNovoLancamento.forEach(file => {
    const anexoDiv = document.createElement('div');
    anexoDiv.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 12px; background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 8px;';
    anexoDiv.innerHTML = `
      <div style="display: flex; align-items: center; gap: 12px;">
        <span style="font-size: 24px;">${file.type.includes('pdf') ? '📄' : '🖼️'}</span>
        <div>
          <div style="font-weight: 600; color: #2d3748;">${file.name}</div>
          <div style="font-size: 12px; color: #718096;">${(file.size / 1024).toFixed(2)} KB</div>
        </div>
      </div>
      <button type="button" onclick="removerAnexoLancamento('${file.name}')" style="background: #f56565; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer;">
        🗑️ Remover
      </button>
    `;
    listaAnexos.appendChild(anexoDiv);
  });
};

window.salvarNovoLancamento = async function() {
  const tipo = document.getElementById('novo-lanc-tipo').value;
  const descricao = document.getElementById('novo-lanc-descricao').value;
  const valorTotal = parseFloat(document.getElementById('novo-lanc-valor-total').value);
  const valorLiquidado = parseFloat(document.getElementById('novo-lanc-valor-liquidado').value) || 0;
  const vencimento = document.getElementById('novo-lanc-vencimento').value;
  const competencia = document.getElementById('novo-lanc-competencia').value;
  const liquidacao = document.getElementById('novo-lanc-liquidacao').value;
  const fornecedorId = document.getElementById('novo-lanc-fornecedor').value;
  const vendedorId = document.getElementById('novo-lanc-vendedor').value;
  const categoriaId = document.getElementById('novo-lanc-categoria').value;
  const contaBancariaId = document.getElementById('novo-lanc-conta-bancaria').value;
  const metodoPagamento = document.getElementById('novo-lanc-metodo-pagamento').value?.toLowerCase() || null;
  const observacoes = document.getElementById('novo-lanc-observacoes').value;
  
  // Validações
  if (!tipo) {
    mostrarAlerta('Selecione o tipo de lançamento', 'error');
    document.getElementById('novo-lanc-tipo').focus();
    return;
  }
  
  if (!descricao) {
    mostrarAlerta('Preencha a descrição', 'error');
    document.getElementById('novo-lanc-descricao').focus();
    return;
  }
  
  if (!valorTotal || valorTotal <= 0) {
    mostrarAlerta('Informe um valor total válido', 'error');
    document.getElementById('novo-lanc-valor-total').focus();
    return;
  }
  
  if (!vencimento) {
    mostrarAlerta('Informe a data de vencimento', 'error');
    document.getElementById('novo-lanc-vencimento').focus();
    return;
  }
  
  if ((tipo === 'pagar_agencia_fornecedor' || tipo === 'informativo_cliente_fornecedor') && !fornecedorId) {
    mostrarAlerta('Selecione um fornecedor', 'error');
    document.getElementById('novo-lanc-fornecedor').focus();
    return;
  }
  
  if (tipo === 'pagar_agencia_vendedor' && !vendedorId) {
    mostrarAlerta('Selecione um vendedor', 'error');
    document.getElementById('novo-lanc-vendedor').focus();
    return;
  }
  
  // Validar campos de boleto se necessário
  if (tipo === 'informativo_cliente_fornecedor' && metodoPagamento && metodoPagamento.toLowerCase() === 'boleto') {
    const boletoBanco = document.getElementById('novo-lanc-boleto-banco').value;
    const boletoParcelas = document.getElementById('novo-lanc-boleto-parcelas').value;
    const boletoValorParcela = document.getElementById('novo-lanc-boleto-valor-parcela').value;
    const boletoPrimeiraData = document.getElementById('novo-lanc-boleto-primeira-data').value;
    const boletoUltimaData = document.getElementById('novo-lanc-boleto-ultima-data').value;
    
    if (!boletoBanco) {
      mostrarAlerta('Selecione o banco financiador', 'error');
      document.getElementById('novo-lanc-boleto-banco').focus();
      return;
    }
    if (!boletoParcelas) {
      mostrarAlerta('Informe o número de parcelas', 'error');
      document.getElementById('novo-lanc-boleto-parcelas').focus();
      return;
    }
    if (!boletoValorParcela) {
      mostrarAlerta('Informe o valor das parcelas', 'error');
      document.getElementById('novo-lanc-boleto-valor-parcela').focus();
      return;
    }
    if (!boletoPrimeiraData) {
      mostrarAlerta('Informe a data da primeira parcela', 'error');
      document.getElementById('novo-lanc-boleto-primeira-data').focus();
      return;
    }
    if (!boletoUltimaData) {
      mostrarAlerta('Informe a data da última parcela', 'error');
      document.getElementById('novo-lanc-boleto-ultima-data').focus();
      return;
    }
  }
  
  // Determinar status
  let status = 'pendente';
  if (liquidacao || valorLiquidado >= valorTotal) {
    status = 'liquidado';
  } else if (valorLiquidado > 0) {
    status = 'parcial';
  }
  
  // Montar payload
  let endpoint, body;
  
  if (tipo === 'receber_cliente_agencia') {
    endpoint = '/vendas/contas-receber';
    body = {
      venda_id: vendaAtualId,
      tipo_origem: 'cliente_agencia',
      valor: valorTotal,
      data_vencimento: vencimento,
      data_competencia: competencia || null,
      descricao: descricao,
      observacao: observacoes,
      status: status,
      categoria_id: categoriaId || null,
      conta_bancaria_id: contaBancariaId || null,
      metodo_pagamento: metodoPagamento || null
    };
    if (liquidacao) body.data_recebimento = liquidacao;
  } else if (tipo === 'pagar_agencia_fornecedor') {
    if (custoFornecedorAtual > 0 && valorTotal > custoFornecedorAtual) {
      const diferenca = valorTotal - custoFornecedorAtual;
      
      const confirmacao = confirm(
        `💰 PAGAMENTO COM LUCRO DETECTADO!\n\n` +
        `Custo do Fornecedor: R$ ${custoFornecedorAtual.toFixed(2)}\n` +
        `Valor a Pagar: R$ ${valorTotal.toFixed(2)}\n` +
        `Diferença: R$ ${diferenca.toFixed(2)}\n\n` +
        `✅ O sistema vai automaticamente:\n` +
        `1. Registrar pagamento de R$ ${custoFornecedorAtual.toFixed(2)} ao fornecedor\n` +
        `2. Registrar R$ ${diferenca.toFixed(2)} como RECEITA para a Mondial\n\n` +
        `Deseja continuar?`
      );
      
      if (!confirmacao) {
        return;
      }
      
      try {
        const pagamentoCusto = {
          venda_id: vendaAtualId,
          fornecedor_id: fornecedorId,
          tipo_origem: 'agencia_fornecedor',
          valor: custoFornecedorAtual,
          data_vencimento: vencimento,
          data_competencia: competencia || null,
          descricao: descricao,
          observacao: `${observacoes || ''} [Pagamento base]`.trim(),
          status: 'liquidado',
          data_pagamento: liquidacao || vencimento,
          categoria_id: categoriaId || null,
          conta_bancaria_id: contaBancariaId || null,
          metodo_pagamento: metodoPagamento || null
        };
        
        const responsePagar = await fetch(`${API_URL}/vendas/contas-pagar`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(pagamentoCusto)
        });
        
        if (!responsePagar.ok) {
          const error = await responsePagar.json();
          throw new Error(error.error || 'Erro ao criar pagamento ao fornecedor');
        }
        
        const receitaDiferenca = {
          venda_id: vendaAtualId,
          tipo_origem: 'lucro_pagamento_fornecedor',
          valor: diferenca,
          data_vencimento: vencimento,
          data_competencia: competencia || null,
          descricao: `Lucro - ${descricao}`,
          observacao: `Receita gerada automaticamente. Diferença entre pagamento (R$ ${valorTotal.toFixed(2)}) e custo (R$ ${custoFornecedorAtual.toFixed(2)}).`,
          status: 'recebido',
          data_recebimento: liquidacao || vencimento,
          categoria_id: null,
          conta_bancaria_id: contaBancariaId || null,
          metodo_pagamento: null
        };
        
        const responseReceita = await fetch(`${API_URL}/vendas/contas-receber`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(receitaDiferenca)
        });
        
        if (!responseReceita.ok) {
          const error = await responseReceita.json();
          throw new Error(error.error || 'Erro ao criar receita da diferença');
        }
        
        mostrarAlerta('✅ Lançamentos criados com sucesso! Pagamento de R$ ' + custoFornecedorAtual.toFixed(2) + ' + Receita de R$ ' + diferenca.toFixed(2), 'success');
        voltarParaVenda();
        return;
      } catch (error) {
        console.error('Erro ao criar lançamentos:', error);
        mostrarAlerta(`❌ Erro ao criar lançamentos: ${error.message}`, 'error');
        return;
      }
    }
    
    endpoint = '/vendas/contas-pagar';
    body = {
      venda_id: vendaAtualId,
      fornecedor_id: fornecedorId,
      tipo_origem: 'agencia_fornecedor',
      valor: valorTotal,
      data_vencimento: vencimento,
      data_competencia: competencia || null,
      descricao: descricao,
      observacao: observacoes,
      status: status,
      categoria_id: categoriaId || null,
      conta_bancaria_id: contaBancariaId || null,
      metodo_pagamento: metodoPagamento || null
    };
    if (liquidacao) body.data_pagamento = liquidacao;
  } else if (tipo === 'pagar_agencia_vendedor') {
    endpoint = '/vendas/contas-pagar';
    body = {
      venda_id: vendaAtualId,
      vendedor_id: parseInt(vendedorId),
      tipo_origem: 'agencia_vendedor',
      valor: valorTotal,
      data_vencimento: vencimento,
      data_competencia: competencia || null,
      descricao: descricao,
      observacao: observacoes,
      status: status,
      categoria_id: categoriaId || null,
      conta_bancaria_id: contaBancariaId || null,
      metodo_pagamento: metodoPagamento || null
    };
    if (liquidacao) body.data_pagamento = liquidacao;
  } else if (tipo === 'informativo_cliente_fornecedor') {
    endpoint = '/vendas/contas-pagar';
    body = {
      venda_id: vendaAtualId,
      fornecedor_id: fornecedorId,
      tipo_origem: 'repasse_cliente_fornecedor',
      valor: valorTotal,
      data_vencimento: vencimento,
      data_competencia: competencia || null,
      descricao: `REPASSE: ${descricao}`,
      observacao: `Cliente pagou diretamente ao fornecedor. ${observacoes || ''}`.trim(),
      status: 'liquidado',
      data_pagamento: liquidacao || vencimento,
      categoria_id: categoriaId || null,
      conta_bancaria_id: contaBancariaId || null,
      metodo_pagamento: metodoPagamento || null
    };
    
    // Adicionar metadata do boleto se for financiamento (apenas para repasse cliente-fornecedor)
    if (tipo === 'informativo_cliente_fornecedor' && metodoPagamento && metodoPagamento.toLowerCase() === 'boleto') {
      body.pagamento_metadata = {
        boleto_banco: document.getElementById('novo-lanc-boleto-banco').value,
        boleto_parcelas: parseInt(document.getElementById('novo-lanc-boleto-parcelas').value),
        boleto_valor_parcela: parseFloat(document.getElementById('novo-lanc-boleto-valor-parcela').value),
        boleto_primeira_data: document.getElementById('novo-lanc-boleto-primeira-data').value,
        boleto_ultima_data: document.getElementById('novo-lanc-boleto-ultima-data').value
      };
    }
  }
  
  try {
    const response = await fetch(`${API_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    
    if (response.ok) {
      const result = await response.json();
      
      // Verificar se há overpayment no response
      if (result.overpayment) {
        // Armazenar dados do overpayment globalmente
        window.dadosOverpayment = {
          vendaId: vendaAtualId,
          fornecedorId: fornecedorId,
          valorPago: result.overpayment.valor_pago,
          custoTotal: result.overpayment.custo_total,
          diferenca: result.overpayment.diferenca,
          descricaoBase: result.overpayment.descricao_base,
          categoriaId: categoriaId || null,
          contaBancariaId: contaBancariaId || null,
          metodoPagamento: metodoPagamento || null,
          dataVencimento: vencimento,
          dataCompetencia: competencia || null
        };
        
        // Abrir modal de overpayment
        abrirModalOverpayment();
      } else {
        mostrarAlerta('✅ Lançamento criado com sucesso!', 'success');
        voltarParaVenda();
      }
    } else {
      let errorMessage = 'Erro ao criar lançamento';
      try {
        const error = await response.json();
        errorMessage = error.error || errorMessage;
      } catch (e) {
        console.error('Erro ao fazer parse da resposta:', e);
        errorMessage = `Erro ${response.status}: ${response.statusText}`;
      }
      mostrarAlerta(`❌ ${errorMessage}`, 'error');
    }
  } catch (error) {
    console.error('Erro ao criar lançamento:', error);
    mostrarAlerta(`❌ Erro ao criar lançamento: ${error.message}`, 'error');
  }
};

window.limparFormularioNovoLancamento = function() {
  document.getElementById('novo-lanc-tipo').value = '';
  document.getElementById('novo-lanc-descricao').value = '';
  document.getElementById('novo-lanc-valor-total').value = '';
  document.getElementById('novo-lanc-valor-liquidado').value = '0';
  document.getElementById('novo-lanc-saldo-aberto').value = '';
  document.getElementById('novo-lanc-vencimento').value = '';
  document.getElementById('novo-lanc-competencia').value = '';
  document.getElementById('novo-lanc-liquidacao').value = '';
  document.getElementById('novo-lanc-categoria').value = '';
  document.getElementById('novo-lanc-conta-bancaria').value = '';
  document.getElementById('novo-lanc-metodo-pagamento').value = '';
  document.getElementById('novo-lanc-observacoes').value = '';
  document.getElementById('novo-lanc-campo-fornecedor').style.display = 'none';
  document.getElementById('novo-lanc-campo-vendedor').style.display = 'none';
  document.getElementById('novo-lanc-info-fornecedor').style.display = 'none';
  document.getElementById('novo-lanc-campos-boleto').style.display = 'none';
  document.getElementById('novo-lanc-boleto-banco').value = '';
  document.getElementById('novo-lanc-boleto-parcelas').value = '';
  document.getElementById('novo-lanc-boleto-valor-parcela').value = '';
  document.getElementById('novo-lanc-boleto-primeira-data').value = '';
  document.getElementById('novo-lanc-boleto-ultima-data').value = '';
  document.getElementById('novo-lanc-lista-anexos').innerHTML = '';
  anexosNovoLancamento = [];
  calcularSaldoAberto();
};

// ==================== FIM NOVA PÁGINA ====================

window.editarLancamentoVenda = async function(tipo, id) {
  try {
    const endpoint = tipo === 'receber' 
      ? `${API_URL}/vendas/contas-receber/${id}`
      : `${API_URL}/vendas/contas-pagar/${id}`;
    
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/${tipo === 'receber' ? 'contas-receber' : 'contas-pagar'}`);
    if (!response.ok) throw new Error('Erro ao carregar lançamentos');
    
    const lancamentos = await response.json();
    const lancamento = lancamentos.find(l => l.id === id);
    
    if (!lancamento) {
      mostrarAlerta('Lançamento não encontrado', 'error');
      return;
    }
    
    document.getElementById('editar-lancamento-id').value = id;
    document.getElementById('editar-lancamento-tipo').value = tipo;
    document.getElementById('editar-descricao').value = lancamento.descricao || '';
    document.getElementById('editar-valor').value = lancamento.valor || '';
    document.getElementById('editar-vencimento').value = lancamento.data_vencimento || '';
    document.getElementById('editar-data-pagamento').value = lancamento.data_pagamento || lancamento.data_recebimento || '';
    document.getElementById('editar-status').value = lancamento.status || 'pendente';
    
    document.getElementById('modal-editar-lancamento').style.display = 'flex';
  } catch (error) {
    mostrarAlerta('Erro ao carregar dados do lançamento: ' + error.message, 'error');
  }
};

window.excluirLancamento = async function(tipo, id) {
  const motivo = prompt('Digite o motivo do cancelamento:');
  if (!motivo || motivo.trim() === '') {
    mostrarAlerta('Motivo do cancelamento é obrigatório', 'error');
    return;
  }
  
  if (!confirm('Deseja realmente excluir este lançamento?')) {
    return;
  }
  
  try {
    const endpoint = tipo === 'receber' 
      ? `${API_URL}/vendas/contas-receber/${id}`
      : `${API_URL}/vendas/contas-pagar/${id}`;
    
    const response = await fetch(endpoint, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo_cancelamento: motivo.trim() })
    });
    
    if (response.ok) {
      mostrarAlerta('Lançamento excluído com sucesso!', 'success');
      await carregarLancamentosVenda();
    } else {
      let errorMessage = 'Erro ao excluir lançamento';
      try {
        const error = await response.json();
        errorMessage = error.error || errorMessage;
      } catch (e) {
        console.error('Erro ao fazer parse da resposta:', e);
        errorMessage = `Erro ${response.status}: ${response.statusText}`;
      }
      mostrarAlerta(errorMessage, 'error');
    }
  } catch (error) {
    console.error('Erro ao excluir:', error);
    mostrarAlerta('Erro ao excluir lançamento: ' + error.message, 'error');
  }
};


document.getElementById('novo-lancamento-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const tipoLancamento = document.getElementById('novo-tipo-lancamento').value;
  const descricao = document.getElementById('novo-descricao').value;
  const valor = parseFloat(document.getElementById('novo-valor').value);
  const vencimento = document.getElementById('novo-vencimento').value;
  const dataPagamento = document.getElementById('novo-data-pagamento').value;
  const observacao = document.getElementById('novo-observacao').value;
  const fornecedorId = document.getElementById('novo-fornecedor').value;
  const vendedorId = document.getElementById('novo-vendedor').value;
  
  if (!vendaAtualId) {
    alert('Erro: Nenhuma venda selecionada');
    return;
  }
  
  if ((tipoLancamento === 'pagar_agencia_fornecedor' || tipoLancamento === 'informativo_cliente_fornecedor') && !fornecedorId) {
    mostrarAlerta('Por favor, selecione um fornecedor', 'error');
    document.getElementById('novo-fornecedor').focus();
    return;
  }
  
  if (tipoLancamento === 'pagar_agencia_vendedor' && !vendedorId) {
    mostrarAlerta('Por favor, informe o vendedor', 'error');
    document.getElementById('novo-vendedor').focus();
    return;
  }
  
  let endpoint, body;
  
  if (tipoLancamento === 'receber_cliente_agencia') {
    endpoint = '/vendas/contas-receber';
    body = {
      venda_id: vendaAtualId,
      tipo_origem: 'cliente_agencia',
      valor: valor,
      data_vencimento: vencimento,
      descricao: descricao,
      observacao: observacao,
      status: dataPagamento ? 'recebido' : 'pendente'
    };
    if (dataPagamento) {
      body.data_recebimento = dataPagamento;
    }
  } else if (tipoLancamento === 'pagar_agencia_fornecedor') {
    endpoint = '/vendas/contas-pagar';
    body = {
      venda_id: vendaAtualId,
      fornecedor_id: fornecedorId,
      tipo_origem: 'agencia_fornecedor',
      valor: valor,
      data_vencimento: vencimento,
      descricao: descricao,
      status: dataPagamento ? 'pago' : 'pendente'
    };
    if (dataPagamento) {
      body.data_pagamento = dataPagamento;
    }
  } else if (tipoLancamento === 'pagar_agencia_vendedor') {
    endpoint = '/vendas/contas-pagar';
    body = {
      venda_id: vendaAtualId,
      vendedor_id: parseInt(vendedorId),
      tipo_origem: 'agencia_vendedor',
      valor: valor,
      data_vencimento: vencimento,
      descricao: descricao,
      status: dataPagamento ? 'pago' : 'pendente'
    };
    if (dataPagamento) {
      body.data_pagamento = dataPagamento;
    }
  } else if (tipoLancamento === 'informativo_cliente_fornecedor') {
    const fornecedorSelect = document.getElementById('novo-fornecedor');
    const fornecedorNome = fornecedorSelect.options[fornecedorSelect.selectedIndex].text;
    
    endpoint = '/vendas/contas-pagar';
    body = {
      venda_id: vendaAtualId,
      fornecedor_id: fornecedorId,
      tipo_origem: 'repasse_cliente_fornecedor',
      valor: valor,
      data_vencimento: vencimento,
      descricao: `REPASSE: ${descricao}`,
      observacao: `Cliente pagou diretamente ao fornecedor. ${observacao || ''}`.trim(),
      status: 'liquidado',
      data_pagamento: dataPagamento || vencimento
    };
  }
  
  try {
    const response = await fetch(`${API_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    
    if (response.ok) {
      mostrarAlerta('Lançamento criado com sucesso!', 'success');
      fecharModal('modal-novo-lancamento');
      carregarLancamentosVenda();
    } else {
      const error = await response.json();
      mostrarAlerta(`Erro ao criar lançamento: ${error.error}`, 'error');
    }
  } catch (error) {
    mostrarAlerta(`Erro ao criar lançamento: ${error.message}`, 'error');
  }
});

document.getElementById('editar-lancamento-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const id = document.getElementById('editar-lancamento-id').value;
  const tipo = document.getElementById('editar-lancamento-tipo').value;
  const descricao = document.getElementById('editar-descricao').value;
  const valor = parseFloat(document.getElementById('editar-valor').value);
  const vencimento = document.getElementById('editar-vencimento').value;
  const dataPagamento = document.getElementById('editar-data-pagamento').value;
  const status = document.getElementById('editar-status').value;
  
  const body = {
    descricao,
    valor,
    data_vencimento: vencimento,
    data_pagamento: dataPagamento || null,
    status
  };
  
  try {
    const endpoint = tipo === 'receber' 
      ? `${API_URL}/vendas/contas-receber/${id}`
      : `${API_URL}/vendas/contas-pagar/${id}`;
    
    const response = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    
    if (response.ok) {
      mostrarAlerta('Lançamento atualizado com sucesso!', 'success');
      fecharModal('modal-editar-lancamento');
      await carregarLancamentosVenda();
    } else {
      const error = await response.json();
      mostrarAlerta(`Erro ao atualizar lançamento: ${error.error}`, 'error');
    }
  } catch (error) {
    mostrarAlerta(`Erro ao atualizar lançamento: ${error.message}`, 'error');
  }
});

document.getElementById('pagamento-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const tipo = document.getElementById('pagamento-tipo').value;
  const contaId = document.getElementById('pagamento-conta-id').value;
  const metodo = document.getElementById('pagamento-metodo').value;
  const data = document.getElementById('pagamento-data').value;
  const observacao = document.getElementById('pagamento-observacao').value;
  const comprovanteUrl = document.getElementById('pagamento-comprovante').value;
  const tipoLiquidacao = document.getElementById('pagamento-tipo-liquidacao').value;
  const valorTotal = parseFloat(document.getElementById('pagamento-valor-numerico').value);
  const contaBancariaId = document.getElementById('pagamento-conta-bancaria').value;
  
  if (!contaBancariaId) {
    mostrarAlerta('Selecione a conta bancária', 'error');
    return;
  }
  
  let metadata = {};
  
  if (metodo === 'pix') {
    metadata = {
      chave_pix: document.getElementById('pix-chave').value,
      e2e_id: document.getElementById('pix-e2e').value
    };
  } else if (metodo === 'cartao') {
    metadata = {
      bandeira: document.getElementById('cartao-bandeira').value,
      nsu: document.getElementById('cartao-nsu').value,
      mdr: document.getElementById('cartao-mdr').value
    };
  } else if (metodo === 'boleto') {
    metadata = {
      codigo_boleto: document.getElementById('boleto-codigo').value
    };
  }
  
  const endpoint = tipo === 'receber' 
    ? `/api/vendas/contas-receber/${contaId}/pagamento`
    : `/api/vendas/contas-pagar/${contaId}/pagamento`;
  
  const campo_data = tipo === 'receber' ? 'data_recebimento' : 'data_pagamento';
  
  const body = {
    [campo_data]: data,
    metodo_pagamento: metodo,
    pagamento_metadata: metadata,
    observacao: observacao,
    usuario_baixa: 'sistema',
    conta_bancaria_id: parseInt(contaBancariaId)
  };
  
  if (tipoLiquidacao === 'parcial') {
    const valorParcial = parseFloat(document.getElementById('pagamento-valor-parcial').value);
    
    if (!valorParcial || valorParcial <= 0) {
      mostrarAlerta('Informe o valor pago no pagamento parcial', 'error');
      return;
    }
    
    if (valorParcial >= valorTotal) {
      mostrarAlerta('Para pagamento total, selecione "Pagamento Total"', 'error');
      return;
    }
    
    body.pagamento_parcial = true;
    body.valor_pago = valorParcial;
  } else {
    body.pagamento_parcial = false;
  }
  
  if (comprovanteUrl) {
    body.comprovante_url = comprovanteUrl;
  }
  
  try {
    const response = await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    
    if (response.ok) {
      const result = await response.json();
      if (result.nova_conta_criada) {
        mostrarAlerta(`✅ Pagamento parcial lançado! Nova conta criada com saldo de R$ ${result.saldo_restante.toFixed(2)}`, 'success');
      } else {
        mostrarAlerta('Pagamento lançado com sucesso!', 'success');
      }
      fecharModal('modal-pagamento');
      if (typeof carregarLancamentosVenda === 'function') {
        carregarLancamentosVenda();
      }
      if (typeof carregarProjecao === 'function') {
        setTimeout(carregarProjecao, 500);
      }
    } else {
      const error = await response.json();
      mostrarAlerta(`Erro ao lançar pagamento: ${error.error}`, 'error');
    }
  } catch (error) {
    mostrarAlerta(`Erro ao lançar pagamento: ${error.message}`, 'error');
  }
});

let vendaAtualId = null;

window.trocarAbaFinanceiro = function(aba) {
  const tabReceber = document.getElementById('tab-receber');
  const tabPagar = document.getElementById('tab-pagar');
  const contentReceber = document.getElementById('contas-receber-content');
  const contentPagar = document.getElementById('contas-pagar-content');
  
  if (aba === 'receber') {
    tabReceber.style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
    tabReceber.style.color = 'white';
    tabPagar.style.background = '#f7fafc';
    tabPagar.style.color = '#64748b';
    contentReceber.style.display = 'block';
    contentPagar.style.display = 'none';
    carregarContasReceber();
  } else {
    tabPagar.style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
    tabPagar.style.color = 'white';
    tabReceber.style.background = '#f7fafc';
    tabReceber.style.color = '#64748b';
    contentPagar.style.display = 'block';
    contentReceber.style.display = 'none';
    carregarContasPagar();
  }
};

window.trocarAba = async function(aba) {
  if (aba === 'comissoes' && vendaAtualId) {
    try {
      const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/contratos/status`, {
        credentials: 'include'
      });
      const data = await response.json();
      
      if (!data.contratos_completos) {
        mostrarAlerta('⚠️ Complete o upload dos contratos antes de cadastrar comissões', 'warning');
        return;
      }
    } catch (error) {
      console.error('Erro ao verificar contratos:', error);
    }
  }
  
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.remove('active');
    btn.style.background = 'transparent';
    btn.style.color = '#64748b';
    btn.style.boxShadow = 'none';
  });
  
  document.querySelectorAll('.tab-content').forEach(content => {
    content.style.display = 'none';
  });
  
  const btnAtivo = document.querySelector(`[data-tab="${aba}"]`);
  if (btnAtivo) {
    btnAtivo.classList.add('active');
    btnAtivo.style.background = 'white';
    btnAtivo.style.color = '#2563eb';
    btnAtivo.style.boxShadow = '0 -2px 8px rgba(0,0,0,0.05)';
  }
  
  const contentAtivo = document.getElementById(`tab-${aba}`);
  if (contentAtivo) {
    contentAtivo.style.display = 'block';
  }
  
  if (aba === 'lancamentos' && vendaAtualId) {
    carregarLancamentosVenda();
  }
  
  if (aba === 'tarefas' && vendaAtualId) {
    carregarTarefasVenda();
  }
  
  if (aba === 'comissoes' && vendaAtualId) {
    carregarComissoesVenda();
  }
  
  if (aba === 'anexos' && vendaAtualId) {
    carregarAnexos();
  }
};

function criarResumoServicos(itens) {
  const servicosPorTipo = {};
  
  itens.forEach(item => {
    const tipo = item.tipo_servico || 'Não especificado';
    if (!servicosPorTipo[tipo]) {
      servicosPorTipo[tipo] = [];
    }
    servicosPorTipo[tipo].push(item);
  });
  
  return Object.entries(servicosPorTipo).map(([tipo, items]) => `
    <div style="margin-bottom: 12px;">
      <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
        ${tipo} (${items.length} ${items.length === 1 ? 'item' : 'itens'})
      </div>
      <div style="font-size: 12px; color: #718096; padding-left: 12px;">
        ${items.map(i => `• ${i.descricao}`).join('<br>')}
      </div>
    </div>
  `).join('');
}

function calcularPeriodoViagem(itens) {
  if (!itens || itens.length === 0) return null;
  
  const datas = [];
  itens.forEach(item => {
    if (item.data_inicio) datas.push(new Date(item.data_inicio));
    if (item.data_fim) datas.push(new Date(item.data_fim));
  });
  
  if (datas.length === 0) return null;
  
  const dataMinima = new Date(Math.min(...datas));
  const dataMaxima = new Date(Math.max(...datas));
  
  if (dataMinima.getTime() === dataMaxima.getTime()) {
    return dataMinima.toLocaleDateString('pt-BR');
  }
  
  return `${dataMinima.toLocaleDateString('pt-BR')} até ${dataMaxima.toLocaleDateString('pt-BR')}`;
}

async function carregarResumoLucratividade(vendaId, venda) {
  try {
    const comissoesRes = await fetch(`${API_URL}/vendas/${vendaId}/comissoes`);
    const comissoes = comissoesRes.ok ? await comissoesRes.json() : [];
    
    const taxasRes = await fetch(`${API_URL}/vendas/${vendaId}/taxas-cartao`);
    const taxasData = taxasRes.ok ? await taxasRes.json() : { total: 0 };
    
    const lucroBruto = parseFloat(venda.markup_valor || 0);
    const totalVenda = parseFloat(venda.total_venda || 0);
    const totalComissoes = comissoes.reduce((sum, c) => sum + parseFloat(c.valor_calculado || 0), 0);
    const totalTaxas = parseFloat(taxasData.total || 0);
    const lucroLiquido = lucroBruto - totalComissoes - totalTaxas;
    const margemLucro = totalVenda > 0 ? (lucroBruto / totalVenda * 100) : 0;
    
    const resumoContainer = document.getElementById('resumo-lucratividade');
    resumoContainer.innerHTML = `
      <div style="background: #f7fafc; padding: 10px 16px; border-radius: 6px; border: 1px solid #e2e8f0; display: flex; align-items: center; gap: 16px; font-size: 13px;">
        <span style="color: #718096;">💰 Lucro Bruto: <strong style="color: #2d3748;">R$ ${lucroBruto.toFixed(2)}</strong></span>
        <span style="color: #718096;">👥 Comissões: <strong style="color: #e53e3e;">R$ ${totalComissoes.toFixed(2)}</strong></span>
        ${totalTaxas > 0 ? `<span style="color: #718096;">💳 Taxas Cartão: <strong style="color: #e53e3e;">R$ ${totalTaxas.toFixed(2)}</strong></span>` : ''}
        <span style="color: #718096;">✨ Lucro Líquido: <strong style="color: ${lucroLiquido >= 0 ? '#48bb78' : '#e53e3e'};">R$ ${lucroLiquido.toFixed(2)}</strong></span>
        <span style="color: #718096;">📊 Margem: <strong style="color: #2d3748;">${margemLucro.toFixed(2)}%</strong></span>
      </div>
    `;
  } catch (error) {
    console.error('Erro ao carregar resumo de lucratividade:', error);
  }
}

window.verDetalhes = async function(vendaId) {
  vendaAtualId = vendaId;
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaId}`);
    if (!response.ok) throw new Error('Erro ao carregar venda');
    
    const venda = await response.json();
    
    document.getElementById('titulo-detalhes-venda').textContent = `Venda ${venda.numero_venda}`;
    
    const periodoViagem = calcularPeriodoViagem(venda.itens || []);
    
    const conteudoInfo = document.getElementById('conteudo-info');
    conteudoInfo.innerHTML = `
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px;">
        <div style="padding: 16px; background: #f7fafc; border-radius: 8px;">
          <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Status</div>
          <div style="font-size: 16px; font-weight: 600; color: #2d3748;">${formatarStatus(venda.status)}</div>
        </div>
        <div style="padding: 16px; background: #f7fafc; border-radius: 8px;">
          <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Cliente</div>
          <div style="font-size: 16px; font-weight: 600; color: #2d3748;">
            ${venda.pagante_nome || 'N/A'}
            ${venda.pagante_data_nascimento ? `<span style="font-size: 13px; color: #718096; font-weight: 400; margin-left: 8px;">(${calcularIdade(venda.pagante_data_nascimento)} anos)</span>` : ''}
          </div>
        </div>
        <div style="padding: 16px; background: #f7fafc; border-radius: 8px;">
          <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Valor Total</div>
          <div style="font-size: 16px; font-weight: 600; color: #48bb78;">R$ ${parseFloat(venda.total_venda || 0).toFixed(2)}</div>
        </div>
        <div style="padding: 16px; background: #f7fafc; border-radius: 8px;">
          <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Período da Viagem</div>
          <div style="font-size: 16px; font-weight: 600; color: #2d3748;">${formatarPeriodoViagem(venda)}</div>
        </div>
      </div>
      
      <div style="margin-top: 24px;">
        <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 12px;">Resumo dos Serviços</h3>
        <div style="background: #f7fafc; padding: 16px; border-radius: 8px;">
          ${venda.itens && venda.itens.length > 0 
            ? criarResumoServicos(venda.itens)
            : '<p style="color: #718096; margin: 0;">Nenhum serviço contratado.</p>'
          }
        </div>
      </div>
      
      <div style="margin-top: 24px;">
        <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 12px;">Resumo Financeiro</h3>
        <div style="background: #f7fafc; padding: 16px; border-radius: 8px;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span>Subtotal:</span>
            <strong>R$ ${parseFloat(venda.subtotal || 0).toFixed(2)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span>Desconto:</span>
            <strong style="color: #f56565;">- R$ ${parseFloat(venda.desconto_valor || 0).toFixed(2)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span>Fee Agência:</span>
            <strong>R$ ${parseFloat(venda.fee_agencia || 0).toFixed(2)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; padding-top: 8px; border-top: 2px solid #e2e8f0;">
            <span style="font-size: 18px; font-weight: 600;">Total:</span>
            <strong style="font-size: 18px; color: #48bb78;">R$ ${parseFloat(venda.total_venda || 0).toFixed(2)}</strong>
          </div>
        </div>
      </div>
      
      <div id="secao-contratos" style="margin-top: 24px;">
        <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 12px;">📋 Contratos (Obrigatório para Comissões)</h3>
        <div style="background: #f7fafc; padding: 16px; border-radius: 8px;">
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 12px;">
            <div>
              <div style="font-weight: 600; color: #2d3748; margin-bottom: 8px;">📄 Contrato Agência</div>
              <div id="status-contrato-agencia"></div>
            </div>
            <div id="col-contrato-fornecedor">
              <div style="font-weight: 600; color: #2d3748; margin-bottom: 8px;">📄 Contrato Fornecedor</div>
              <div id="status-contrato-fornecedor"></div>
            </div>
          </div>
          <div id="status-geral-contratos"></div>
        </div>
      </div>
    `;
    
    carregarStatusContratos(venda.id, venda);
    
    function formatarDataSegura(dataStr) {
      if (!dataStr) return null;
      
      const dataStr2 = String(dataStr);
      if (dataStr2.includes('T')) {
        return new Date(dataStr2).toLocaleDateString('pt-BR');
      }
      return new Date(dataStr2 + 'T00:00:00').toLocaleDateString('pt-BR');
    }
    
    function obterPeriodoItem(item) {
      const campos = item.campos_especificos || {};
      
      if (item.tipo_servico === 'hotel' && campos.data_checkin && campos.data_checkout) {
        const checkin = formatarDataSegura(campos.data_checkin);
        const checkout = formatarDataSegura(campos.data_checkout);
        if (checkin && checkout) {
          return `${checkin} a ${checkout}`;
        }
      }
      
      if (item.tipo_servico === 'aereo' && campos.voos && campos.voos.length > 0) {
        const primeiroVoo = campos.voos[0];
        const ultimoVoo = campos.voos[campos.voos.length - 1];
        if (primeiroVoo.data_partida) {
          const dataIda = formatarDataSegura(primeiroVoo.data_partida);
          if (ultimoVoo.data_chegada && ultimoVoo !== primeiroVoo) {
            const dataVolta = formatarDataSegura(ultimoVoo.data_chegada);
            if (dataIda && dataVolta) {
              return `${dataIda} a ${dataVolta}`;
            }
          }
          return dataIda;
        }
      }
      
      if ((item.tipo_servico === 'transfer' || item.tipo_servico === 'ingresso') && campos.data_servico) {
        return formatarDataSegura(campos.data_servico);
      }
      
      if (item.tipo_servico === 'Aluguel de Carro' && campos.data_retirada && campos.data_devolucao) {
        const retirada = formatarDataSegura(campos.data_retirada);
        const devolucao = formatarDataSegura(campos.data_devolucao);
        if (retirada && devolucao) {
          return `${retirada} a ${devolucao}`;
        }
      }
      
      return null;
    }
    
    function obterPassageirosItem(item, todosPassageiros) {
      const passageirosIds = item.passageiros_vinculados || [];
      if (passageirosIds.length === 0) return null;
      
      const passageiros = passageirosIds
        .map(id => todosPassageiros.find(p => p.id === id))
        .filter(p => p)
        .map(p => p.nome);
      
      return passageiros.length > 0 ? passageiros.join(', ') : null;
    }
    
    const conteudoItens = document.getElementById('conteudo-itens');
    conteudoItens.innerHTML = `
      <div style="display: flex; justify-content: flex-end; margin-bottom: 16px;">
        <button onclick="abrirMenuIncluirServico()" style="padding: 10px 20px; background: #4299e1; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 8px;">
          <span style="font-size: 18px;">+</span> Incluir Serviço
        </button>
      </div>
      <div id="itens-lista-draggable">
        ${venda.itens && venda.itens.length > 0
          ? venda.itens.map((item, index) => {
              const periodo = obterPeriodoItem(item);
              const passageiros = obterPassageirosItem(item, venda.passageiros || []);
              
              // Calcular valores por pessoa e grupo
              const qtdPassageiros = item.quantidade || 1;
              const totalVenda = parseFloat(item.total_venda || 0);
              const totalCusto = parseFloat(item.total_custo || 0);
              const totalLucro = totalVenda - totalCusto;
              
              const vendaPorPessoa = totalVenda / qtdPassageiros;
              const custoPorPessoa = totalCusto / qtdPassageiros;
              const lucroPorPessoa = totalLucro / qtdPassageiros;
              
              return `
              <div class="item-draggable" draggable="true" data-item-id="${item.id}" style="padding: 16px; background: #f7fafc; border-radius: 8px; margin-bottom: 12px; cursor: move; transition: all 0.2s;">
                <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px;">
                  <div style="display: flex; align-items: center; gap: 12px; flex: 1;">
                    <div style="cursor: grab; color: #718096; font-size: 20px; user-select: none;" class="drag-handle">⋮⋮</div>
                    <div style="flex: 1;">
                      <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">${item.descricao}</div>
                      <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">${item.fornecedor_nome || 'Sem fornecedor'} • ${item.tipo_servico}</div>
                      ${periodo ? `<div style="font-size: 12px; color: #4299e1; margin-bottom: 4px;">📅 ${periodo}</div>` : ''}
                      ${passageiros ? `<div style="font-size: 12px; color: #805ad5;">👤 ${passageiros}</div>` : ''}
                    </div>
                  </div>
                </div>
                
                <!-- Cálculos Detalhados -->
                <div style="background: white; border-radius: 6px; padding: 12px; margin-bottom: 12px; border: 1px solid #e2e8f0;">
                  <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; font-size: 12px;">
                    <!-- Coluna Total -->
                    <div>
                      <div style="color: #718096; font-weight: 600; margin-bottom: 8px; border-bottom: 2px solid #e2e8f0; padding-bottom: 4px;">💰 TOTAL</div>
                      <div style="margin-bottom: 6px;">
                        <span style="color: #718096;">Por Pessoa:</span>
                        <div style="font-weight: 600; color: #4299e1;">R$ ${vendaPorPessoa.toFixed(2)}</div>
                      </div>
                      <div>
                        <span style="color: #718096;">Grupo (${qtdPassageiros}):</span>
                        <div style="font-weight: 600; color: #4299e1; font-size: 14px;">R$ ${totalVenda.toFixed(2)}</div>
                      </div>
                    </div>
                    
                    <!-- Coluna Lucro -->
                    <div>
                      <div style="color: #718096; font-weight: 600; margin-bottom: 8px; border-bottom: 2px solid #e2e8f0; padding-bottom: 4px;">📈 LUCRO</div>
                      <div style="margin-bottom: 6px;">
                        <span style="color: #718096;">Por Pessoa:</span>
                        <div style="font-weight: 600; color: ${lucroPorPessoa >= 0 ? '#48bb78' : '#f56565'};">R$ ${lucroPorPessoa.toFixed(2)}</div>
                      </div>
                      <div>
                        <span style="color: #718096;">Grupo (${qtdPassageiros}):</span>
                        <div style="font-weight: 600; color: ${totalLucro >= 0 ? '#48bb78' : '#f56565'}; font-size: 14px;">R$ ${totalLucro.toFixed(2)}</div>
                      </div>
                    </div>
                    
                    <!-- Coluna Custo -->
                    <div>
                      <div style="color: #718096; font-weight: 600; margin-bottom: 8px; border-bottom: 2px solid #e2e8f0; padding-bottom: 4px;">💸 CUSTO</div>
                      <div style="margin-bottom: 6px;">
                        <span style="color: #718096;">Por Pessoa:</span>
                        <div style="font-weight: 600; color: #e53e3e;">R$ ${custoPorPessoa.toFixed(2)}</div>
                      </div>
                      <div>
                        <span style="color: #718096;">Grupo (${qtdPassageiros}):</span>
                        <div style="font-weight: 600; color: #e53e3e; font-size: 14px;">R$ ${totalCusto.toFixed(2)}</div>
                      </div>
                    </div>
                  </div>
                </div>
                
                <div style="display: flex; justify-content: flex-end; align-items: center;">
                  <div style="display: flex; gap: 8px;">
                    <button onclick="visualizarItem(${item.id})" style="padding: 6px 12px; background: #4299e1; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">👁️ Ver</button>
                    <button onclick="editarItem(${item.id})" style="padding: 6px 12px; background: #48bb78; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">✏️ Editar</button>
                    <button onclick="excluirItem(${item.id})" style="padding: 6px 12px; background: #ef4444; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">🗑️ Excluir</button>
                  </div>
                </div>
              </div>
            `;
          }).join('')
          : '<p style="color: #718096;">Nenhum item cadastrado.</p>'
        }
      </div>
    `;
    
    if (venda.itens && venda.itens.length > 0) {
      inicializarDragAndDropItens();
    }
    
    const conteudoHistorico = document.getElementById('conteudo-historico');
    conteudoHistorico.innerHTML = venda.historico && venda.historico.length > 0
      ? `<div style="border-left: 3px solid #4299e1; padding-left: 16px;">
          ${venda.historico.map(h => `
            <div style="margin-bottom: 16px;">
              <div style="font-weight: 600; color: #2d3748;">${formatarStatus(h.status_novo)}</div>
              <div style="font-size: 12px; color: #718096;">${new Date(h.created_at).toLocaleString('pt-BR')}</div>
              ${h.observacao ? `<div style="font-size: 14px; color: #4a5568; margin-top: 4px;">${h.observacao}</div>` : ''}
            </div>
          `).join('')}
        </div>`
      : '<p style="color: #718096;">Sem histórico de status.</p>';
    
    const confirmarVendaContainer = document.getElementById('confirmar-venda-container');
    if (venda.status === 'cotacao' && venda.itens && venda.itens.length > 0) {
      confirmarVendaContainer.style.display = 'block';
    } else {
      confirmarVendaContainer.style.display = 'none';
    }
    
    await carregarResumoLucratividade(vendaId, venda);
    
    const usuarioLogado = JSON.parse(localStorage.getItem('usuario') || '{}');
    const ehDiretor = usuarioLogado.cargo === 'diretor';
    const vendaAuditada = venda.auditada === true;
    
    const btnEditar = document.getElementById('btn-editar-reserva');
    const btnAuditar = document.getElementById('btn-auditar');
    const btnDesauditar = document.getElementById('btn-desauditar');
    const btnCancelar = document.getElementById('btn-cancelar-venda');
    
    if (vendaAuditada) {
      const tituloHeader = document.querySelector('#detalhes-venda-page .header h1');
      if (tituloHeader && !tituloHeader.textContent.includes('AUDITADA')) {
        tituloHeader.innerHTML = `${tituloHeader.textContent} <span style="background: #2563eb; color: white; padding: 4px 12px; border-radius: 6px; font-size: 14px; margin-left: 12px;">🔒 AUDITADA</span>`;
      }
      
      if (!ehDiretor) {
        if (btnEditar) btnEditar.style.display = 'none';
        if (btnCancelar) btnCancelar.style.display = 'none';
        const botoesItem = document.querySelectorAll('#conteudo-itens button[onclick*="editarItem"], #conteudo-itens button[onclick*="excluirItem"], #conteudo-itens button[onclick*="abrirMenuIncluirServico"]');
        botoesItem.forEach(btn => btn.style.display = 'none');
      }
      
      if (btnAuditar) btnAuditar.style.display = 'none';
      if (btnDesauditar) btnDesauditar.style.display = ehDiretor ? 'inline-block' : 'none';
    } else {
      if (btnEditar) btnEditar.style.display = 'inline-block';
      if (btnCancelar) btnCancelar.style.display = 'inline-block';
      if (btnAuditar) btnAuditar.style.display = ehDiretor ? 'inline-block' : 'none';
      if (btnDesauditar) btnDesauditar.style.display = 'none';
    }
    
    trocarAba('info');
    showPage('detalhes-venda');
    aplicarPermissoesLancamentos();
    
  } catch (error) {
    alert('Erro ao carregar detalhes da venda: ' + error.message);
  }
};

window.editarReserva = async function() {
  if (!vendaAtualId) return;
  
  try {
    const [vendaResp, clientesResp, usuariosResp, canaisResp] = await Promise.all([
      fetch(`${API_URL}/vendas/${vendaAtualId}`),
      fetch(`${API_URL}/pessoas`),
      fetch(`${API_URL}/usuarios`),
      fetch(`${API_URL}/canais`)
    ]);
    
    const venda = await vendaResp.json();
    const clientes = await clientesResp.json();
    const usuarios = await usuariosResp.json();
    const canais = await canaisResp.json();
    
    // Inicializar ou atualizar autocomplete de edição
    if (!autocompleteClienteEdicao) {
      autocompleteClienteEdicao = criarAutocompleteCliente('edit-pagante', clientes, (cliente) => {
        console.log('Cliente selecionado na edição:', cliente);
      });
    } else {
      autocompleteClienteEdicao.setClientes(clientes);
    }
    
    // Setar cliente atual
    const clienteAtual = clientes.find(c => c.id === venda.pagante_id);
    if (clienteAtual) {
      autocompleteClienteEdicao.setCliente(clienteAtual);
    }
    
    const vendedorSelect = document.getElementById('edit-vendedor');
    vendedorSelect.innerHTML = '<option value="">Selecione o vendedor...</option>';
    usuarios.forEach(u => {
      const option = document.createElement('option');
      option.value = u.id;
      option.textContent = u.nome;
      if (u.id === venda.vendedor_id) option.selected = true;
      vendedorSelect.appendChild(option);
    });
    
    const canalSelect = document.getElementById('edit-canal');
    canalSelect.innerHTML = '<option value="">Selecione...</option>';
    canais.forEach(canal => {
      const option = document.createElement('option');
      option.value = canal.id;
      option.textContent = canal.nome;
      if (canal.id === venda.canal_venda_id) option.selected = true;
      canalSelect.appendChild(option);
    });
    
    document.getElementById('edit-tarifa-reembolsavel').value = venda.tarifa_reembolsavel || 'reembolsavel';
    document.getElementById('edit-data-inicio').value = venda.data_inicio_viagem ? venda.data_inicio_viagem.split('T')[0] : '';
    document.getElementById('edit-data-fim').value = venda.data_fim_viagem ? venda.data_fim_viagem.split('T')[0] : '';
    document.getElementById('edit-desconto-percentual').value = venda.desconto_percentual ?? '';
    document.getElementById('edit-desconto-valor').value = venda.desconto_valor ?? '';
    document.getElementById('edit-fee-agencia').value = venda.fee_agencia ?? '';
    document.getElementById('edit-acrescimo').value = venda.acrescimo_valor ?? '';
    document.getElementById('edit-validade-proposta').value = venda.validade_proposta ? venda.validade_proposta.split('T')[0] : '';
    document.getElementById('edit-observacoes').value = venda.observacoes || '';
    
    document.getElementById('modal-editar-reserva').style.display = 'flex';
  } catch (error) {
    mostrarAlerta('Erro ao carregar dados para edição: ' + error.message, 'error');
  }
};

window.salvarEdicaoReserva = async function(event) {
  event.preventDefault();
  
  if (!vendaAtualId) return;
  
  try {
    // Obter cliente selecionado do autocomplete de edição
    const clienteSelecionadoEdicao = autocompleteClienteEdicao?.getClienteSelecionado();
    if (!clienteSelecionadoEdicao || !clienteSelecionadoEdicao.id) {
      mostrarAlerta('Por favor, selecione um cliente válido', 'warning');
      return;
    }

    const descontoPercentual = document.getElementById('edit-desconto-percentual').value;
    const descontoValor = document.getElementById('edit-desconto-valor').value;
    const canalValue = document.getElementById('edit-canal').value;
    const feeAgencia = document.getElementById('edit-fee-agencia').value;
    const acrescimoValor = document.getElementById('edit-acrescimo').value;
    
    const body = {
      pagante_id: parseInt(clienteSelecionadoEdicao.id),
      vendedor_id: parseInt(document.getElementById('edit-vendedor').value),
      canal_venda_id: canalValue ? parseInt(canalValue) : null,
      tarifa_reembolsavel: document.getElementById('edit-tarifa-reembolsavel').value,
      data_inicio_viagem: document.getElementById('edit-data-inicio').value || null,
      data_fim_viagem: document.getElementById('edit-data-fim').value || null,
      desconto_percentual: descontoPercentual ? parseFloat(descontoPercentual) : null,
      desconto_valor: descontoValor ? parseFloat(descontoValor) : null,
      fee_agencia: feeAgencia ? parseFloat(feeAgencia) : null,
      acrescimo_valor: acrescimoValor ? parseFloat(acrescimoValor) : null,
      validade_proposta: document.getElementById('edit-validade-proposta').value || null,
      observacoes: document.getElementById('edit-observacoes').value || null
    };
    
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao atualizar venda');
    }
    
    fecharModal('modal-editar-reserva');
    mostrarAlerta('Reserva atualizada com sucesso!', 'success');
    await verDetalhes(vendaAtualId);
    
  } catch (error) {
    mostrarAlerta('Erro ao salvar alterações: ' + error.message, 'error');
  }
};

window.gerarContrato = async function() {
  if (!vendaAtualId) return;
  
  abrirModalContrato(`/contrato.html?id=${vendaAtualId}`);
};

window.auditarVenda = async function() {
  if (!vendaAtualId) return;
  
  if (!confirm('🔒 Tem certeza que deseja AUDITAR esta venda?\n\nApós auditada, o vendedor NÃO poderá mais editar:\n• Dados da venda\n• Itens/serviços\n• Valores\n• Anexos\n\nApenas diretores poderão desfazer a auditoria.')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/auditar`, {
      method: 'POST'
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao auditar venda');
    }
    
    const result = await response.json();
    mostrarAlerta(result.message || 'Venda auditada com sucesso!', 'success');
    await verDetalhes(vendaAtualId);
  } catch (error) {
    mostrarAlerta('Erro ao auditar venda: ' + error.message, 'error');
  }
};

window.desauditarVenda = async function() {
  if (!vendaAtualId) return;
  
  if (!confirm('🔓 Tem certeza que deseja DESFAZER a auditoria desta venda?\n\nIsso permitirá que o vendedor volte a editar todos os campos.')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/desauditar`, {
      method: 'POST'
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao desauditar venda');
    }
    
    const result = await response.json();
    mostrarAlerta(result.message || 'Venda desauditada com sucesso!', 'success');
    await verDetalhes(vendaAtualId);
  } catch (error) {
    mostrarAlerta('Erro ao desauditar venda: ' + error.message, 'error');
  }
};

function validarDadosContrato_LEGACY() {
  if (!vendaContratoAtual) return;
  
  const problemas = [];
  const venda = vendaContratoAtual;
  
  if (!venda.pagante_nome || !venda.pagante_cpf_cnpj) {
    problemas.push('• Contratante sem nome ou CPF/CNPJ');
  }
  
  if (!venda.passageiros || venda.passageiros.length === 0) {
    problemas.push('• Nenhum passageiro cadastrado');
  } else {
    const passageirosSemDoc = venda.passageiros.filter(p => !p.documento_numero || !p.data_nascimento);
    if (passageirosSemDoc.length > 0) {
      problemas.push(`• ${passageirosSemDoc.length} passageiro(s) sem documento ou data de nascimento`);
    }
  }
  
  if (!venda.itens || venda.itens.length === 0) {
    problemas.push('• Nenhum item/serviço contratado');
  }
  
  const validacoesContainer = document.getElementById('validacoes-container');
  const validacoesLista = document.getElementById('validacoes-lista');
  const btnImprimir = document.getElementById('btn-imprimir-contrato');
  
  if (problemas.length === 0) {
    validacoesContainer.style.display = 'none';
    btnImprimir.disabled = false;
    btnImprimir.style.cursor = 'pointer';
    btnImprimir.style.opacity = '1';
  } else {
    validacoesContainer.style.display = 'block';
    validacoesLista.innerHTML = problemas.join('<br>');
    btnImprimir.disabled = true;
    btnImprimir.style.cursor = 'not-allowed';
    btnImprimir.style.opacity = '0.5';
  }
}

function atualizarPreviewContrato() {
  if (!vendaContratoAtual) return;
  
  const venda = vendaContratoAtual;
  const opts = {
    cabecalho: document.getElementById('opt-cabecalho').checked,
    contratante: document.getElementById('opt-contratante').checked,
    passageiros: document.getElementById('opt-passageiros').checked,
    itens: document.getElementById('opt-itens').checked,
    financeiro: document.getElementById('opt-financeiro').checked,
    condicoes: document.getElementById('opt-condicoes').checked,
    assinaturas: document.getElementById('opt-assinaturas').checked,
    fonte: document.getElementById('opt-fonte').value,
    detalhes: document.getElementById('opt-detalhes').checked
  };
  
  const preview = document.getElementById('preview-contrato');
  const fontSize = opts.fonte === 'maior' ? '14px' : '12px';
  
  let html = `<style>
    @media print {
      body {
        margin: 0;
        background: #fff !important;
      }

      body *:not(#modal-contrato):not(#modal-contrato *) {
        display: none !important;
      }

      #modal-contrato {
        position: static !important;
        inset: auto !important;
        width: auto !important;
        height: auto !important;
        padding: 0 !important;
        background: transparent !important;
        box-shadow: none !important;
        display: block !important;
      }

      #modal-contrato > *:not(#preview-contrato) {
        display: none !important;
      }

      #preview-contrato {
        display: block !important;
        position: static !important;
        width: 210mm !important;
        min-height: 297mm !important;
        margin: 0 auto !important;
        padding: 20mm !important;
        background: #fff !important;
        box-shadow: none !important;
      }
    }
    .contrato-secao { margin-bottom: 24px; page-break-inside: avoid; background: white; }
    .contrato-titulo { font-size: 16px; font-weight: 700; color: #2d3748; margin-bottom: 12px; padding-bottom: 6px; border-bottom: 2px solid #4299e1; }
    .contrato-tabela { width: 100%; border-collapse: collapse; margin-top: 12px; }
    .contrato-tabela td { padding: 8px; border: 1px solid #e2e8f0; font-size: ${fontSize}; }
    .contrato-tabela td:first-child { background: #f7fafc; font-weight: 600; width: 35%; }
    .contrato-item { background: #f7fafc; padding: 12px; border-radius: 4px; margin-bottom: 12px; border-left: 4px solid #4299e1; }
    .contrato-texto { font-size: ${fontSize}; line-height: 1.6; color: #4a5568; }
  </style>`;
  
  if (opts.cabecalho) {
    html += `
      <div class="contrato-secao">
        <div style="text-align: center; border-bottom: 3px solid #4299e1; padding-bottom: 16px; margin-bottom: 16px;">
          <img src="/logo-mondial.png" alt="Mondial Turismo" style="max-width: 220px; height: auto; margin-bottom: 12px;">
          <p style="margin: 0; font-size: 11px; color: #718096;">Agência de Viagens CNPJ: XX.XXX.XXX/0001-XX</p>
          <p style="margin: 0; font-size: 11px; color: #718096;">contato@mondialturismo.com.br | (11) 1234-5678</p>
          <h2 style="margin: 16px 0 0 0; font-size: 18px; font-weight: 700; color: #4299e1;">CONTRATO & RECIBO - ${venda.numero_venda}</h2>
          <p style="margin: 4px 0 0 0; font-size: 11px; color: #718096;">${new Date().toLocaleDateString('pt-BR', {day: '2-digit', month: 'long', year: 'numeric'})}</p>
        </div>
      </div>
    `;
  }
  
  if (opts.contratante && venda.pagante_nome) {
    html += `
      <div class="contrato-secao">
        <div class="contrato-titulo">👤 CONTRATANTE</div>
        <table class="contrato-tabela">
          <tr><td>Nome/Razão Social</td><td>${venda.pagante_nome}</td></tr>
          <tr><td>CPF/CNPJ</td><td>${venda.pagante_cpf_cnpj || 'Não informado'}</td></tr>
          <tr><td>Data de Nascimento</td><td>${venda.pagante_data_nascimento ? new Date(venda.pagante_data_nascimento).toLocaleDateString('pt-BR') : 'Não informada'}</td></tr>
          <tr><td>Endereço</td><td>${venda.pagante_endereco || 'Não informado'}</td></tr>
          <tr><td>Telefone</td><td>${venda.pagante_telefone || 'Não informado'}</td></tr>
          <tr><td>E-mail</td><td>${venda.pagante_email || 'Não informado'}</td></tr>
        </table>
      </div>
    `;
  }
  
  if (opts.itens && venda.itens && venda.itens.length > 0) {
    html += `<div class="contrato-secao">
      <div class="contrato-titulo">📋 SERVIÇOS CONTRATADOS</div>`;
    
    venda.itens.forEach((item, idx) => {
      const icon = {
        'hotel': '🏨',
        'aereo': '✈️',
        'transfer': '🚐',
        'pacote': '📦',
        'ingresso': '🎫',
        'seguro': '🛡️',
        'taxa': '💰'
      }[item.tipo_servico] || '📍';
      
      const campos = item.campos_especificos || {};
      
      html += `
        <div class="contrato-item">
          <div style="font-weight: 700; font-size: 14px; margin-bottom: 8px; color: #2d3748;">
            ${icon} ${item.descricao}
          </div>
          <div class="contrato-texto">
            <strong>Fornecedor:</strong> ${item.fornecedor_nome || 'Não especificado'}<br>`;
      
      if (item.tipo_servico === 'transfer' && (campos.origem || campos.destino || campos.data_servico || campos.hora_servico)) {
        if (campos.origem) html += `<strong>Origem:</strong> ${campos.origem}<br>`;
        if (campos.destino) html += `<strong>Destino:</strong> ${campos.destino}<br>`;
        if (campos.data_servico) {
          const dataFormatada = new Date(campos.data_servico + 'T00:00:00').toLocaleDateString('pt-BR');
          html += `<strong>Data:</strong> ${dataFormatada}`;
          if (campos.hora_servico) html += ` às ${campos.hora_servico}`;
          html += '<br>';
        } else if (campos.hora_servico) {
          html += `<strong>Hora:</strong> ${campos.hora_servico}<br>`;
        }
      } else {
        html += `<strong>Tipo:</strong> ${item.tipo_servico}<br>`;
        if (item.data_inicio) {
          html += `<strong>Período:</strong> ${new Date(item.data_inicio).toLocaleDateString('pt-BR')} ${item.data_fim ? `até ${new Date(item.data_fim).toLocaleDateString('pt-BR')}` : ''}<br>`;
        }
      }
      
      html += `<strong>Valor:</strong> R$ ${parseFloat(item.total_venda || 0).toFixed(2).replace('.', ',')}
          </div>
        </div>
      `;
    });
    
    html += `</div>`;
  }
  
  if (opts.passageiros && venda.passageiros && venda.passageiros.length > 0) {
    html += `
      <div class="contrato-secao">
        <div class="contrato-titulo">👥 PASSAGEIROS</div>
        <table class="contrato-tabela">
          <tr style="background: #4299e1; color: white;">
            <td style="font-weight: 700;">Nome</td>
            <td style="font-weight: 700;">Documento</td>
            <td style="font-weight: 700;">Data Nascimento</td>
          </tr>
          ${venda.passageiros.map(p => `
            <tr>
              <td>${p.nome}</td>
              <td>${p.documento_tipo || '-'} ${p.documento_numero || 'Não informado'}</td>
              <td>${p.data_nascimento ? new Date(p.data_nascimento).toLocaleDateString('pt-BR') : 'Não informada'}</td>
            </tr>
          `).join('')}
        </table>
      </div>
    `;
  }
  
  if (opts.financeiro) {
    html += `
      <div class="contrato-secao">
        <div class="contrato-titulo">💰 RESUMO FINANCEIRO</div>
        <table class="contrato-tabela">
          <tr><td>Subtotal dos Serviços</td><td>R$ ${parseFloat(venda.subtotal || 0).toFixed(2).replace('.', ',')}</td></tr>
          <tr><td>Fee da Agência</td><td>R$ ${parseFloat(venda.fee_agencia || 0).toFixed(2).replace('.', ',')}</td></tr>
          <tr><td>Desconto</td><td style="color: #e53e3e;">- R$ ${parseFloat(venda.desconto_valor || 0).toFixed(2).replace('.', ',')}</td></tr>
          <tr style="background: #e6fffa; font-weight: 700;">
            <td>VALOR TOTAL</td>
            <td style="color: #38a169; font-size: 16px;">R$ ${parseFloat(venda.total_venda || 0).toFixed(2).replace('.', ',')}</td>
          </tr>
        </table>
      </div>
    `;
  }
  
  if (opts.condicoes) {
    html += `
      <div class="contrato-secao">
        <div class="contrato-titulo">📜 CONDIÇÕES E POLÍTICAS</div>
        <div class="contrato-texto" style="text-align: justify;">
    `;
    
    if (clausulasContratoAtivas && clausulasContratoAtivas.length > 0) {
      const porTopico = {};
      clausulasContratoAtivas.forEach(c => {
        if (!porTopico[c.topico]) porTopico[c.topico] = [];
        porTopico[c.topico].push(c);
      });
      
      Object.keys(porTopico).sort().forEach(topico => {
        html += `<p><strong>${topico}:</strong></p>`;
        porTopico[topico].forEach(clausula => {
          html += `<p>• ${clausula.texto}</p>`;
        });
      });
    } else {
      html += `
        <p><strong>Condições Gerais:</strong></p>
        <p>• O presente contrato rege-se pelas condições estabelecidas pelos fornecedores dos serviços contratados.</p>
        <p>• Todas as alterações estão sujeitas à disponibilidade e podem gerar custos adicionais.</p>
        <p>• O cancelamento deve ser solicitado por escrito e está sujeito às políticas de cada fornecedor.</p>
        <p>• Recomenda-se fortemente a contratação de seguro viagem.</p>
        <p>• A agência atua como intermediária entre o cliente e os fornecedores dos serviços.</p>
      `;
    }
    
    if (venda.observacoes) {
      html += `<p><strong>Observações:</strong> ${venda.observacoes}</p>`;
    }
    
    html += `
        </div>
      </div>
    `;
  }
  
  if (opts.assinaturas) {
    html += `
      <div class="contrato-secao" style="margin-top: 48px;">
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 40px;">
          <div style="text-align: center;">
            <div style="border-top: 2px solid #2d3748; padding-top: 8px; margin-top: 60px;">
              <strong>Cliente / Contratante</strong><br>
              <span style="font-size: 11px; color: #718096;">Data: ${new Date().toLocaleDateString('pt-BR')}</span>
            </div>
          </div>
          <div style="text-align: center;">
            <div style="border-top: 2px solid #2d3748; padding-top: 8px; margin-top: 60px;">
              <strong>Mondial Turismo</strong><br>
              <span style="font-size: 11px; color: #718096;">Data: ${new Date().toLocaleDateString('pt-BR')}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }
  
  preview.innerHTML = html;
  preview.style.fontSize = fontSize;
}

window.imprimirContrato = function() {
  window.print();
};

window.baixarPDFContrato = function() {
  alert('Função de download PDF em desenvolvimento.\n\nUse a opção "Imprimir" e selecione "Salvar como PDF" no diálogo de impressão.');
};

window.visualizarItem = async function(itemId) {
  if (!vendaAtualId) return;
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}`);
    if (!response.ok) throw new Error('Erro ao carregar venda');
    
    const venda = await response.json();
    const item = venda.itens.find(i => i.id === itemId);
    
    if (!item) {
      alert('Item não encontrado');
      return;
    }
    
    const modalHtml = `
      <div id="modal-visualizar-item" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000;">
        <div style="background: white; padding: 24px; border-radius: 8px; max-width: 600px; width: 90%; max-height: 80vh; overflow-y: auto;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
            <h2 style="margin: 0; font-size: 20px; color: #2d3748;">Detalhes do Serviço</h2>
            <button onclick="fecharModalVisualizarItem()" style="background: none; border: none; font-size: 24px; cursor: pointer; color: #718096;">&times;</button>
          </div>
          
          <div style="display: grid; gap: 16px;">
            <div style="padding: 12px; background: #f7fafc; border-radius: 4px;">
              <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Descrição</div>
              <div style="font-weight: 600; color: #2d3748;">${item.descricao}</div>
            </div>
            
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
              <div style="padding: 12px; background: #f7fafc; border-radius: 4px;">
                <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Tipo de Serviço</div>
                <div style="font-weight: 600; color: #2d3748;">${item.tipo_servico}</div>
              </div>
              
              <div style="padding: 12px; background: #f7fafc; border-radius: 4px;">
                <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Fornecedor</div>
                <div style="font-weight: 600; color: #2d3748;">${item.fornecedor_nome || 'N/A'}</div>
              </div>
            </div>
            
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
              <div style="padding: 12px; background: #f7fafc; border-radius: 4px;">
                <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Data Início</div>
                <div style="font-weight: 600; color: #2d3748;">${item.data_inicio ? new Date(item.data_inicio).toLocaleDateString('pt-BR') : 'N/A'}</div>
              </div>
              
              <div style="padding: 12px; background: #f7fafc; border-radius: 4px;">
                <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Data Fim</div>
                <div style="font-weight: 600; color: #2d3748;">${item.data_fim ? new Date(item.data_fim).toLocaleDateString('pt-BR') : 'N/A'}</div>
              </div>
            </div>
            
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
              <div style="padding: 12px; background: #f7fafc; border-radius: 4px;">
                <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Total Venda</div>
                <div style="font-weight: 600; color: #48bb78; font-size: 16px;">R$ ${parseFloat(item.total_venda || 0).toFixed(2)}</div>
              </div>
              
              <div style="padding: 12px; background: #f7fafc; border-radius: 4px;">
                <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Total Custo</div>
                <div style="font-weight: 600; color: #e53e3e; font-size: 16px;">R$ ${parseFloat(item.total_custo || 0).toFixed(2)}</div>
              </div>
            </div>
            
            ${item.observacoes ? `
              <div style="padding: 12px; background: #f7fafc; border-radius: 4px;">
                <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Observações Internas</div>
                <div style="color: #2d3748;">${item.observacoes}</div>
              </div>
            ` : ''}
          </div>
          
          <div style="margin-top: 20px; display: flex; justify-content: flex-end;">
            <button onclick="fecharModalVisualizarItem()" style="padding: 10px 20px; background: #e2e8f0; color: #2d3748; border: none; border-radius: 4px; cursor: pointer; font-size: 14px;">Fechar</button>
          </div>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHtml);
    
  } catch (error) {
    alert('Erro ao carregar item: ' + error.message);
  }
};

window.fecharModalVisualizarItem = function() {
  const modal = document.getElementById('modal-visualizar-item');
  if (modal) modal.remove();
};

window.abrirMenuIncluirServico = function() {
  const menuHtml = `
    <div id="menu-incluir-servico" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000;">
      <div style="background: white; padding: 24px; border-radius: 8px; max-width: 500px; width: 90%;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
          <h2 style="margin: 0; font-size: 20px; color: #2d3748;">Selecione o Tipo de Serviço</h2>
          <button onclick="fecharMenuIncluirServico()" style="background: none; border: none; font-size: 24px; cursor: pointer; color: #718096;">&times;</button>
        </div>
        
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px;">
          <button onclick="incluirServicoVenda('aereo')" style="padding: 16px; background: #f7fafc; border: 2px solid #e2e8f0; border-radius: 8px; cursor: pointer; text-align: left; transition: all 0.2s;" onmouseover="this.style.borderColor='#4299e1'; this.style.background='#ebf8ff'" onmouseout="this.style.borderColor='#e2e8f0'; this.style.background='#f7fafc'">
            <div style="font-size: 24px; margin-bottom: 8px;">✈️</div>
            <div style="font-weight: 600; color: #2d3748;">Aéreo</div>
          </button>
          
          <button onclick="incluirServicoVenda('hotel')" style="padding: 16px; background: #f7fafc; border: 2px solid #e2e8f0; border-radius: 8px; cursor: pointer; text-align: left; transition: all 0.2s;" onmouseover="this.style.borderColor='#4299e1'; this.style.background='#ebf8ff'" onmouseout="this.style.borderColor='#e2e8f0'; this.style.background='#f7fafc'">
            <div style="font-size: 24px; margin-bottom: 8px;">🏨</div>
            <div style="font-weight: 600; color: #2d3748;">Hotel</div>
          </button>
          
          <button onclick="incluirServicoVenda('transfer')" style="padding: 16px; background: #f7fafc; border: 2px solid #e2e8f0; border-radius: 8px; cursor: pointer; text-align: left; transition: all 0.2s;" onmouseover="this.style.borderColor='#4299e1'; this.style.background='#ebf8ff'" onmouseout="this.style.borderColor='#e2e8f0'; this.style.background='#f7fafc'">
            <div style="font-size: 24px; margin-bottom: 8px;">🚐</div>
            <div style="font-weight: 600; color: #2d3748;">Transfer</div>
          </button>
          
          <button onclick="incluirServicoVenda('pacote')" style="padding: 16px; background: #f7fafc; border: 2px solid #e2e8f0; border-radius: 8px; cursor: pointer; text-align: left; transition: all 0.2s;" onmouseover="this.style.borderColor='#4299e1'; this.style.background='#ebf8ff'" onmouseout="this.style.borderColor='#e2e8f0'; this.style.background='#f7fafc'">
            <div style="font-size: 24px; margin-bottom: 8px;">📦</div>
            <div style="font-weight: 600; color: #2d3748;">Pacote</div>
          </button>
          
          <button onclick="incluirServicoVenda('ingresso')" style="padding: 16px; background: #f7fafc; border: 2px solid #e2e8f0; border-radius: 8px; cursor: pointer; text-align: left; transition: all 0.2s;" onmouseover="this.style.borderColor='#4299e1'; this.style.background='#ebf8ff'" onmouseout="this.style.borderColor='#e2e8f0'; this.style.background='#f7fafc'">
            <div style="font-size: 24px; margin-bottom: 8px;">🎫</div>
            <div style="font-weight: 600; color: #2d3748;">Ingresso</div>
          </button>
          
          <button onclick="incluirServicoVenda('seguro')" style="padding: 16px; background: #f7fafc; border: 2px solid #e2e8f0; border-radius: 8px; cursor: pointer; text-align: left; transition: all 0.2s;" onmouseover="this.style.borderColor='#4299e1'; this.style.background='#ebf8ff'" onmouseout="this.style.borderColor='#e2e8f0'; this.style.background='#f7fafc'">
            <div style="font-size: 24px; margin-bottom: 8px;">🛡️</div>
            <div style="font-weight: 600; color: #2d3748;">Seguro</div>
          </button>
          
          <button onclick="incluirServicoVenda('aluguel-carro')" style="padding: 16px; background: #f7fafc; border: 2px solid #e2e8f0; border-radius: 8px; cursor: pointer; text-align: left; transition: all 0.2s;" onmouseover="this.style.borderColor='#4299e1'; this.style.background='#ebf8ff'" onmouseout="this.style.borderColor='#e2e8f0'; this.style.background='#f7fafc'">
            <div style="font-size: 24px; margin-bottom: 8px;">🚙</div>
            <div style="font-weight: 600; color: #2d3748;">Carro</div>
          </button>
          
          <button onclick="incluirServicoVenda('taxa')" style="padding: 16px; background: #f7fafc; border: 2px solid #e2e8f0; border-radius: 8px; cursor: pointer; text-align: left; transition: all 0.2s;" onmouseover="this.style.borderColor='#4299e1'; this.style.background='#ebf8ff'" onmouseout="this.style.borderColor='#e2e8f0'; this.style.background='#f7fafc'">
            <div style="font-size: 24px; margin-bottom: 8px;">💰</div>
            <div style="font-weight: 600; color: #2d3748;">Taxa</div>
          </button>
        </div>
      </div>
    </div>
  `;
  
  document.body.insertAdjacentHTML('beforeend', menuHtml);
};

window.fecharMenuIncluirServico = function() {
  const menu = document.getElementById('menu-incluir-servico');
  if (menu) menu.remove();
};

window.incluirServicoVenda = async function(tipo) {
  fecharMenuIncluirServico();
  
  itemAdicionandoAVenda = true;
  
  await carregarPassageirosVenda(vendaAtualId);
  
  abrirModalItem(tipo);
};

async function carregarPassageirosVenda(vendaId) {
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaId}`);
    if (!response.ok) throw new Error('Erro ao carregar venda');
    
    const venda = await response.json();
    passageiros = venda.passageiros || [];
  } catch (error) {
    console.error('Erro ao carregar passageiros:', error);
    passageiros = [];
  }
}

window.editarItem = async function(itemId) {
  if (!vendaAtualId) return;
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}`);
    if (!response.ok) throw new Error('Erro ao carregar venda');
    
    const venda = await response.json();
    const item = venda.itens.find(i => i.id === itemId);
    
    if (!item) {
      alert('Item não encontrado');
      return;
    }
    
    const tipoModal = item.tipo_servico;
    
    abrirModalItem(tipoModal);
    
    itemEditandoId = itemId;
    
    setTimeout(() => {
      document.getElementById('item-fornecedor').value = item.fornecedor_id || '';
      document.getElementById('item-descricao').value = item.descricao || '';
      document.getElementById('item-moeda').value = item.moeda_id || 1;
      document.getElementById('item-custo').value = item.custo_unitario || 0;
      document.getElementById('item-preco').value = item.preco_venda_unitario || 0;
      document.getElementById('item-observacoes').value = item.observacoes || '';
      
      const passageirosVinculados = item.passageiros_vinculados || item.passageiros || [];
      passageirosSelecionados = passageirosVinculados.map(id => {
        const pessoa = pessoas.find(p => p.id === id);
        return pessoa ? { id: pessoa.id, nome: pessoa.nome } : null;
      }).filter(p => p !== null);
      atualizarListaPassageirosSelecionados();
      
      switch(item.tipo_servico) {
        case 'aereo':
          if (document.getElementById('item-pnr')) document.getElementById('item-pnr').value = item.localizador_pnr || '';
          if (document.getElementById('item-cia')) document.getElementById('item-cia').value = item.cia_aerea || '';
          if (document.getElementById('item-family')) document.getElementById('item-family').value = item.family_tarifaria || '';
          if (document.getElementById('item-classe-reserva')) document.getElementById('item-classe-reserva').value = item.classe_reserva || '';
          if (document.getElementById('item-bilhetes')) document.getElementById('item-bilhetes').value = item.bilhetes_eletronicos || '';
          
          const voos = item.voos || item.trechos || [];
          console.log('[DEBUG] Carregando voos para edição:', voos);
          
          const trechosContainer = document.getElementById('trechos-container');
          if (voos.length > 0 && trechosContainer) {
            trechosContainer.innerHTML = '';
            voos.forEach(voo => {
              adicionarTrecho(voo);
            });
          }
          
          if (document.getElementById('item-franquia-mao')) document.getElementById('item-franquia-mao').value = item.franquia_mao || '';
          if (document.getElementById('item-franquia-porao')) document.getElementById('item-franquia-porao').value = item.franquia_porao || '';
          if (document.getElementById('item-assentos')) document.getElementById('item-assentos').value = item.assentos_ssr || '';
          break;
          
        case 'hotel':
          if (document.getElementById('item-nome-hotel')) document.getElementById('item-nome-hotel').value = item.nome_hotel || '';
          if (document.getElementById('item-checkin')) document.getElementById('item-checkin').value = item.data_checkin || '';
          if (document.getElementById('item-checkout')) document.getElementById('item-checkout').value = item.data_checkout || '';
          if (document.getElementById('item-regime')) document.getElementById('item-regime').value = item.regime_hospedagem || '';
          if (document.getElementById('item-tipo-apto')) document.getElementById('item-tipo-apto').value = item.tipo_apto || '';
          break;
          
        case 'transfer':
          if (document.getElementById('item-tipo-terrestre')) document.getElementById('item-tipo-terrestre').value = item.tipo_terrestre || '';
          if (document.getElementById('item-origem')) document.getElementById('item-origem').value = item.origem || '';
          if (document.getElementById('item-destino')) document.getElementById('item-destino').value = item.destino || '';
          if (document.getElementById('item-data-servico')) document.getElementById('item-data-servico').value = item.data_servico || '';
          if (document.getElementById('item-hora-servico')) document.getElementById('item-hora-servico').value = item.hora_servico || '';
          break;
          
        case 'pacote':
          if (document.getElementById('item-descricao-pacote')) document.getElementById('item-descricao-pacote').value = item.descricao_pacote || '';
          break;
          
        case 'ingresso':
          if (document.getElementById('item-tipo-ingresso')) document.getElementById('item-tipo-ingresso').value = item.tipo_ingresso || '';
          if (document.getElementById('item-local-experiencia')) document.getElementById('item-local-experiencia').value = item.local_experiencia || '';
          if (document.getElementById('item-data-ingresso')) document.getElementById('item-data-ingresso').value = item.data_ingresso || '';
          break;
          
        case 'seguro':
          if (document.getElementById('item-tipo-seguro')) document.getElementById('item-tipo-seguro').value = item.tipo_seguro || '';
          if (document.getElementById('item-cobertura')) document.getElementById('item-cobertura').value = item.cobertura || '';
          break;
          
        case 'aluguel-carro':
          if (document.getElementById('item-localizador-carro')) document.getElementById('item-localizador-carro').value = item.localizador_carro || '';
          if (document.getElementById('item-locadora')) document.getElementById('item-locadora').value = item.locadora || '';
          if (document.getElementById('item-categoria-veiculo')) document.getElementById('item-categoria-veiculo').value = item.categoria_veiculo || '';
          if (document.getElementById('item-modelo-veiculo')) document.getElementById('item-modelo-veiculo').value = item.modelo_veiculo || '';
          if (document.getElementById('item-local-retirada')) document.getElementById('item-local-retirada').value = item.local_retirada || '';
          if (document.getElementById('item-data-retirada')) document.getElementById('item-data-retirada').value = item.data_retirada || '';
          if (document.getElementById('item-local-devolucao')) document.getElementById('item-local-devolucao').value = item.local_devolucao || '';
          if (document.getElementById('item-data-devolucao')) document.getElementById('item-data-devolucao').value = item.data_devolucao || '';
          if (document.getElementById('item-diarias-carro')) document.getElementById('item-diarias-carro').value = item.diarias_carro || '';
          if (document.getElementById('item-protecao-carro')) document.getElementById('item-protecao-carro').value = item.protecao_carro || '';
          if (document.getElementById('item-adicionais-carro')) document.getElementById('item-adicionais-carro').value = item.adicionais_carro || '';
          if (document.getElementById('item-politica-combustivel')) document.getElementById('item-politica-combustivel').value = item.politica_combustivel || '';
          if (document.getElementById('item-km-carro')) document.getElementById('item-km-carro').value = item.km_carro || '';
          if (document.getElementById('item-obs-carro')) document.getElementById('item-obs-carro').value = item.obs_carro || '';
          break;

        case 'taxa':
          if (document.getElementById('item-tipo-taxa')) document.getElementById('item-tipo-taxa').value = item.tipo_taxa || '';
          break;
      }
      
      const modalTitle = document.getElementById('modal-item-title');
      if (modalTitle) {
        modalTitle.innerHTML = modalTitle.innerHTML.replace('Serviço', 'Editar Serviço');
      }
    }, 100);
    
  } catch (error) {
    alert('Erro ao carregar item para edição: ' + error.message);
  }
};

window.excluirItem = async function(itemId) {
  if (!vendaAtualId) return;
  
  if (!confirm('Tem certeza que deseja excluir este item/produto? Esta ação não pode ser desfeita.')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/vendas/itens/${itemId}`, {
      method: 'DELETE'
    });
    
    if (!response.ok) {
      let errorMessage = 'Erro ao excluir item';
      try {
        const error = await response.json();
        errorMessage = error.error || errorMessage;
      } catch (e) {
        console.error('Erro ao fazer parse da resposta:', e);
        errorMessage = `Erro ${response.status}: ${response.statusText}`;
      }
      throw new Error(errorMessage);
    }
    
    mostrarAlerta('Item excluído com sucesso!', 'success');
    
    await verDetalhes(vendaAtualId);
    trocarAba('itens');
    
  } catch (error) {
    mostrarAlerta('Erro ao excluir item: ' + error.message, 'error');
  }
};

window.confirmarVenda = async function() {
  if (!vendaAtualId) return;
  
  if (!confirm('Deseja confirmar esta venda? Após confirmar, você poderá criar os lançamentos financeiros manualmente.')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'confirmada',
        observacao: 'Venda confirmada',
        usuario: 'sistema'
      })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao confirmar venda');
    }
    
    mostrarAlerta('Venda confirmada com sucesso! Use o botão "+ Novo Lançamento" para criar os lançamentos financeiros.', 'success');
    
    await verDetalhes(vendaAtualId);
    trocarAba('lancamentos');
    
  } catch (error) {
    mostrarAlerta('Erro ao confirmar venda: ' + error.message, 'error');
  }
};

window.cancelarVenda = async function() {
  if (!vendaAtualId) return;
  
  try {
    const [receberRes, pagarRes] = await Promise.all([
      fetch(`${API_URL}/vendas/${vendaAtualId}/contas-receber`),
      fetch(`${API_URL}/vendas/${vendaAtualId}/contas-pagar`)
    ]);
    
    const receber = receberRes.ok ? await receberRes.json() : [];
    const pagar = pagarRes.ok ? await pagarRes.json() : [];
    
    const temLancamentos = receber.length > 0 || pagar.length > 0;
    
    const lancamentosInfo = document.getElementById('lancamentos-info');
    if (temLancamentos) {
      lancamentosInfo.style.display = 'block';
    } else {
      lancamentosInfo.style.display = 'none';
    }
    
    document.getElementById('motivo-cancelamento').value = '';
    document.querySelector('input[name="acao-lancamentos"][value="preservar"]').checked = true;
    
    document.getElementById('modal-cancelar-venda').style.display = 'flex';
    
  } catch (error) {
    mostrarAlerta('Erro ao verificar lançamentos: ' + error.message, 'error');
  }
};

window.confirmarCancelamentoVenda = async function() {
  if (!vendaAtualId) return;
  
  const acaoLancamentos = document.querySelector('input[name="acao-lancamentos"]:checked').value;
  const motivo = document.getElementById('motivo-cancelamento').value;
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/cancelar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        excluir_lancamentos: acaoLancamentos === 'excluir',
        motivo: motivo || 'Venda cancelada'
      })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao cancelar venda');
    }
    
    fecharModal('modal-cancelar-venda');
    mostrarAlerta('Venda cancelada com sucesso!', 'success');
    
    await verDetalhes(vendaAtualId);
    
  } catch (error) {
    mostrarAlerta('Erro ao cancelar venda: ' + error.message, 'error');
  }
};

function podeEditarLancamento(lancamento, cargo) {
  if (!window.usuarioLogado || !window.usuarioLogado.cargo) {
    return false;
  }
  
  if (!lancamento || typeof lancamento !== 'object') {
    return false;
  }
  
  if (!cargo) {
    cargo = window.usuarioLogado.cargo.toLowerCase();
  } else {
    cargo = cargo.toLowerCase();
  }
  
  if (cargo === 'vendedor' || cargo === 'supervisor') {
    return false;
  }
  
  const statusEditaveis = ['pendente', 'parcial'];
  if (cargo === 'diretor') {
    return true;
  }
  
  return statusEditaveis.includes(lancamento.status);
}

function aplicarPermissoesLancamentos() {
  if (!usuarioLogado || !usuarioLogado.cargo) return;
  
  const cargo = usuarioLogado.cargo.toLowerCase();
  const ehVendedorOuSupervisor = cargo === 'vendedor' || cargo === 'supervisor';
  
  const botoesNovoLancamento = [
    'btn-novo-lancamento-venda',
    'btn-novo-lancamento-receber',
    'btn-novo-lancamento-pagar'
  ];
  
  botoesNovoLancamento.forEach(btnId => {
    const btn = document.getElementById(btnId);
    if (btn) {
      btn.style.display = ehVendedorOuSupervisor ? 'none' : 'flex';
    }
  });
}

window.carregarLancamentosVenda = async function() {
  if (!vendaAtualId) return;
  
  try {
    const [receberRes, pagarRes, vendaRes] = await Promise.all([
      fetch(`${API_URL}/vendas/${vendaAtualId}/contas-receber`),
      fetch(`${API_URL}/vendas/${vendaAtualId}/contas-pagar`),
      fetch(`${API_URL}/vendas/${vendaAtualId}`)
    ]);
    
    const receber = receberRes.ok ? await receberRes.json() : [];
    const pagar = pagarRes.ok ? await pagarRes.json() : [];
    const vendaData = vendaRes.ok ? await vendaRes.json() : null;
    
    const tbody = document.getElementById('tbody-lancamentos');
    tbody.innerHTML = '';
    
    let totalReceber = 0;
    let totalPagar = 0;
    let valorRecebidoCliente = 0;
    let valorPagoFornecedor = 0;
    
    receber.forEach(r => {
      if (r.tipo !== 'informativo') {
        totalReceber += parseFloat(r.valor || 0);
        
        if (r.status === 'recebido' || r.data_recebimento) {
          valorRecebidoCliente += parseFloat(r.valor || 0);
        } else if (r.status === 'parcial' && r.valor_liquidado) {
          valorRecebidoCliente += parseFloat(r.valor_liquidado || 0);
        }
      }
      
      const tr = document.createElement('tr');
      tr.style.borderBottom = '1px solid #e2e8f0';
      tr.style.background = r.tipo === 'informativo' ? '#fffbeb' : 'white';
      
      const statusBadge = getStatusBadge(r.status);
      const metodoInfo = r.metodo_pagamento ? `<br><small style="color: #718096;">${getMetodoPagamentoLabel(r.metodo_pagamento)}</small>` : '';
      const dataRecebimento = r.data_recebimento ? new Date(r.data_recebimento).toLocaleDateString('pt-BR') : '-';
      
      const cargo = window.usuarioLogado?.cargo?.toLowerCase() || '';
      const podeLancar = podeEditarLancamento(r, cargo);
      const acaoBtn = (r.status === 'pendente' && r.tipo !== 'informativo' && podeLancar) 
        ? `<button onclick='abrirDetalhesLancamento("receber", ${r.id})' style="padding: 4px 12px; background: #4299e1; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">💰 Lançar</button>`
        : '-';
      
      const podeEditar = podeEditarLancamento(r, cargo);
      const acoesHtml = podeEditar ? `
        <div style="display: flex; gap: 6px; justify-content: center;">
          <button onclick="abrirDetalhesLancamento('receber', ${r.id})" title="Editar" style="padding: 4px 8px; background: #edf2f7; color: #4a5568; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">✏️</button>
          <button onclick="excluirLancamento('receber', ${r.id})" title="Excluir" style="padding: 4px 8px; background: #fee2e2; color: #e53e3e; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">🗑️</button>
        </div>
      ` : '-';
      
      tr.innerHTML = `
        <td style="padding: 12px;">${getTipoOrigemLabel(r.tipo_origem)} ${r.tipo === 'informativo' ? '(Informativo)' : ''}</td>
        <td style="padding: 12px;">${r.descricao || '-'}</td>
        <td style="padding: 12px;">${formatarDataSemTimezone(r.data_vencimento)}</td>
        <td style="padding: 12px;">${dataRecebimento}</td>
        <td style="padding: 12px;">${statusBadge}${metodoInfo}</td>
        <td style="padding: 12px; text-align: right; font-weight: 600; color: #48bb78;">R$ ${parseFloat(r.valor || 0).toFixed(2)}</td>
        <td style="padding: 12px; text-align: center;">${acaoBtn}</td>
        <td style="padding: 12px; text-align: center;">${acoesHtml}</td>
      `;
      tbody.appendChild(tr);
    });
    
    pagar.forEach(p => {
      const valorTotal = parseFloat(p.valor || 0);
      const valorAberto = parseFloat(p.saldo_em_aberto || 0);
      const valorLiquidado = valorTotal - valorAberto;
      
      if (p.tipo !== 'informativo') {
        totalPagar += valorTotal;
        
        if (p.status === 'pago' || p.status === 'liquidado' || p.data_pagamento || valorLiquidado > 0) {
          valorPagoFornecedor += valorLiquidado;
        }
      }
      
      const tr = document.createElement('tr');
      tr.style.borderBottom = '1px solid #e2e8f0';
      
      const statusBadge = getStatusBadge(p.status);
      const tipoLabel = getTipoOrigemLabel(p.tipo_origem);
      const comprovante = p.comprovante_anexado ? '📎' : '-';
      
      const cargo = window.usuarioLogado?.cargo?.toLowerCase() || '';
      const podeEditar = podeEditarLancamento(p, cargo);
      const acoesHtml = podeEditar ? `
        <div style="display: flex; gap: 6px; justify-content: center;">
          <button onclick="abrirDetalhesLancamento('pagar', ${p.id})" title="Editar" style="padding: 4px 8px; background: #edf2f7; color: #4a5568; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">✏️</button>
          <button onclick="excluirLancamento('pagar', ${p.id})" title="Excluir" style="padding: 4px 8px; background: #fee2e2; color: #e53e3e; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">🗑️</button>
        </div>
      ` : '-';
      
      tr.innerHTML = `
        <td style="padding: 12px;">${tipoLabel}</td>
        <td style="padding: 12px;">${p.descricao || '-'}</td>
        <td style="padding: 12px;">${formatarDataSemTimezone(p.data_vencimento)}</td>
        <td style="padding: 12px; text-align: right; font-weight: 600;">R$ ${parseFloat(p.valor || 0).toFixed(2)}</td>
        <td style="padding: 12px; text-align: right; color: #48bb78;">R$ ${valorLiquidado.toFixed(2)}</td>
        <td style="padding: 12px; text-align: right; color: #f56565;">R$ ${valorAberto.toFixed(2)}</td>
        <td style="padding: 12px;">${statusBadge}</td>
        <td style="padding: 12px; text-align: center;">${comprovante}</td>
        <td style="padding: 12px; text-align: center;">${acoesHtml}</td>
      `;
      tbody.appendChild(tr);
    });
    
    if (receber.length === 0 && pagar.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" style="padding: 24px; text-align: center; color: #718096;">Nenhum lançamento financeiro encontrado. Clique no botão "+ Novo Lançamento" para criar.</td></tr>';
    }
    
    // Agrupar por fornecedor para mostrar saldo pendente (excluir informativos)
    const saldoPorFornecedor = {};
    pagar.forEach(p => {
      // Ignorar lançamentos informativos (Cliente paga direto ao fornecedor)
      if (p.tipo === 'informativo' || p.tipo_origem === 'repasse_cliente_fornecedor') {
        return;
      }
      
      if (p.fornecedor_id && p.fornecedor_nome) {
        if (!saldoPorFornecedor[p.fornecedor_id]) {
          saldoPorFornecedor[p.fornecedor_id] = {
            nome: p.fornecedor_nome,
            total: 0,
            liquidado: 0,
            aberto: 0
          };
        }
        const valorTotal = parseFloat(p.valor || 0);
        const valorAberto = parseFloat(p.saldo_em_aberto || 0);
        const valorLiquidado = valorTotal - valorAberto;
        
        saldoPorFornecedor[p.fornecedor_id].total += valorTotal;
        saldoPorFornecedor[p.fornecedor_id].liquidado += valorLiquidado;
        saldoPorFornecedor[p.fornecedor_id].aberto += valorAberto;
      }
    });
    
    // Exibir resumo por fornecedor se houver fornecedores com saldo em aberto
    const fornecedoresComSaldo = Object.values(saldoPorFornecedor).filter(f => f.aberto > 0.01);
    const resumoFornecedorDiv = document.getElementById('resumo-fornecedor-container');
    if (resumoFornecedorDiv) {
      if (fornecedoresComSaldo.length > 0) {
        resumoFornecedorDiv.innerHTML = `
          <div style="background: #fffaf0; border: 1px solid #f97316; border-radius: 8px; padding: 16px; margin-bottom: 20px;">
            <div style="font-weight: 600; color: #c2410c; margin-bottom: 12px; font-size: 14px;">
              📊 Saldo com Fornecedores (Aguardando Quitação)
            </div>
            <div style="display: flex; flex-direction: column; gap: 8px;">
              ${fornecedoresComSaldo.map(f => `
                <div style="display: flex; justify-content: space-between; align-items: center; background: white; padding: 10px 12px; border-radius: 6px; border-left: 3px solid #f97316;">
                  <div style="font-weight: 500; color: #2d3748; font-size: 13px;">${f.nome}</div>
                  <div style="display: flex; gap: 16px; align-items: center;">
                    <div style="text-align: right;">
                      <div style="font-size: 11px; color: #718096; margin-bottom: 2px;">Total</div>
                      <div style="font-weight: 600; color: #2d3748; font-size: 13px;">R$ ${f.total.toFixed(2)}</div>
                    </div>
                    <div style="text-align: right;">
                      <div style="font-size: 11px; color: #718096; margin-bottom: 2px;">Liquidado</div>
                      <div style="font-weight: 600; color: #48bb78; font-size: 13px;">R$ ${f.liquidado.toFixed(2)}</div>
                    </div>
                    <div style="text-align: right;">
                      <div style="font-size: 11px; color: #718096; margin-bottom: 2px;">Pendente</div>
                      <div style="font-weight: 700; color: #f56565; font-size: 14px;">R$ ${f.aberto.toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      } else {
        resumoFornecedorDiv.innerHTML = '';
      }
    }
    
    const totalServicos = vendaData ? parseFloat(vendaData.total_venda || 0) : 0;
    const valorPendente = totalServicos - valorRecebidoCliente;
    
    document.getElementById('total-servicos').textContent = `R$ ${totalServicos.toFixed(2)}`;
    document.getElementById('valor-liquidado').textContent = `R$ ${valorRecebidoCliente.toFixed(2)}`;
    document.getElementById('valor-pendente').textContent = `R$ ${valorPendente.toFixed(2)}`;
    
    const alertContainer = document.getElementById('lancamentos-alert-container');
    if (alertContainer) {
      const saldo = totalReceber - totalPagar;
      
      if (saldo < 0 && Math.abs(totalReceber) < 0.01 && pagar.length > 0) {
        alertContainer.innerHTML = `
          <div style="background: #fef3c7; border-left: 4px solid #f59e0b; padding: 16px; margin-bottom: 20px; border-radius: 6px;">
            <div style="display: flex; align-items: center; gap: 12px;">
              <span style="font-size: 24px;">⚠️</span>
              <div>
                <div style="font-weight: 600; color: #92400e; margin-bottom: 4px;">Lançamentos Incompletos</div>
                <div style="color: #78350f; font-size: 14px;">Você cadastrou apenas pagamentos, mas não criou lançamentos de recebimento do cliente. Para equilibrar o saldo, clique em "+ Novo Lançamento" e crie uma conta <strong>A Receber</strong> com o valor que o cliente pagará.</div>
              </div>
            </div>
          </div>
        `;
      } else if (saldo < 0 && totalReceber > 0) {
        alertContainer.innerHTML = `
          <div style="background: #fef3c7; border-left: 4px solid #f59e0b; padding: 16px; margin-bottom: 20px; border-radius: 6px;">
            <div style="display: flex; align-items: center; gap: 12px;">
              <span style="font-size: 24px;">💡</span>
              <div>
                <div style="font-weight: 600; color: #92400e; margin-bottom: 4px;">Saldo Negativo</div>
                <div style="color: #78350f; font-size: 14px;">O total a pagar é maior que o total a receber. Verifique se os valores estão corretos ou se falta criar algum lançamento.</div>
              </div>
            </div>
          </div>
        `;
      } else {
        alertContainer.innerHTML = '';
      }
    }
    
  } catch (error) {
    console.error('Erro ao carregar lançamentos:', error);
    document.getElementById('tbody-lancamentos').innerHTML = '<tr><td colspan="6" style="padding: 24px; text-align: center; color: #f56565;">Erro ao carregar lançamentos financeiros.</td></tr>';
  }
};

function getTipoOrigemLabel(tipoOrigem) {
  const labels = {
    'cliente_agencia': 'Cliente → Agência',
    'agencia_fornecedor': 'Agência → Fornecedor',
    'fornecedor_agencia': 'Fornecedor → Agência',
    'cliente_fornecedor': 'Cliente → Fornecedor',
    'agencia_vendedor': 'Agência → Vendedor',
    'repasse_cliente_fornecedor': 'Cliente → Fornecedor (Direto)',
    'lucro_pagamento_fornecedor': 'Lucro - Pagamento Fornecedor'
  };
  return labels[tipoOrigem] || tipoOrigem;
}

function getStatusBadge(status) {
  const statusConfig = {
    'pendente': { label: 'Pendente', color: '#f59e0b', bg: '#fef3c7' },
    'recebido': { label: 'Recebido', color: '#10b981', bg: '#d1fae5' },
    'pago': { label: 'Pago', color: '#10b981', bg: '#d1fae5' },
    'parcial': { label: 'Parcial', color: '#3b82f6', bg: '#dbeafe' },
    'cancelado': { label: 'Cancelado', color: '#ef4444', bg: '#fee2e2' }
  };
  
  const config = statusConfig[status] || { label: status, color: '#6b7280', bg: '#f3f4f6' };
  return `<span style="display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600; background: ${config.bg}; color: ${config.color};">${config.label}</span>`;
}

function getMetodoPagamentoLabel(metodo) {
  const metodos = {
    'pix': 'PIX',
    'cartao': 'Cartão',
    'boleto': 'Boleto',
    'dinheiro': 'Dinheiro',
    'transferencia': 'Transferência',
    'outro': 'Outro'
  };
  return metodos[metodo] || metodo;
}

function formatarStatus(status) {
  const statusLabels = {
    'cotacao': '📋 Cotação',
    'proposta_enviada': '📤 Proposta Enviada',
    'pedido': '🛒 Pedido',
    'confirmada': '✅ Confirmada',
    'em_viagem': '✈️ Em Viagem',
    'concluida': '🎉 Concluída',
    'cancelada': '❌ Cancelada'
  };
  return statusLabels[status] || status;
}

function calcularIdade(dataNascimento) {
  if (!dataNascimento) return null;
  
  const hoje = new Date();
  const nascimento = new Date(dataNascimento + 'T00:00:00');
  let idade = hoje.getFullYear() - nascimento.getFullYear();
  const mes = hoje.getMonth() - nascimento.getMonth();
  
  if (mes < 0 || (mes === 0 && hoje.getDate() < nascimento.getDate())) {
    idade--;
  }
  
  return idade;
}

function calcularIdadeCliente() {
  const dataNasc = document.getElementById('cliente-data-nasc').value;
  const displayDiv = document.getElementById('cliente-idade-display');
  const idadeInput = document.getElementById('cliente-idade');
  
  if (!dataNasc) {
    displayDiv.style.display = 'none';
    idadeInput.value = '';
    return;
  }
  
  const idade = calcularIdade(dataNasc);
  idadeInput.value = `${idade} anos`;
  displayDiv.style.display = 'block';
}

document.getElementById('cliente-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const pessoaData = {
    nome: document.getElementById('cliente-nome').value,
    email: document.getElementById('cliente-email').value,
    telefone: document.getElementById('cliente-telefone').value,
    cpf_cnpj: document.getElementById('cliente-cpf').value,
    data_nascimento: document.getElementById('cliente-data-nasc').value || null,
    endereco: document.getElementById('cliente-endereco').value
  };

  try {
    const url = pessoaEditandoId 
      ? `${API_URL}/pessoas/${pessoaEditandoId}` 
      : `${API_URL}/pessoas`;
    const method = pessoaEditandoId ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pessoaData)
    });

    if (response.ok) {
      const novaPessoa = await response.json();
      const eraEdicao = pessoaEditandoId !== null;
      alert(eraEdicao ? 'Pessoa atualizada com sucesso!' : 'Pessoa cadastrada com sucesso!');
      
      // Se veio do chat, vincular à conversa
      if (window.cadastroVeioDoChat && window.conversaParaVincular && !eraEdicao) {
        try {
          await fetch(`${API_URL}/whatsapp/conversas/${window.conversaParaVincular}/vincular-pessoa`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ pessoaId: novaPessoa.id })
          });
          
          // Atualizar conversa ativa
          if (conversaAtiva && conversaAtiva.id === window.conversaParaVincular) {
            conversaAtiva.conversa.pessoa_id = novaPessoa.id;
            conversaAtiva.conversa.pessoa_nome = novaPessoa.nome;
            
            // Atualizar interface
            document.getElementById('info-nome').textContent = novaPessoa.nome;
            document.getElementById('chat-titulo').textContent = novaPessoa.nome;
            
            // Ocultar botão de cadastro
            const btnCadastrar = document.getElementById('btn-cadastrar-cliente-chat');
            if (btnCadastrar) btnCadastrar.style.display = 'none';
          }
          
          await carregarConversas();
        } catch (error) {
          console.error('Erro ao vincular pessoa à conversa:', error);
        }
        
        window.cadastroVeioDoChat = false;
        window.conversaParaVincular = null;
      }
      
      resetarFormularioSeguro('cliente-form');
      const idadeDisplay = document.getElementById('cliente-idade-display');
      if (idadeDisplay) idadeDisplay.style.display = 'none';
      pessoaEditandoId = null;
      const modalTitle = document.querySelector('#modal-cliente .modal-title');
      if (modalTitle) modalTitle.textContent = 'Novo Cliente';
      fecharModal('modal-cliente');
      
      await carregarDadosFormulario();
      
      const paginaAtual = document.querySelector('.page:not(.page-hidden)');
      if (paginaAtual && paginaAtual.id === 'pessoas-page') {
        carregarPessoas();
      }
      
      if (!eraEdicao) {
        // Atualizar autocomplete de cliente com nova pessoa
        if (autocompleteCliente) {
          autocompleteCliente.setCliente(novaPessoa);
        }
        
        const itemPassageirosSelect = document.getElementById('item-passageiros');
        if (itemPassageirosSelect) {
          const novaOption = document.createElement('option');
          novaOption.value = novaPessoa.id;
          novaOption.textContent = novaPessoa.nome;
          novaOption.className = 'passageiro-option';
          itemPassageirosSelect.appendChild(novaOption);
        }
        
        if (typeof window.atualizarEntidadeAposCadastro === 'function') {
          await window.atualizarEntidadeAposCadastro('cliente', novaPessoa.id);
        }
      }
    } else {
      const errorData = await response.json();
      alert('Erro ao salvar pessoa: ' + (errorData.error || 'Erro desconhecido'));
    }
  } catch (error) {
    alert('Erro ao salvar pessoa: ' + error.message);
  }
});

let fornecedorSubmitting = false;

document.getElementById('fornecedor-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  if (fornecedorSubmitting) return;
  fornecedorSubmitting = true;
  
  const checkboxes = document.querySelectorAll('.servico-checkbox:checked');
  const tiposSelecionados = Array.from(checkboxes).map(cb => cb.value);
  
  if (tiposSelecionados.length === 0) {
    alert('Selecione ao menos um tipo de serviço');
    fornecedorSubmitting = false;
    return;
  }
  
  const comissoesEspecificas = [];
  const inputsComissao = document.querySelectorAll('.comissao-especifica');
  inputsComissao.forEach(input => {
    const valor = parseFloat(input.value);
    if (!isNaN(valor) && valor > 0) {
      comissoesEspecificas.push({
        tipo_servico: input.dataset.servico,
        comissao: valor
      });
    }
  });
  
  const fornecedorData = {
    nome: document.getElementById('fornecedor-nome').value,
    contato: document.getElementById('fornecedor-contato').value,
    comissao_padrao: parseFloat(document.getElementById('fornecedor-comissao').value) || 0,
    exige_contrato: document.getElementById('fornecedor-exige-contrato').checked,
    tipos_servico: tiposSelecionados,
    comissoes_especificas: comissoesEspecificas
  };

  try {
    const url = fornecedorEditandoId 
      ? `${API_URL}/fornecedores/${fornecedorEditandoId}` 
      : `${API_URL}/fornecedores`;
    const method = fornecedorEditandoId ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fornecedorData)
    });

    if (response.ok) {
      const novoFornecedor = await response.json();
      const eraEdicao = fornecedorEditandoId !== null;
      alert(eraEdicao ? 'Fornecedor atualizado com sucesso!' : 'Fornecedor cadastrado com sucesso!');
      resetarFormularioSeguro('fornecedor-form');
      fornecedorEditandoId = null;
      const title = document.querySelector('#modal-fornecedor h2');
      if (title) title.textContent = 'Novo Fornecedor';
      fecharModal('modal-fornecedor');
      carregarFornecedores();
      carregarDadosFormulario();
      
      if (!eraEdicao && typeof window.atualizarEntidadeAposCadastro === 'function') {
        await window.atualizarEntidadeAposCadastro('fornecedor', novoFornecedor.id);
      }
    } else {
      const errorData = await response.json();
      alert('Erro ao salvar fornecedor: ' + (errorData.error || 'Erro desconhecido'));
    }
  } catch (error) {
    alert('Erro ao salvar fornecedor: ' + error.message);
  } finally {
    fornecedorSubmitting = false;
  }
});

document.getElementById('passageiro-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const passageiroData = {
    nome: document.getElementById('passageiro-nome').value,
    cpf: document.getElementById('passageiro-cpf').value,
    rg: document.getElementById('passageiro-rg').value,
    data_nascimento: document.getElementById('passageiro-data-nasc').value,
    passaporte: document.getElementById('passageiro-passaporte').value
  };

  try {
    const response = await fetch(`${API_URL}/passageiros`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(passageiroData)
    });

    if (response.ok) {
      alert('Passageiro cadastrado com sucesso!');
      resetarFormularioSeguro('passageiro-form');
      fecharModal('modal-passageiro');
      carregarPassageiros();
      carregarDadosFormulario();
    }
  } catch (error) {
    alert('Erro ao cadastrar passageiro: ' + error.message);
  }
});

function mostrarAlerta(mensagem, tipo) {
  const container = document.getElementById('alert-container');
  container.innerHTML = `<div class="alert alert-${tipo}">${mensagem}</div>`;
  setTimeout(() => {
    container.innerHTML = '';
  }, 5000);
}

async function carregarComissoesVenda() {
  if (!vendaAtualId) return;
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/comissoes`);
    const comissoes = await response.json();
    
    const container = document.getElementById('comissoes-container');
    
    if (comissoes.length === 0) {
      container.innerHTML = '<p style="color: #718096; text-align: center; padding: 40px;">Nenhuma comissão cadastrada.</p>';
      return;
    }
    
    container.innerHTML = comissoes.map(comissao => {
      const statusBadge = comissao.status_pagamento === 'pago' 
        ? '<span style="background: #c6f6d5; color: #22543d; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 600;">Pago</span>'
        : '<span style="background: #fed7d7; color: #742a2a; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 600;">Pendente</span>';
      
      const tipoBadge = comissao.tipo_beneficiario === 'parceiro' 
        ? '<div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 8px 16px; border-radius: 8px; font-size: 13px; font-weight: 700; margin-bottom: 8px; text-align: center; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">🤝 COMISSÃO POR INDICAÇÃO</div>'
        : '';
      
      const tipoLabel = comissao.tipo_beneficiario === 'vendedor' ? '👤 Vendedor' : 
                       comissao.tipo_beneficiario === 'supervisor' ? '👔 Supervisor' : 
                       comissao.tipo_beneficiario === 'parceiro' ? '🤝 Parceiro/Indicador' : '👥 Outro';
      
      const valorTexto = comissao.tipo_valor === 'fixo' 
        ? `R$ ${parseFloat(comissao.valor_fixo || 0).toFixed(2)}`
        : `${parseFloat(comissao.valor_percentual || 0).toFixed(2)}% (R$ ${parseFloat(comissao.valor_calculado || 0).toFixed(2)})`;
      
      return `
        <div style="border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 12px; background: #fafafa;">
          ${tipoBadge}
          <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
            <div style="flex: 1;">
              <div style="font-weight: 600; color: #2d3748; font-size: 15px; margin-bottom: 4px;">
                ${comissao.beneficiario_nome}
                ${comissao.cargo ? `<span style="font-size: 13px; color: #718096; font-weight: normal;"> (${comissao.cargo.charAt(0).toUpperCase() + comissao.cargo.slice(1)})</span>` : ''}
              </div>
              <div style="font-size: 13px; color: #718096; margin-bottom: 8px;">${tipoLabel}</div>
              <div style="font-size: 14px; color: #4a5568; margin-bottom: 4px;"><strong>Valor:</strong> ${valorTexto}</div>
              <div style="font-size: 14px; color: #4a5568;"><strong>Previsão:</strong> ${comissao.data_previsao_pagamento ? new Date(comissao.data_previsao_pagamento).toLocaleDateString('pt-BR') : 'Não definida'}</div>
              ${comissao.observacoes ? `<div style="font-size: 13px; color: #718096; margin-top: 8px; font-style: italic;">${comissao.observacoes}</div>` : ''}
            </div>
            <div style="display: flex; flex-direction: column; gap: 8px; align-items: flex-end;">
              ${statusBadge}
              <div style="display: flex; gap: 8px; margin-top: 8px;">
                <button onclick="editarComissao(${comissao.id})" style="padding: 6px 12px; background: #4299e1; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">✏️ Editar</button>
                <button onclick="excluirComissao(${comissao.id})" style="padding: 6px 12px; background: #f56565; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">🗑️ Excluir</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');
  } catch (error) {
    alert('Erro ao carregar comissões: ' + error.message);
  }
}

let comissaoEditandoId = null;

window.carregarCargosUsuario = function() {
  const beneficiarioSelect = document.getElementById('comissao-beneficiario');
  const cargoContainer = document.getElementById('comissao-cargo-container');
  const cargoSelect = document.getElementById('comissao-cargo');
  
  if (!beneficiarioSelect.value) {
    cargoContainer.style.display = 'none';
    cargoSelect.innerHTML = '<option value="">Selecione o cargo...</option>';
    return;
  }
  
  const selectedOption = beneficiarioSelect.options[beneficiarioSelect.selectedIndex];
  const cargos = JSON.parse(selectedOption.dataset.cargos || '[]');
  
  if (cargos.length === 0) {
    cargoContainer.style.display = 'none';
    return;
  }
  
  cargoSelect.innerHTML = '<option value="">Selecione o cargo...</option>';
  cargos.forEach(c => {
    const option = document.createElement('option');
    option.value = c.cargo;
    option.dataset.comissao = c.comissao_percentual;
    option.textContent = `${c.cargo.charAt(0).toUpperCase() + c.cargo.slice(1)} (${c.comissao_percentual}% padrão)`;
    cargoSelect.appendChild(option);
  });
  
  cargoContainer.style.display = 'block';
  
  if (cargos.length === 1) {
    cargoSelect.value = cargos[0].cargo;
    atualizarComissaoPadrao();
  }
};

window.atualizarComissaoPadrao = function() {
  const cargoSelect = document.getElementById('comissao-cargo');
  const percentualInput = document.getElementById('comissao-percentual');
  
  if (cargoSelect.value) {
    const selectedOption = cargoSelect.options[cargoSelect.selectedIndex];
    const comissaoPadrao = selectedOption.dataset.comissao || 0;
    if (percentualInput && !percentualInput.value) {
      percentualInput.value = comissaoPadrao;
      calcularValorComissao();
    }
  }
};

window.abrirModalNovaComissao = async function() {
  comissaoEditandoId = null;
  
  const usuarios = await fetch(`${API_URL}/usuarios`, {
    credentials: 'include'
  }).then(r => r.json());
  
  const venda = await fetch(`${API_URL}/vendas/${vendaAtualId}`, {
    credentials: 'include'
  }).then(r => r.json());
  const markupValor = parseFloat(venda.markup_valor || 0);
  const lucroBruto = Number.isFinite(markupValor) ? Math.max(markupValor, 0) : 0;
  
  // Buscar total de taxas de cartão da venda
  const taxasResponse = await fetch(`${API_URL}/vendas/${vendaAtualId}/total-taxas`, {
    credentials: 'include'
  });
  const taxasData = await taxasResponse.json();
  const totalTaxas = parseFloat(taxasData.total || 0);
  
  // Calcular lucro líquido (lucro bruto - taxas de cartão)
  const lucroLiquido = Math.max(lucroBruto - totalTaxas, 0);
  
  const modalHtml = `
    <div id="modal-comissao" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000;">
      <div style="background: white; padding: 24px; border-radius: 8px; max-width: 600px; width: 90%; max-height: 80vh; overflow-y: auto;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
          <h2 style="margin: 0; font-size: 20px; color: #2d3748;">Nova Comissão</h2>
          <button onclick="fecharModalComissao()" style="background: none; border: none; font-size: 24px; cursor: pointer; color: #718096;">&times;</button>
        </div>
        
        <form id="form-comissao">
          <div class="form-group">
            <label>Beneficiário *</label>
            <select id="comissao-tipo-beneficiario" onchange="alternarTipoBeneficiario()" required>
              <option value="">Selecione...</option>
              <option value="funcionario">Funcionário</option>
              <option value="outros">OUTROS (Parceiros/Indicadores)</option>
            </select>
          </div>
          
          <div class="form-group" id="comissao-funcionario-container" style="display: none;">
            <label>Selecione o Funcionário *</label>
            <select id="comissao-beneficiario" onchange="carregarCargosUsuario()">
              <option value="">Selecione...</option>
              ${usuarios.map(u => {
                const cargosText = u.cargos && u.cargos.length > 0 
                  ? u.cargos.map(c => c.cargo).join(', ')
                  : u.cargo;
                return `<option value="${u.id}" data-cargos='${JSON.stringify(u.cargos || [])}'>${u.nome} (${cargosText})</option>`;
              }).join('')}
            </select>
          </div>
          
          <div class="form-group" id="comissao-pessoa-container" style="display: none;">
            <label>Buscar Pessoa (Parceiro/Indicador) *</label>
            <input 
              type="text" 
              id="comissao-pessoa-busca" 
              placeholder="Digite o nome da pessoa..." 
              autocomplete="off"
            />
            <input type="hidden" id="comissao-pessoa-id" />
            <div id="comissao-pessoa-resultados" style="position: relative;"></div>
            <small style="color: #718096; font-size: 12px;">Digite para buscar no cadastro de pessoas</small>
          </div>
          
          <div class="form-group" id="comissao-cargo-container" style="display: none;">
            <label>Cargo para esta comissão *</label>
            <select id="comissao-cargo" onchange="atualizarComissaoPadrao()" required>
              <option value="">Selecione o cargo...</option>
            </select>
            <small style="color: #718096; font-size: 12px;">Selecione qual cargo está recebendo esta comissão</small>
          </div>
          
          <div class="form-group">
            <label>Tipo de Pagamento *</label>
            <select id="comissao-tipo" required>
              <option value="comissao">💰 Comissão</option>
              <option value="premiacao">🎁 Premiação CAJU</option>
            </select>
            <small style="color: #718096; font-size: 12px;">Escolha entre comissão normal ou premiação via CAJU</small>
          </div>
          
          <div class="form-group">
            <label>Tipo de Valor *</label>
            <select id="comissao-tipo-valor" onchange="alternarTipoValorComissao()" required>
              <option value="percentual">Percentual sobre Lucro</option>
              <option value="fixo">Valor Fixo</option>
            </select>
          </div>
          
          <div id="comissao-campos-percentual">
            <div class="form-group">
              <label>Percentual (%)</label>
              <input type="number" id="comissao-percentual" step="0.01" min="0" max="100" placeholder="Ex: 5.00">
            </div>
            
            <!-- Resumo do Lucro -->
            <div style="background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; margin-bottom: 16px;">
              <div style="font-size: 13px; font-weight: 600; color: #2d3748; margin-bottom: 12px;">📊 Análise de Lucro</div>
              <div style="display: grid; gap: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                  <span style="color: #718096; font-size: 13px;">Lucro Bruto (Receita - Custos):</span>
                  <span style="font-weight: 600; color: #2d3748;">R$ ${lucroBruto.toFixed(2).replace('.', ',')}</span>
                </div>
                ${totalTaxas > 0 ? `
                <div style="display: flex; justify-content: space-between; align-items: center;">
                  <span style="color: #e53e3e; font-size: 13px;">💳 Taxas de Cartão:</span>
                  <span style="font-weight: 600; color: #e53e3e;">- R$ ${totalTaxas.toFixed(2).replace('.', ',')}</span>
                </div>
                <div style="height: 1px; background: #e2e8f0; margin: 4px 0;"></div>
                ` : ''}
                <div style="display: flex; justify-content: space-between; align-items: center; background: #edf2f7; padding: 8px; border-radius: 4px;">
                  <span style="color: #2d3748; font-size: 13px; font-weight: 600;">✨ Lucro Líquido:</span>
                  <span style="font-weight: 700; color: #38a169; font-size: 15px;">R$ ${lucroLiquido.toFixed(2).replace('.', ',')}</span>
                </div>
              </div>
            </div>
            
            <div class="form-group">
              <label>Base de Cálculo (R$)</label>
              <input type="number" id="comissao-base-calculo" step="0.01" min="0" value="${lucroLiquido.toFixed(2)}" placeholder="0.00">
              <small style="color: #38a169; font-size: 12px;">💡 Comissão calculada sobre o <strong>lucro líquido</strong> (após descontar taxas de cartão)</small>
            </div>
            <div style="background: #f0fff4; border: 1px solid #9ae6b4; border-radius: 6px; padding: 12px; margin-top: 8px;">
              <div style="font-size: 13px; color: #22543d;"><strong>Valor calculado:</strong> R$ <span id="comissao-valor-calculado">0,00</span></div>
            </div>
          </div>
          
          <div id="comissao-campos-fixo" style="display: none;">
            <div class="form-group">
              <label>Valor Fixo (R$)</label>
              <input type="number" id="comissao-valor-fixo" step="0.01" min="0" placeholder="0.00">
            </div>
          </div>
          
          <div class="form-group">
            <label>Data de Previsão de Pagamento *</label>
            <input type="date" id="comissao-data-previsao" required>
          </div>
          
          <div class="form-group">
            <label>Observações</label>
            <textarea id="comissao-observacoes" rows="3"></textarea>
          </div>
          
          <div style="display: flex; gap: 12px; justify-content: flex-end; margin-top: 20px;">
            <button type="button" onclick="fecharModalComissao()" style="padding: 10px 20px; background: #e2e8f0; color: #2d3748; border: none; border-radius: 6px; cursor: pointer;">Cancelar</button>
            <button type="submit" style="padding: 10px 20px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;">Salvar</button>
          </div>
        </form>
      </div>
    </div>
  `;
  
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  
  document.getElementById('comissao-percentual').addEventListener('input', calcularValorComissao);
  document.getElementById('comissao-base-calculo').addEventListener('input', calcularValorComissao);
  
  document.getElementById('form-comissao').addEventListener('submit', salvarComissao);
};

function calcularValorComissao() {
  const percentual = parseFloat(document.getElementById('comissao-percentual').value) || 0;
  const baseCalculo = parseFloat(document.getElementById('comissao-base-calculo').value) || 0;
  const valorCalculado = (baseCalculo * percentual) / 100;
  document.getElementById('comissao-valor-calculado').textContent = valorCalculado.toFixed(2).replace('.', ',');
}

function alternarTipoValorComissao() {
  const tipoValor = document.getElementById('comissao-tipo-valor').value;
  const camposPercentual = document.getElementById('comissao-campos-percentual');
  const camposFixo = document.getElementById('comissao-campos-fixo');
  
  if (tipoValor === 'percentual') {
    camposPercentual.style.display = 'block';
    camposFixo.style.display = 'none';
    document.getElementById('comissao-percentual').required = true;
    document.getElementById('comissao-valor-fixo').required = false;
  } else {
    camposPercentual.style.display = 'none';
    camposFixo.style.display = 'block';
    document.getElementById('comissao-percentual').required = false;
    document.getElementById('comissao-valor-fixo').required = true;
  }
}

window.alternarTipoBeneficiario = function() {
  const tipoBeneficiario = document.getElementById('comissao-tipo-beneficiario').value;
  const containerFuncionario = document.getElementById('comissao-funcionario-container');
  const containerPessoa = document.getElementById('comissao-pessoa-container');
  const containerCargo = document.getElementById('comissao-cargo-container');
  const cargoSelect = document.getElementById('comissao-cargo');
  
  if (tipoBeneficiario === 'funcionario') {
    containerFuncionario.style.display = 'block';
    containerPessoa.style.display = 'none';
    containerCargo.style.display = 'block';
    document.getElementById('comissao-beneficiario').required = true;
    document.getElementById('comissao-pessoa-busca').required = false;
    document.getElementById('comissao-pessoa-id').value = '';
    document.getElementById('comissao-pessoa-busca').value = '';
    cargoSelect.required = true;
  } else if (tipoBeneficiario === 'outros') {
    containerFuncionario.style.display = 'none';
    containerPessoa.style.display = 'block';
    containerCargo.style.display = 'none';
    document.getElementById('comissao-beneficiario').required = false;
    document.getElementById('comissao-beneficiario').value = '';
    document.getElementById('comissao-pessoa-busca').required = true;
    cargoSelect.required = false;
    cargoSelect.value = '';
    configurarAutocompletePessoas();
  } else {
    containerFuncionario.style.display = 'none';
    containerPessoa.style.display = 'none';
    containerCargo.style.display = 'none';
    cargoSelect.required = false;
  }
};

let pessoasAutocompleteCancelToken = null;

function configurarAutocompletePessoas() {
  const input = document.getElementById('comissao-pessoa-busca');
  const resultadosDiv = document.getElementById('comissao-pessoa-resultados');
  
  input.addEventListener('input', async function() {
    const query = this.value.trim();
    
    if (query.length < 2) {
      resultadosDiv.innerHTML = '';
      return;
    }
    
    if (pessoasAutocompleteCancelToken) {
      clearTimeout(pessoasAutocompleteCancelToken);
    }
    
    pessoasAutocompleteCancelToken = setTimeout(async () => {
      try {
        const response = await fetch(`${API_URL}/pessoas?nome=${encodeURIComponent(query)}`, {
          credentials: 'include'
        });
        const pessoas = await response.json();
        
        if (pessoas.length === 0) {
          resultadosDiv.innerHTML = '<div style="padding: 8px; color: #718096; font-size: 13px;">Nenhuma pessoa encontrada</div>';
          return;
        }
        
        resultadosDiv.innerHTML = `
          <div style="position: absolute; top: 0; left: 0; right: 0; background: white; border: 1px solid #e2e8f0; border-radius: 6px; max-height: 200px; overflow-y: auto; z-index: 1000; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
            ${pessoas.map(p => `
              <div 
                onclick="selecionarPessoaComissao(${p.id}, '${p.nome.replace(/'/g, "\\'")}', '${(p.cpf_cnpj || '').replace(/'/g, "\\'")}', '${(p.telefone || '').replace(/'/g, "\\'")}')" 
                style="padding: 10px; cursor: pointer; border-bottom: 1px solid #f7fafc; display: flex; flex-direction: column; gap: 2px;"
                onmouseover="this.style.background='#f7fafc'"
                onmouseout="this.style.background='white'"
              >
                <div style="font-weight: 500; color: #2d3748;">${p.nome}</div>
                <div style="font-size: 12px; color: #718096;">
                  ${p.cpf_cnpj ? 'CPF/CNPJ: ' + p.cpf_cnpj : ''}
                  ${p.cpf_cnpj && p.telefone ? ' | ' : ''}
                  ${p.telefone ? 'Tel: ' + p.telefone : ''}
                </div>
              </div>
            `).join('')}
          </div>
        `;
      } catch (error) {
        console.error('Erro ao buscar pessoas:', error);
        resultadosDiv.innerHTML = '<div style="padding: 8px; color: #ef4444; font-size: 13px;">Erro ao buscar pessoas</div>';
      }
    }, 300);
  });
  
  document.addEventListener('click', function(e) {
    if (!resultadosDiv.contains(e.target) && e.target !== input) {
      resultadosDiv.innerHTML = '';
    }
  });
}

window.selecionarPessoaComissao = function(id, nome, cpf, telefone) {
  document.getElementById('comissao-pessoa-id').value = id;
  document.getElementById('comissao-pessoa-busca').value = nome;
  document.getElementById('comissao-pessoa-resultados').innerHTML = '';
};

async function salvarComissao(e) {
  e.preventDefault();
  
  const tipoValor = document.getElementById('comissao-tipo-valor').value;
  const tipoBeneficiario = document.getElementById('comissao-tipo-beneficiario').value;
  const cargoSelect = document.getElementById('comissao-cargo');
  
  if (!tipoBeneficiario) {
    alert('Selecione o tipo de beneficiário');
    return;
  }
  
  const data = {
    tipo: document.getElementById('comissao-tipo').value,
    tipo_valor: tipoValor,
    data_previsao_pagamento: document.getElementById('comissao-data-previsao').value,
    observacoes: document.getElementById('comissao-observacoes').value
  };
  
  if (tipoBeneficiario === 'funcionario') {
    const usuarioId = parseInt(document.getElementById('comissao-beneficiario').value);
    if (!usuarioId) {
      alert('Selecione um funcionário');
      return;
    }
    data.usuario_id = usuarioId;
    data.cargo = cargoSelect.value || null;
  } else if (tipoBeneficiario === 'outros') {
    const pessoaId = parseInt(document.getElementById('comissao-pessoa-id').value);
    if (!pessoaId) {
      alert('Selecione uma pessoa da busca');
      return;
    }
    data.pessoa_id = pessoaId;
  }
  
  if (tipoValor === 'fixo') {
    data.valor_fixo = parseFloat(document.getElementById('comissao-valor-fixo').value);
  } else {
    data.valor_percentual = parseFloat(document.getElementById('comissao-percentual').value);
    data.base_calculo = parseFloat(document.getElementById('comissao-base-calculo').value);
  }
  
  try {
    const url = comissaoEditandoId 
      ? `${API_URL}/vendas/comissoes/${comissaoEditandoId}`
      : `${API_URL}/vendas/${vendaAtualId}/comissoes`;
    const method = comissaoEditandoId ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    
    if (response.ok) {
      alert(comissaoEditandoId ? 'Comissão atualizada com sucesso!' : 'Comissão criada com sucesso!');
      fecharModalComissao();
      carregarComissoesVenda();
    } else {
      const error = await response.json();
      alert('Erro ao salvar comissão: ' + error.error);
    }
  } catch (error) {
    alert('Erro ao salvar comissão: ' + error.message);
  }
}

window.editarComissao = async function(id) {
  comissaoEditandoId = id;
  
  const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/comissoes`);
  const comissoes = await response.json();
  const comissao = comissoes.find(c => c.id === id);
  
  if (!comissao) {
    alert('Comissão não encontrada');
    return;
  }
  
  await abrirModalNovaComissao();
  
  document.querySelector('#modal-comissao h2').textContent = 'Editar Comissão';
  
  document.getElementById('comissao-beneficiario').value = comissao.usuario_id;
  carregarCargosUsuario();
  
  if (comissao.cargo) {
    setTimeout(() => {
      document.getElementById('comissao-cargo').value = comissao.cargo;
    }, 100);
  }
  
  document.getElementById('comissao-tipo').value = comissao.tipo || 'comissao';
  document.getElementById('comissao-tipo-valor').value = comissao.tipo_valor;
  document.getElementById('comissao-data-previsao').value = comissao.data_previsao_pagamento;
  document.getElementById('comissao-observacoes').value = comissao.observacoes || '';
  
  alternarTipoValorComissao();
  
  if (comissao.tipo_valor === 'fixo') {
    document.getElementById('comissao-valor-fixo').value = comissao.valor_fixo;
  } else {
    document.getElementById('comissao-percentual').value = comissao.valor_percentual;
    document.getElementById('comissao-base-calculo').value = comissao.base_calculo;
    calcularValorComissao();
  }
};

window.excluirComissao = async function(id) {
  if (!confirm('Deseja realmente excluir esta comissão? O lançamento no contas a pagar também será removido.')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/vendas/comissoes/${id}`, {
      method: 'DELETE'
    });
    
    if (response.ok) {
      alert('Comissão excluída com sucesso!');
      carregarComissoesVenda();
    } else {
      let errorMessage = 'Erro ao excluir comissão';
      try {
        const error = await response.json();
        errorMessage = error.error || errorMessage;
      } catch (e) {
        console.error('Erro ao fazer parse da resposta:', e);
        errorMessage = `Erro ${response.status}: ${response.statusText}`;
      }
      alert(errorMessage);
    }
  } catch (error) {
    alert('Erro ao excluir comissão: ' + error.message);
  }
};

window.fecharModalComissao = function() {
  const modal = document.getElementById('modal-comissao');
  if (modal) modal.remove();
  comissaoEditandoId = null;
};

function escaparHTML(texto) {
  if (!texto) return '';
  const div = document.createElement('div');
  div.textContent = texto;
  return div.innerHTML;
}

async function carregarUsuarios() {
  try {
    const response = await fetch(`${API_URL}/usuarios`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error(`Erro HTTP: ${response.status}`);
    }
    
    const usuarios = await response.json();
    
    const container = document.getElementById('usuarios-list');
    if (!usuarios || usuarios.length === 0) {
      container.innerHTML = '<p style="text-align: center; color: #718096;">Nenhum usuário cadastrado</p>';
      return;
    }
    
    const cargoEmojis = {
      'vendedor': '💼',
      'supervisor': '👔',
      'diretor': '👑'
    };
    
    const isDiretor = usuarioLogado && usuarioLogado.cargo && usuarioLogado.cargo.toLowerCase() === 'diretor';
    
    const tabela = document.createElement('table');
    tabela.className = 'data-table';
    
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    ['Nome', 'Cargos', 'Email', 'Telefone', isDiretor && 'Status', 'Ações']
      .filter(Boolean)
      .forEach(header => {
        const th = document.createElement('th');
        th.textContent = header;
        headerRow.appendChild(th);
      });
    thead.appendChild(headerRow);
    tabela.appendChild(thead);
    
    const tbody = document.createElement('tbody');
    usuarios.forEach(u => {
      const tr = document.createElement('tr');
      if (!u.ativo) {
        tr.style.opacity = '0.6';
        tr.style.backgroundColor = '#fef2f2';
      }
      
      const tdNome = document.createElement('td');
      tdNome.textContent = u.nome;
      tr.appendChild(tdNome);
      
      const tdCargos = document.createElement('td');
      let cargosDisplay = '-';
      if (u.cargos && u.cargos.length > 0) {
        const cargosArray = u.cargos
          .filter(c => c.cargo)
          .map(c => `${cargoEmojis[c.cargo] || '👤'} ${c.cargo.charAt(0).toUpperCase() + c.cargo.slice(1)} (${c.comissao_percentual}%)`);
        if (cargosArray.length > 0) {
          tdCargos.innerHTML = cargosArray.join('<br>');
        } else {
          tdCargos.textContent = '-';
        }
      } else if (u.cargo) {
        tdCargos.textContent = `${cargoEmojis[u.cargo] || '👤'} ${u.cargo.charAt(0).toUpperCase() + u.cargo.slice(1)}`;
      } else {
        tdCargos.textContent = '-';
      }
      tr.appendChild(tdCargos);
      
      const tdEmail = document.createElement('td');
      tdEmail.textContent = u.email || '-';
      tr.appendChild(tdEmail);
      
      const tdTelefone = document.createElement('td');
      tdTelefone.textContent = u.telefone || '-';
      tr.appendChild(tdTelefone);
      
      if (isDiretor) {
        const tdStatus = document.createElement('td');
        const badge = document.createElement('span');
        badge.style.cssText = 'padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 600; color: white;';
        if (u.ativo) {
          badge.style.background = '#10b981';
          badge.textContent = '✓ Ativo';
        } else {
          badge.style.background = '#ef4444';
          badge.textContent = '✗ Desativado';
        }
        tdStatus.appendChild(badge);
        tr.appendChild(tdStatus);
      }
      
      const tdAcoes = document.createElement('td');
      const btnEditar = document.createElement('button');
      btnEditar.className = 'btn btn-sm btn-secondary';
      btnEditar.textContent = 'Editar';
      btnEditar.disabled = !u.ativo;
      btnEditar.onclick = () => editarUsuario(u.id);
      tdAcoes.appendChild(btnEditar);
      
      if (isDiretor) {
        if (u.ativo) {
          const btnDesativar = document.createElement('button');
          btnDesativar.className = 'btn btn-sm btn-danger';
          btnDesativar.textContent = '🔒 Desativar';
          btnDesativar.onclick = () => desativarUsuario(u.id, u.nome);
          tdAcoes.appendChild(btnDesativar);
        } else {
          const btnAtivar = document.createElement('button');
          btnAtivar.className = 'btn btn-sm btn-success';
          btnAtivar.textContent = '✓ Ativar';
          btnAtivar.onclick = () => ativarUsuario(u.id, u.nome);
          tdAcoes.appendChild(btnAtivar);
        }
      } else {
        const btnExcluir = document.createElement('button');
        btnExcluir.className = 'btn btn-sm btn-danger';
        btnExcluir.textContent = 'Excluir';
        btnExcluir.disabled = !u.ativo;
        btnExcluir.onclick = () => excluirUsuario(u.id);
        tdAcoes.appendChild(btnExcluir);
      }
      
      tr.appendChild(tdAcoes);
      tbody.appendChild(tr);
    });
    
    tabela.appendChild(tbody);
    container.innerHTML = '';
    container.appendChild(tabela);
  } catch (error) {
    console.error('Erro ao carregar usuários:', error);
    const container = document.getElementById('usuarios-list');
    if (container) {
      container.innerHTML = '<p style="color: red; text-align: center; padding: 20px;">Erro ao carregar usuários. Por favor, tente novamente.</p>';
    }
  }
}

function toggleCargoComissao(checkbox) {
  const cargo = checkbox.dataset.cargo;
  const comissaoInput = document.querySelector(`.cargo-comissao[data-cargo="${cargo}"]`);
  if (checkbox.checked) {
    comissaoInput.disabled = false;
    comissaoInput.focus();
  } else {
    comissaoInput.disabled = true;
    comissaoInput.value = '';
  }
}

function atualizarCampoSupervisor() {
  const cargo = document.getElementById('usuario-cargo').value;
  const campoSupervisor = document.getElementById('campo-supervisor');
  
  if (cargo === 'vendedor') {
    campoSupervisor.style.display = 'block';
    carregarSupervisoresDisponiveis();
  } else {
    campoSupervisor.style.display = 'none';
    document.getElementById('usuario-supervisor').value = '';
  }
}

async function carregarSupervisoresDisponiveis() {
  try {
    const response = await fetch(`${API_URL}/usuarios`, {
      credentials: 'include'
    });
    const usuarios = await response.json();
    
    const supervisores = usuarios.filter(u => 
      (u.cargo === 'supervisor' || u.cargo === 'diretor') && u.ativo === true
    );
    
    const select = document.getElementById('usuario-supervisor');
    select.innerHTML = '<option value="">Sem supervisor</option>';
    
    supervisores.forEach(sup => {
      const option = document.createElement('option');
      option.value = sup.id;
      const cargoLabel = sup.cargo.charAt(0).toUpperCase() + sup.cargo.slice(1);
      option.textContent = `${sup.nome} (${cargoLabel})`;
      select.appendChild(option);
    });
  } catch (error) {
    console.error('Erro ao carregar supervisores:', error);
  }
}

function mostrarFormUsuario() {
  const usuarioId = document.getElementById('usuario-id');
  if (usuarioId) usuarioId.value = '';
  resetarFormularioSeguro('usuario-form');
  
  document.querySelectorAll('.cargo-checkbox').forEach(cb => {
    cb.checked = false;
  });
  document.querySelectorAll('.cargo-comissao').forEach(input => {
    input.disabled = true;
    input.value = '';
  });
  
  const campoSupervisor = document.getElementById('campo-supervisor');
  if (campoSupervisor) campoSupervisor.style.display = 'none';
  
  const campoSenha = document.getElementById('usuario-senha').closest('.form-group');
  if (campoSenha) campoSenha.style.display = 'block';
  
  const labelSenha = document.getElementById('usuario-senha-label');
  if (labelSenha) labelSenha.textContent = 'Senha *';
  
  const titulo = document.getElementById('modal-usuario-titulo');
  if (titulo) titulo.textContent = 'Novo Usuário';
  const modal = document.getElementById('modal-usuario');
  if (modal) modal.style.display = 'flex';
}

async function salvarUsuario(event) {
  event.preventDefault();
  
  const id = document.getElementById('usuario-id').value;
  const nome = document.getElementById('usuario-nome').value;
  const cpf = document.getElementById('usuario-cpf').value;
  const email = document.getElementById('usuario-email').value;
  const telefone = document.getElementById('usuario-telefone').value;
  const cargo = document.getElementById('usuario-cargo').value;
  const supervisorId = document.getElementById('usuario-supervisor').value;
  const senha = document.getElementById('usuario-senha').value;
  
  if (!cargo) {
    alert('Selecione o cargo principal do usuário');
    return;
  }
  
  if (!id && !senha) {
    alert('Defina uma senha para o novo usuário');
    return;
  }
  
  const cargos = [];
  document.querySelectorAll('.cargo-checkbox:checked').forEach(checkbox => {
    const cargoComissao = checkbox.value;
    const comissaoInput = document.querySelector(`.cargo-comissao[data-cargo="${cargoComissao}"]`);
    const comissao = comissaoInput.value ? parseFloat(comissaoInput.value) : 0;
    cargos.push({ cargo: cargoComissao, comissao_percentual: comissao });
  });
  
  const data = {
    nome,
    cargo: cargo,
    comissao_percentual: 0,
    cargos,
    cpf: cpf || null,
    email: email || null,
    telefone: telefone || null,
    supervisor_id: supervisorId || null
  };
  
  if (!id && senha) {
    data.senha = senha;
  }
  
  try {
    const url = id ? `${API_URL}/usuarios/${id}` : `${API_URL}/usuarios`;
    const method = id ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data)
    });
    
    if (response.ok) {
      alert(id ? 'Usuário atualizado com sucesso!' : 'Usuário cadastrado com sucesso!');
      fecharModal('modal-usuario');
      carregarUsuarios();
    } else {
      const error = await response.json();
      alert('Erro ao salvar usuário: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    alert('Erro ao salvar usuário: ' + error.message);
  }
}

async function editarUsuario(id) {
  try {
    const response = await fetch(`${API_URL}/usuarios/${id}`, {
      credentials: 'include'
    });
    const usuario = await response.json();
    
    document.getElementById('usuario-id').value = usuario.id;
    document.getElementById('usuario-nome').value = usuario.nome;
    document.getElementById('usuario-cpf').value = usuario.cpf || '';
    document.getElementById('usuario-email').value = usuario.email || '';
    document.getElementById('usuario-telefone').value = usuario.telefone || '';
    document.getElementById('usuario-cargo').value = usuario.cargo || '';
    
    const campoSenha = document.getElementById('usuario-senha').closest('.form-group');
    if (campoSenha) campoSenha.style.display = 'none';
    
    const labelSenha = document.getElementById('usuario-senha-label');
    if (labelSenha) labelSenha.textContent = 'Senha (deixe em branco para não alterar)';
    
    await carregarSupervisoresDisponiveis();
    document.getElementById('usuario-supervisor').value = usuario.supervisor_id || '';
    
    const campoSupervisor = document.getElementById('campo-supervisor');
    if (usuario.cargo === 'vendedor') {
      campoSupervisor.style.display = 'block';
    } else {
      campoSupervisor.style.display = 'none';
    }
    
    document.querySelectorAll('.cargo-checkbox').forEach(cb => {
      cb.checked = false;
    });
    document.querySelectorAll('.cargo-comissao').forEach(input => {
      input.disabled = true;
      input.value = '';
    });
    
    if (usuario.cargos && usuario.cargos.length > 0) {
      usuario.cargos.forEach(cargoItem => {
        const checkbox = document.querySelector(`.cargo-checkbox[value="${cargoItem.cargo}"]`);
        const comissaoInput = document.querySelector(`.cargo-comissao[data-cargo="${cargoItem.cargo}"]`);
        if (checkbox) {
          checkbox.checked = true;
          comissaoInput.disabled = false;
          comissaoInput.value = cargoItem.comissao_percentual || 0;
        }
      });
    }
    
    document.getElementById('modal-usuario-titulo').textContent = 'Editar Usuário';
    document.getElementById('modal-usuario').style.display = 'flex';
  } catch (error) {
    alert('Erro ao carregar usuário: ' + error.message);
  }
}

async function excluirUsuario(id) {
  if (!confirm('Deseja realmente desativar este usuário?')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/usuarios/${id}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    
    if (response.ok) {
      alert('Usuário desativado com sucesso!');
      carregarUsuarios();
    } else {
      let errorMessage = 'Erro ao desativar usuário';
      try {
        const error = await response.json();
        errorMessage = error.error || errorMessage;
      } catch (e) {
        console.error('Erro ao fazer parse da resposta:', e);
        errorMessage = `Erro ${response.status}: ${response.statusText}`;
      }
      alert(errorMessage);
    }
  } catch (error) {
    alert('Erro ao desativar usuário: ' + error.message);
  }
}

// Desativar usuário (apenas diretores)
window.desativarUsuario = async function(id, nome) {
  console.log('🔴 [desativarUsuario] CHAMADA:', id, nome);
  console.log('🔴 [desativarUsuario] API_URL:', API_URL);
  
  if (!confirm(`Deseja realmente DESATIVAR o usuário "${nome}"?\n\n⚠️ Ao desativar, o usuário não poderá mais acessar o sistema.`)) {
    console.log('🔴 [desativarUsuario] Usuário cancelou');
    return;
  }
  
  console.log('🔴 [desativarUsuario] Usuário confirmou, fazendo requisição...');
  
  try {
    const response = await fetch(`${API_URL}/usuarios/${id}/desativar`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    console.log('🔴 [desativarUsuario] Response status:', response.status);
    console.log('🔴 [desativarUsuario] Response ok:', response.ok);
    
    const data = await response.json();
    console.log('🔴 [desativarUsuario] Response data:', data);
    
    if (response.ok && data.success) {
      console.log('🔴 [desativarUsuario] SUCESSO! Mostrando alerta e recarregando...');
      mostrarAlerta('Usuário desativado com sucesso! Ele não poderá mais acessar o sistema.', 'success');
      carregarUsuarios();
    } else {
      console.log('🔴 [desativarUsuario] FALHA:', data.error);
      mostrarAlerta(data.error || 'Erro ao desativar usuário', 'error');
    }
  } catch (error) {
    console.error('🔴 [desativarUsuario] ERRO CATCH:', error);
    mostrarAlerta('Erro ao desativar usuário: ' + error.message, 'error');
  }
};

// Ativar usuário (apenas diretores)
window.ativarUsuario = async function(id, nome) {
  if (!confirm(`Deseja realmente ATIVAR o usuário "${nome}"?\n\n✓ Ao ativar, o usuário poderá acessar o sistema novamente.`)) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/usuarios/${id}/ativar`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      mostrarAlerta('Usuário ativado com sucesso! Ele já pode acessar o sistema.', 'success');
      carregarUsuarios();
    } else {
      mostrarAlerta(data.error || 'Erro ao ativar usuário', 'error');
    }
  } catch (error) {
    console.error('Erro ao ativar usuário:', error);
    mostrarAlerta('Erro ao ativar usuário: ' + error.message, 'error');
  }
};

async function carregarContasBancarias() {
  try {
    const response = await fetch(`${API_URL}/contas-bancarias`);
    const contas = await response.json();
    
    const listDiv = document.getElementById('contas-bancarias-list');
    
    if (contas.length === 0) {
      listDiv.innerHTML = '<p style="text-align: center; padding: 40px; color: #a0aec0;">Nenhuma conta bancária cadastrada ainda.</p>';
      return;
    }
    
    listDiv.innerHTML = `
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(350px, 1fr)); gap: 20px;">
        ${contas.map(conta => `
          <div class="content-card" style="padding: 20px;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px;">
              <div>
                <h3 style="font-size: 18px; font-weight: 600; color: #2d3748; margin-bottom: 4px;">${conta.nome}</h3>
                <p style="font-size: 14px; color: #718096;">${conta.banco || 'Banco não informado'}</p>
              </div>
              <span style="background: #e6fffa; color: #38b2ac; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 500;">
                ${conta.tipo.charAt(0).toUpperCase() + conta.tipo.slice(1)}
              </span>
            </div>
            
            ${conta.agencia || conta.conta ? `
              <div style="display: flex; gap: 16px; margin-bottom: 16px; padding: 12px; background: #f7fafc; border-radius: 8px;">
                ${conta.agencia ? `
                  <div>
                    <div style="font-size: 11px; color: #a0aec0; text-transform: uppercase; margin-bottom: 4px;">Agência</div>
                    <div style="font-weight: 500; color: #2d3748;">${conta.agencia}</div>
                  </div>
                ` : ''}
                ${conta.conta ? `
                  <div>
                    <div style="font-size: 11px; color: #a0aec0; text-transform: uppercase; margin-bottom: 4px;">Conta</div>
                    <div style="font-weight: 500; color: #2d3748;">${conta.conta}</div>
                  </div>
                ` : ''}
              </div>
            ` : ''}
            
            <div style="border-top: 1px solid #e2e8f0; padding-top: 16px; margin-bottom: 16px;">
              <div style="font-size: 13px; color: #718096; margin-bottom: 4px;">Saldo Atual</div>
              <div style="font-size: 24px; font-weight: 700; color: ${parseFloat(conta.saldo_atual) >= 0 ? '#38b2ac' : '#e53e3e'};">
                R$ ${parseFloat(conta.saldo_atual).toFixed(2).replace('.', ',')}
              </div>
              <div style="font-size: 12px; color: #a0aec0; margin-top: 4px;">
                Saldo inicial: R$ ${parseFloat(conta.saldo_inicial).toFixed(2).replace('.', ',')}
              </div>
            </div>
            
            <div style="display: flex; gap: 8px;">
              <button class="btn btn-secondary btn-sm" style="flex: 1;" onclick="verExtrato(${conta.id})">
                📊 Extrato
              </button>
              <button class="btn btn-secondary btn-sm" onclick="editarContaBancaria(${conta.id})">
                ✏️
              </button>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  } catch (error) {
    console.error('Erro ao carregar contas bancárias:', error);
    document.getElementById('contas-bancarias-list').innerHTML = '<p style="color: #e53e3e; text-align: center; padding: 40px;">Erro ao carregar contas bancárias.</p>';
  }
}

window.mostrarFormContaBancaria = function() {
  const modalHtml = `
    <div id="modal-conta" class="modal" style="display: flex;">
      <div class="modal-content" style="max-width: 600px;">
        <div class="modal-header">
          <h2 class="modal-title">Nova Conta Bancária</h2>
          <span class="close" onclick="fecharModal('modal-conta')">&times;</span>
        </div>
        <form id="conta-form" onsubmit="salvarContaBancaria(event)">
          <input type="hidden" id="conta-id">
          <div class="form-group">
            <label>Nome da Conta *</label>
            <input type="text" id="conta-nome" required placeholder="Ex: Conta Corrente Principal">
          </div>
          
          <div class="grid-2">
            <div class="form-group">
              <label>Banco</label>
              <input type="text" id="conta-banco" placeholder="Ex: Banco do Brasil">
            </div>
            <div class="form-group">
              <label>Tipo de Conta *</label>
              <select id="conta-tipo" required>
                <option value="corrente">Conta Corrente</option>
                <option value="poupanca">Poupança</option>
                <option value="investimento">Investimento</option>
              </select>
            </div>
          </div>
          
          <div class="grid-2">
            <div class="form-group">
              <label>Agência</label>
              <input type="text" id="conta-agencia" placeholder="Ex: 1234-5">
            </div>
            <div class="form-group">
              <label>Número da Conta</label>
              <input type="text" id="conta-conta" placeholder="Ex: 12345-6">
            </div>
          </div>
          
          <div class="form-group">
            <label>Saldo Inicial</label>
            <input type="number" id="conta-saldo" step="0.01" value="0" placeholder="0.00">
            <small style="color: #718096; font-size: 12px;">Informe o saldo atual da conta para iniciar o controle</small>
          </div>
          
          <div style="display: flex; gap: 12px; justify-content: flex-end; margin-top: 24px;">
            <button type="button" class="btn btn-secondary" onclick="fecharModal('modal-conta')">Cancelar</button>
            <button type="submit" class="btn btn-primary">Salvar Conta</button>
          </div>
        </form>
      </div>
    </div>
  `;
  
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.salvarContaBancaria = async function(event) {
  event.preventDefault();
  
  const id = document.getElementById('conta-id').value;
  const data = {
    nome: document.getElementById('conta-nome').value,
    banco: document.getElementById('conta-banco').value || null,
    tipo: document.getElementById('conta-tipo').value,
    agencia: document.getElementById('conta-agencia').value || null,
    conta: document.getElementById('conta-conta').value || null,
    saldo_inicial: parseFloat(document.getElementById('conta-saldo').value) || 0
  };
  
  try {
    const url = id ? `${API_URL}/contas-bancarias/${id}` : `${API_URL}/contas-bancarias`;
    const method = id ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    
    if (response.ok) {
      alert(id ? 'Conta atualizada com sucesso!' : 'Conta cadastrada com sucesso!');
      fecharModal('modal-conta');
      carregarContasBancarias();
    } else {
      const error = await response.json();
      alert('Erro ao salvar conta: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    alert('Erro ao salvar conta: ' + error.message);
  }
};

window.editarContaBancaria = async function(id) {
  try {
    const response = await fetch(`${API_URL}/contas-bancarias/${id}`);
    const conta = await response.json();
    
    mostrarFormContaBancaria();
    
    setTimeout(() => {
      document.getElementById('conta-id').value = conta.id;
      document.getElementById('conta-nome').value = conta.nome;
      document.getElementById('conta-banco').value = conta.banco || '';
      document.getElementById('conta-tipo').value = conta.tipo;
      document.getElementById('conta-agencia').value = conta.agencia || '';
      document.getElementById('conta-conta').value = conta.conta || '';
      document.getElementById('conta-saldo').value = conta.saldo_inicial;
      
      document.querySelector('#modal-conta .modal-title').textContent = 'Editar Conta Bancária';
    }, 100);
  } catch (error) {
    alert('Erro ao carregar conta: ' + error.message);
  }
};

window.mostrarModalTransferencia = async function() {
  try {
    const response = await fetch(`${API_URL}/contas-bancarias`);
    const contas = await response.json();
    
    const modalHtml = `
      <div id="modal-transferencia" class="modal" style="display: flex;">
        <div class="modal-content" style="max-width: 600px;">
          <div class="modal-header">
            <h2 class="modal-title">⇄ Nova Transferência Bancária</h2>
            <span class="close" onclick="fecharModal('modal-transferencia')">&times;</span>
          </div>
          <form id="transferencia-form" onsubmit="salvarTransferencia(event)">
            <div class="form-group">
              <label>Conta de Origem *</label>
              <select id="transfer-conta-origem" required class="form-control">
                <option value="">Selecione a conta de origem</option>
                ${contas.map(c => `<option value="${c.id}">${c.nome} (R$ ${parseFloat(c.saldo_atual).toFixed(2).replace('.', ',')})</option>`).join('')}
              </select>
            </div>
            
            <div class="form-group">
              <label>Conta de Destino *</label>
              <select id="transfer-conta-destino" required class="form-control">
                <option value="">Selecione a conta de destino</option>
                ${contas.map(c => `<option value="${c.id}">${c.nome} (R$ ${parseFloat(c.saldo_atual).toFixed(2).replace('.', ',')})</option>`).join('')}
              </select>
            </div>
            
            <div class="grid-2">
              <div class="form-group">
                <label>Valor *</label>
                <input type="number" id="transfer-valor" required step="0.01" min="0.01" placeholder="0,00" class="form-control">
              </div>
              
              <div class="form-group">
                <label>Data da Transferência *</label>
                <input type="date" id="transfer-data" required class="form-control" value="${new Date().toISOString().split('T')[0]}">
              </div>
            </div>
            
            <div class="form-group">
              <label>Descrição (opcional)</label>
              <input type="text" id="transfer-descricao" placeholder="Ex: Transferência para pagamento de fornecedores" class="form-control">
            </div>
            
            <div style="display: flex; gap: 12px; justify-content: flex-end; margin-top: 24px;">
              <button type="button" class="btn btn-secondary" onclick="fecharModal('modal-transferencia')">Cancelar</button>
              <button type="submit" class="btn btn-primary">Realizar Transferência</button>
            </div>
          </form>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHtml);
  } catch (error) {
    alert('Erro ao carregar contas: ' + error.message);
  }
};

window.salvarTransferencia = async function(event) {
  event.preventDefault();
  
  const contaOrigemId = document.getElementById('transfer-conta-origem').value;
  const contaDestinoId = document.getElementById('transfer-conta-destino').value;
  const valor = parseFloat(document.getElementById('transfer-valor').value);
  const dataLiquidacao = document.getElementById('transfer-data').value;
  const descricao = document.getElementById('transfer-descricao').value || null;
  
  if (contaOrigemId === contaDestinoId) {
    alert('Conta de origem e destino não podem ser iguais!');
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/financeiro/transferencias`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conta_origem_id: parseInt(contaOrigemId),
        conta_destino_id: parseInt(contaDestinoId),
        valor,
        data_liquidacao: dataLiquidacao,
        descricao
      })
    });
    
    if (response.ok) {
      alert('Transferência realizada com sucesso!');
      fecharModal('modal-transferencia');
      carregarContasBancarias();
    } else {
      const error = await response.json();
      alert('Erro ao realizar transferência: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    alert('Erro ao realizar transferência: ' + error.message);
  }
};

let extratoContaAtual = null;

window.verExtrato = async function(contaId) {
  extratoContaAtual = contaId;
  showPage('extrato-bancario');
  carregarExtrato(contaId);
};

async function carregarExtrato(contaId) {
  if (!contaId) return;
  
  try {
    const response = await fetch(`${API_URL}/contas-bancarias/${contaId}/extrato`);
    const data = await response.json();
    
    document.getElementById('extrato-titulo').textContent = `📄 Extrato - ${data.conta.nome}`;
    document.getElementById('extrato-subtitulo').textContent = data.conta.banco || 'Visualize todas as movimentações';
    
    document.getElementById('extrato-saldo-inicial').textContent = `R$ ${parseFloat(data.saldo_inicial).toFixed(2).replace('.', ',')}`;
    document.getElementById('extrato-saldo-atual').textContent = `R$ ${parseFloat(data.saldo_atual).toFixed(2).replace('.', ',')}`;
    
    const variacao = parseFloat(data.saldo_atual) - parseFloat(data.saldo_inicial);
    const variacaoCard = document.getElementById('extrato-variacao-card');
    const variacaoLabel = document.getElementById('extrato-variacao-label');
    const variacaoValor = document.getElementById('extrato-variacao-valor');
    
    if (variacao >= 0) {
      variacaoCard.style.background = '#f0fff4';
      variacaoCard.style.borderColor = '#9ae6b4';
      variacaoLabel.style.color = '#38a169';
      variacaoValor.style.color = '#38a169';
      variacaoValor.textContent = `+R$ ${variacao.toFixed(2).replace('.', ',')}`;
    } else {
      variacaoCard.style.background = '#fff5f5';
      variacaoCard.style.borderColor = '#fc8181';
      variacaoLabel.style.color = '#e53e3e';
      variacaoValor.style.color = '#e53e3e';
      variacaoValor.textContent = `R$ ${variacao.toFixed(2).replace('.', ',')}`;
    }
    
    const movimentacoesDiv = document.getElementById('extrato-movimentacoes');
    
    if (data.movimentacoes.length === 0) {
      movimentacoesDiv.innerHTML = '<div style="text-align: center; padding: 40px; color: #a0aec0;">Nenhuma movimentação registrada</div>';
    } else {
      movimentacoesDiv.innerHTML = data.movimentacoes.map(mov => {
        if (mov.tipo === 'resumo_dia') {
          return `
            <div style="background: #edf2f7; padding: 12px 16px; margin: 16px 0 8px 0; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
              <div style="font-weight: 600; color: #2d3748;">📅 ${new Date(mov.data).toLocaleDateString('pt-BR')}</div>
              <div style="display: flex; gap: 24px; font-size: 14px;">
                <span style="color: #38a169;">▲ R$ ${parseFloat(mov.receitas_dia).toFixed(2).replace('.', ',')}</span>
                <span style="color: #e53e3e;">▼ R$ ${parseFloat(mov.despesas_dia).toFixed(2).replace('.', ',')}</span>
                <span style="font-weight: 600;">Saldo: R$ ${parseFloat(mov.saldo_dia).toFixed(2).replace('.', ',')}</span>
              </div>
            </div>
          `;
        }
        
        const icone = mov.tipo === 'receita' ? '💰' : '💸';
        const cor = mov.tipo === 'receita' ? '#38a169' : '#e53e3e';
        const conciliadoBadge = mov.conciliado ? '<span style="background: #48bb78; color: white; padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600; margin-left: 8px;">✓ Conciliado</span>' : '';
        
        return `
          <div style="padding: 14px 16px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; gap: 16px;">
            <div style="flex: 1;">
              <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
                <span>${icone}</span>
                <span style="font-weight: 500; color: #2d3748; font-size: 14px;">${mov.descricao}</span>
                ${mov.venda_numero ? `<span style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600;">${mov.venda_numero}</span>` : ''}
                ${conciliadoBadge}
              </div>
              <div style="font-size: 12px; color: #a0aec0;">
                ${mov.dados_pagamento?.metodo ? `${mov.dados_pagamento.metodo.toUpperCase()} • ` : ''}
                ${new Date(mov.data_pagamento).toLocaleDateString('pt-BR')}
              </div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 16px; font-weight: 600; color: ${cor};">
                ${mov.tipo === 'receita' ? '+' : '-'}R$ ${parseFloat(mov.valor).toFixed(2).replace('.', ',')}
              </div>
              <div style="font-size: 12px; color: #718096;">
                Saldo: R$ ${parseFloat(mov.saldo_apos).toFixed(2).replace('.', ',')}
              </div>
            </div>
            <div style="display: flex; gap: 8px; flex-shrink: 0;">
              ${mov.venda_id ? `<button onclick="verReserva(${mov.venda_id})" class="btn-icon" title="Ver Reserva" style="background: #667eea; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 12px;">🔍</button>` : ''}
              ${!mov.conciliado ? `
                <button onclick="editarLancamentoExtrato('${mov.tipo}', ${mov.id})" class="btn-icon" title="Editar" style="background: #4299e1; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 12px;">✏️</button>
                <button onclick="excluirLancamentoExtrato('${mov.tipo}', ${mov.id})" class="btn-icon" title="Excluir" style="background: #f56565; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 12px;">🗑️</button>
                <button onclick="conciliarLancamento('${mov.tipo}', ${mov.id})" class="btn-icon" title="Conciliar" style="background: #48bb78; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 12px;">✓</button>
              ` : `
                <button onclick="desconciliarLancamento('${mov.tipo}', ${mov.id})" class="btn-icon" title="Desconciliar" style="background: #ed8936; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 12px;">↩️</button>
              `}
            </div>
          </div>
        `;
      }).join('');
    }
  } catch (error) {
    alert('Erro ao carregar extrato: ' + error.message);
  }
}

window.verReserva = async function(vendaId) {
  showPage('vendas');
  await carregarVendas();
  setTimeout(() => {
    verDetalhes(vendaId);
  }, 500);
};

window.conciliarLancamento = async function(tipo, id) {
  if (!confirm('Deseja conciliar este lançamento? Uma vez conciliado, ele não poderá ser editado ou excluído.')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/contas-bancarias/lancamento/conciliar`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo, id })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao conciliar lançamento');
    }
    
    if (extratoContaAtual) {
      carregarExtrato(extratoContaAtual);
    }
  } catch (error) {
    alert('Erro ao conciliar: ' + error.message);
  }
};

window.desconciliarLancamento = async function(tipo, id) {
  if (!confirm('Deseja desconciliar este lançamento? Ele poderá ser editado ou excluído novamente.')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/contas-bancarias/lancamento/desconciliar`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo, id })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao desconciliar lançamento');
    }
    
    if (extratoContaAtual) {
      carregarExtrato(extratoContaAtual);
    }
  } catch (error) {
    alert('Erro ao desconciliar: ' + error.message);
  }
};

window.editarLancamentoExtrato = async function(tipo, id) {
  try {
    if (tipo === 'receita') {
      abrirDetalhesLancamento('receber', id);
    } else {
      abrirDetalhesLancamento('pagar', id);
    }
  } catch (error) {
    alert('Erro ao editar lançamento: ' + error.message);
  }
};

window.liquidarContaDireta = async function(tipo, id) {
  try {
    const endpoint = tipo === 'receber' ? `/financeiro/contas-receber/${id}` : `/financeiro/contas-pagar/${id}`;
    const response = await fetch(`${API_URL}${endpoint}`);
    
    if (!response.ok) {
      throw new Error('Erro ao carregar dados da conta');
    }
    
    const conta = await response.json();
    abrirModalPagamento(tipo, conta);
  } catch (error) {
    console.error('Erro ao abrir liquidação:', error);
    mostrarAlerta('Erro ao carregar dados para liquidação', 'error');
  }
};

window.excluirLancamentoExtrato = async function(tipo, id) {
  const motivo = prompt('Informe o motivo da exclusão:');
  if (!motivo || motivo.trim() === '') {
    mostrarAlerta('Motivo da exclusão é obrigatório', 'error');
    return;
  }
  
  if (!confirm('Deseja realmente excluir este lançamento?')) {
    return;
  }
  
  try {
    const endpoint = tipo === 'receita' ? 'contas-receber' : 'contas-pagar';
    const response = await fetch(`${API_URL}/${endpoint}/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo_cancelamento: motivo.trim() })
    });
    
    if (response.ok) {
      mostrarAlerta('Lançamento excluído com sucesso!', 'success');
      if (extratoContaAtual) {
        carregarExtrato(extratoContaAtual);
      }
    } else {
      // Tentar fazer parse do JSON, mas se falhar, usar mensagem genérica
      let errorMessage = 'Erro ao excluir lançamento';
      try {
        const error = await response.json();
        errorMessage = error.error || errorMessage;
      } catch (e) {
        console.error('Erro ao fazer parse da resposta:', e);
        errorMessage = `Erro ${response.status}: ${response.statusText}`;
      }
      mostrarAlerta(errorMessage, 'error');
    }
  } catch (error) {
    console.error('Erro ao excluir:', error);
    mostrarAlerta('Erro ao excluir: ' + error.message, 'error');
  }
};

async function carregarCategorias() {
  try {
    const response = await fetch(`${API_URL}/categorias-plano-contas`);
    
    if (!response.ok) {
      throw new Error(`Erro HTTP: ${response.status}`);
    }
    
    const categorias = await response.json();
    const listDiv = document.getElementById('categorias-list');
    
    if (!listDiv) {
      console.error('Elemento categorias-list não encontrado');
      return;
    }
    
    if (categorias.length === 0) {
      listDiv.innerHTML = '<p style="text-align: center; padding: 40px; color: #a0aec0;">Nenhuma categoria cadastrada. Clique em "+ Nova Categoria" para começar.</p>';
      return;
    }
    
    const categoriasReceita = categorias.filter(c => c.tipo === 'receita');
    const categoriasDespesa = categorias.filter(c => c.tipo === 'despesa');
    
    const renderizarArvore = (cats, paiId = null, depth = 1) => {
      const categoriasFilhas = cats.filter(c => c.categoria_pai_id === paiId);
      let html = '';
      
      categoriasFilhas.forEach(cat => {
        const indentacao = '&nbsp;'.repeat((depth - 1) * 4);
        const filhas = cats.filter(c => c.categoria_pai_id === cat.id);
        const temFilhas = filhas.length > 0;
        
        html += `
          <div style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; background: ${depth === 1 ? '#f7fafc' : 'white'};">
            <div style="flex: 1;">
              <div style="display: flex; align-items: center; gap: 8px;">
                ${indentacao}
                <span style="font-weight: ${depth === 1 ? '600' : '500'}; color: #2d3748; font-size: ${depth === 1 ? '15px' : '14px'};">
                  ${cat.codigo} - ${cat.descricao}
                </span>
                ${temFilhas ? `<span style="color: #a0aec0; font-size: 12px;">(${cat.total_subcategorias} subcategorias)</span>` : ''}
              </div>
            </div>
            <div style="display: flex; gap: 8px;">
              <button class="btn btn-secondary btn-sm" onclick="editarCategoria(${cat.id})" title="Editar">✏️</button>
              ${!temFilhas ? `<button class="btn btn-secondary btn-sm" onclick="excluirCategoria(${cat.id})" title="Excluir">🗑️</button>` : ''}
            </div>
          </div>
        `;
        
        if (temFilhas) {
          html += renderizarArvore(cats, cat.id, depth + 1);
        }
      });
      
      return html;
    };
    
    listDiv.innerHTML = `
      <div style="margin-bottom: 32px;">
        <div style="background: #e6fffa; padding: 12px 16px; border-left: 4px solid #38b2ac; margin-bottom: 8px;">
          <h3 style="font-size: 16px; font-weight: 600; color: #38b2ac; margin: 0;">💰 RECEITAS</h3>
        </div>
        ${categoriasReceita.length > 0 ? renderizarArvore(categoriasReceita, null, 1) : '<p style="padding: 20px; color: #a0aec0;">Nenhuma categoria de receita cadastrada</p>'}
      </div>
      
      <div>
        <div style="background: #fff5f5; padding: 12px 16px; border-left: 4px solid #e53e3e; margin-bottom: 8px;">
          <h3 style="font-size: 16px; font-weight: 600; color: #e53e3e; margin: 0;">💸 DESPESAS</h3>
        </div>
        ${categoriasDespesa.length > 0 ? renderizarArvore(categoriasDespesa, null, 1) : '<p style="padding: 20px; color: #a0aec0;">Nenhuma categoria de despesa cadastrada</p>'}
      </div>
    `;
  } catch (error) {
    console.error('Erro ao carregar categorias:', error);
    document.getElementById('categorias-list').innerHTML = `<p style="color: #e53e3e; text-align: center; padding: 40px;">Erro ao carregar categorias: ${error.message}</p>`;
  }
}

// ============================================
// MODAL PLANO DE CONTAS - SELEÇÃO VISUAL
// ============================================

let todasCategoriasPlanoContas = [];
let categoriasFiltradas = [];
let abaAtualPlanoContas = 'receita';
let callbackSelecaoCategoria = null;

// Função para abrir o modal de seleção
window.abrirModalPlanoContas = async function(callback, tipoFiltro = null) {
  callbackSelecaoCategoria = callback;
  
  try {
    // Carregar categorias do backend
    const response = await fetch(`${API_URL}/categorias-plano-contas`);
    if (!response.ok) throw new Error('Erro ao carregar categorias');
    
    todasCategoriasPlanoContas = await response.json();
    
    // Se houver filtro de tipo, definir aba inicial
    if (tipoFiltro === 'despesa') {
      abaAtualPlanoContas = 'despesa';
    } else {
      abaAtualPlanoContas = 'receita';
    }
    
    // Mostrar modal
    const modal = document.getElementById('modal-plano-contas');
    modal.style.display = 'flex';
    
    // Atualizar abas
    mudarAbaPlanoContas(abaAtualPlanoContas);
    
    // Limpar busca
    document.getElementById('busca-plano-contas').value = '';
    
  } catch (error) {
    console.error('Erro ao abrir modal:', error);
    mostrarAlerta('Erro ao carregar categorias', 'error');
  }
};

// Função para fechar o modal
window.fecharModalPlanoContas = function() {
  const modal = document.getElementById('modal-plano-contas');
  modal.style.display = 'none';
  callbackSelecaoCategoria = null;
};

// Função para mudar de aba (Receitas/Despesas)
window.mudarAbaPlanoContas = function(tipo) {
  abaAtualPlanoContas = tipo;
  
  // Atualizar visual das abas
  const tabReceitas = document.getElementById('tab-receitas');
  const tabDespesas = document.getElementById('tab-despesas');
  
  if (tipo === 'receita') {
    tabReceitas.classList.add('ativa');
    tabDespesas.classList.remove('ativa');
    tabReceitas.style.background = 'linear-gradient(135deg, #48bb78 0%, #38a169 100%)';
    tabReceitas.style.color = 'white';
    tabReceitas.style.boxShadow = '0 2px 8px rgba(72,187,120,0.3)';
    tabDespesas.style.background = '#f7fafc';
    tabDespesas.style.color = '#718096';
    tabDespesas.style.boxShadow = 'none';
  } else {
    tabDespesas.classList.add('ativa');
    tabReceitas.classList.remove('ativa');
    tabDespesas.style.background = 'linear-gradient(135deg, #f56565 0%, #e53e3e 100%)';
    tabDespesas.style.color = 'white';
    tabDespesas.style.boxShadow = '0 2px 8px rgba(229,62,62,0.3)';
    tabReceitas.style.background = '#f7fafc';
    tabReceitas.style.color = '#718096';
    tabReceitas.style.boxShadow = 'none';
  }
  
  renderizarCategoriasModal();
};

// Função para renderizar categorias no modal
function renderizarCategoriasModal() {
  const busca = document.getElementById('busca-plano-contas').value.toLowerCase();
  
  // Filtrar por tipo (receita/despesa) e busca
  let categorias = todasCategoriasPlanoContas.filter(cat => {
    const matchTipo = cat.tipo === abaAtualPlanoContas;
    const matchBusca = busca === '' || 
                       cat.codigo.toLowerCase().includes(busca) || 
                       cat.descricao.toLowerCase().includes(busca);
    return matchTipo && matchBusca && cat.ativo !== false;
  });
  
  const listaDiv = document.getElementById('lista-categorias-modal');
  const nenhumaDiv = document.getElementById('nenhuma-categoria-encontrada');
  
  if (categorias.length === 0) {
    listaDiv.innerHTML = '';
    nenhumaDiv.style.display = 'block';
    return;
  }
  
  nenhumaDiv.style.display = 'none';
  
  // Renderizar hierarquicamente
  const renderizarArvore = (cats, paiId = null, depth = 0) => {
    const categoriasFilhas = cats.filter(c => c.categoria_pai_id === paiId);
    let html = '';
    
    categoriasFilhas.forEach(cat => {
      const filhas = cats.filter(c => c.categoria_pai_id === cat.id);
      const temFilhas = filhas.length > 0;
      
      // Definir cor do ícone baseado no tipo
      const corIcone = abaAtualPlanoContas === 'receita' ? '#48bb78' : '#f56565';
      const icone = abaAtualPlanoContas === 'receita' ? '💰' : '📉';
      
      html += `
        <div class="categoria-card ${depth > 0 ? 'categoria-subcategoria' : ''}" onclick="selecionarCategoriaModal(${cat.id}, '${cat.codigo}', '${cat.descricao.replace(/'/g, "\\'")}')">
          <div class="categoria-card-icone" style="background: ${corIcone}15; border: 2px solid ${corIcone};">
            ${icone}
          </div>
          <div class="categoria-card-info">
            <div class="categoria-card-codigo">${cat.codigo}</div>
            <div class="categoria-card-descricao">${cat.descricao}</div>
            ${temFilhas ? `<div class="categoria-card-subcategorias">📁 ${cat.total_subcategorias || filhas.length} subcategoria(s)</div>` : ''}
          </div>
        </div>
      `;
      
      if (temFilhas) {
        html += renderizarArvore(cats, cat.id, depth + 1);
      }
    });
    
    return html;
  };
  
  listaDiv.innerHTML = renderizarArvore(categorias, null, 0);
}

// Função para filtrar categorias (chamada pelo input de busca)
window.filtrarCategoriasModal = function() {
  renderizarCategoriasModal();
};

// Função para selecionar uma categoria
window.selecionarCategoriaModal = function(id, codigo, descricao) {
  if (callbackSelecaoCategoria) {
    callbackSelecaoCategoria(id, codigo, descricao);
  }
  fecharModalPlanoContas();
};

window.toggleDatasPersonalizadas = function() {
  const periodo = document.getElementById('dre-periodo')?.value;
  const datasDiv = document.getElementById('dre-datas-personalizadas');
  
  if (periodo === 'personalizado') {
    datasDiv.style.display = 'flex';
  } else {
    datasDiv.style.display = 'none';
  }
};

window.toggleLancamentosDRE = function(categoriaId) {
  const container = document.getElementById(categoriaId);
  const btn = document.getElementById(`btn-${categoriaId}`);
  
  if (!container || !btn) return;
  
  if (container.style.display === 'none') {
    container.style.display = 'block';
    btn.textContent = '−';
    btn.style.transform = 'rotate(0deg)';
  } else {
    container.style.display = 'none';
    btn.textContent = '+';
    btn.style.transform = 'rotate(0deg)';
  }
};

window.carregarDRE = async function() {
  try {
    const periodo = document.getElementById('dre-periodo')?.value || 'mes';
    const tipoData = document.querySelector('input[name="dre-tipo-data"]:checked')?.value || 'vencimento';
    const statusAberto = document.getElementById('dre-status-aberto')?.checked || false;
    const statusLiquidado = document.getElementById('dre-status-liquidado')?.checked || false;
    
    let url = `${API_URL}/dre?periodo=${periodo}&tipoData=${tipoData}&statusAberto=${statusAberto}&statusLiquidado=${statusLiquidado}`;
    
    if (periodo === 'personalizado') {
      const dataInicio = document.getElementById('dre-data-inicio')?.value;
      const dataFim = document.getElementById('dre-data-fim')?.value;
      
      if (!dataInicio || !dataFim) {
        alert('Por favor, informe a data de início e fim do período');
        return;
      }
      
      url += `&dataInicio=${dataInicio}&dataFim=${dataFim}`;
    }
    
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`Erro HTTP: ${response.status}`);
    }
    
    const data = await response.json();
    const contentDiv = document.getElementById('dre-content');
    
    if (!contentDiv) {
      console.error('Elemento dre-content não encontrado');
      return;
    }
    
    const formatarValor = (valor) => {
      return `R$ ${parseFloat(valor || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
    };
    
    const formatarData = (data) => {
      if (!data) return '-';
      const d = new Date(data);
      return d.toLocaleDateString('pt-BR');
    };
    
    const renderizarLinhas = (categorias, paiId = null, depth = 1) => {
      const categoriasFilhas = categorias.filter(c => c.categoria_pai_id === paiId);
      let html = '';
      
      categoriasFilhas.forEach(cat => {
        const indentacao = '&nbsp;'.repeat((depth - 1) * 4);
        const filhas = categorias.filter(c => c.categoria_pai_id === cat.id);
        const temFilhas = filhas.length > 0;
        const temLancamentos = cat.lancamentos && cat.lancamentos.length > 0;
        const cor = cat.tipo === 'receita' ? '#38b2ac' : '#e53e3e';
        const categoriaId = `cat-${cat.id}`;
        
        html += `
          <div style="border-bottom: 1px solid #e2e8f0; ${depth === 1 ? 'background: #f7fafc;' : ''}">
            <div style="padding: 6px 12px; display: flex; justify-content: space-between; align-items: center;">
              <div style="flex: 1; display: flex; align-items: center; gap: 6px;">
                ${temLancamentos ? `
                  <button 
                    onclick="toggleLancamentosDRE('${categoriaId}')" 
                    style="background: none; border: none; cursor: pointer; padding: 2px; font-size: 14px; color: #718096; transition: transform 0.2s;"
                    id="btn-${categoriaId}"
                    title="Expandir lançamentos"
                  >
                    +
                  </button>
                ` : '<span style="width: 20px;"></span>'}
                ${indentacao}
                <span style="color: #2d3748; font-size: ${depth === 1 ? '13px' : '12px'}; font-weight: ${depth === 1 ? '600' : '400'}; text-align: left;">
                  ${cat.codigo} - ${cat.descricao}
                </span>
              </div>
              <div style="min-width: 130px; text-align: right; color: ${cat.valor > 0 ? cor : '#a0aec0'}; font-weight: ${depth === 1 ? '600' : '500'}; font-size: ${depth === 1 ? '13px' : '12px'};">
                ${formatarValor(cat.valor)}
              </div>
            </div>
            
            ${temLancamentos ? `
              <div id="${categoriaId}" style="display: none; background: #fafafa; border-top: 1px solid #e2e8f0;">
                <table style="width: 100%; font-size: 11px;">
                  <thead>
                    <tr style="background: #f0f0f0; text-align: left;">
                      <th style="padding: 6px; color: #718096; font-weight: 600; font-size: 11px; width: 30px;"></th>
                      <th style="padding: 6px; color: #718096; font-weight: 600; font-size: 11px;">Descrição</th>
                      <th style="padding: 6px; color: #718096; font-weight: 600; font-size: 11px;">Data</th>
                      <th style="padding: 6px; color: #718096; font-weight: 600; font-size: 11px;">Status</th>
                      <th style="padding: 6px; color: #718096; font-weight: 600; text-align: right; font-size: 11px;">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${cat.lancamentos.map(l => {
                      const isLiquidado = l.status === 'liquidado' || l.status === 'recebido' || l.status === 'pago';
                      const isParcial = l.status === 'parcial';
                      return `
                      <tr style="border-bottom: 1px solid #e2e8f0;">
                        <td style="padding: 6px; text-align: center;">
                          ${isLiquidado ? `<span style="color: #10b981; font-size: 14px;" title="Liquidado">✓</span>` : 
                            isParcial ? `<span style="color: #3b82f6; font-size: 14px;" title="Parcial">◐</span>` : 
                            `<span style="color: #f59e0b; font-size: 14px;" title="Pendente">○</span>`}
                        </td>
                        <td style="padding: 6px; color: #2d3748; font-size: 11px;">
                          ${l.descricao || '-'}
                          ${l.venda_codigo ? `<br><small style="color: #718096; font-size: 10px;">Reserva #${l.venda_codigo}</small>` : ''}
                          ${l.pessoa_nome || l.fornecedor_nome ? `<br><small style="color: #718096; font-size: 10px;">${l.pessoa_nome || l.fornecedor_nome}</small>` : ''}
                        </td>
                        <td style="padding: 6px; color: #4a5568; font-size: 11px;">${formatarData(l.data_vencimento)}</td>
                        <td style="padding: 6px;">
                          <span style="padding: 2px 6px; border-radius: 3px; font-size: 10px; background: ${
                            isLiquidado ? '#d1fae5' : 
                            isParcial ? '#dbeafe' : '#fef3c7'
                          }; color: ${
                            isLiquidado ? '#065f46' : 
                            isParcial ? '#1e40af' : '#92400e'
                          };">
                            ${l.status}
                          </span>
                        </td>
                        <td style="padding: 6px; text-align: right; color: ${cor}; font-weight: 500; font-size: 11px;">${formatarValor(l.valor)}</td>
                      </tr>
                    `}).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}
          </div>
        `;
        
        if (temFilhas) {
          html += renderizarLinhas(categorias, cat.id, depth + 1);
        }
      });
      
      return html;
    };
    
    const periodoTexto = periodo === 'mes' ? 'Mês Atual' : periodo === 'ano' ? 'Ano Atual' : 'Período Personalizado';
    
    contentDiv.innerHTML = `
      <div style="margin-bottom: 16px; padding: 12px; background: #f7fafc; border-radius: 8px;">
        <div style="font-size: 14px; color: #718096;">Período: <strong>${periodoTexto}</strong></div>
      </div>
      
      <div style="margin-bottom: 32px;">
        <div style="background: #e6fffa; padding: 12px 16px; border-left: 4px solid #38b2ac; margin-bottom: 8px;">
          <h3 style="font-size: 16px; font-weight: 600; color: #38b2ac; margin: 0;">💰 RECEITAS</h3>
        </div>
        ${data.receitas.length > 0 ? renderizarLinhas(data.receitas) : '<p style="padding: 20px; color: #a0aec0;">Nenhuma receita no período</p>'}
        <div style="padding: 12px 16px; background: #e6fffa; display: flex; justify-content: space-between; font-weight: 700; font-size: 16px; color: #38b2ac;">
          <span>TOTAL DE RECEITAS</span>
          <span>${formatarValor(data.totais.receitas)}</span>
        </div>
      </div>
      
      <div style="margin-bottom: 32px;">
        <div style="background: #fff5f5; padding: 12px 16px; border-left: 4px solid #e53e3e; margin-bottom: 8px;">
          <h3 style="font-size: 16px; font-weight: 600; color: #e53e3e; margin: 0;">💸 DESPESAS</h3>
        </div>
        ${data.despesas.length > 0 ? renderizarLinhas(data.despesas) : '<p style="padding: 20px; color: #a0aec0;">Nenhuma despesa no período</p>'}
        <div style="padding: 12px 16px; background: #fff5f5; display: flex; justify-content: space-between; font-weight: 700; font-size: 16px; color: #e53e3e;">
          <span>TOTAL DE DESPESAS</span>
          <span>${formatarValor(data.totais.despesas)}</span>
        </div>
      </div>
      
      <div style="padding: 16px; background: ${data.totais.lucroLiquido >= 0 ? '#e6fffa' : '#fff5f5'}; border-radius: 8px; border: 2px solid ${data.totais.lucroLiquido >= 0 ? '#38b2ac' : '#e53e3e'};">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-size: 18px; font-weight: 700; color: #2d3748;">LUCRO LÍQUIDO</span>
          <span style="font-size: 24px; font-weight: 700; color: ${data.totais.lucroLiquido >= 0 ? '#38b2ac' : '#e53e3e'};">
            ${formatarValor(data.totais.lucroLiquido)}
          </span>
        </div>
      </div>
    `;
  } catch (error) {
    console.error('Erro ao carregar DRE:', error);
    document.getElementById('dre-content').innerHTML = `<p style="color: #e53e3e; text-align: center; padding: 40px;">Erro ao carregar DRE: ${error.message}</p>`;
  }
}

window.mostrarFormCategoria = async function() {
  try {
    const modalExistente = document.getElementById('modal-categoria');
    if (modalExistente) {
      modalExistente.remove();
    }
    
    const categoriasRes = await fetch(`${API_URL}/categorias-plano-contas`);
    const categorias = await categoriasRes.json();
    
    console.log('Categorias carregadas:', categorias.length);
    
    const modalHtml = `
      <div id="modal-categoria" class="modal" style="display: flex;">
        <div class="modal-content" style="max-width: 600px;">
          <div class="modal-header">
            <h2 class="modal-title">Nova Categoria</h2>
            <span class="close" onclick="fecharModal('modal-categoria')">&times;</span>
          </div>
          <form id="categoria-form" onsubmit="salvarCategoria(event)">
            <input type="hidden" id="categoria-id">
            
            <div class="form-group">
              <label>Tipo *</label>
              <select id="categoria-tipo" required onchange="filtrarCategoriasPai()">
                <option value="">Selecione...</option>
                <option value="receita">Receita</option>
                <option value="despesa">Despesa</option>
              </select>
            </div>
            
            <div class="form-group">
              <label>Descrição *</label>
              <input type="text" id="categoria-descricao" required placeholder="Ex: SERVIÇOS INCLUÍDOS">
              <small style="color: #718096; font-size: 12px;">O código será gerado automaticamente</small>
            </div>
            
            <div class="form-group">
              <label>Categoria Pai (opcional)</label>
              <select id="categoria-pai">
                <option value="">Nenhuma (categoria raiz)</option>
              </select>
              <small style="color: #718096; font-size: 12px;">Primeiro selecione o tipo acima para ver as categorias disponíveis</small>
            </div>
            
            <div class="form-group">
              <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                <input type="checkbox" id="categoria-repasse" style="cursor: pointer;">
                <span>💸 Repasse (não afeta o resultado financeiro)</span>
              </label>
              <small style="color: #718096; font-size: 12px;">Marque esta opção para categorias de repasse que não devem impactar o lucro/prejuízo</small>
            </div>
            
            <div style="display: flex; gap: 12px; justify-content: flex-end; margin-top: 24px;">
              <button type="button" class="btn btn-secondary" onclick="fecharModal('modal-categoria')">Cancelar</button>
              <button type="submit" class="btn btn-primary">Salvar Categoria</button>
            </div>
          </form>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHtml);
    
    window.todasCategorias = categorias;
    
    window.filtrarCategoriasPai = function() {
      const tipo = document.getElementById('categoria-tipo')?.value;
      const selectPai = document.getElementById('categoria-pai');
      
      if (!selectPai || !tipo) return;
      
      selectPai.innerHTML = '<option value="">Nenhuma (categoria raiz)</option>';
      
      const categoriasFiltradas = window.todasCategorias.filter(c => c.tipo === tipo);
      console.log(`Tipo selecionado: ${tipo}, Categorias filtradas:`, categoriasFiltradas.length);
      
      if (categoriasFiltradas.length > 0) {
        categoriasFiltradas.forEach(c => {
          const option = document.createElement('option');
          option.value = c.id;
          option.textContent = `${c.codigo} - ${c.descricao}`;
          selectPai.appendChild(option);
        });
      }
    };
  } catch (error) {
    console.error('Erro ao abrir formulário de categoria:', error);
    alert('Erro ao abrir formulário: ' + error.message);
  }
};

let isSubmittingCategoria = false;

window.salvarCategoria = async function(event) {
  event.preventDefault();
  
  if (isSubmittingCategoria) {
    console.log('Já está salvando, ignorando...');
    return;
  }
  
  const descricao = document.getElementById('categoria-descricao').value.trim();
  const tipo = document.getElementById('categoria-tipo').value;
  const categoria_pai_id = document.getElementById('categoria-pai').value;
  
  if (!descricao) {
    alert('Por favor, preencha a descrição da categoria');
    return;
  }
  
  if (!tipo) {
    alert('Por favor, selecione o tipo (Receita ou Despesa)');
    return;
  }
  
  isSubmittingCategoria = true;
  const submitBtn = event.target.querySelector('button[type="submit"]');
  const originalText = submitBtn.textContent;
  submitBtn.disabled = true;
  submitBtn.textContent = 'Salvando...';
  
  const id = document.getElementById('categoria-id').value;
  const repasse = document.getElementById('categoria-repasse').checked;
  const data = {
    descricao: descricao.toUpperCase(),
    tipo: tipo,
    categoria_pai_id: categoria_pai_id || null,
    repasse: repasse
  };
  
  try {
    const url = id ? `${API_URL}/categorias-plano-contas/${id}` : `${API_URL}/categorias-plano-contas`;
    const method = id ? 'PUT' : 'POST';
    
    console.log('Enviando requisição:', { url, method, data });
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    
    const responseData = await response.json();
    console.log('Resposta do servidor:', responseData);
    
    if (response.ok) {
      alert(id ? 'Categoria atualizada com sucesso!' : 'Categoria cadastrada com sucesso!');
      fecharModal('modal-categoria');
      await carregarCategorias();
    } else {
      const errorMsg = responseData.errors ? responseData.errors.map(e => e.msg).join(', ') : (responseData.error || 'Erro desconhecido');
      alert('Erro ao salvar categoria: ' + errorMsg);
      console.error('Erro do servidor:', responseData);
    }
  } catch (error) {
    console.error('Erro ao salvar categoria:', error);
    alert('Erro ao salvar categoria: ' + error.message);
  } finally {
    isSubmittingCategoria = false;
    submitBtn.disabled = false;
    submitBtn.textContent = originalText;
  }
};

window.editarCategoria = async function(id) {
  try {
    const response = await fetch(`${API_URL}/categorias-plano-contas/${id}`);
    const categoria = await response.json();
    
    await mostrarFormCategoria();
    
    setTimeout(() => {
      document.getElementById('categoria-id').value = categoria.id;
      document.getElementById('categoria-descricao').value = categoria.descricao;
      document.getElementById('categoria-tipo').value = categoria.tipo;
      document.getElementById('categoria-repasse').checked = categoria.repasse || false;
      
      filtrarCategoriasPai();
      
      setTimeout(() => {
        if (categoria.categoria_pai_id) {
          document.getElementById('categoria-pai').value = categoria.categoria_pai_id;
        }
      }, 50);
      
      document.querySelector('#modal-categoria .modal-title').textContent = 'Editar Categoria';
    }, 100);
  } catch (error) {
    alert('Erro ao carregar categoria: ' + error.message);
  }
};

window.excluirCategoria = async function(id) {
  if (!confirm('Deseja realmente excluir esta categoria?')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/categorias-plano-contas/${id}`, {
      method: 'DELETE'
    });
    
    if (response.ok) {
      alert('Categoria excluída com sucesso!');
      carregarCategorias();
    } else {
      const error = await response.json();
      alert('Erro ao excluir categoria: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    alert('Erro ao excluir categoria: ' + error.message);
  }
};

carregarDashboard();
carregarDadosFormulario();

window.trocarAbaFinanceiro = function(aba) {
  const tabReceber = document.getElementById('tab-receber');
  const tabPagar = document.getElementById('tab-pagar');
  const contentReceber = document.getElementById('contas-receber-content');
  const contentPagar = document.getElementById('contas-pagar-content');
  
  if (aba === 'receber') {
    tabReceber.classList.add('active');
    tabReceber.style.background = '#10b981';
    tabReceber.style.color = 'white';
    
    tabPagar.classList.remove('active');
    tabPagar.style.background = '#e5e7eb';
    tabPagar.style.color = '#6b7280';
    
    contentReceber.style.display = 'block';
    contentPagar.style.display = 'none';
    carregarContasReceber();
  } else {
    tabPagar.classList.add('active');
    tabPagar.style.background = '#f56565';
    tabPagar.style.color = 'white';
    
    tabReceber.classList.remove('active');
    tabReceber.style.background = '#e5e7eb';
    tabReceber.style.color = '#6b7280';
    
    contentPagar.style.display = 'block';
    contentReceber.style.display = 'none';
    carregarContasPagar();
  }
};

window.toggleTodosStatus = function(tipo) {
  const todosCheckbox = document.getElementById(`filtro-${tipo}-todos`);
  const checkboxes = document.querySelectorAll(`.filtro-${tipo}-status-item`);
  
  checkboxes.forEach(cb => {
    cb.checked = todosCheckbox.checked;
  });
  
  if (tipo === 'receber') {
    carregarContasReceber();
  } else {
    carregarContasPagar();
  }
};

window.atualizarFiltroStatus = function(tipo) {
  const todosCheckbox = document.getElementById(`filtro-${tipo}-todos`);
  const checkboxes = document.querySelectorAll(`.filtro-${tipo}-status-item`);
  const algumMarcado = Array.from(checkboxes).some(cb => cb.checked);
  const todosMarcados = Array.from(checkboxes).every(cb => cb.checked);
  
  todosCheckbox.checked = todosMarcados;
  
  if (tipo === 'receber') {
    carregarContasReceber();
  } else {
    carregarContasPagar();
  }
};

window.atualizarFiltroPeriodo = function(tipo) {
  const periodo = document.getElementById(`filtro-${tipo}-periodo`).value;
  const customDiv = document.getElementById(`filtro-${tipo}-periodo-custom`);
  
  if (periodo === 'personalizado') {
    customDiv.style.display = 'grid';
  } else {
    customDiv.style.display = 'none';
    if (tipo === 'receber') {
      carregarContasReceber();
    } else {
      carregarContasPagar();
    }
  }
};

async function carregarContasReceber() {
  try {
    const periodo = document.getElementById('filtro-receber-periodo')?.value || 'todos';
    let dataInicio = null;
    let dataFim = null;
    
    if (periodo === 'este-mes') {
      const hoje = new Date();
      dataInicio = new Date(hoje.getFullYear(), hoje.getMonth(), 1).toISOString().split('T')[0];
      dataFim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).toISOString().split('T')[0];
    } else if (periodo === 'mes-passado') {
      const hoje = new Date();
      dataInicio = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1).toISOString().split('T')[0];
      dataFim = new Date(hoje.getFullYear(), hoje.getMonth(), 0).toISOString().split('T')[0];
    } else if (periodo === 'personalizado') {
      dataInicio = document.getElementById('filtro-receber-data-inicio')?.value || null;
      dataFim = document.getElementById('filtro-receber-data-fim')?.value || null;
    }
    
    const params = new URLSearchParams();
    if (dataInicio) params.append('data_inicio', dataInicio);
    if (dataFim) params.append('data_fim', dataFim);
    
    const url = params.toString() ? `${API_URL}/financeiro/contas-receber?${params.toString()}` : `${API_URL}/financeiro/contas-receber`;
    const response = await fetch(url);
    let contas = await response.json();
    
    const checkboxes = document.querySelectorAll('.filtro-receber-status-item:checked');
    const statusSelecionados = Array.from(checkboxes).map(cb => cb.value);
    
    if (statusSelecionados.length > 0) {
      contas = contas.filter(c => {
        if (statusSelecionados.includes('vencido')) {
          const hoje = new Date();
          const isVencido = c.status === 'pendente' && new Date(c.data_vencimento) < hoje;
          if (isVencido) return true;
        }
        return statusSelecionados.includes(c.status);
      });
    } else {
      contas = contas.filter(c => c.status !== 'cancelado');
    }
    
    const filtroCliente = document.getElementById('filtro-receber-cliente')?.value.toLowerCase() || '';
    const filtroValor = document.getElementById('filtro-receber-valor')?.value || '';
    
    if (filtroCliente) {
      contas = contas.filter(c => {
        const parteEnvolvida = (c.pessoa_nome || c.fornecedor_nome || '').toLowerCase();
        return parteEnvolvida.includes(filtroCliente);
      });
    }
    
    if (filtroValor) {
      const valorFiltro = parseFloat(filtroValor);
      contas = contas.filter(c => Math.abs(parseFloat(c.valor || 0) - valorFiltro) < 0.01);
    }
    
    const container = document.getElementById('contas-receber-list');
    
    if (contas.length === 0) {
      container.innerHTML = '<p class="empty-state">Nenhuma conta encontrada com os filtros aplicados</p>';
      return;
    }
    
    container.innerHTML = `
      <div style="overflow-x: auto;">
        <table class="data-table" style="font-size: 13px;">
          <thead>
            <tr>
              <th style="width: 140px; padding: 8px 6px;">Parte Envolvida</th>
              <th style="width: 70px; padding: 8px 6px;">Reserva</th>
              <th style="width: 150px; padding: 8px 6px;">Categoria</th>
              <th style="width: 85px; padding: 8px 6px;">Vencimento</th>
              <th style="width: 90px; padding: 8px 6px;">Valor Total</th>
              <th style="width: 90px; padding: 8px 6px;">Recebido</th>
              <th style="width: 85px; padding: 8px 6px;">Saldo</th>
              <th style="width: 75px; padding: 8px 6px;">Status</th>
              <th style="width: 140px; padding: 8px 6px; text-align: center;">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${contas.map(conta => {
              const valorRecebido = parseFloat(conta.valor || 0) - parseFloat(conta.saldo_em_aberto || conta.valor || 0);
              const statusClass = conta.status === 'liquidado' ? 'badge-success' : 
                                  conta.status === 'parcial' ? 'badge-warning' :
                                  conta.status === 'cancelado' ? 'badge-error' : 'badge-info';
              const statusText = conta.status.charAt(0).toUpperCase() + conta.status.slice(1);
              
              let parteEnvolvida = '-';
              let tipoEntidade = '';
              
              if (conta.pessoa_nome) {
                parteEnvolvida = conta.pessoa_nome;
                tipoEntidade = 'Cliente';
              } else if (conta.fornecedor_nome) {
                parteEnvolvida = conta.fornecedor_nome;
                tipoEntidade = 'Fornecedor';
              }
              
              return `
                <tr>
                  <td style="padding: 8px 6px;">
                    <div style="font-weight: 600; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${parteEnvolvida}">${parteEnvolvida}</div>
                    ${tipoEntidade ? `<small style="color: #718096; font-size: 10px;">${tipoEntidade}</small>` : ''}
                  </td>
                  <td style="padding: 8px 6px; font-size: 11px;">${conta.venda_codigo || '-'}</td>
                  <td style="padding: 8px 6px;"><small style="font-size: 11px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${conta.categoria_codigo ? conta.categoria_codigo + ' - ' : ''}${conta.categoria_descricao || '-'}">${conta.categoria_codigo ? conta.categoria_codigo + ' - ' : ''}${conta.categoria_descricao || '-'}</small></td>
                  <td style="padding: 8px 6px; font-size: 12px;">${formatarDataSemTimezone(conta.data_vencimento)}</td>
                  <td style="padding: 8px 6px;"><strong style="color: #2563eb; font-size: 13px;">R$ ${parseFloat(conta.valor || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</strong></td>
                  <td style="padding: 8px 6px; color: #059669; font-size: 12px;">R$ ${valorRecebido.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
                  <td style="padding: 8px 6px; color: ${parseFloat(conta.saldo_em_aberto || 0) > 0 ? '#dc2626' : '#059669'}; font-size: 12px;">R$ ${parseFloat(conta.saldo_em_aberto || conta.valor || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
                  <td style="padding: 8px 6px;"><span class="badge ${statusClass}" style="font-size: 10px; padding: 3px 6px;">${statusText}</span></td>
                  <td style="padding: 8px 6px; text-align: center;">
                    <div style="display: flex; gap: 4px; justify-content: center;">
                      ${conta.status !== 'liquidado' && conta.status !== 'cancelado' ? 
                        `<button onclick="mostrarFormRecebimento(${conta.id})" title="Receber" style="background: #10b981; color: white; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; font-size: 14px;">💰</button>` : ''
                      }
                      ${conta.status === 'liquidado' ? 
                        `<button onclick="reverterRecebimento(${conta.id})" title="Reverter" style="background: #f59e0b; color: white; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; font-size: 14px;">↩️</button>` : ''
                      }
                      ${(conta.status === 'pendente' || conta.status === 'parcial') || (conta.status === 'liquidado' && (usuarioLogado?.cargo || '').toLowerCase() === 'diretor') ? 
                        `<button onclick="abrirDetalhesLancamento('receber', ${conta.id})" title="Editar" style="background: #3b82f6; color: white; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; font-size: 14px;">✏️</button>` : ''
                      }
                      ${conta.status !== 'cancelado' && conta.status !== 'liquidado' ? 
                        `<button onclick="cancelarContaReceber(${conta.id})" title="Cancelar" style="background: #ef4444; color: white; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; font-size: 14px;">❌</button>` : ''
                      }
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (error) {
    console.error('Erro ao carregar contas a receber:', error);
    document.getElementById('contas-receber-list').innerHTML = '<p class="error">Erro ao carregar contas a receber</p>';
  }
}

async function carregarContasPagar() {
  try {
    const periodo = document.getElementById('filtro-pagar-periodo')?.value || 'todos';
    let dataInicio = null;
    let dataFim = null;
    
    if (periodo === 'este-mes') {
      const hoje = new Date();
      dataInicio = new Date(hoje.getFullYear(), hoje.getMonth(), 1).toISOString().split('T')[0];
      dataFim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).toISOString().split('T')[0];
    } else if (periodo === 'mes-passado') {
      const hoje = new Date();
      dataInicio = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1).toISOString().split('T')[0];
      dataFim = new Date(hoje.getFullYear(), hoje.getMonth(), 0).toISOString().split('T')[0];
    } else if (periodo === 'personalizado') {
      dataInicio = document.getElementById('filtro-pagar-data-inicio')?.value || null;
      dataFim = document.getElementById('filtro-pagar-data-fim')?.value || null;
    }
    
    const params = new URLSearchParams();
    if (dataInicio) params.append('data_inicio', dataInicio);
    if (dataFim) params.append('data_fim', dataFim);
    
    const url = params.toString() ? `${API_URL}/financeiro/contas-pagar?${params.toString()}` : `${API_URL}/financeiro/contas-pagar`;
    const response = await fetch(url);
    let contas = await response.json();
    
    const checkboxes = document.querySelectorAll('.filtro-pagar-status-item:checked');
    const statusSelecionados = Array.from(checkboxes).map(cb => cb.value);
    
    if (statusSelecionados.length > 0) {
      contas = contas.filter(c => {
        if (statusSelecionados.includes('vencido')) {
          const hoje = new Date();
          const isVencido = c.status === 'pendente' && new Date(c.data_vencimento) < hoje;
          if (isVencido) return true;
        }
        return statusSelecionados.includes(c.status);
      });
    } else {
      contas = contas.filter(c => c.status !== 'cancelado');
    }
    
    const filtroFornecedor = document.getElementById('filtro-pagar-fornecedor')?.value.toLowerCase() || '';
    const filtroValor = document.getElementById('filtro-pagar-valor')?.value || '';
    
    if (filtroFornecedor) {
      contas = contas.filter(c => {
        const parteEnvolvida = (c.fornecedor_nome || c.vendedor_nome || c.supervisor_nome || '').toLowerCase();
        return parteEnvolvida.includes(filtroFornecedor);
      });
    }
    
    if (filtroValor) {
      const valorFiltro = parseFloat(filtroValor);
      contas = contas.filter(c => Math.abs(parseFloat(c.valor || 0) - valorFiltro) < 0.01);
    }
    
    const container = document.getElementById('contas-pagar-list');
    
    if (contas.length === 0) {
      container.innerHTML = '<p class="empty-state">Nenhuma conta encontrada com os filtros aplicados</p>';
      return;
    }
    
    container.innerHTML = `
      <div style="overflow-x: auto;">
        <table class="data-table" style="font-size: 13px;">
          <thead>
            <tr>
              <th style="width: 140px; padding: 8px 6px;">Parte Envolvida</th>
              <th style="width: 70px; padding: 8px 6px;">Reserva</th>
              <th style="width: 150px; padding: 8px 6px;">Categoria</th>
              <th style="width: 85px; padding: 8px 6px;">Vencimento</th>
              <th style="width: 90px; padding: 8px 6px;">Valor Total</th>
              <th style="width: 90px; padding: 8px 6px;">Pago</th>
              <th style="width: 85px; padding: 8px 6px;">Saldo</th>
              <th style="width: 75px; padding: 8px 6px;">Status</th>
              <th style="width: 140px; padding: 8px 6px; text-align: center;">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${contas.map(conta => {
              const valorPago = parseFloat(conta.valor || 0) - parseFloat(conta.saldo_em_aberto || conta.valor || 0);
              const statusClass = conta.status === 'liquidado' ? 'badge-success' : 
                                  conta.status === 'parcial' ? 'badge-warning' :
                                  conta.status === 'cancelado' ? 'badge-error' : 'badge-info';
              const statusText = conta.status.charAt(0).toUpperCase() + conta.status.slice(1);
              
              // Identificar tipo de entidade
              let parteEnvolvida = '-';
              let tipoEntidade = '';
              
              if (conta.fornecedor_nome) {
                parteEnvolvida = conta.fornecedor_nome;
                tipoEntidade = 'Fornecedor';
              } else if (conta.vendedor_nome) {
                parteEnvolvida = conta.vendedor_nome;
                tipoEntidade = 'Vendedor';
              } else if (conta.supervisor_nome) {
                parteEnvolvida = conta.supervisor_nome;
                tipoEntidade = 'Supervisor';
              }
              
              return `
                <tr data-conta-pagar-id="${conta.id}">
                  <td style="padding: 8px 6px;">
                    <div style="font-weight: 600; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${parteEnvolvida}">${parteEnvolvida}</div>
                    ${tipoEntidade ? `<small style="color: #718096; font-size: 10px;">${tipoEntidade}</small>` : ''}
                  </td>
                  <td style="padding: 8px 6px; font-size: 11px;">${conta.venda_codigo || '-'}</td>
                  <td style="padding: 8px 6px;"><small style="font-size: 11px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${conta.categoria_codigo ? conta.categoria_codigo + ' - ' : ''}${conta.categoria_descricao || '-'}">${conta.categoria_codigo ? conta.categoria_codigo + ' - ' : ''}${conta.categoria_descricao || '-'}</small></td>
                  <td style="padding: 8px 6px; font-size: 12px;">${formatarDataSemTimezone(conta.data_vencimento)}</td>
                  <td style="padding: 8px 6px;"><strong style="color: #dc2626; font-size: 13px;">R$ ${parseFloat(conta.valor || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</strong></td>
                  <td style="padding: 8px 6px; color: #059669; font-size: 12px;">R$ ${valorPago.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
                  <td style="padding: 8px 6px; color: ${parseFloat(conta.saldo_em_aberto || 0) > 0 ? '#dc2626' : '#059669'}; font-size: 12px;">R$ ${parseFloat(conta.saldo_em_aberto || conta.valor || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
                  <td style="padding: 8px 6px;"><span class="badge ${statusClass}" style="font-size: 10px; padding: 3px 6px;">${statusText}</span></td>
                  <td style="padding: 8px 6px; text-align: center;">
                    <div style="display: flex; gap: 4px; justify-content: center;">
                      ${conta.status !== 'liquidado' && conta.status !== 'cancelado' ? 
                        `<button onclick="mostrarFormPagamento(${conta.id})" title="Pagar" style="background: #10b981; color: white; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; font-size: 14px;">💸</button>` : ''
                      }
                      ${conta.status === 'liquidado' ? 
                        `<button onclick="reverterPagamento(${conta.id})" title="Reverter" style="background: #f59e0b; color: white; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; font-size: 14px;">↩️</button>` : ''
                      }
                      ${conta.status === 'pendente' || conta.status === 'parcial' ? 
                        `<button onclick="abrirDetalhesLancamento('pagar', ${conta.id})" title="Editar" style="background: #3b82f6; color: white; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; font-size: 14px;">✏️</button>` : ''
                      }
                      ${conta.status !== 'cancelado' && conta.status !== 'liquidado' ? 
                        `<button onclick="cancelarContaPagar(${conta.id})" title="Cancelar" style="background: #ef4444; color: white; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; font-size: 14px;">❌</button>` : ''
                      }
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (error) {
    console.error('Erro ao carregar contas a pagar:', error);
    document.getElementById('contas-pagar-list').innerHTML = '<p class="error">Erro ao carregar contas a pagar</p>';
  }
}

window.mostrarFormContaReceber = async function() {
  const modal = document.getElementById('modal-generica');
  if (!modal) {
    console.error('Modal genérica não encontrada');
    return;
  }
  
  try {
    const [pessoasRes, fornecedoresRes, vendasRes, categoriasRes, contasBancRes] = await Promise.all([
      fetch(`${API_URL}/pessoas`),
      fetch(`${API_URL}/fornecedores`),
      fetch(`${API_URL}/vendas`),
      fetch(`${API_URL}/categorias-plano-contas?tipo=receita`),
      fetch(`${API_URL}/contas-bancarias`)
    ]);
    
    const pessoas = await pessoasRes.json();
    const fornecedores = await fornecedoresRes.json();
    const vendas = await vendasRes.json();
    const categorias = await categoriasRes.json();
    const contasBanc = await contasBancRes.json();
    
    const todasPessoasFornecedores = [
      ...pessoas.map(p => ({id: `P${p.id}`, nome: p.nome, tipo: 'Cliente'})),
      ...fornecedores.map(f => ({id: `F${f.id}`, nome: f.nome, tipo: 'Fornecedor'}))
    ];
    
    modal.querySelector('.modal-title').textContent = 'Nova Conta a Receber';
    modal.querySelector('.modal-body').innerHTML = `
      <form id="form-conta-receber">
        <div class="form-group">
          <label>Cliente/Pagante/Fornecedor *</label>
          <input type="text" id="cr-pessoa-busca" placeholder="Digite para buscar..." autocomplete="off" required>
          <input type="hidden" id="cr-pessoa-id" required>
          <div id="cr-pessoa-resultados" style="position: absolute; background: white; border: 1px solid #ddd; max-height: 200px; overflow-y: auto; width: calc(100% - 40px); z-index: 1000; display: none;"></div>
        </div>
        
        <div class="grid grid-2">
          <div class="form-group">
            <label>Reserva (opcional)</label>
            <input type="text" id="cr-venda-busca" placeholder="Digite código da reserva..." autocomplete="off">
            <input type="hidden" id="cr-venda-id">
            <div id="cr-venda-resultados" style="position: absolute; background: white; border: 1px solid #ddd; max-height: 200px; overflow-y: auto; width: calc(100% - 40px); z-index: 1000; display: none;"></div>
          </div>
          <div class="form-group">
            <label>Centro de Custo</label>
            <input type="text" id="cr-centro-custo">
          </div>
        </div>
        
        <div class="form-group">
          <label>Categoria (Plano de Contas) *</label>
          <input type="text" id="cr-categoria-busca" placeholder="Digite para buscar..." autocomplete="off" required>
          <input type="hidden" id="cr-categoria-id" required>
          <div id="cr-categoria-resultados" style="position: absolute; background: white; border: 1px solid #ddd; max-height: 200px; overflow-y: auto; width: calc(100% - 40px); z-index: 1000; display: none;"></div>
        </div>
        
        <div class="grid grid-2">
          <div class="form-group">
            <label>Valor *</label>
            <input type="number" id="cr-valor" step="0.01" required>
          </div>
          <div class="form-group">
            <label>Data de Vencimento *</label>
            <input type="date" id="cr-data-vencimento" required>
          </div>
        </div>
        
        <div class="form-group">
          <label>Descrição/Histórico *</label>
          <textarea id="cr-descricao" rows="3" required></textarea>
        </div>
        
        <div class="form-group">
          <label>Observações</label>
          <textarea id="cr-observacao" rows="2"></textarea>
        </div>
      </form>
    `;
    
    const footer = modal.querySelector('.modal-footer');
    footer.innerHTML = `
      <button type="button" class="btn btn-secondary" onclick="fecharModalGenerica()">Cancelar</button>
      <button type="button" class="btn btn-primary" onclick="salvarContaReceber()">Salvar</button>
    `;
    
    const pessoaBusca = document.getElementById('cr-pessoa-busca');
    const pessoaResultados = document.getElementById('cr-pessoa-resultados');
    const pessoaIdHidden = document.getElementById('cr-pessoa-id');
    
    pessoaBusca.addEventListener('input', (e) => {
      const termo = e.target.value.toLowerCase();
      if (termo.length < 2) {
        pessoaResultados.style.display = 'none';
        return;
      }
      
      const resultados = todasPessoasFornecedores.filter(pf => 
        pf.nome.toLowerCase().includes(termo)
      );
      
      if (resultados.length > 0) {
        pessoaResultados.innerHTML = resultados.map(pf => `
          <div style="padding: 8px; cursor: pointer; border-bottom: 1px solid #eee;" 
               onmouseover="this.style.background='#f5f5f5'" 
               onmouseout="this.style.background='white'"
               onclick="document.getElementById('cr-pessoa-busca').value='${pf.nome.replace(/'/g, "\\'")}'; 
                        document.getElementById('cr-pessoa-id').value='${pf.id}'; 
                        document.getElementById('cr-pessoa-resultados').style.display='none';">
            <strong>${pf.nome}</strong> <span style="color: #666; font-size: 12px;">(${pf.tipo})</span>
          </div>
        `).join('');
        pessoaResultados.style.display = 'block';
      } else {
        pessoaResultados.innerHTML = '<div style="padding: 8px; color: #999;">Nenhum resultado encontrado</div>';
        pessoaResultados.style.display = 'block';
      }
    });
    
    pessoaBusca.addEventListener('blur', () => {
      setTimeout(() => { pessoaResultados.style.display = 'none'; }, 200);
    });
    
    const vendaBusca = document.getElementById('cr-venda-busca');
    const vendaResultados = document.getElementById('cr-venda-resultados');
    const vendaIdHidden = document.getElementById('cr-venda-id');
    
    vendaBusca.addEventListener('input', (e) => {
      const termo = e.target.value.toLowerCase().replace(/[#\s]/g, '');
      if (termo.length < 1) {
        vendaResultados.style.display = 'none';
        return;
      }
      
      const resultados = vendas.filter(v => {
        const numeroVenda = (v.numero_venda || '').replace(/[^0-9]/g, '');
        return numeroVenda.includes(termo);
      });
      
      if (resultados.length > 0) {
        vendaResultados.innerHTML = resultados.map(v => {
          const numero = (v.numero_venda || '').replace(/[^0-9]/g, '');
          const clienteNome = v.cliente_nome || v.pagante_nome || 'Cliente não informado';
          return `
            <div style="padding: 8px; cursor: pointer; border-bottom: 1px solid #eee;" 
                 onmouseover="this.style.background='#f5f5f5'" 
                 onmouseout="this.style.background='white'"
                 onclick="document.getElementById('cr-venda-busca').value='#${numero} - ${clienteNome.replace(/'/g, "\\'")}'; 
                          document.getElementById('cr-venda-id').value='${v.id}'; 
                          document.getElementById('cr-venda-resultados').style.display='none';">
              <strong>#${numero}</strong> - ${clienteNome}
            </div>
          `;
        }).join('');
        vendaResultados.style.display = 'block';
      } else {
        vendaResultados.innerHTML = '<div style="padding: 8px; color: #999;">Nenhuma reserva encontrada</div>';
        vendaResultados.style.display = 'block';
      }
    });
    
    vendaBusca.addEventListener('blur', () => {
      setTimeout(() => { vendaResultados.style.display = 'none'; }, 200);
    });
    
    const categoriaBusca = document.getElementById('cr-categoria-busca');
    const categoriaResultados = document.getElementById('cr-categoria-resultados');
    const categoriaIdHidden = document.getElementById('cr-categoria-id');
    
    categoriaBusca.addEventListener('input', (e) => {
      const termo = e.target.value.toLowerCase();
      if (termo.length < 2) {
        categoriaResultados.style.display = 'none';
        return;
      }
      
      const resultados = categorias.filter(c => 
        c.codigo.toLowerCase().includes(termo) || c.descricao.toLowerCase().includes(termo)
      );
      
      if (resultados.length > 0) {
        categoriaResultados.innerHTML = resultados.map(c => `
          <div style="padding: 8px; cursor: pointer; border-bottom: 1px solid #eee;" 
               onmouseover="this.style.background='#f5f5f5'" 
               onmouseout="this.style.background='white'"
               onclick="document.getElementById('cr-categoria-busca').value='${c.codigo} - ${c.descricao.replace(/'/g, "\\'")}'; 
                        document.getElementById('cr-categoria-id').value='${c.id}'; 
                        document.getElementById('cr-categoria-resultados').style.display='none';">
            <strong>${c.codigo}</strong> - ${c.descricao}
          </div>
        `).join('');
        categoriaResultados.style.display = 'block';
      } else {
        categoriaResultados.innerHTML = '<div style="padding: 8px; color: #999;">Nenhuma categoria encontrada</div>';
        categoriaResultados.style.display = 'block';
      }
    });
    
    categoriaBusca.addEventListener('blur', () => {
      setTimeout(() => { categoriaResultados.style.display = 'none'; }, 200);
    });
    
    modal.style.display = 'flex';
  } catch (error) {
    console.error('Erro ao carregar dados do formulário:', error);
    alert('Erro ao carregar formulário');
  }
};

window.salvarContaReceber = async function() {
  const form = document.getElementById('form-conta-receber');
  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }
  
  const pessoaFornecedorId = document.getElementById('cr-pessoa-id').value;
  const isPessoa = pessoaFornecedorId.startsWith('P');
  const isFornecedor = pessoaFornecedorId.startsWith('F');
  const id = parseInt(pessoaFornecedorId.substring(1));
  
  const dados = {
    pessoa_id: isPessoa ? id : null,
    fornecedor_id: isFornecedor ? id : null,
    venda_id: document.getElementById('cr-venda-id').value || null,
    categoria_id: document.getElementById('cr-categoria-id').value,
    centro_custo: document.getElementById('cr-centro-custo').value || null,
    valor: parseFloat(document.getElementById('cr-valor').value),
    data_vencimento: document.getElementById('cr-data-vencimento').value,
    descricao: document.getElementById('cr-descricao').value,
    observacao: document.getElementById('cr-observacao').value || null
  };
  
  const editandoId = document.getElementById('cr-editando-id')?.value;
  const method = editandoId ? 'PUT' : 'POST';
  const url = editandoId 
    ? `${API_URL}/financeiro/contas-receber/${editandoId}` 
    : `${API_URL}/financeiro/contas-receber`;
  
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados)
    });
    
    if (response.ok) {
      alert(`Conta a receber ${editandoId ? 'atualizada' : 'criada'} com sucesso!`);
      fecharModalGenerica();
      carregarContasReceber();
      await carregarWidgets();
    } else {
      const error = await response.json();
      alert('Erro: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    console.error('Erro ao salvar conta a receber:', error);
    alert('Erro ao salvar conta a receber');
  }
};


window.mostrarFormContaPagar = async function() {
  const modal = document.getElementById('modal-generica');
  if (!modal) {
    console.error('Modal genérica não encontrada');
    return;
  }
  
  try {
    const [fornecedoresRes, pessoasRes, vendasRes, categoriasRes] = await Promise.all([
      fetch(`${API_URL}/fornecedores`),
      fetch(`${API_URL}/pessoas`),
      fetch(`${API_URL}/vendas`),
      fetch(`${API_URL}/categorias-plano-contas?tipo=despesa`)
    ]);
    
    const fornecedores = await fornecedoresRes.json();
    const pessoas = await pessoasRes.json();
    const vendas = await vendasRes.json();
    const categorias = await categoriasRes.json();
    
    const todosFornecedoresPessoas = [
      ...fornecedores.map(f => ({id: `F${f.id}`, nome: f.nome, tipo: 'Fornecedor'})),
      ...pessoas.map(p => ({id: `P${p.id}`, nome: p.nome, tipo: 'Cliente'}))
    ];
    
    modal.querySelector('.modal-title').textContent = 'Nova Conta a Pagar';
    modal.querySelector('.modal-body').innerHTML = `
      <form id="form-conta-pagar">
        <div class="form-group">
          <label>Fornecedor/Cliente *</label>
          <input type="text" id="cp-fornecedor-busca" placeholder="Digite para buscar..." autocomplete="off" required>
          <input type="hidden" id="cp-fornecedor-id" required>
          <div id="cp-fornecedor-resultados" style="position: absolute; background: white; border: 1px solid #ddd; max-height: 200px; overflow-y: auto; width: calc(100% - 40px); z-index: 1000; display: none;"></div>
        </div>
        
        <div class="grid grid-2">
          <div class="form-group">
            <label>Reserva (opcional)</label>
            <input type="text" id="cp-venda-busca" placeholder="Digite código da reserva..." autocomplete="off">
            <input type="hidden" id="cp-venda-id">
            <div id="cp-venda-resultados" style="position: absolute; background: white; border: 1px solid #ddd; max-height: 200px; overflow-y: auto; width: calc(100% - 40px); z-index: 1000; display: none;"></div>
          </div>
          <div class="form-group">
            <label>Centro de Custo</label>
            <input type="text" id="cp-centro-custo">
          </div>
        </div>
        
        <div class="form-group">
          <label>Categoria (Plano de Contas) *</label>
          <input type="text" id="cp-categoria-busca" placeholder="Digite para buscar..." autocomplete="off" required>
          <input type="hidden" id="cp-categoria-id" required>
          <div id="cp-categoria-resultados" style="position: absolute; background: white; border: 1px solid #ddd; max-height: 200px; overflow-y: auto; width: calc(100% - 40px); z-index: 1000; display: none;"></div>
        </div>
        
        <div class="grid grid-2">
          <div class="form-group">
            <label>Valor *</label>
            <input type="number" id="cp-valor" step="0.01" required>
          </div>
          <div class="form-group">
            <label>Data de Vencimento *</label>
            <input type="date" id="cp-data-vencimento" required>
          </div>
        </div>
        
        <div class="form-group">
          <label>Descrição/Histórico *</label>
          <textarea id="cp-descricao" rows="3" required></textarea>
        </div>
        
        <div class="form-group">
          <label>Observações</label>
          <textarea id="cp-observacao" rows="2"></textarea>
        </div>
      </form>
    `;
    
    const footer = modal.querySelector('.modal-footer');
    footer.innerHTML = `
      <button type="button" class="btn btn-secondary" onclick="fecharModalGenerica()">Cancelar</button>
      <button type="button" class="btn btn-primary" onclick="salvarContaPagar()">Salvar</button>
    `;
    
    const fornecedorBusca = document.getElementById('cp-fornecedor-busca');
    const fornecedorResultados = document.getElementById('cp-fornecedor-resultados');
    const fornecedorIdHidden = document.getElementById('cp-fornecedor-id');
    
    fornecedorBusca.addEventListener('input', (e) => {
      const termo = e.target.value.toLowerCase();
      if (termo.length < 2) {
        fornecedorResultados.style.display = 'none';
        return;
      }
      
      const resultados = todosFornecedoresPessoas.filter(fp => 
        fp.nome.toLowerCase().includes(termo)
      );
      
      if (resultados.length > 0) {
        fornecedorResultados.innerHTML = resultados.map(fp => `
          <div style="padding: 8px; cursor: pointer; border-bottom: 1px solid #eee;" 
               onmouseover="this.style.background='#f5f5f5'" 
               onmouseout="this.style.background='white'"
               onclick="document.getElementById('cp-fornecedor-busca').value='${fp.nome.replace(/'/g, "\\'")}'; 
                        document.getElementById('cp-fornecedor-id').value='${fp.id}'; 
                        document.getElementById('cp-fornecedor-resultados').style.display='none';">
            <strong>${fp.nome}</strong> <span style="color: #666; font-size: 12px;">(${fp.tipo})</span>
          </div>
        `).join('');
        fornecedorResultados.style.display = 'block';
      } else {
        fornecedorResultados.innerHTML = '<div style="padding: 8px; color: #999;">Nenhum resultado encontrado</div>';
        fornecedorResultados.style.display = 'block';
      }
    });
    
    fornecedorBusca.addEventListener('blur', () => {
      setTimeout(() => { fornecedorResultados.style.display = 'none'; }, 200);
    });
    
    const vendaBusca = document.getElementById('cp-venda-busca');
    const vendaResultados = document.getElementById('cp-venda-resultados');
    const vendaIdHidden = document.getElementById('cp-venda-id');
    
    vendaBusca.addEventListener('input', (e) => {
      const termo = e.target.value.toLowerCase().replace(/[#\s]/g, '');
      if (termo.length < 1) {
        vendaResultados.style.display = 'none';
        return;
      }
      
      const resultados = vendas.filter(v => {
        const numeroVenda = (v.numero_venda || '').replace(/[^0-9]/g, '');
        return numeroVenda.includes(termo);
      });
      
      if (resultados.length > 0) {
        vendaResultados.innerHTML = resultados.map(v => {
          const numero = (v.numero_venda || '').replace(/[^0-9]/g, '');
          const clienteNome = v.cliente_nome || v.pagante_nome || 'Cliente não informado';
          return `
            <div style="padding: 8px; cursor: pointer; border-bottom: 1px solid #eee;" 
                 onmouseover="this.style.background='#f5f5f5'" 
                 onmouseout="this.style.background='white'"
                 onclick="document.getElementById('cp-venda-busca').value='#${numero} - ${clienteNome.replace(/'/g, "\\'")}'; 
                          document.getElementById('cp-venda-id').value='${v.id}'; 
                          document.getElementById('cp-venda-resultados').style.display='none';">
              <strong>#${numero}</strong> - ${clienteNome}
            </div>
          `;
        }).join('');
        vendaResultados.style.display = 'block';
      } else {
        vendaResultados.innerHTML = '<div style="padding: 8px; color: #999;">Nenhuma reserva encontrada</div>';
        vendaResultados.style.display = 'block';
      }
    });
    
    vendaBusca.addEventListener('blur', () => {
      setTimeout(() => { vendaResultados.style.display = 'none'; }, 200);
    });
    
    const categoriaBusca = document.getElementById('cp-categoria-busca');
    const categoriaResultados = document.getElementById('cp-categoria-resultados');
    const categoriaIdHidden = document.getElementById('cp-categoria-id');
    
    categoriaBusca.addEventListener('input', (e) => {
      const termo = e.target.value.toLowerCase();
      if (termo.length < 2) {
        categoriaResultados.style.display = 'none';
        return;
      }
      
      const resultados = categorias.filter(c => 
        c.codigo.toLowerCase().includes(termo) || c.descricao.toLowerCase().includes(termo)
      );
      
      if (resultados.length > 0) {
        categoriaResultados.innerHTML = resultados.map(c => `
          <div style="padding: 8px; cursor: pointer; border-bottom: 1px solid #eee;" 
               onmouseover="this.style.background='#f5f5f5'" 
               onmouseout="this.style.background='white'"
               onclick="document.getElementById('cp-categoria-busca').value='${c.codigo} - ${c.descricao.replace(/'/g, "\\'")}'; 
                        document.getElementById('cp-categoria-id').value='${c.id}'; 
                        document.getElementById('cp-categoria-resultados').style.display='none';">
            <strong>${c.codigo}</strong> - ${c.descricao}
          </div>
        `).join('');
        categoriaResultados.style.display = 'block';
      } else {
        categoriaResultados.innerHTML = '<div style="padding: 8px; color: #999;">Nenhuma categoria encontrada</div>';
        categoriaResultados.style.display = 'block';
      }
    });
    
    categoriaBusca.addEventListener('blur', () => {
      setTimeout(() => { categoriaResultados.style.display = 'none'; }, 200);
    });
    
    modal.style.display = 'flex';
  } catch (error) {
    console.error('Erro ao carregar dados do formulário:', error);
    alert('Erro ao carregar formulário');
  }
};

window.salvarContaPagar = async function() {
  const form = document.getElementById('form-conta-pagar');
  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }
  
  const fornecedorPessoaId = document.getElementById('cp-fornecedor-id').value;
  const isFornecedor = fornecedorPessoaId.startsWith('F');
  const isPessoa = fornecedorPessoaId.startsWith('P');
  const id = parseInt(fornecedorPessoaId.substring(1));
  
  const dados = {
    fornecedor_id: isFornecedor ? id : null,
    pessoa_id: isPessoa ? id : null,
    venda_id: document.getElementById('cp-venda-id').value || null,
    categoria_id: document.getElementById('cp-categoria-id').value,
    centro_custo: document.getElementById('cp-centro-custo').value || null,
    valor: parseFloat(document.getElementById('cp-valor').value),
    data_vencimento: document.getElementById('cp-data-vencimento').value,
    descricao: document.getElementById('cp-descricao').value,
    observacao: document.getElementById('cp-observacao').value || null
  };
  
  const editandoId = document.getElementById('cp-editando-id')?.value;
  const method = editandoId ? 'PUT' : 'POST';
  const url = editandoId 
    ? `${API_URL}/financeiro/contas-pagar/${editandoId}` 
    : `${API_URL}/financeiro/contas-pagar`;
  
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados)
    });
    
    if (response.ok) {
      alert(`Conta a pagar ${editandoId ? 'atualizada' : 'criada'} com sucesso!`);
      fecharModalGenerica();
      carregarContasPagar();
      await carregarWidgets();
    } else {
      const error = await response.json();
      alert('Erro: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    console.error('Erro ao salvar conta a pagar:', error);
    alert('Erro ao salvar conta a pagar');
  }
};


window.mostrarFormRecebimento = async function(contaId) {
  const modal = document.getElementById('modal-generica');
  if (!modal) return;
  
  try {
    const [contaRes, contasBancRes, categoriasRes] = await Promise.all([
      fetch(`${API_URL}/financeiro/contas-receber/${contaId}`),
      fetch(`${API_URL}/contas-bancarias`),
      fetch(`${API_URL}/categorias-plano-contas`)
    ]);
    
    const conta = await contaRes.json();
    const contasBanc = await contasBancRes.json();
    const categorias = await categoriasRes.json();
    
    modal.querySelector('.modal-title').textContent = 'Registrar Recebimento';
    modal.querySelector('.modal-body').innerHTML = `
      <div class="info-box">
        <p><strong>Conta:</strong> ${conta.descricao}</p>
        <p><strong>Valor Total:</strong> R$ ${parseFloat(conta.valor).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</p>
        <p><strong>Saldo em Aberto:</strong> R$ ${parseFloat(conta.saldo_em_aberto || conta.valor).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</p>
        ${conta.categoria_descricao ? `<p><strong>Categoria Atual:</strong> ${conta.categoria_codigo} - ${conta.categoria_descricao}</p>` : ''}
      </div>
      
      <form id="form-recebimento">
        <div class="grid grid-2">
          <div class="form-group">
            <label>Data de Recebimento *</label>
            <input type="date" id="rec-data" value="${new Date().toISOString().split('T')[0]}" required>
          </div>
          <div class="form-group">
            <label>Valor Recebido *</label>
            <input type="number" id="rec-valor" step="0.01" max="${conta.saldo_em_aberto || conta.valor}" value="${conta.saldo_em_aberto || conta.valor}" required>
          </div>
        </div>
        
        <div class="grid grid-2">
          <div class="form-group">
            <label>Forma de Pagamento *</label>
            <select id="rec-metodo" required>
              <option value="">Selecione...</option>
              <option value="pix">PIX</option>
              <option value="cartao">Cartão</option>
              <option value="boleto">Boleto</option>
              <option value="dinheiro">Dinheiro</option>
              <option value="transferencia">Transferência</option>
              <option value="outro">Outro</option>
            </select>
          </div>
          <div class="form-group">
            <label>Conta Bancária *</label>
            <select id="rec-conta-bancaria" required>
              <option value="">Selecione...</option>
              ${contasBanc.map(cb => `<option value="${cb.id}">${cb.nome}</option>`).join('')}
            </select>
          </div>
        </div>
        
        <div class="form-group">
          <label>Plano de Contas</label>
          <input type="text" id="rec-categoria-busca" placeholder="Digite para buscar..." autocomplete="off" value="${conta.categoria_codigo ? conta.categoria_codigo + ' - ' + (conta.categoria_descricao || '') : ''}">
          <input type="hidden" id="rec-categoria" value="${conta.categoria_id || ''}">
          <div id="rec-categoria-resultados" style="position: absolute; background: white; border: 1px solid #ddd; max-height: 200px; overflow-y: auto; width: calc(100% - 40px); z-index: 1000; display: none;"></div>
        </div>
        
        <div class="form-group">
          <label>Observações</label>
          <textarea id="rec-obs" rows="2"></textarea>
        </div>
      </form>
    `;
    
    modal.querySelector('.modal-footer').innerHTML = `
      <button type="button" class="btn btn-secondary" onclick="fecharModalGenerica()">Cancelar</button>
      <button type="button" class="btn btn-primary" onclick="salvarRecebimento(${contaId})">Registrar Recebimento</button>
    `;
    
    const categoriaBusca = document.getElementById('rec-categoria-busca');
    const categoriaResultados = document.getElementById('rec-categoria-resultados');
    const categoriaIdHidden = document.getElementById('rec-categoria');
    
    categoriaBusca.addEventListener('input', (e) => {
      const termo = e.target.value.toLowerCase();
      if (termo.length < 2) {
        categoriaResultados.style.display = 'none';
        return;
      }
      
      const resultados = categorias.filter(c => 
        c.codigo.toLowerCase().includes(termo) || c.descricao.toLowerCase().includes(termo)
      );
      
      if (resultados.length > 0) {
        categoriaResultados.innerHTML = resultados.map(c => `
          <div style="padding: 8px; cursor: pointer; border-bottom: 1px solid #eee;" 
               onmouseover="this.style.background='#f5f5f5'" 
               onmouseout="this.style.background='white'"
               onclick="document.getElementById('rec-categoria-busca').value='${c.codigo} - ${c.descricao.replace(/'/g, "\\'")}'; 
                        document.getElementById('rec-categoria').value='${c.id}'; 
                        document.getElementById('rec-categoria-resultados').style.display='none';">
            <strong>${c.codigo}</strong> - ${c.descricao}
          </div>
        `).join('');
        categoriaResultados.style.display = 'block';
      } else {
        categoriaResultados.innerHTML = '<div style="padding: 8px; color: #999;">Nenhuma categoria encontrada</div>';
        categoriaResultados.style.display = 'block';
      }
    });
    
    categoriaBusca.addEventListener('blur', () => {
      setTimeout(() => { categoriaResultados.style.display = 'none'; }, 200);
    });
    
    modal.style.display = 'flex';
  } catch (error) {
    console.error('Erro ao carregar formulário de recebimento:', error);
    alert('Erro ao carregar formulário');
  }
};

window.salvarRecebimento = async function(contaId) {
  const form = document.getElementById('form-recebimento');
  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }
  
  const categoriaId = document.getElementById('rec-categoria').value;
  
  const dados = {
    data_recebimento: document.getElementById('rec-data').value,
    valor_recebido: parseFloat(document.getElementById('rec-valor').value),
    metodo_pagamento: document.getElementById('rec-metodo').value,
    conta_bancaria_id: parseInt(document.getElementById('rec-conta-bancaria').value),
    observacao: document.getElementById('rec-obs').value || null,
    categoria_id: categoriaId ? parseInt(categoriaId) : null
  };
  
  try {
    const response = await fetch(`${API_URL}/financeiro/contas-receber/${contaId}/recebimento`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados)
    });
    
    if (response.ok) {
      alert('Recebimento registrado com sucesso!');
      fecharModalGenerica();
      carregarContasReceber();
      await carregarWidgets();
    } else {
      const error = await response.json();
      alert('Erro: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    console.error('Erro ao registrar recebimento:', error);
    alert('Erro ao registrar recebimento');
  }
};

window.mostrarFormPagamento = async function(contaId) {
  const modal = document.getElementById('modal-generica');
  if (!modal) return;
  
  try {
    const [contaRes, contasBancRes, categoriasRes] = await Promise.all([
      fetch(`${API_URL}/financeiro/contas-pagar/${contaId}`),
      fetch(`${API_URL}/contas-bancarias`),
      fetch(`${API_URL}/categorias-plano-contas`)
    ]);
    
    const conta = await contaRes.json();
    const contasBanc = await contasBancRes.json();
    const categorias = await categoriasRes.json();
    
    modal.querySelector('.modal-title').textContent = 'Registrar Pagamento';
    modal.querySelector('.modal-body').innerHTML = `
      <div class="info-box">
        <p><strong>Conta:</strong> ${conta.descricao}</p>
        <p><strong>Valor Total:</strong> R$ ${parseFloat(conta.valor).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</p>
        <p><strong>Saldo em Aberto:</strong> R$ ${parseFloat(conta.saldo_em_aberto || conta.valor).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</p>
        ${conta.categoria_descricao ? `<p><strong>Categoria Atual:</strong> ${conta.categoria_codigo} - ${conta.categoria_descricao}</p>` : ''}
      </div>
      
      <form id="form-pagamento">
        <div class="grid grid-2">
          <div class="form-group">
            <label>Data de Pagamento *</label>
            <input type="date" id="pag-data" value="${new Date().toISOString().split('T')[0]}" required>
          </div>
          <div class="form-group">
            <label>Valor Pago *</label>
            <input type="number" id="pag-valor" step="0.01" max="${conta.saldo_em_aberto || conta.valor}" value="${conta.saldo_em_aberto || conta.valor}" required>
          </div>
        </div>
        
        <div class="grid grid-2">
          <div class="form-group">
            <label>Forma de Pagamento *</label>
            <select id="pag-metodo" required>
              <option value="">Selecione...</option>
              <option value="pix">PIX</option>
              <option value="cartao">Cartão</option>
              <option value="boleto">Boleto</option>
              <option value="dinheiro">Dinheiro</option>
              <option value="transferencia">Transferência</option>
              <option value="outro">Outro</option>
            </select>
          </div>
          <div class="form-group">
            <label>Conta Bancária *</label>
            <select id="pag-conta-bancaria" required>
              <option value="">Selecione...</option>
              ${contasBanc.map(cb => `<option value="${cb.id}">${cb.nome}</option>`).join('')}
            </select>
          </div>
        </div>
        
        <div class="form-group">
          <label>Plano de Contas</label>
          <input type="text" id="pag-categoria-busca" placeholder="Digite para buscar..." autocomplete="off" value="${conta.categoria_codigo ? conta.categoria_codigo + ' - ' + (conta.categoria_descricao || '') : ''}">
          <input type="hidden" id="pag-categoria" value="${conta.categoria_id || ''}">
          <div id="pag-categoria-resultados" style="position: absolute; background: white; border: 1px solid #ddd; max-height: 200px; overflow-y: auto; width: calc(100% - 40px); z-index: 1000; display: none;"></div>
        </div>
        
        <div class="form-group">
          <label>Observações</label>
          <textarea id="pag-obs" rows="2"></textarea>
        </div>
      </form>
    `;
    
    modal.querySelector('.modal-footer').innerHTML = `
      <button type="button" class="btn btn-secondary" onclick="fecharModalGenerica()">Cancelar</button>
      <button type="button" class="btn btn-primary" onclick="salvarPagamento(${contaId})">Registrar Pagamento</button>
    `;
    
    const categoriaBusca = document.getElementById('pag-categoria-busca');
    const categoriaResultados = document.getElementById('pag-categoria-resultados');
    const categoriaIdHidden = document.getElementById('pag-categoria');
    
    categoriaBusca.addEventListener('input', (e) => {
      const termo = e.target.value.toLowerCase();
      if (termo.length < 2) {
        categoriaResultados.style.display = 'none';
        return;
      }
      
      const resultados = categorias.filter(c => 
        c.codigo.toLowerCase().includes(termo) || c.descricao.toLowerCase().includes(termo)
      );
      
      if (resultados.length > 0) {
        categoriaResultados.innerHTML = resultados.map(c => `
          <div style="padding: 8px; cursor: pointer; border-bottom: 1px solid #eee;" 
               onmouseover="this.style.background='#f5f5f5'" 
               onmouseout="this.style.background='white'"
               onclick="document.getElementById('pag-categoria-busca').value='${c.codigo} - ${c.descricao.replace(/'/g, "\\'")}'; 
                        document.getElementById('pag-categoria').value='${c.id}'; 
                        document.getElementById('pag-categoria-resultados').style.display='none';">
            <strong>${c.codigo}</strong> - ${c.descricao}
          </div>
        `).join('');
        categoriaResultados.style.display = 'block';
      } else {
        categoriaResultados.innerHTML = '<div style="padding: 8px; color: #999;">Nenhuma categoria encontrada</div>';
        categoriaResultados.style.display = 'block';
      }
    });
    
    categoriaBusca.addEventListener('blur', () => {
      setTimeout(() => { categoriaResultados.style.display = 'none'; }, 200);
    });
    
    modal.style.display = 'flex';
  } catch (error) {
    console.error('Erro ao carregar formulário de pagamento:', error);
    alert('Erro ao carregar formulário');
  }
};

window.salvarPagamento = async function(contaId) {
  const form = document.getElementById('form-pagamento');
  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }
  
  const categoriaId = document.getElementById('pag-categoria').value;
  
  const dados = {
    data_pagamento: document.getElementById('pag-data').value,
    valor_pago: parseFloat(document.getElementById('pag-valor').value),
    metodo_pagamento: document.getElementById('pag-metodo').value,
    conta_bancaria_id: parseInt(document.getElementById('pag-conta-bancaria').value),
    observacao: document.getElementById('pag-obs').value || null,
    categoria_id: categoriaId ? parseInt(categoriaId) : null
  };
  
  try {
    const response = await fetch(`${API_URL}/financeiro/contas-pagar/${contaId}/pagamento`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados)
    });
    
    if (response.ok) {
      alert('Pagamento registrado com sucesso!');
      fecharModalGenerica();
      carregarContasPagar();
      await carregarWidgets();
    } else {
      const error = await response.json();
      alert('Erro: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    console.error('Erro ao registrar pagamento:', error);
    alert('Erro ao registrar pagamento');
  }
};

window.cancelarContaReceber = async function(contaId) {
  const motivo = prompt('Informe o motivo do cancelamento:');
  if (!motivo) {
    alert('É obrigatório informar o motivo do cancelamento');
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/financeiro/contas-receber/${contaId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo_cancelamento: motivo })
    });
    
    if (response.ok) {
      alert('Conta cancelada com sucesso!');
      carregarContasReceber();
    } else {
      const error = await response.json();
      alert('Erro: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    console.error('Erro ao cancelar conta:', error);
    alert('Erro ao cancelar conta');
  }
};

window.cancelarContaPagar = async function(contaId) {
  const motivo = prompt('Informe o motivo do cancelamento:');
  if (!motivo) {
    alert('É obrigatório informar o motivo do cancelamento');
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/financeiro/contas-pagar/${contaId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo_cancelamento: motivo })
    });
    
    if (response.ok) {
      alert('Conta cancelada com sucesso!');
      carregarContasPagar();
    } else {
      const error = await response.json();
      alert('Erro: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    console.error('Erro ao cancelar conta:', error);
    alert('Erro ao cancelar conta');
  }
};

window.reverterRecebimento = async function(contaId) {
  if (!confirm('Tem certeza que deseja reverter este recebimento? O lançamento voltará ao status "Em Aberto".')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/financeiro/contas-receber/${contaId}/reverter`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' }
    });
    
    if (response.ok) {
      alert('Recebimento revertido com sucesso!');
      carregarContasReceber();
    } else {
      const error = await response.json();
      alert('Erro: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    console.error('Erro ao reverter recebimento:', error);
    alert('Erro ao reverter recebimento');
  }
};

window.reverterPagamento = async function(contaId) {
  if (!confirm('Tem certeza que deseja reverter este pagamento? O lançamento voltará ao status "Em Aberto".')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/financeiro/contas-pagar/${contaId}/reverter`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' }
    });
    
    if (response.ok) {
      alert('Pagamento revertido com sucesso!');
      carregarContasPagar();
    } else {
      const error = await response.json();
      alert('Erro: ' + (error.error || 'Erro desconhecido'));
    }
  } catch (error) {
    console.error('Erro ao reverter pagamento:', error);
    alert('Erro ao reverter pagamento');
  }
};

window.fecharModalGenerica = function() {
  const modal = document.getElementById('modal-generica');
  if (modal) {
    modal.style.display = 'none';
    
    const modalBody = modal.querySelector('.modal-body');
    const modalFooter = modal.querySelector('.modal-footer');
    
    if (modalBody) {
      const oldInputs = modalBody.querySelectorAll('input, select, textarea');
      oldInputs.forEach(input => {
        const clonedInput = input.cloneNode(true);
        input.parentNode?.replaceChild(clonedInput, input);
      });
    }
    
    setTimeout(() => {
      if (modalBody) modalBody.innerHTML = '';
      if (modalFooter) modalFooter.innerHTML = '';
    }, 100);
  }
};

async function carregarCanaisVenda() {
  try {
    const response = await fetch(`${API_URL}/canais`);
    const canais = await response.json();
    
    const container = document.getElementById('canais-list');
    
    if (canais.length === 0) {
      container.innerHTML = '<p style="color: #718096; text-align: center; padding: 40px;">Nenhum canal cadastrado.</p>';
      return;
    }
    
    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Tipo</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${canais.map(canal => `
            <tr>
              <td><strong>${canal.nome}</strong></td>
              <td><span class="status-badge ${canal.tipo === 'digital' ? 'status-cotacao' : 'status-confirmada'}">${canal.tipo === 'digital' ? '💻 Digital' : '🏢 Presencial'}</span></td>
              <td>
                <button class="btn btn-sm btn-secondary" onclick="editarCanal(${canal.id})">Editar</button>
                <button class="btn btn-sm btn-danger" onclick="excluirCanal(${canal.id})">Excluir</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    console.error('Erro ao carregar canais:', error);
  }
}

window.mostrarFormCanal = function() {
  resetarFormularioSeguro('canal-form');
  const canalId = document.getElementById('canal-id');
  if (canalId) canalId.value = '';
  const title = document.getElementById('modal-canal-title');
  if (title) title.textContent = 'Novo Canal de Venda';
  abrirModal('modal-canal');
};

window.editarCanal = async function(id) {
  try {
    const response = await fetch(`${API_URL}/canais`);
    const canais = await response.json();
    const canal = canais.find(c => c.id === id);
    
    if (!canal) return;
    
    document.getElementById('canal-id').value = canal.id;
    document.getElementById('canal-nome').value = canal.nome;
    document.getElementById('canal-tipo').value = canal.tipo;
    document.getElementById('modal-canal-title').textContent = 'Editar Canal de Venda';
    abrirModal('modal-canal');
  } catch (error) {
    console.error('Erro ao carregar canal:', error);
  }
};

window.excluirCanal = async function(id) {
  if (!confirm('Deseja realmente excluir este canal?')) return;
  
  try {
    const response = await fetch(`${API_URL}/canais/${id}`, { method: 'DELETE' });
    if (response.ok) {
      alert('Canal excluído com sucesso!');
      carregarCanaisVenda();
      carregarDadosFormulario();
    }
  } catch (error) {
    console.error('Erro ao excluir canal:', error);
  }
};

document.getElementById('canal-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const id = document.getElementById('canal-id').value;
  const canalData = {
    nome: document.getElementById('canal-nome').value,
    tipo: document.getElementById('canal-tipo').value
  };
  
  try {
    const url = id ? `${API_URL}/canais/${id}` : `${API_URL}/canais`;
    const method = id ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(canalData)
    });
    
    if (response.ok) {
      alert(id ? 'Canal atualizado!' : 'Canal cadastrado!');
      fecharModal('modal-canal');
      carregarCanaisVenda();
      carregarDadosFormulario();
    }
  } catch (error) {
    console.error('Erro ao salvar canal:', error);
  }
});

async function carregarMoedas() {
  try {
    const response = await fetch(`${API_URL}/moedas`);
    const moedas = await response.json();
    
    const container = document.getElementById('moedas-list');
    
    if (moedas.length === 0) {
      container.innerHTML = '<p style="color: #718096; text-align: center; padding: 40px;">Nenhuma moeda cadastrada.</p>';
      return;
    }
    
    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Código</th>
            <th>Nome</th>
            <th>Símbolo</th>
            <th>Taxa Conversão</th>
            <th>Moeda Base</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${moedas.map(moeda => `
            <tr>
              <td><strong>${moeda.codigo}</strong></td>
              <td>${moeda.nome}</td>
              <td><span style="font-size: 18px;">${moeda.simbolo}</span></td>
              <td>R$ ${parseFloat(moeda.taxa_conversao).toFixed(2)}</td>
              <td>${moeda.is_base ? '<span class="status-badge status-confirmada">✓ Base</span>' : '-'}</td>
              <td>
                <button class="btn btn-sm btn-secondary" onclick="editarMoeda(${moeda.id})">Editar</button>
                ${!moeda.is_base ? `<button class="btn btn-sm btn-danger" onclick="excluirMoeda(${moeda.id})">Excluir</button>` : ''}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    console.error('Erro ao carregar moedas:', error);
  }
}

window.mostrarFormMoeda = function() {
  resetarFormularioSeguro('moeda-form');
  const moedaId = document.getElementById('moeda-id');
  if (moedaId) moedaId.value = '';
  const title = document.getElementById('modal-moeda-title');
  if (title) title.textContent = 'Nova Moeda';
  abrirModal('modal-moeda');
};

window.editarMoeda = async function(id) {
  try {
    const response = await fetch(`${API_URL}/moedas`);
    const moedas = await response.json();
    const moeda = moedas.find(m => m.id === id);
    
    if (!moeda) return;
    
    document.getElementById('moeda-id').value = moeda.id;
    document.getElementById('moeda-codigo').value = moeda.codigo;
    document.getElementById('moeda-nome').value = moeda.nome;
    document.getElementById('moeda-simbolo').value = moeda.simbolo;
    document.getElementById('moeda-taxa').value = moeda.taxa_conversao;
    document.getElementById('moeda-base').value = moeda.is_base.toString();
    document.getElementById('modal-moeda-title').textContent = 'Editar Moeda';
    abrirModal('modal-moeda');
  } catch (error) {
    console.error('Erro ao carregar moeda:', error);
  }
};

window.excluirMoeda = async function(id) {
  if (!confirm('Deseja realmente excluir esta moeda?')) return;
  
  try {
    const response = await fetch(`${API_URL}/moedas/${id}`, { method: 'DELETE' });
    if (response.ok) {
      alert('Moeda excluída com sucesso!');
      carregarMoedas();
      carregarDadosFormulario();
    }
  } catch (error) {
    console.error('Erro ao excluir moeda:', error);
  }
};

document.getElementById('moeda-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const id = document.getElementById('moeda-id').value;
  const moedaData = {
    codigo: document.getElementById('moeda-codigo').value.toUpperCase(),
    nome: document.getElementById('moeda-nome').value,
    simbolo: document.getElementById('moeda-simbolo').value,
    taxa_conversao: parseFloat(document.getElementById('moeda-taxa').value),
    is_base: document.getElementById('moeda-base').value === 'true'
  };
  
  try {
    const url = id ? `${API_URL}/moedas/${id}` : `${API_URL}/moedas`;
    const method = id ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(moedaData)
    });
    
    if (response.ok) {
      alert(id ? 'Moeda atualizada!' : 'Moeda cadastrada!');
      fecharModal('modal-moeda');
      carregarMoedas();
      carregarDadosFormulario();
    }
  } catch (error) {
    console.error('Erro ao salvar moeda:', error);
  }
});

async function carregarWidgets() {
  try {
    const response = await fetch(`${API_URL}/widgets`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      return;
    }
    
    const data = await response.json();
    
    document.getElementById('comissoes-pendentes-count').textContent = 
      `R$ ${parseFloat(data.comissoesPendentes || 0).toFixed(2).replace('.', ',')}`;
    document.getElementById('proximas-viagens-count').textContent = data.proximasViagens || 0;
    document.getElementById('proximos-retornos-count').textContent = data.proximosRetornos || 0;
    document.getElementById('notificacoes-count').textContent = data.notificacoes || 0;
    
    if (data.notificacoes > 0) {
      document.getElementById('notificacoes-badge').style.display = 'block';
    } else {
      document.getElementById('notificacoes-badge').style.display = 'none';
    }
    
    carregarContagemTarefasUrgentes();
  } catch (error) {
    console.error('Erro ao carregar widgets:', error);
  }
}

window.mostrarProximasViagens = async function() {
  try {
    const response = await fetch(`${API_URL}/widgets/proximas-viagens`, {
      credentials: 'include'
    });
    if (!response.ok) return;
    const data = await response.json();
    
    const modalHtml = `
      <div id="modal-proximas-viagens" class="modal" style="display: flex;">
        <div class="modal-content" style="max-width: 700px;">
          <div class="modal-header">
            <h2 class="modal-title">✈️ Próximas Viagens (2 dias)</h2>
            <span class="close" onclick="fecharModal('modal-proximas-viagens')">&times;</span>
          </div>
          <div class="modal-body">
            ${data.length === 0 ? 
              '<p style="text-align: center; padding: 40px; color: #a0aec0;">Nenhuma viagem programada para os próximos 2 dias</p>' :
              data.map(venda => `
                <div style="background: #f7fafc; padding: 16px; margin-bottom: 12px; border-radius: 8px; border: 1px solid #e2e8f0; cursor: pointer;" onclick="verDetalhesVenda(${venda.id})">
                  <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
                    <div>
                      <span style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 4px 8px; border-radius: 6px; font-size: 12px; font-weight: 600;">${venda.numero_venda}</span>
                      <span style="font-weight: 600; color: #2d3748; margin-left: 8px;">${venda.pagante_nome}</span>
                    </div>
                    <span style="color: #38a169; font-weight: 600;">R$ ${parseFloat(venda.valor_total).toFixed(2).replace('.', ',')}</span>
                  </div>
                  <div style="font-size: 13px; color: #718096;">
                    📅 Início: ${new Date(venda.data_inicio_viagem).toLocaleDateString('pt-BR')}
                  </div>
                </div>
              `).join('')
            }
          </div>
          <div class="modal-footer">
            <button class="btn btn-secondary" onclick="fecharModal('modal-proximas-viagens')">Fechar</button>
          </div>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHtml);
  } catch (error) {
    alert('Erro ao carregar próximas viagens: ' + error.message);
  }
};

window.mostrarComissoesPendentes = async function() {
  try {
    const response = await fetch(`${API_URL}/widgets/comissoes-pendentes`, {
      credentials: 'include'
    });
    if (!response.ok) return;
    const data = await response.json();
    
    const cargoLabels = {
      'vendedor': 'Vendedor',
      'supervisor': 'Supervisor',
      'diretor': 'Diretor'
    };
    
    // Separar comissões e premiações
    const comissoes = data.filter(c => (c.tipo || 'comissao') === 'comissao');
    const premiacoes = data.filter(c => c.tipo === 'premiacao');
    
    // Agrupar comissões por vendedor
    const comissoesPorVendedor = {};
    comissoes.forEach(comissao => {
      const id = comissao.beneficiario_id || 'sem_id';
      if (!comissoesPorVendedor[id]) {
        comissoesPorVendedor[id] = {
          nome: comissao.beneficiario_nome || 'Não identificado',
          cargo: comissao.cargo || 'vendedor',
          comissoes: [],
          total: 0
        };
      }
      comissoesPorVendedor[id].comissoes.push(comissao);
      comissoesPorVendedor[id].total += parseFloat(comissao.valor || 0);
    });
    
    // Agrupar premiações por vendedor
    const premiacoesPorVendedor = {};
    premiacoes.forEach(premiacao => {
      const id = premiacao.beneficiario_id || 'sem_id';
      if (!premiacoesPorVendedor[id]) {
        premiacoesPorVendedor[id] = {
          nome: premiacao.beneficiario_nome || 'Não identificado',
          cargo: premiacao.cargo || 'vendedor',
          premiacoes: [],
          total: 0
        };
      }
      premiacoesPorVendedor[id].premiacoes.push(premiacao);
      premiacoesPorVendedor[id].total += parseFloat(premiacao.valor || 0);
    });
    
    const totalComissoes = comissoes.reduce((sum, c) => sum + parseFloat(c.valor || 0), 0);
    const totalPremiacoes = premiacoes.reduce((sum, p) => sum + parseFloat(p.valor || 0), 0);
    const totalGeral = totalComissoes + totalPremiacoes;
    
    // Função auxiliar para renderizar card de vendedor com items
    const renderVendedorCard = (vendedor, items, corGradiente) => {
      return `
        <div style="margin-bottom: 24px;">
          <div style="background: ${corGradiente}; padding: 14px 18px; border-radius: 8px 8px 0 0; display: flex; justify-content: space-between; align-items: center;">
            <div>
              <h4 style="margin: 0; color: white; font-size: 16px; font-weight: 600;">${vendedor.nome}</h4>
              <p style="margin: 4px 0 0 0; color: #dbeafe; font-size: 12px;">${cargoLabels[vendedor.cargo] || 'Vendedor'}</p>
            </div>
            <div style="text-align: right;">
              <div style="color: #dbeafe; font-size: 11px; margin-bottom: 2px;">Total</div>
              <div style="color: white; font-size: 18px; font-weight: 700;">R$ ${vendedor.total.toFixed(2).replace('.', ',')}</div>
            </div>
          </div>
          
          <div style="background: #f7fafc; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px; padding: 12px;">
            ${items.map(item => {
              const saldoAberto = parseFloat(item.saldo_em_aberto || item.valor || 0);
              const valorTotal = parseFloat(item.valor_total || item.valor || 0);
              const valorPago = valorTotal - saldoAberto;
              const temPagamentoParcial = valorPago > 0 && saldoAberto > 0;
              
              return `
                <div style="background: white; padding: 14px; margin-bottom: 8px; border-radius: 6px; border: 1px solid #e2e8f0;">
                  <div style="display: grid; grid-template-columns: 1fr auto auto; gap: 16px; align-items: center;">
                    <div>
                      <div style="font-size: 13px; color: #718096; margin-bottom: 4px;">
                        ${item.venda_numero ? `Venda: <strong style="color: #2563eb;">${item.venda_numero}</strong>` : item.descricao || 'Sem descrição'}
                      </div>
                      <div style="font-size: 11px; color: #a0aec0;">
                        Previsão: ${new Date(item.data_vencimento).toLocaleDateString('pt-BR')}
                      </div>
                    </div>
                    <div style="text-align: right;">
                      ${temPagamentoParcial ? `
                        <div style="font-size: 10px; color: #718096; margin-bottom: 2px;">Total: R$ ${valorTotal.toFixed(2).replace('.', ',')}</div>
                        <div style="font-size: 10px; color: #10b981;">Pago: R$ ${valorPago.toFixed(2).replace('.', ',')}</div>
                        <div style="font-size: 11px; color: #e53e3e; font-weight: 600;">Aberto: R$ ${saldoAberto.toFixed(2).replace('.', ',')}</div>
                      ` : `
                        <div style="font-size: 18px; font-weight: 600; color: #2d3748;">R$ ${parseFloat(item.valor).toFixed(2).replace('.', ',')}</div>
                      `}
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                      ${item.venda_id ? `
                        <button 
                          onclick="irParaReservaComissao(${item.venda_id})" 
                          style="background: #f7fafc; color: #4a5568; border: 1px solid #cbd5e0; padding: 6px 12px; border-radius: 4px; font-size: 11px; font-weight: 500; cursor: pointer; white-space: nowrap;"
                        >
                          Ver Venda
                        </button>
                      ` : ''}
                      ${item.conta_pagar_id ? `
                        <button 
                          onclick="abrirDetalhesLancamento('pagar', ${item.conta_pagar_id}); fecharModal('modal-comissoes-pendentes');" 
                          style="background: #2563eb; color: white; border: none; padding: 6px 12px; border-radius: 4px; font-size: 11px; font-weight: 500; cursor: pointer; white-space: nowrap;"
                        >
                          Ver Lançamento
                        </button>
                      ` : `
                        <span style="font-size: 10px; color: #a0aec0; font-style: italic;">Aguardando</span>
                      `}
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    };
    
    // Gerar conteúdo para Comissões
    let conteudoComissoes = '';
    Object.values(comissoesPorVendedor).forEach((vendedor) => {
      conteudoComissoes += renderVendedorCard(vendedor, vendedor.comissoes, 'linear-gradient(135deg, #2563eb 0%, #1e40af 100%)');
    });
    
    // Gerar conteúdo para Premiações
    let conteudoPremiacoes = '';
    Object.values(premiacoesPorVendedor).forEach((vendedor) => {
      conteudoPremiacoes += renderVendedorCard(vendedor, vendedor.premiacoes, 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)');
    });
    
    // Determinar aba inicial
    const abaInicial = comissoes.length > 0 ? 'comissoes' : 'premiacoes';
    
    const modalHtml = `
      <div id="modal-comissoes-pendentes" class="modal" style="display: flex;">
        <div class="modal-content" style="max-width: 900px;">
          <div class="modal-header">
            <h2 class="modal-title">💰 Comissões & Premiações</h2>
            <span class="close" onclick="fecharModal('modal-comissoes-pendentes')">&times;</span>
          </div>
          
          ${data.length === 0 ? `
            <div class="modal-body">
              <p style="text-align: center; padding: 40px; color: #a0aec0;">Nenhuma comissão ou premiação pendente</p>
            </div>
          ` : `
            <!-- Botões de Navegação -->
            <div style="display: flex; gap: 12px; padding: 16px; background: #f7fafc; border-bottom: 1px solid #e2e8f0;">
              ${comissoes.length > 0 ? `
                <button 
                  id="btn-tab-comissoes"
                  onclick="trocarAbaComissoes('comissoes')"
                  style="
                    flex: 1;
                    padding: 14px 20px;
                    background: ${abaInicial === 'comissoes' ? 'linear-gradient(135deg, #2563eb 0%, #1e40af 100%)' : '#ffffff'};
                    color: ${abaInicial === 'comissoes' ? 'white' : '#4a5568'};
                    border: ${abaInicial === 'comissoes' ? 'none' : '2px solid #e2e8f0'};
                    border-radius: 8px;
                    font-size: 14px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 8px;
                  "
                >
                  <span style="font-size: 18px;">💰</span>
                  <span>Comissões</span>
                  <span style="background: ${abaInicial === 'comissoes' ? 'rgba(255,255,255,0.2)' : '#e2e8f0'}; padding: 2px 8px; border-radius: 12px; font-size: 11px;">${comissoes.length}</span>
                </button>
              ` : ''}
              ${premiacoes.length > 0 ? `
                <button 
                  id="btn-tab-premiacoes"
                  onclick="trocarAbaComissoes('premiacoes')"
                  style="
                    flex: 1;
                    padding: 14px 20px;
                    background: ${abaInicial === 'premiacoes' ? 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)' : '#ffffff'};
                    color: ${abaInicial === 'premiacoes' ? 'white' : '#4a5568'};
                    border: ${abaInicial === 'premiacoes' ? 'none' : '2px solid #e2e8f0'};
                    border-radius: 8px;
                    font-size: 14px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 8px;
                  "
                >
                  <span style="font-size: 18px;">🎁</span>
                  <span>Premiações CAJU</span>
                  <span style="background: ${abaInicial === 'premiacoes' ? 'rgba(255,255,255,0.2)' : '#e2e8f0'}; padding: 2px 8px; border-radius: 12px; font-size: 11px;">${premiacoes.length}</span>
                </button>
              ` : ''}
            </div>
            
            <!-- Animação do CAJU -->
            <div id="caju-animation" style="display: none; position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.95); z-index: 1000; align-items: center; justify-content: center;">
              <div style="text-align: center;">
                <div class="caju-logo-animation" style="animation: cajuSpin 2s ease-in-out;">
                  <img src="/attached_assets/image_1761421086984.png" alt="CAJU" style="width: 300px; height: auto;">
                </div>
                <div style="font-size: 32px; color: #ff3366; font-weight: 700; margin-top: 30px; animation: cajuText 2s ease-in-out;">
                  PREMIAÇÕES CAJU
                </div>
                <div class="fireworks-container" style="position: absolute; width: 100%; height: 100%; top: 0; left: 0; pointer-events: none;">
                  <div class="firework" style="position: absolute; top: 20%; left: 20%; font-size: 40px; animation: firework1 2s ease-out;">🎆</div>
                  <div class="firework" style="position: absolute; top: 30%; right: 20%; font-size: 40px; animation: firework2 2s ease-out;">🎇</div>
                  <div class="firework" style="position: absolute; bottom: 30%; left: 30%; font-size: 40px; animation: firework3 2s ease-out;">✨</div>
                  <div class="firework" style="position: absolute; bottom: 20%; right: 30%; font-size: 40px; animation: firework4 2s ease-out;">🎆</div>
                  <div class="firework" style="position: absolute; top: 50%; left: 15%; font-size: 35px; animation: firework5 2s ease-out;">✨</div>
                  <div class="firework" style="position: absolute; top: 50%; right: 15%; font-size: 35px; animation: firework6 2s ease-out;">🎇</div>
                </div>
              </div>
            </div>
            
            <!-- Conteúdo das Abas -->
            <div class="modal-body" style="max-height: 70vh; overflow-y: auto;">
              ${comissoes.length > 0 ? `
                <div id="tab-content-comissoes" style="display: ${abaInicial === 'comissoes' ? 'block' : 'none'};">
                  ${conteudoComissoes}
                  <div style="margin-top: 20px; padding: 18px; background: linear-gradient(135deg, #2563eb 0%, #1e40af 100%); border-radius: 8px;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                      <div style="color: white;">
                        <div style="font-size: 13px; font-weight: 600; opacity: 0.9; margin-bottom: 4px;">💰 Total de Comissões</div>
                        <div style="font-size: 11px; opacity: 0.8;">${comissoes.length} ${comissoes.length === 1 ? 'item' : 'itens'}</div>
                      </div>
                      <div style="text-align: right;">
                        <div style="font-size: 28px; font-weight: 700; color: white;">
                          R$ ${totalComissoes.toFixed(2).replace('.', ',')}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ` : ''}
              
              ${premiacoes.length > 0 ? `
                <div id="tab-content-premiacoes" style="display: ${abaInicial === 'premiacoes' ? 'block' : 'none'};">
                  ${conteudoPremiacoes}
                  <div style="margin-top: 20px; padding: 18px; background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); border-radius: 8px;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                      <div style="color: white;">
                        <div style="font-size: 13px; font-weight: 600; opacity: 0.9; margin-bottom: 4px;">🎁 Total de Premiações CAJU</div>
                        <div style="font-size: 11px; opacity: 0.8;">${premiacoes.length} ${premiacoes.length === 1 ? 'item' : 'itens'}</div>
                      </div>
                      <div style="text-align: right;">
                        <div style="font-size: 28px; font-weight: 700; color: white;">
                          R$ ${totalPremiacoes.toFixed(2).replace('.', ',')}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ` : ''}
            </div>
          `}
          
          <div class="modal-footer">
            <button class="btn btn-secondary" onclick="fecharModal('modal-comissoes-pendentes')">Fechar</button>
          </div>
        </div>
      </div>
      
      <style>
        @keyframes cajuSpin {
          0% { transform: scale(0) rotate(0deg); opacity: 0; }
          50% { transform: scale(1.2) rotate(180deg); opacity: 1; }
          100% { transform: scale(1) rotate(360deg); opacity: 1; }
        }
        
        @keyframes cajuText {
          0% { opacity: 0; transform: translateY(20px); }
          50% { opacity: 0; }
          100% { opacity: 1; transform: translateY(0); }
        }
        
        @keyframes firework1 {
          0% { transform: scale(0) translateY(0); opacity: 0; }
          50% { transform: scale(1.5) translateY(-30px); opacity: 1; }
          100% { transform: scale(2) translateY(-60px); opacity: 0; }
        }
        
        @keyframes firework2 {
          0% { transform: scale(0) translateY(0); opacity: 0; }
          50% { transform: scale(1.5) translateY(-40px); opacity: 1; }
          100% { transform: scale(2) translateY(-80px); opacity: 0; }
        }
        
        @keyframes firework3 {
          0% { transform: scale(0) translateY(0); opacity: 0; }
          50% { transform: scale(1.5) translateY(30px); opacity: 1; }
          100% { transform: scale(2) translateY(60px); opacity: 0; }
        }
        
        @keyframes firework4 {
          0% { transform: scale(0) translateY(0); opacity: 0; }
          50% { transform: scale(1.5) translateY(40px); opacity: 1; }
          100% { transform: scale(2) translateY(80px); opacity: 0; }
        }
        
        @keyframes firework5 {
          0% { transform: scale(0) translate(-30px, 0); opacity: 0; }
          50% { transform: scale(1.3) translate(-60px, -20px); opacity: 1; }
          100% { transform: scale(1.8) translate(-90px, -40px); opacity: 0; }
        }
        
        @keyframes firework6 {
          0% { transform: scale(0) translate(30px, 0); opacity: 0; }
          50% { transform: scale(1.3) translate(60px, -20px); opacity: 1; }
          100% { transform: scale(1.8) translate(90px, -40px); opacity: 0; }
        }
      </style>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHtml);
  } catch (error) {
    alert('Erro ao carregar comissões pendentes: ' + error.message);
  }
};

window.trocarAbaComissoes = function(aba) {
  // Se está clicando em Premiações, mostra a animação primeiro
  if (aba === 'premiacoes') {
    const animacao = document.getElementById('caju-animation');
    if (animacao) {
      animacao.style.display = 'flex';
      
      // Após 2 segundos, esconde a animação e mostra o conteúdo
      setTimeout(() => {
        animacao.style.display = 'none';
        trocarAbaComissoesReal(aba);
      }, 2000);
    } else {
      trocarAbaComissoesReal(aba);
    }
  } else {
    trocarAbaComissoesReal(aba);
  }
};

window.trocarAbaComissoesReal = function(aba) {
  // Atualizar botões
  const btnComissoes = document.getElementById('btn-tab-comissoes');
  const btnPremiacoes = document.getElementById('btn-tab-premiacoes');
  
  if (btnComissoes) {
    if (aba === 'comissoes') {
      btnComissoes.style.background = 'linear-gradient(135deg, #2563eb 0%, #1e40af 100%)';
      btnComissoes.style.color = 'white';
      btnComissoes.style.border = 'none';
    } else {
      btnComissoes.style.background = '#ffffff';
      btnComissoes.style.color = '#4a5568';
      btnComissoes.style.border = '2px solid #e2e8f0';
    }
  }
  
  if (btnPremiacoes) {
    if (aba === 'premiacoes') {
      btnPremiacoes.style.background = 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)';
      btnPremiacoes.style.color = 'white';
      btnPremiacoes.style.border = 'none';
    } else {
      btnPremiacoes.style.background = '#ffffff';
      btnPremiacoes.style.color = '#4a5568';
      btnPremiacoes.style.border = '2px solid #e2e8f0';
    }
  }
  
  // Atualizar conteúdo
  const contentComissoes = document.getElementById('tab-content-comissoes');
  const contentPremiacoes = document.getElementById('tab-content-premiacoes');
  
  if (contentComissoes) {
    contentComissoes.style.display = aba === 'comissoes' ? 'block' : 'none';
  }
  
  if (contentPremiacoes) {
    contentPremiacoes.style.display = aba === 'premiacoes' ? 'block' : 'none';
  }
};

window.irParaReservaComissao = async function(vendaId) {
  fecharModal('modal-comissoes-pendentes');
  showPage('vendas');
  await carregarVendas();
  setTimeout(() => {
    visualizarVenda(vendaId);
  }, 500);
};

window.irParaContaPagarComissao = async function(contaPagarId) {
  fecharModal('modal-comissoes-pendentes');
  showPage('contas-receber-pagar');
  
  setTimeout(async () => {
    const tabPagar = document.getElementById('tab-contas-pagar');
    if (tabPagar) {
      document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(content => content.style.display = 'none');
      
      const btnPagar = Array.from(document.querySelectorAll('.tab-button')).find(btn => btn.textContent.includes('Contas a Pagar'));
      if (btnPagar) btnPagar.classList.add('active');
      
      tabPagar.style.display = 'block';
      await carregarContasPagar();
      
      setTimeout(() => {
        const contaPagarRow = document.querySelector(`[data-conta-pagar-id="${contaPagarId}"]`);
        if (contaPagarRow) {
          contaPagarRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
          contaPagarRow.style.background = '#fef3c7';
          setTimeout(() => {
            contaPagarRow.style.background = '';
          }, 2000);
        }
      }, 500);
    }
  }, 300);
};

window.mostrarProximosRetornos = async function() {
  try {
    const response = await fetch(`${API_URL}/widgets/proximos-retornos`, {
      credentials: 'include'
    });
    if (!response.ok) return;
    const data = await response.json();
    
    const modalHtml = `
      <div id="modal-proximos-retornos" class="modal" style="display: flex;">
        <div class="modal-content" style="max-width: 700px;">
          <div class="modal-header">
            <h2 class="modal-title">🏠 Próximos Retornos (2 dias)</h2>
            <span class="close" onclick="fecharModal('modal-proximos-retornos')">&times;</span>
          </div>
          <div class="modal-body">
            ${data.length === 0 ? 
              '<p style="text-align: center; padding: 40px; color: #a0aec0;">Nenhum retorno programado para os próximos 2 dias</p>' :
              data.map(venda => `
                <div style="background: #f7fafc; padding: 16px; margin-bottom: 12px; border-radius: 8px; border: 1px solid #e2e8f0; cursor: pointer;" onclick="verDetalhesVenda(${venda.id})">
                  <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
                    <div>
                      <span style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 4px 8px; border-radius: 6px; font-size: 12px; font-weight: 600;">${venda.numero_venda}</span>
                      <span style="font-weight: 600; color: #2d3748; margin-left: 8px;">${venda.pagante_nome}</span>
                    </div>
                    <span style="color: #38a169; font-weight: 600;">R$ ${parseFloat(venda.valor_total).toFixed(2).replace('.', ',')}</span>
                  </div>
                  <div style="font-size: 13px; color: #718096;">
                    📅 Retorno: ${new Date(venda.data_fim_viagem).toLocaleDateString('pt-BR')}
                  </div>
                </div>
              `).join('')
            }
          </div>
          <div class="modal-footer">
            <button class="btn btn-secondary" onclick="fecharModal('modal-proximos-retornos')">Fechar</button>
          </div>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHtml);
  } catch (error) {
    alert('Erro ao carregar próximos retornos: ' + error.message);
  }
};

// ========== TAREFAS URGENTES ==========
window.carregarContagemTarefasUrgentes = async function() {
  try {
    const response = await fetch(`${API_URL}/reservas/tarefas/urgentes`, {
      credentials: 'include'
    });
    
    if (!response.ok) return;
    
    const data = await response.json();
    const count = data.count || 0;
    
    document.getElementById('tarefas-urgentes-count').textContent = count;
    
    if (count > 0) {
      document.getElementById('tarefas-urgentes-count').style.background = '#f56565';
      document.getElementById('tarefas-urgentes-count').style.color = 'white';
      document.getElementById('tarefas-urgentes-count').style.animation = 'pulse 2s infinite';
    } else {
      document.getElementById('tarefas-urgentes-count').style.background = '';
      document.getElementById('tarefas-urgentes-count').style.color = '';
      document.getElementById('tarefas-urgentes-count').style.animation = '';
    }
  } catch (error) {
    console.error('Erro ao carregar contagem de tarefas urgentes:', error);
  }
};

window.mostrarTarefasUrgentes = async function() {
  showPage('calendario-reservas');
  
  setTimeout(() => {
    alert('📋 Tarefas Urgentes\n\nAcesse o Calendário de Reservas para visualizar e gerenciar suas tarefas urgentes.\n\nAs tarefas aparecem com indicador vermelho quando estão vencidas ou próximas do vencimento.');
  }, 300);
};

window.mostrarNotificacoes = async function() {
  try {
    const response = await fetch(`${API_URL}/widgets/notificacoes`, {
      credentials: 'include'
    });
    if (!response.ok) return;
    const data = await response.json();
    
    const modalHtml = `
      <div id="modal-notificacoes" class="modal" style="display: flex;">
        <div class="modal-content" style="max-width: 700px;">
          <div class="modal-header">
            <h2 class="modal-title">🔔 Notificações</h2>
            <span class="close" onclick="fecharModal('modal-notificacoes')">&times;</span>
          </div>
          <div class="modal-body">
            ${data.length === 0 ? 
              '<p style="text-align: center; padding: 40px; color: #a0aec0;">Nenhuma notificação</p>' :
              data.map(notif => {
                const icones = {
                  'vencimento': '💸',
                  'viagem': '✈️',
                  'retorno': '🏠',
                  'comissao': '💰'
                };
                return `
                  <div style="background: #f7fafc; padding: 16px; margin-bottom: 12px; border-radius: 8px; border: 1px solid #e2e8f0;">
                    <div style="display: flex; gap: 12px; align-items: start;">
                      <div style="font-size: 24px;">${icones[notif.tipo] || '📌'}</div>
                      <div style="flex: 1;">
                        <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">${notif.titulo}</div>
                        <div style="font-size: 13px; color: #718096;">${notif.mensagem}</div>
                        <div style="font-size: 11px; color: #a0aec0; margin-top: 6px;">${notif.data}</div>
                      </div>
                    </div>
                  </div>
                `;
              }).join('')
            }
          </div>
          <div class="modal-footer">
            <button class="btn btn-secondary" onclick="fecharModal('modal-notificacoes')">Fechar</button>
          </div>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHtml);
  } catch (error) {
    alert('Erro ao carregar notificações: ' + error.message);
  }
};

let tipoClausulaAtual = 'contrato';

window.trocarAbaClausula = function(tipo) {
  tipoClausulaAtual = tipo;
  
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.remove('active');
    btn.style.color = '#718096';
    btn.style.borderBottomColor = 'transparent';
  });
  
  const tabBtn = document.getElementById(`tab-${tipo}`);
  tabBtn.classList.add('active');
  tabBtn.style.color = '#4fd1c5';
  tabBtn.style.borderBottomColor = '#4fd1c5';
  
  document.getElementById('clausulas-titulo').textContent = 
    tipo === 'contrato' ? 'Cláusulas de Contrato' : 'Cláusulas de Voucher';
  
  carregarClausulas();
};

async function carregarClausulas() {
  const container = document.getElementById('clausulas-list');
  container.innerHTML = '<div class="loading">Carregando cláusulas...</div>';
  
  try {
    const response = await fetch(`${API_URL}/clausulas?tipo=${tipoClausulaAtual}`);
    const clausulas = await response.json();
    
    if (clausulas.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 40px; color: #a0aec0;">
          <div style="font-size: 48px; margin-bottom: 16px;">📝</div>
          <p>Nenhuma cláusula cadastrada ainda</p>
          <button class="btn btn-primary" onclick="novaClausula()" style="margin-top: 16px;">+ Criar Primeira Cláusula</button>
        </div>
      `;
      return;
    }
    
    const porTopico = {};
    clausulas.forEach(c => {
      if (!porTopico[c.topico]) porTopico[c.topico] = [];
      porTopico[c.topico].push(c);
    });
    
    let html = '';
    Object.keys(porTopico).sort().forEach(topico => {
      html += `
        <div style="margin-bottom: 24px;">
          <h3 style="font-size: 16px; font-weight: 600; color: #2d3748; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 2px solid #e2e8f0;">
            ${topico}
          </h3>
      `;
      
      porTopico[topico].forEach(clausula => {
        const statusColor = clausula.ativo ? '#48bb78' : '#cbd5e0';
        const statusText = clausula.ativo ? 'Ativa' : 'Inativa';
        
        html += `
          <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 12px;">
            <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px;">
              <div style="flex: 1;">
                <div style="font-size: 14px; color: #4a5568; line-height: 1.6;">${clausula.texto}</div>
              </div>
              <div style="display: flex; gap: 8px; margin-left: 16px;">
                <span style="background: ${statusColor}; color: white; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 600; white-space: nowrap;">
                  ${statusText}
                </span>
              </div>
            </div>
            <div style="display: flex; gap: 8px; justify-content: flex-end;">
              <button onclick="editarClausula(${clausula.id})" class="btn btn-secondary btn-sm">✏️ Editar</button>
              <button onclick="toggleStatusClausula(${clausula.id}, ${!clausula.ativo})" class="btn btn-secondary btn-sm">
                ${clausula.ativo ? '🔒 Desativar' : '✅ Ativar'}
              </button>
              <button onclick="excluirClausula(${clausula.id})" class="btn btn-danger btn-sm">🗑️ Excluir</button>
            </div>
          </div>
        `;
      });
      
      html += '</div>';
    });
    
    container.innerHTML = html;
  } catch (error) {
    container.innerHTML = `<div class="alert alert-error">Erro ao carregar cláusulas: ${error.message}</div>`;
  }
}

window.novaClausula = function() {
  document.getElementById('clausula-id').value = '';
  document.getElementById('clausula-tipo').value = tipoClausulaAtual;
  document.getElementById('clausula-topico').value = '';
  document.getElementById('clausula-texto').value = '';
  document.getElementById('clausula-ativo').checked = true;
  document.getElementById('modal-clausula-title').textContent = 
    `Nova Cláusula de ${tipoClausulaAtual === 'contrato' ? 'Contrato' : 'Voucher'}`;
  
  document.getElementById('modal-clausula').style.display = 'block';
};

window.editarClausula = async function(id) {
  try {
    const response = await fetch(`${API_URL}/clausulas/${id}`);
    const clausula = await response.json();
    
    document.getElementById('clausula-id').value = clausula.id;
    document.getElementById('clausula-tipo').value = clausula.tipo_documento;
    document.getElementById('clausula-topico').value = clausula.topico;
    document.getElementById('clausula-texto').value = clausula.texto;
    document.getElementById('clausula-ativo').checked = clausula.ativo;
    document.getElementById('modal-clausula-title').textContent = 'Editar Cláusula';
    
    document.getElementById('modal-clausula').style.display = 'block';
  } catch (error) {
    alert('Erro ao carregar cláusula: ' + error.message);
  }
};

window.toggleStatusClausula = async function(id, novoStatus) {
  try {
    const response = await fetch(`${API_URL}/clausulas/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ativo: novoStatus })
    });
    
    if (!response.ok) throw new Error('Erro ao atualizar status');
    
    carregarClausulas();
  } catch (error) {
    alert('Erro ao atualizar status: ' + error.message);
  }
};

window.excluirClausula = async function(id) {
  if (!confirm('Tem certeza que deseja excluir esta cláusula?')) return;
  
  try {
    const response = await fetch(`${API_URL}/clausulas/${id}`, {
      method: 'DELETE'
    });
    
    if (!response.ok) throw new Error('Erro ao excluir cláusula');
    
    carregarClausulas();
  } catch (error) {
    alert('Erro ao excluir cláusula: ' + error.message);
  }
};

document.getElementById('clausula-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const id = document.getElementById('clausula-id').value;
  const tipo = document.getElementById('clausula-tipo').value;
  const topico = document.getElementById('clausula-topico').value.trim();
  const texto = document.getElementById('clausula-texto').value.trim();
  const ativo = document.getElementById('clausula-ativo').checked;
  
  const data = {
    tipo_documento: tipo,
    topico,
    texto,
    ativo
  };
  
  try {
    const response = await fetch(
      id ? `${API_URL}/clausulas/${id}` : `${API_URL}/clausulas`,
      {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      }
    );
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao salvar cláusula');
    }
    
    fecharModal('modal-clausula');
    carregarClausulas();
  } catch (error) {
    alert('Erro ao salvar cláusula: ' + error.message);
  }
});

carregarWidgets();
setInterval(carregarWidgets, 60000);

window.abrirModalNovoAnexo = function() {
  const modalHtml = `
    <div id="modal-anexo" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 1000;">
      <div style="background: white; padding: 24px; border-radius: 8px; max-width: 500px; width: 90%;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
          <h3 style="margin: 0; color: #2d3748;">Adicionar Anexo</h3>
          <button onclick="fecharModalAnexo()" style="background: none; border: none; font-size: 24px; cursor: pointer; color: #718096;">&times;</button>
        </div>
        
        <form id="form-anexo" enctype="multipart/form-data">
          <div style="margin-bottom: 16px;">
            <label style="display: block; margin-bottom: 8px; font-weight: 600; color: #4a5568;">Arquivo</label>
            <input type="file" id="arquivo-anexo" required style="width: 100%; padding: 8px; border: 1px solid #e2e8f0; border-radius: 4px;">
            <small style="color: #718096; font-size: 12px;">Máximo: 10MB. Formatos: PDF, DOC, XLS, imagens, ZIP</small>
          </div>
          
          <div style="margin-bottom: 16px;">
            <label style="display: block; margin-bottom: 8px; font-weight: 600; color: #4a5568;">Visibilidade</label>
            <select id="visibilidade-anexo" required style="width: 100%; padding: 8px; border: 1px solid #e2e8f0; border-radius: 4px;">
              <option value="">Selecione...</option>
              <option value="interno">📁 Uso Interno</option>
              <option value="cliente">👤 Disponível para Cliente</option>
            </select>
          </div>
          
          <div style="margin-bottom: 16px;">
            <label style="display: block; margin-bottom: 8px; font-weight: 600; color: #4a5568;">Observações (opcional)</label>
            <textarea id="observacoes-anexo" rows="3" style="width: 100%; padding: 8px; border: 1px solid #e2e8f0; border-radius: 4px;"></textarea>
          </div>
          
          <div style="display: flex; gap: 12px; justify-content: flex-end;">
            <button type="button" onclick="fecharModalAnexo()" style="padding: 8px 16px; background: #e2e8f0; border: none; border-radius: 4px; cursor: pointer;">Cancelar</button>
            <button type="submit" style="padding: 8px 16px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: 600;">📎 Adicionar</button>
          </div>
        </form>
      </div>
    </div>
  `;
  
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  
  document.getElementById('form-anexo').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const formData = new FormData();
    const arquivo = document.getElementById('arquivo-anexo').files[0];
    const visibilidade = document.getElementById('visibilidade-anexo').value;
    const observacoes = document.getElementById('observacoes-anexo').value;
    
    if (!arquivo) {
      alert('Selecione um arquivo');
      return;
    }
    
    if (!visibilidade) {
      alert('Selecione a visibilidade');
      return;
    }
    
    formData.append('arquivo', arquivo);
    formData.append('visibilidade', visibilidade);
    formData.append('observacoes', observacoes);
    
    try {
      const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/anexos`, {
        method: 'POST',
        body: formData
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error);
      }
      
      fecharModalAnexo();
      carregarAnexos();
      alert('Anexo adicionado com sucesso!');
    } catch (error) {
      alert('Erro ao adicionar anexo: ' + error.message);
    }
  });
};

window.fecharModalAnexo = function() {
  const modal = document.getElementById('modal-anexo');
  if (modal) modal.remove();
};

window.carregarAnexos = async function() {
  if (!vendaAtualId) return;
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/anexos`);
    const anexos = await response.json();
    
    const listaAnexos = document.getElementById('lista-anexos');
    
    if (anexos.length === 0) {
      listaAnexos.innerHTML = '<p style="color: #718096; text-align: center; padding: 20px;">Nenhum anexo adicionado</p>';
      return;
    }
    
    const internos = anexos.filter(a => a.visibilidade === 'interno');
    const clientes = anexos.filter(a => a.visibilidade === 'cliente');
    
    let html = '';
    
    if (internos.length > 0) {
      html += '<div style="margin-bottom: 20px;"><h4 style="color: #4a5568; font-size: 14px; margin-bottom: 12px;">📁 Uso Interno</h4>';
      internos.forEach(anexo => {
        html += renderizarAnexo(anexo);
      });
      html += '</div>';
    }
    
    if (clientes.length > 0) {
      html += '<div><h4 style="color: #4a5568; font-size: 14px; margin-bottom: 12px;">👤 Disponível para Cliente</h4>';
      clientes.forEach(anexo => {
        html += renderizarAnexo(anexo);
      });
      html += '</div>';
    }
    
    listaAnexos.innerHTML = html;
  } catch (error) {
    console.error('Erro ao carregar anexos:', error);
  }
};

function renderizarAnexo(anexo) {
  const tamanho = (anexo.tamanho_bytes / 1024).toFixed(2);
  const data = new Date(anexo.created_at).toLocaleDateString('pt-BR');
  
  return `
    <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px; border: 1px solid #e2e8f0; border-radius: 4px; margin-bottom: 8px; background: #f7fafc;">
      <div style="flex: 1;">
        <div style="font-weight: 600; color: #2d3748;">${anexo.nome_original}</div>
        <div style="font-size: 12px; color: #718096; margin-top: 4px;">
          ${tamanho} KB • ${data} ${anexo.uploaded_by_nome ? `• ${anexo.uploaded_by_nome}` : ''}
        </div>
        ${anexo.observacoes ? `<div style="font-size: 12px; color: #4a5568; margin-top: 4px;">${anexo.observacoes}</div>` : ''}
      </div>
      <div style="display: flex; gap: 8px;">
        <button onclick="baixarAnexo(${anexo.id})" style="padding: 6px 12px; background: #4299e1; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">⬇ Baixar</button>
        <button onclick="excluirAnexo(${anexo.id})" style="padding: 6px 12px; background: #e53e3e; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;">🗑 Excluir</button>
      </div>
    </div>
  `;
}

window.baixarAnexo = function(anexoId) {
  window.open(`${API_URL}/vendas/${vendaAtualId}/anexos/${anexoId}/download`, '_blank');
};

window.excluirAnexo = async function(anexoId) {
  if (!confirm('Tem certeza que deseja excluir este anexo?')) return;
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/anexos/${anexoId}`, {
      method: 'DELETE'
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error);
    }
    
    carregarAnexos();
    alert('Anexo excluído com sucesso!');
  } catch (error) {
    alert('Erro ao excluir anexo: ' + error.message);
  }
};

window.carregarConfiguracoes = async function() {
  try {
    const response = await fetch(`${API_URL}/configuracoes`);
    
    if (!response.ok) {
      throw new Error(`Erro HTTP: ${response.status}`);
    }
    
    const config = await response.json();
    
    document.getElementById('config-razao-social').value = config.razao_social || '';
    document.getElementById('config-cnpj').value = config.cnpj || '';
    document.getElementById('config-telefone').value = config.telefone || '';
    document.getElementById('config-telefone-suporte').value = config.telefone_suporte || '';
    document.getElementById('config-email').value = config.email || '';
    document.getElementById('config-website').value = config.website || '';
    document.getElementById('config-endereco').value = config.endereco || '';
    document.getElementById('config-logomarca').value = config.logomarca_url || '';
    document.getElementById('config-politica-privacidade').value = config.politica_privacidade || '';
    document.getElementById('config-nome-dpo').value = config.nome_dpo || '';
    document.getElementById('config-email-dpo').value = config.email_dpo || '';
    
    const urlPolitica = `${window.location.origin}/politica-privacidade.html`;
    document.getElementById('url-politica-privacidade').textContent = urlPolitica;
  } catch (error) {
    console.error('Erro ao carregar configurações:', error);
    mostrarAlerta('Erro ao carregar configurações: ' + error.message, 'error');
  }
};

window.salvarConfiguracoes = async function(event) {
  event.preventDefault();
  
  try {
    const body = {
      razao_social: document.getElementById('config-razao-social').value,
      cnpj: document.getElementById('config-cnpj').value,
      telefone: document.getElementById('config-telefone').value,
      telefone_suporte: document.getElementById('config-telefone-suporte').value || null,
      email: document.getElementById('config-email').value,
      website: document.getElementById('config-website').value || null,
      endereco: document.getElementById('config-endereco').value,
      logomarca_url: document.getElementById('config-logomarca').value || null,
      politica_privacidade: document.getElementById('config-politica-privacidade').value || '',
      nome_dpo: document.getElementById('config-nome-dpo').value || '',
      email_dpo: document.getElementById('config-email-dpo').value || ''
    };
    
    const response = await fetch(`${API_URL}/configuracoes`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao salvar configurações');
    }
    
    mostrarAlerta('Configurações salvas com sucesso! A política de privacidade está disponível publicamente.', 'success');
  } catch (error) {
    mostrarAlerta('Erro ao salvar configurações: ' + error.message, 'error');
  }
};

let draggedElement = null;

function inicializarDragAndDropItens() {
  const itens = document.querySelectorAll('.item-draggable');
  
  itens.forEach(item => {
    item.addEventListener('dragstart', (e) => {
      draggedElement = item;
      item.style.opacity = '0.4';
      e.dataTransfer.effectAllowed = 'move';
    });
    
    item.addEventListener('dragend', (e) => {
      item.style.opacity = '1';
      draggedElement = null;
    });
    
    item.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      
      if (draggedElement && draggedElement !== item) {
        const rect = item.getBoundingClientRect();
        const midpoint = rect.top + rect.height / 2;
        
        if (e.clientY < midpoint) {
          item.parentNode.insertBefore(draggedElement, item);
        } else {
          item.parentNode.insertBefore(draggedElement, item.nextSibling);
        }
      }
    });
    
    item.addEventListener('drop', async (e) => {
      e.preventDefault();
      await salvarOrdemItens();
    });
  });
}

async function salvarOrdemItens() {
  const container = document.getElementById('itens-lista-draggable');
  const itens = container.querySelectorAll('.item-draggable');
  const itensOrdenados = Array.from(itens).map(item => parseInt(item.dataset.itemId));
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/itens/reordenar`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itensOrdenados })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao reordenar itens');
    }
    
    mostrarAlerta('Ordem dos itens atualizada!', 'success');
  } catch (error) {
    mostrarAlerta('Erro ao salvar ordem: ' + error.message, 'error');
    await verDetalhes(vendaAtualId);
  }
}

let chartProjecao = null;

async function carregarContasProjecao() {
  try {
    const response = await fetch(`${API_URL}/contas-bancarias`);
    const contas = await response.json();
    
    const select = document.getElementById('projecao-contas');
    select.innerHTML = '<option value="all" selected>Todas as Contas</option>';
    
    contas.forEach(conta => {
      const option = document.createElement('option');
      option.value = conta.id;
      option.textContent = `${conta.nome} (${conta.banco})`;
      select.appendChild(option);
    });
  } catch (error) {
    console.error('Erro ao carregar contas:', error);
  }
}

function atualizarPeriodoPersonalizado() {
  const periodo = document.getElementById('projecao-periodo').value;
  const divPersonalizado = document.getElementById('periodo-personalizado');
  
  if (periodo === 'custom') {
    divPersonalizado.style.display = 'block';
    const hoje = new Date().toISOString().split('T')[0];
    document.getElementById('projecao-data-inicio').value = hoje;
    const umMesDepois = new Date();
    umMesDepois.setDate(umMesDepois.getDate() + 30);
    document.getElementById('projecao-data-fim').value = umMesDepois.toISOString().split('T')[0];
  } else {
    divPersonalizado.style.display = 'none';
  }
}

async function carregarProjecao() {
  try {
    const periodo = document.getElementById('projecao-periodo').value;
    let dataInicio, dataFim;
    
    if (periodo === 'custom') {
      dataInicio = document.getElementById('projecao-data-inicio').value;
      dataFim = document.getElementById('projecao-data-fim').value;
      
      if (!dataInicio || !dataFim) {
        mostrarAlerta('Selecione as datas de início e fim', 'error');
        return;
      }
    } else if (periodo === 'mes-atual') {
      const hoje = new Date();
      const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
      const ultimoDia = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
      dataInicio = primeiroDia.toISOString().split('T')[0];
      dataFim = ultimoDia.toISOString().split('T')[0];
    } else if (periodo === 'mes-passado') {
      const hoje = new Date();
      const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
      const ultimoDia = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
      dataInicio = primeiroDia.toISOString().split('T')[0];
      dataFim = ultimoDia.toISOString().split('T')[0];
    } else if (periodo === 'trimestre-atual') {
      const hoje = new Date();
      const mesAtual = hoje.getMonth();
      const trimestreInicio = Math.floor(mesAtual / 3) * 3;
      const primeiroDia = new Date(hoje.getFullYear(), trimestreInicio, 1);
      const ultimoDia = new Date(hoje.getFullYear(), trimestreInicio + 3, 0);
      dataInicio = primeiroDia.toISOString().split('T')[0];
      dataFim = ultimoDia.toISOString().split('T')[0];
    } else if (periodo === 'ano-atual') {
      const hoje = new Date();
      const primeiroDia = new Date(hoje.getFullYear(), 0, 1);
      const ultimoDia = new Date(hoje.getFullYear(), 11, 31);
      dataInicio = primeiroDia.toISOString().split('T')[0];
      dataFim = ultimoDia.toISOString().split('T')[0];
    } else {
      const hoje = new Date();
      dataInicio = hoje.toISOString().split('T')[0];
      const futuro = new Date();
      futuro.setDate(futuro.getDate() + parseInt(periodo));
      dataFim = futuro.toISOString().split('T')[0];
    }
    
    const selectContas = document.getElementById('projecao-contas');
    const contasSelecionadas = Array.from(selectContas.selectedOptions).map(opt => opt.value);
    const contasIds = contasSelecionadas.includes('all') ? 'all' : contasSelecionadas.join(',');
    
    const incluirEmAberto = document.getElementById('projecao-em-aberto').checked;
    const incluirLiquidados = document.getElementById('projecao-liquidados').checked;
    
    const params = new URLSearchParams({
      dataInicio,
      dataFim,
      contasIds,
      incluirEmAberto,
      incluirLiquidados
    });
    
    const response = await fetch(`${API_URL}/financeiro/projecao?${params}`);
    const dados = await response.json();
    
    const projecao = calcularProjecaoDiaria(dados, dataInicio, dataFim);
    
    renderizarGraficoProjecao(projecao);
    renderizarTabelaProjecao(projecao, dados);
    
  } catch (error) {
    console.error('Erro ao carregar projeção:', error);
    mostrarAlerta('Erro ao carregar projeção financeira', 'error');
  }
}

function calcularProjecaoDiaria(dados, dataInicio, dataFim) {
  const projecao = [];
  const inicio = new Date(dataInicio + 'T00:00:00');
  const fim = new Date(dataFim + 'T00:00:00');
  
  let saldoAtual = dados.saldoInicial;
  const lancamentosPorData = {};
  
  dados.lancamentosReceber.forEach(lanc => {
    const data = lanc.data.split('T')[0];
    if (!lancamentosPorData[data]) {
      lancamentosPorData[data] = { entradas: [], saidas: [] };
    }
    lancamentosPorData[data].entradas.push(lanc);
  });
  
  dados.lancamentosPagar.forEach(lanc => {
    const data = lanc.data.split('T')[0];
    if (!lancamentosPorData[data]) {
      lancamentosPorData[data] = { entradas: [], saidas: [] };
    }
    lancamentosPorData[data].saidas.push(lanc);
  });
  
  for (let d = new Date(inicio); d <= fim; d.setDate(d.getDate() + 1)) {
    const dataStr = d.toISOString().split('T')[0];
    const lancamentos = lancamentosPorData[dataStr] || { entradas: [], saidas: [] };
    
    const totalEntradas = lancamentos.entradas.reduce((sum, l) => sum + parseFloat(l.valor), 0);
    const totalSaidas = lancamentos.saidas.reduce((sum, l) => sum + parseFloat(l.valor), 0);
    
    const saldoAnterior = saldoAtual;
    saldoAtual = saldoAtual + totalEntradas - totalSaidas;
    
    projecao.push({
      data: new Date(d),
      dataStr,
      saldoInicial: saldoAnterior,
      entradas: lancamentos.entradas,
      saidas: lancamentos.saidas,
      totalEntradas,
      totalSaidas,
      saldoFinal: saldoAtual
    });
  }
  
  return projecao;
}

function renderizarGraficoProjecao(projecao) {
  const ctx = document.getElementById('grafico-projecao').getContext('2d');
  
  if (chartProjecao) {
    chartProjecao.destroy();
  }
  
  const labels = projecao.map(p => p.data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }));
  const valores = projecao.map(p => p.saldoFinal);
  const cores = projecao.map(p => p.saldoFinal < 0 ? 'rgba(239, 68, 68, 0.6)' : 'rgba(72, 187, 120, 0.6)');
  
  chartProjecao = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Saldo Projetado',
        data: valores,
        borderColor: '#4fd1c5',
        backgroundColor: 'rgba(79, 209, 197, 0.1)',
        tension: 0.3,
        fill: true,
        pointBackgroundColor: cores,
        pointBorderColor: cores,
        pointRadius: 4,
        pointHoverRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          position: 'top'
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              return 'Saldo: R$ ' + context.parsed.y.toFixed(2).replace('.', ',');
            }
          }
        }
      },
      scales: {
        y: {
          beginAtZero: false,
          ticks: {
            callback: function(value) {
              return 'R$ ' + value.toFixed(2);
            }
          },
          grid: {
            color: function(context) {
              if (context.tick.value === 0) {
                return 'rgba(0, 0, 0, 0.3)';
              }
              return 'rgba(0, 0, 0, 0.05)';
            }
          }
        }
      }
    }
  });
}

function renderizarTabelaProjecao(projecao, dados) {
  const container = document.getElementById('projecao-detalhes');
  
  if (projecao.length === 0) {
    container.innerHTML = '<div style="padding: 24px; text-align: center; color: #718096;">Nenhum dado disponível para o período selecionado.</div>';
    return;
  }
  
  let html = `
    <div style="overflow-x: auto;">
      <table style="width: 100%; border-collapse: collapse; table-layout: fixed;">
        <thead>
          <tr style="background: #f7fafc; border-bottom: 2px solid #e2e8f0;">
            <th style="padding: 8px 6px; text-align: left; font-weight: 600; color: #2d3748; width: 90px;">Data</th>
            <th style="padding: 8px 6px; text-align: left; font-weight: 600; color: #2d3748;">Lançamentos</th>
            <th style="padding: 8px 6px; text-align: right; font-weight: 600; color: #48bb78; width: 100px;">Entradas</th>
            <th style="padding: 8px 6px; text-align: right; font-weight: 600; color: #f56565; width: 100px;">Saídas</th>
            <th style="padding: 8px 6px; text-align: right; font-weight: 600; color: #2d3748; width: 110px;">Saldo</th>
          </tr>
        </thead>
        <tbody>
  `;
  
  projecao.forEach(dia => {
    const temLancamentos = dia.entradas.length > 0 || dia.saidas.length > 0;
    const corSaldo = dia.saldoFinal < 0 ? '#f56565' : '#48bb78';
    const bgSaldo = dia.saldoFinal < 0 ? '#fee2e2' : '#f0fff4';
    
    if (!temLancamentos) {
      html += `
        <tr style="border-bottom: 1px solid #f0f0f0;">
          <td style="padding: 8px 6px; font-size: 13px;">${dia.data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</td>
          <td style="padding: 8px 6px; color: #a0aec0; font-style: italic; font-size: 12px;">Sem lançamentos</td>
          <td style="padding: 8px 6px; text-align: right; font-size: 13px;">-</td>
          <td style="padding: 8px 6px; text-align: right; font-size: 13px;">-</td>
          <td style="padding: 8px 6px; text-align: right; font-weight: 600; color: ${corSaldo}; background: ${bgSaldo}; font-size: 13px;">
            R$ ${dia.saldoFinal.toFixed(2)}
          </td>
        </tr>
      `;
    } else {
      html += `
        <tr style="border-bottom: 1px solid #e2e8f0; background: #fafafa;">
          <td style="padding: 8px 6px; font-weight: 600; vertical-align: top; font-size: 13px;">${dia.data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</td>
          <td style="padding: 6px 4px;">
            ${dia.entradas.map(e => `
              <div style="padding: 4px 6px; margin-bottom: 3px; background: #ecfdf5; border-left: 3px solid #48bb78; border-radius: 3px; display: flex; justify-content: space-between; align-items: center; gap: 6px;">
                <div style="flex: 1; min-width: 0; overflow: hidden;">
                  <div style="font-size: 12px; font-weight: 500; color: #065f46; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${e.descricao || 'Recebimento'}">
                    ↓ ${e.descricao || 'Recebimento'}
                  </div>
                  <div style="font-size: 11px; color: #059669; margin-top: 1px;">
                    R$ ${parseFloat(e.valor).toFixed(2)}
                  </div>
                </div>
                <div style="display: flex; gap: 3px; flex-shrink: 0;">
                  <button onclick="liquidarContaDireta('receber', ${e.id})" title="Liquidar" style="background: #2563eb; color: white; border: none; padding: 4px 8px; border-radius: 3px; cursor: pointer; font-size: 10px; font-weight: 600;">💰</button>
                  <button onclick="abrirDetalhesLancamento('receber', ${e.id})" title="Ver" style="background: #10b981; color: white; border: none; padding: 4px 8px; border-radius: 3px; cursor: pointer; font-size: 12px;">👁️</button>
                </div>
              </div>
            `).join('')}
            ${dia.saidas.map(s => `
              <div style="padding: 4px 6px; margin-bottom: 3px; background: #fef2f2; border-left: 3px solid #f56565; border-radius: 3px; display: flex; justify-content: space-between; align-items: center; gap: 6px;">
                <div style="flex: 1; min-width: 0; overflow: hidden;">
                  <div style="font-size: 12px; font-weight: 500; color: #991b1b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${s.descricao || 'Pagamento'}">
                    ↑ ${s.descricao || 'Pagamento'}
                  </div>
                  <div style="font-size: 11px; color: #dc2626; margin-top: 1px;">
                    R$ ${parseFloat(s.valor).toFixed(2)}
                  </div>
                </div>
                <div style="display: flex; gap: 3px; flex-shrink: 0;">
                  <button onclick="liquidarContaDireta('pagar', ${s.id})" title="Liquidar" style="background: #2563eb; color: white; border: none; padding: 4px 8px; border-radius: 3px; cursor: pointer; font-size: 10px; font-weight: 600;">💰</button>
                  <button onclick="abrirDetalhesLancamento('pagar', ${s.id})" title="Ver" style="background: #ef4444; color: white; border: none; padding: 4px 8px; border-radius: 3px; cursor: pointer; font-size: 12px;">👁️</button>
                </div>
              </div>
            `).join('')}
          </td>
          <td style="padding: 8px 6px; text-align: right; font-weight: 600; color: #48bb78; vertical-align: top; font-size: 13px;">
            ${dia.totalEntradas > 0 ? 'R$ ' + dia.totalEntradas.toFixed(2) : '-'}
          </td>
          <td style="padding: 8px 6px; text-align: right; font-weight: 600; color: #f56565; vertical-align: top; font-size: 13px;">
            ${dia.totalSaidas > 0 ? 'R$ ' + dia.totalSaidas.toFixed(2) : '-'}
          </td>
          <td style="padding: 8px 6px; text-align: right; font-weight: 600; color: ${corSaldo}; background: ${bgSaldo}; vertical-align: top; font-size: 13px;">
            R$ ${dia.saldoFinal.toFixed(2)}
          </td>
        </tr>
      `;
    }
  });
  
  const totalEntradas = projecao.reduce((sum, p) => sum + p.totalEntradas, 0);
  const totalSaidas = projecao.reduce((sum, p) => sum + p.totalSaidas, 0);
  const saldoFinal = projecao[projecao.length - 1].saldoFinal;
  
  const saldoDisponivel = dados.saldoInicial + totalEntradas;
  const diferenca = saldoDisponivel - totalSaidas;
  
  const lucroNecessario = diferenca < 0 ? Math.abs(diferenca) : 0;
  const lucroIdeal = diferenca > 0 ? diferenca : 0;
  
  html += `
        </tbody>
      </table>
    </div>
    
    <div style="margin-top: 20px; padding: 16px; background: #f7fafc; border-radius: 8px; display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px;">
      <div>
        <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Saldo Inicial</div>
        <div style="font-size: 20px; font-weight: 600; color: #2d3748;">R$ ${dados.saldoInicial.toFixed(2)}</div>
      </div>
      <div>
        <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Total de Entradas</div>
        <div style="font-size: 20px; font-weight: 600; color: #48bb78;">
          R$ ${totalEntradas.toFixed(2)}
        </div>
      </div>
      <div>
        <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Total de Saídas</div>
        <div style="font-size: 20px; font-weight: 600; color: #f56565;">
          R$ ${totalSaidas.toFixed(2)}
        </div>
      </div>
      <div>
        <div style="font-size: 12px; color: #718096; margin-bottom: 4px;">Saldo Final Projetado</div>
        <div style="font-size: 20px; font-weight: 600; color: ${saldoFinal < 0 ? '#f56565' : '#48bb78'};">
          R$ ${saldoFinal.toFixed(2)}
        </div>
      </div>
    </div>
    
    ${lucroNecessario > 0 ? `
      <div style="margin-top: 20px; padding: 16px; background: #fef3c7; border-left: 4px solid #f59e0b; border-radius: 6px;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">💰</span>
          <div style="flex: 1;">
            <div style="font-weight: 600; color: #92400e; margin-bottom: 4px;">Lucro Necessário no Período</div>
            <div style="color: #78350f; font-size: 14px; margin-bottom: 8px;">
              Para cobrir todas as despesas e manter o caixa positivo, você precisa gerar:
            </div>
            <div style="font-size: 24px; font-weight: 700; color: #f59e0b;">
              R$ ${lucroNecessario.toFixed(2)}
            </div>
            <div style="color: #78350f; font-size: 12px; margin-top: 4px;">
              em vendas, comissões ou receitas extras
            </div>
          </div>
        </div>
      </div>
    ` : ''}
    
    ${lucroIdeal > 0 ? `
      <div style="margin-top: 20px; padding: 16px; background: #d1fae5; border-left: 4px solid #10b981; border-radius: 6px;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">✨</span>
          <div style="flex: 1;">
            <div style="font-weight: 600; color: #065f46; margin-bottom: 4px;">Lucro Ideal Projetado</div>
            <div style="color: #047857; font-size: 14px; margin-bottom: 8px;">
              Se todas as receitas previstas se confirmarem, você terá um excedente de:
            </div>
            <div style="font-size: 24px; font-weight: 700; color: #10b981;">
              R$ ${lucroIdeal.toFixed(2)}
            </div>
            <div style="color: #047857; font-size: 12px; margin-top: 4px;">
              lucro potencial estimado no período
            </div>
          </div>
        </div>
      </div>
    ` : ''}
    </div>
    
    ${projecao.some(p => p.saldoFinal < 0) ? `
      <div style="margin-top: 20px; padding: 16px; background: #fee2e2; border-left: 4px solid #f56565; border-radius: 6px;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">⚠️</span>
          <div>
            <div style="font-weight: 600; color: #991b1b; margin-bottom: 4px;">Alerta: Saldo Negativo Detectado</div>
            <div style="color: #7f1d1d; font-size: 14px;">
              Há dias com saldo negativo no período. Considere reagendar pagamentos ou antecipar recebimentos para evitar problemas de liquidez.
            </div>
          </div>
        </div>
      </div>
    ` : ''}
  `;
  
  container.innerHTML = html;
}

function formatarDataSemTimezone(dataString) {
  if (!dataString) return '-';
  const [ano, mes, dia] = dataString.split('T')[0].split('-');
  return `${dia}/${mes}/${ano}`;
}

let lancamentoAtual = null;
let tipoLancamentoAtual = null;
let modoLancamento = 'editar';

window.abrirDetalhesLancamento = async function(tipo, id = null) {
  try {
    console.log('[VERSÃO 1760318929] abrirDetalhesLancamento chamado:', { tipo, id, modo: id ? 'editar' : 'novo' });
    tipoLancamentoAtual = tipo;
    modoLancamento = id ? 'editar' : 'novo';
    
    let lancamento = {};
    
    if (id) {
      const endpoint = tipo === 'receber' ? `/financeiro/contas-receber/${id}` : `/financeiro/contas-pagar/${id}`;
      const response = await fetch(`${API_URL}${endpoint}`);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        const text = await response.text();
        console.error('Resposta não-JSON recebida:', text.substring(0, 200));
        throw new Error('Servidor retornou HTML ao invés de JSON. Verifique se o endpoint existe.');
      }
      
      lancamento = await response.json();
    }
    
    lancamentoAtual = lancamento;
    
    const tituloTipo = tipo === 'receber' ? 'Conta a Receber' : 'Conta a Pagar';
    document.getElementById('detalhes-lancamento-titulo').textContent = modoLancamento === 'novo' 
      ? `📄 Nova ${tituloTipo}` 
      : `📄 ${tituloTipo} #${id}`;
    document.getElementById('detalhes-lancamento-subtitulo').textContent = modoLancamento === 'novo'
      ? 'Preencha os dados abaixo'
      : (lancamento.descricao || 'Sem descrição');
    
    const statusConfig = {
      'pendente': { label: 'Pendente', color: '#f59e0b', bg: '#fef3c7' },
      'parcial': { label: 'Parcial', color: '#3b82f6', bg: '#dbeafe' },
      'recebido': { label: 'Recebido', color: '#10b981', bg: '#d1fae5' },
      'pago': { label: 'Pago', color: '#10b981', bg: '#d1fae5' },
      'liquidado': { label: 'Liquidado', color: '#10b981', bg: '#d1fae5' },
      'cancelado': { label: 'Cancelado', color: '#ef4444', bg: '#fee2e2' }
    };
    
    const statusInfo = modoLancamento === 'novo' 
      ? { label: 'Novo', color: '#3b82f6', bg: '#dbeafe' }
      : (statusConfig[lancamento.status] || { label: lancamento.status, color: '#6b7280', bg: '#f3f4f6' });
    const statusBadge = document.getElementById('detalhes-status-badge');
    statusBadge.textContent = statusInfo.label;
    statusBadge.style.backgroundColor = statusInfo.bg;
    statusBadge.style.color = statusInfo.color;
    
    document.getElementById('detalhes-tipo').textContent = tipo === 'receber' ? 'Conta a Receber' : 'Conta a Pagar';
    
    document.getElementById('detalhes-descricao').value = lancamento.descricao || '';
    document.getElementById('detalhes-valor').value = parseFloat(lancamento.valor || 0).toFixed(2);
    document.getElementById('detalhes-multa').value = parseFloat(lancamento.multa_juros || 0).toFixed(2);
    calcularValorTotal();
    
    document.getElementById('detalhes-data-vencimento').value = lancamento.data_vencimento ? lancamento.data_vencimento.split('T')[0] : '';
    document.getElementById('detalhes-data-competencia').value = lancamento.data_competencia ? lancamento.data_competencia.split('T')[0] : '';
    document.getElementById('detalhes-data-liquidacao').value = lancamento.data_recebimento || lancamento.data_pagamento ? (lancamento.data_recebimento || lancamento.data_pagamento).split('T')[0] : '';
    
    document.getElementById('detalhes-observacoes').value = lancamento.observacao || '';
    
    await carregarOpcoesDetalhes(tipo, lancamento);
    
    document.getElementById('detalhes-metodo-pagamento').value = lancamento.metodo_pagamento || '';
    
    const historicoSection = document.getElementById('detalhes-historico-section');
    if (historicoSection) {
      if (modoLancamento === 'editar' && id) {
        carregarHistoricoLancamento(tipo, id);
        historicoSection.style.display = 'block';
      } else {
        historicoSection.style.display = 'none';
      }
    }
    
    const btnMarcarLiquidado = document.querySelector('[onclick="marcarComoLiquidado()"]');
    const btnExcluir = document.querySelector('[onclick="excluirLancamentoDetalhes()"]');
    const btnClonar = document.querySelector('[onclick="clonarLancamento()"]');
    const btnImprimir = document.querySelector('[onclick="imprimirRecibo()"]');
    
    if (modoLancamento === 'novo') {
      if (btnMarcarLiquidado) btnMarcarLiquidado.style.display = 'none';
      if (btnExcluir) btnExcluir.style.display = 'none';
      if (btnClonar) btnClonar.style.display = 'none';
      if (btnImprimir) btnImprimir.style.display = 'none';
    } else {
      if (btnMarcarLiquidado) btnMarcarLiquidado.style.display = 'inline-block';
      if (btnExcluir) btnExcluir.style.display = 'inline-block';
      if (btnClonar) btnClonar.style.display = 'inline-block';
      if (btnImprimir) btnImprimir.style.display = 'inline-block';
    }
    
    showPage('detalhes-lancamento');
  } catch (error) {
    console.error('Erro ao carregar detalhes:', error);
    mostrarAlerta('Erro ao carregar detalhes do lançamento', 'error');
  }
}

async function carregarOpcoesDetalhes(tipo, lancamento) {
  const selectEntidade = document.getElementById('detalhes-entidade');
  const labelEntidade = document.getElementById('detalhes-entidade-label');
  
  // Carregar vendas para vinculação obrigatória
  const selectVenda = document.getElementById('detalhes-venda-id');
  try {
    const resVendas = await fetch(`${API_URL}/vendas`);
    if (!resVendas.ok) {
      console.warn('Erro ao carregar vendas:', resVendas.status);
      selectVenda.innerHTML = '<option value="">⚠️ Erro ao carregar vendas - Tente novamente</option>';
    } else {
      const vendas = await resVendas.json();
      if (!Array.isArray(vendas) || vendas.length === 0) {
        selectVenda.innerHTML = '<option value="">⚠️ Nenhuma venda cadastrada - Crie uma venda primeiro</option>';
      } else {
        selectVenda.innerHTML = '<option value="">Selecione a reserva...</option>' +
          vendas.map(v => `<option value="${v.id}" ${lancamento.venda_id == v.id ? 'selected' : ''}>Reserva #${v.numero_venda} - ${v.cliente_nome || 'Sem nome'}</option>`).join('');
      }
    }
  } catch (error) {
    console.error('Erro ao carregar vendas:', error);
    selectVenda.innerHTML = '<option value="">⚠️ Erro ao carregar vendas - Tente novamente</option>';
  }
  
  if (tipo === 'receber') {
    labelEntidade.textContent = 'Cliente';
    const res = await fetch(`${API_URL}/pessoas`);
    if (!res.ok) throw new Error(`Erro ao carregar clientes: ${res.status}`);
    const contentType = res.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
      const text = await res.text();
      console.error('GET /pessoas retornou não-JSON:', text.substring(0, 200));
      throw new Error('Endpoint /pessoas retornou HTML. Verifique autenticação ou rota.');
    }
    const pessoas = await res.json();
    selectEntidade.innerHTML = '<option value="">Selecione um cliente...</option>' +
      pessoas.map(p => `<option value="${p.id}" data-nome="${p.nome}" data-cpf="${p.cpf_cnpj || ''}" ${lancamento.pessoa_id == p.id ? 'selected' : ''}>${p.nome}${p.cpf_cnpj ? ' - ' + p.cpf_cnpj : ''}</option>`).join('');
  } else {
    labelEntidade.textContent = 'Fornecedor/Cliente/Funcionário';
    
    // Buscar todas as entidades em paralelo
    const [resFornecedores, resClientes, resUsuarios] = await Promise.all([
      fetch(`${API_URL}/fornecedores`),
      fetch(`${API_URL}/pessoas`),
      fetch(`${API_URL}/usuarios`)
    ]);
    
    if (!resFornecedores.ok) throw new Error(`Erro ao carregar fornecedores: ${resFornecedores.status}`);
    if (!resClientes.ok) throw new Error(`Erro ao carregar clientes: ${resClientes.status}`);
    if (!resUsuarios.ok) throw new Error(`Erro ao carregar usuários: ${resUsuarios.status}`);
    
    const fornecedores = await resFornecedores.json();
    const clientes = await resClientes.json();
    const usuarios = await resUsuarios.json();
    
    // Criar lista combinada com prefixos
    const opcoes = [];
    
    fornecedores.forEach(f => {
      opcoes.push({
        value: `F-${f.id}`,
        nome: f.nome,
        cpf: f.cpf_cnpj || '',
        label: `🏢 ${f.nome}${f.cpf_cnpj ? ' - ' + f.cpf_cnpj : ''} (Fornecedor)`,
        selected: lancamento.fornecedor_id == f.id
      });
    });
    
    clientes.forEach(c => {
      opcoes.push({
        value: `C-${c.id}`,
        nome: c.nome,
        cpf: c.cpf_cnpj || '',
        label: `👤 ${c.nome}${c.cpf_cnpj ? ' - ' + c.cpf_cnpj : ''} (Cliente)`,
        selected: lancamento.pessoa_id == c.id
      });
    });
    
    // Incluir TODOS os usuários do sistema (independente do cargo)
    usuarios.forEach(u => {
      let emoji = '👤';
      let cargoLabel = u.cargo || 'Usuário';
      
      // Escolher emoji baseado no cargo
      if (u.cargo === 'Vendedor') emoji = '💼';
      else if (u.cargo === 'Supervisor') emoji = '👔';
      else if (u.cargo === 'Diretor') emoji = '🎯';
      
      // Determinar prefixo e verificar seleção
      // Vendedores usam prefixo V- e campo vendedor_id
      // Todos os outros usam prefixo S- e campo supervisor_id
      let prefixo, selected;
      if (u.cargo === 'Vendedor') {
        prefixo = 'V';
        selected = lancamento.vendedor_id == u.id;
      } else {
        prefixo = 'S';
        selected = lancamento.supervisor_id == u.id;
      }
      
      opcoes.push({
        value: `${prefixo}-${u.id}`,
        nome: u.nome,
        cpf: u.cpf || '',
        label: `${emoji} ${u.nome}${u.cpf ? ' - ' + u.cpf : ''} (${cargoLabel})`,
        selected: selected
      });
    });
    
    // Ordenar por nome
    opcoes.sort((a, b) => a.nome.localeCompare(b.nome));
    
    selectEntidade.innerHTML = '<option value="">Selecione...</option>' +
      opcoes.map(o => `<option value="${o.value}" data-nome="${o.nome}" data-cpf="${o.cpf}" ${o.selected ? 'selected' : ''}>${o.label}</option>`).join('');
  }
  
  configurarBuscaEntidade();
  
  const resCat = await fetch(`${API_URL}/categorias-plano-contas`);
  if (!resCat.ok) throw new Error(`Erro ao carregar categorias: ${resCat.status}`);
  const contentTypeCat = resCat.headers.get('content-type');
  if (!contentTypeCat || !contentTypeCat.includes('application/json')) {
    const text = await resCat.text();
    console.error('GET /categorias-plano-contas retornou não-JSON:', text.substring(0, 200));
    throw new Error('Endpoint /categorias-plano-contas retornou HTML. Verifique autenticação ou rota.');
  }
  const categorias = await resCat.json();
  
  // Configurar autocomplete de categorias
  const categoriaBusca = document.getElementById('detalhes-categoria-busca');
  const categoriaResultados = document.getElementById('detalhes-categoria-resultados');
  const categoriaIdHidden = document.getElementById('detalhes-categoria');
  
  // Armazenar valor inicial se houver
  let valorInicial = '';
  if (lancamento.categoria_id && categorias.length > 0) {
    const catSelecionada = categorias.find(c => c.id == lancamento.categoria_id);
    if (catSelecionada) {
      valorInicial = `${catSelecionada.codigo} - ${catSelecionada.descricao}`;
      categoriaIdHidden.value = catSelecionada.id;
    }
  }
  
  // Remover listeners antigos antes de adicionar novos (evitar duplicação)
  const novoCategoriaBusca = categoriaBusca.cloneNode(true);
  categoriaBusca.parentNode.replaceChild(novoCategoriaBusca, categoriaBusca);
  const categoriaBuscaAtual = document.getElementById('detalhes-categoria-busca');
  
  // Repreencher valor inicial após clonagem
  if (valorInicial) {
    categoriaBuscaAtual.value = valorInicial;
  }
  
  categoriaBuscaAtual.addEventListener('input', function() {
    const termo = this.value.toLowerCase();
    
    // Limpar ID hidden quando o usuário digita (evitar envio de ID obsoleto)
    categoriaIdHidden.value = '';
    
    if (termo.length < 2) {
      categoriaResultados.style.display = 'none';
      return;
    }
    
    const filtradas = categorias.filter(c => 
      c.codigo.toLowerCase().includes(termo) || 
      c.descricao.toLowerCase().includes(termo)
    );
    
    if (filtradas.length === 0) {
      categoriaResultados.innerHTML = '<div style="padding: 8px; color: #999;">Nenhuma categoria encontrada</div>';
      categoriaResultados.style.display = 'block';
    } else {
      categoriaResultados.innerHTML = filtradas.map(c => `
        <div style="padding: 8px; cursor: pointer; border-bottom: 1px solid #eee;" 
             onmouseover="this.style.background='#f5f5f5'" 
             onmouseout="this.style.background='white'"
             onclick="document.getElementById('detalhes-categoria-busca').value='${c.codigo} - ${c.descricao.replace(/'/g, "\\'")}'; 
                      document.getElementById('detalhes-categoria').value='${c.id}'; 
                      document.getElementById('detalhes-categoria-resultados').style.display='none';">
          <strong>${c.codigo}</strong> - ${c.descricao}
        </div>
      `).join('');
      categoriaResultados.style.display = 'block';
    }
  });
  
  categoriaBuscaAtual.addEventListener('blur', function() {
    setTimeout(() => {
      categoriaResultados.style.display = 'none';
    }, 200);
  });
  
  const resConta = await fetch(`${API_URL}/contas-bancarias`);
  if (!resConta.ok) throw new Error(`Erro ao carregar contas: ${resConta.status}`);
  const contentTypeConta = resConta.headers.get('content-type');
  if (!contentTypeConta || !contentTypeConta.includes('application/json')) {
    const text = await resConta.text();
    console.error('GET /contas-bancarias retornou não-JSON:', text.substring(0, 200));
    throw new Error('Endpoint /contas-bancarias retornou HTML. Verifique autenticação ou rota.');
  }
  const contas = await resConta.json();
  const selectConta = document.getElementById('detalhes-conta-bancaria');
  selectConta.innerHTML = '<option value="">Selecione uma conta...</option>' +
    contas.map(c => `<option value="${c.id}" ${lancamento.conta_bancaria_id == c.id ? 'selected' : ''}>${c.nome} - ${c.banco}</option>`).join('');
  
  // Atualizar o campo visual de busca com a entidade selecionada
  const inputBusca = document.getElementById('detalhes-entidade-busca');
  if (inputBusca && selectEntidade && selectEntidade.value) {
    const optionSelecionada = selectEntidade.options[selectEntidade.selectedIndex];
    if (optionSelecionada && optionSelecionada.value) {
      inputBusca.value = optionSelecionada.textContent;
    }
  }
}

window.abrirModalNovaEntidade = function() {
  if (tipoLancamentoAtual === 'receber') {
    abrirCadastroCliente();
  } else {
    mostrarMenuTipoEntidade();
  }
};

function mostrarMenuTipoEntidade() {
  const menu = document.createElement('div');
  menu.style.cssText = `
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    background: white;
    padding: 24px;
    border-radius: 12px;
    box-shadow: 0 10px 40px rgba(0,0,0,0.2);
    z-index: 10001;
    min-width: 300px;
  `;
  
  menu.innerHTML = `
    <h3 style="margin: 0 0 20px 0; color: #2d3748; font-size: 18px;">Cadastrar novo:</h3>
    <button 
      onclick="fecharMenuTipoEntidade(); abrirCadastroCliente();"
      style="width: 100%; padding: 16px; margin-bottom: 12px; background: #4299e1; color: white; border: none; border-radius: 8px; cursor: pointer; font-size: 16px; display: flex; align-items: center; gap: 12px; transition: background 0.2s;"
      onmouseover="this.style.background='#3182ce'"
      onmouseout="this.style.background='#4299e1'"
    >
      <span style="font-size: 24px;">👤</span>
      <span style="flex: 1; text-align: left;">Cliente</span>
    </button>
    <button 
      onclick="fecharMenuTipoEntidade(); abrirCadastroFornecedor();"
      style="width: 100%; padding: 16px; background: #805ad5; color: white; border: none; border-radius: 8px; cursor: pointer; font-size: 16px; display: flex; align-items: center; gap: 12px; transition: background 0.2s;"
      onmouseover="this.style.background='#6b46c1'"
      onmouseout="this.style.background='#805ad5'"
    >
      <span style="font-size: 24px;">🏢</span>
      <span style="flex: 1; text-align: left;">Fornecedor</span>
    </button>
    <button 
      onclick="fecharMenuTipoEntidade();"
      style="width: 100%; padding: 12px; margin-top: 16px; background: #e2e8f0; color: #4a5568; border: none; border-radius: 8px; cursor: pointer; font-size: 14px;"
      onmouseover="this.style.background='#cbd5e0'"
      onmouseout="this.style.background='#e2e8f0'"
    >
      Cancelar
    </button>
  `;
  
  const overlay = document.createElement('div');
  overlay.id = 'menu-tipo-entidade-overlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0,0,0,0.5);
    z-index: 10000;
  `;
  overlay.onclick = fecharMenuTipoEntidade;
  
  menu.id = 'menu-tipo-entidade';
  document.body.appendChild(overlay);
  document.body.appendChild(menu);
}

window.fecharMenuTipoEntidade = function() {
  const menu = document.getElementById('menu-tipo-entidade');
  const overlay = document.getElementById('menu-tipo-entidade-overlay');
  if (menu) menu.remove();
  if (overlay) overlay.remove();
};

window.abrirCadastroCliente = function() {
  abrirModal('modal-pessoa');
  document.getElementById('pessoa-id').value = '';
  document.getElementById('pessoa-nome').value = '';
  document.getElementById('pessoa-cpf-cnpj').value = '';
  document.getElementById('pessoa-email').value = '';
  document.getElementById('pessoa-telefone').value = '';
  document.getElementById('pessoa-endereco').value = '';
  document.getElementById('pessoa-data-nascimento').value = '';
};

window.abrirCadastroFornecedor = function() {
  abrirModal('modal-fornecedor');
  document.getElementById('fornecedor-id').value = '';
  document.getElementById('fornecedor-nome').value = '';
  document.getElementById('fornecedor-contato').value = '';
  document.getElementById('fornecedor-telefone').value = '';
  document.getElementById('fornecedor-email').value = '';
  document.getElementById('fornecedor-cnpj').value = '';
  document.getElementById('fornecedor-endereco').value = '';
};

window.atualizarEntidadeAposCadastro = async function(tipo, novaEntidadeId) {
  if (!tipoLancamentoAtual || !lancamentoAtual) return;
  
  const selectEntidade = document.getElementById('detalhes-entidade');
  if (!selectEntidade) return;
  
  if (tipo === 'cliente' || tipo === 'pessoa') {
    const res = await fetch(`${API_URL}/pessoas`);
    const pessoas = await res.json();
    selectEntidade.innerHTML = '<option value="">Selecione um cliente...</option>' +
      pessoas.map(p => `<option value="${p.id}" data-nome="${p.nome}" data-cpf="${p.cpf_cnpj || ''}">${p.nome}${p.cpf_cnpj ? ' - ' + p.cpf_cnpj : ''}</option>`).join('');
    selectEntidade.value = novaEntidadeId;
  } else if (tipo === 'fornecedor') {
    const res = await fetch(`${API_URL}/fornecedores`);
    const fornecedores = await res.json();
    selectEntidade.innerHTML = '<option value="">Selecione um fornecedor...</option>' +
      fornecedores.map(f => `<option value="${f.id}" data-nome="${f.nome}" data-cpf="${f.cpf_cnpj || ''}">${f.nome}${f.cpf_cnpj ? ' - ' + f.cpf_cnpj : ''}</option>`).join('');
    selectEntidade.value = novaEntidadeId;
  }
  
  configurarBuscaEntidade();
};

window.mostrarListaEntidades = function() {
  const container = document.getElementById('lista-entidades-container');
  const inputBusca = document.getElementById('detalhes-entidade-busca');
  const selectEntidade = document.getElementById('detalhes-entidade');
  
  if (!container || !selectEntidade || !inputBusca) return;
  
  const options = Array.from(selectEntidade.options).filter(opt => opt.value);
  
  if (options.length === 0) {
    container.innerHTML = '<div style="padding: 12px 16px; color: #a0aec0; text-align: center;">Nenhuma opção disponível</div>';
    container.style.display = 'block';
    return;
  }
  
  const html = options.map(opt => `
    <div 
      onclick="selecionarEntidade('${opt.value}', \`${opt.textContent.replace(/`/g, '\\`')}\`)"
      style="padding: 12px 16px; cursor: pointer; border-bottom: 1px solid #f0f0f0; transition: background 0.2s;"
      onmouseover="this.style.background='#f7fafc'"
      onmouseout="this.style.background='white'"
    >
      ${opt.textContent}
    </div>
  `).join('');
  
  container.innerHTML = html;
  container.style.display = 'block';
};

window.selecionarEntidade = function(value, text) {
  const inputBusca = document.getElementById('detalhes-entidade-busca');
  const selectEntidade = document.getElementById('detalhes-entidade');
  const container = document.getElementById('lista-entidades-container');
  
  if (!selectEntidade || !inputBusca || !container) return;
  
  selectEntidade.value = value;
  inputBusca.value = text;
  container.style.display = 'none';
  
  const changeEvent = new Event('change', { bubbles: true });
  selectEntidade.dispatchEvent(changeEvent);
};

document.addEventListener('click', function(e) {
  const container = document.getElementById('lista-entidades-container');
  const inputBusca = document.getElementById('detalhes-entidade-busca');
  
  if (container && inputBusca && !container.contains(e.target) && e.target !== inputBusca) {
    container.style.display = 'none';
  }
});

function configurarBuscaEntidade() {
  const inputBusca = document.getElementById('detalhes-entidade-busca');
  const selectEntidade = document.getElementById('detalhes-entidade');
  const container = document.getElementById('lista-entidades-container');
  
  if (!inputBusca || !selectEntidade || !container) return;
  
  const todasOptions = Array.from(selectEntidade.options).filter(opt => opt.value);
  
  inputBusca.removeEventListener('input', filtrarEntidades);
  inputBusca.addEventListener('input', filtrarEntidades);
  
  function filtrarEntidades() {
    const termoBusca = inputBusca.value.toLowerCase().trim();
    
    if (termoBusca === '') {
      const html = todasOptions.map(opt => `
        <div 
          onclick="selecionarEntidade('${opt.value}', \`${opt.textContent.replace(/`/g, '\\`')}\`)"
          style="padding: 12px 16px; cursor: pointer; border-bottom: 1px solid #f0f0f0; transition: background 0.2s;"
          onmouseover="this.style.background='#f7fafc'"
          onmouseout="this.style.background='white'"
        >
          ${opt.textContent}
        </div>
      `).join('');
      
      container.innerHTML = html;
      container.style.display = 'block';
      return;
    }
    
    const optionsFiltradas = todasOptions.filter(opt => {
      const texto = opt.textContent.toLowerCase();
      const nome = (opt.dataset.nome || '').toLowerCase();
      const cpf = (opt.dataset.cpf || '').toLowerCase();
      
      return texto.includes(termoBusca) || 
             nome.includes(termoBusca) || 
             cpf.includes(termoBusca);
    });
    
    if (optionsFiltradas.length === 0) {
      container.innerHTML = '<div style="padding: 12px 16px; color: #a0aec0; text-align: center;">❌ Nenhum resultado encontrado</div>';
      container.style.display = 'block';
      return;
    }
    
    const html = optionsFiltradas.map(opt => `
      <div 
        onclick="selecionarEntidade('${opt.value}', \`${opt.textContent.replace(/`/g, '\\`')}\`)"
        style="padding: 12px 16px; cursor: pointer; border-bottom: 1px solid #f0f0f0; transition: background 0.2s;"
        onmouseover="this.style.background='#f7fafc'"
        onmouseout="this.style.background='white'"
      >
        ${opt.textContent}
      </div>
    `).join('');
    
    container.innerHTML = html;
    container.style.display = 'block';
  }
}

function calcularValorTotal() {
  const valor = parseFloat(document.getElementById('detalhes-valor').value || 0);
  const multa = parseFloat(document.getElementById('detalhes-multa').value || 0);
  document.getElementById('detalhes-valor-total').value = (valor + multa).toFixed(2);
}

document.getElementById('detalhes-valor')?.addEventListener('input', calcularValorTotal);
document.getElementById('detalhes-multa')?.addEventListener('input', calcularValorTotal);

window.salvarDetalhesLancamento = async function() {
  try {
    const vendaId = document.getElementById('detalhes-venda-id').value;
    
    const categoriaId = document.getElementById('detalhes-categoria').value;
    const contaBancariaId = document.getElementById('detalhes-conta-bancaria').value;
    const metodoPagamento = document.getElementById('detalhes-metodo-pagamento').value;
    
    const dados = {
      descricao: document.getElementById('detalhes-descricao').value,
      valor: parseFloat(document.getElementById('detalhes-valor').value),
      multa_juros: parseFloat(document.getElementById('detalhes-multa').value) || 0,
      data_vencimento: document.getElementById('detalhes-data-vencimento').value,
      data_competencia: document.getElementById('detalhes-data-competencia').value || null,
      observacao: document.getElementById('detalhes-observacoes').value,
      categoria_id: categoriaId && categoriaId.trim() !== '' ? parseInt(categoriaId) : null,
      conta_bancaria_id: contaBancariaId && contaBancariaId.trim() !== '' ? parseInt(contaBancariaId) : null,
      metodo_pagamento: metodoPagamento && metodoPagamento.trim() !== '' ? metodoPagamento : null,
      venda_id: vendaId ? parseInt(vendaId) : null
    };
    
    if (tipoLancamentoAtual === 'receber') {
      const pessoaId = document.getElementById('detalhes-entidade').value;
      dados.pessoa_id = pessoaId && pessoaId.trim() !== '' ? parseInt(pessoaId) : null;
    } else {
      // Processar entidade com prefixo (F-, C-, V-, S-)
      const entidadeValue = document.getElementById('detalhes-entidade').value;
      if (entidadeValue && entidadeValue.trim() !== '') {
        const [prefixo, id] = entidadeValue.split('-');
        if (prefixo === 'F') {
          dados.fornecedor_id = parseInt(id);
        } else if (prefixo === 'C') {
          dados.pessoa_id = parseInt(id);
        } else if (prefixo === 'V') {
          dados.vendedor_id = parseInt(id);
        } else if (prefixo === 'S') {
          dados.supervisor_id = parseInt(id);
        }
      }
    }
    
    const recorrente = document.getElementById('detalhes-recorrente').checked;
    if (recorrente) {
      const tipoRecorrencia = document.getElementById('detalhes-tipo-recorrencia').value;
      const numRepeticoes = parseInt(document.getElementById('detalhes-num-repeticoes').value);
      
      if (!tipoRecorrencia) {
        mostrarAlerta('Selecione o tipo de recorrência', 'error');
        return;
      }
      if (!numRepeticoes || numRepeticoes < 1) {
        mostrarAlerta('Informe o número de repetições', 'error');
        return;
      }
      
      dados.recorrente = {
        tipo: tipoRecorrencia,
        repeticoes: numRepeticoes
      };
      
      if (tipoRecorrencia === 'personalizado') {
        const intervaloDias = parseInt(document.getElementById('detalhes-intervalo-dias').value);
        if (!intervaloDias || intervaloDias < 1) {
          mostrarAlerta('Informe o intervalo em dias para recorrência personalizada', 'error');
          return;
        }
        dados.recorrente.intervalo_dias = intervaloDias;
      }
    }
    
    const isNovo = modoLancamento === 'novo';
    const method = isNovo ? 'POST' : 'PUT';
    const baseEndpoint = tipoLancamentoAtual === 'receber' 
      ? '/financeiro/contas-receber' 
      : '/financeiro/contas-pagar';
    const endpoint = isNovo ? baseEndpoint : `${baseEndpoint}/${lancamentoAtual.id}`;
    
    console.log('[DEBUG] Salvando lançamento:', { method, endpoint, dados });
    
    const response = await fetch(`${API_URL}${endpoint}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados),
      credentials: 'include'
    });
    
    console.log('[DEBUG] Resposta:', { status: response.status, ok: response.ok });
    
    if (response.ok) {
      const result = await response.json();
      
      if (result.message && result.lancamentos) {
        mostrarAlerta(result.message, 'success');
      } else {
        mostrarAlerta(isNovo ? 'Lançamento criado com sucesso!' : 'Lançamento atualizado com sucesso!', 'success');
      }
      
      await carregarWidgets();
      
      if (isNovo) {
        voltarParaListaLancamentos();
      } else {
        if (tipoLancamentoAtual === 'receber') {
          await carregarContasReceber();
        } else {
          await carregarContasPagar();
        }
        abrirDetalhesLancamento(tipoLancamentoAtual, lancamentoAtual.id);
      }
    } else {
      const error = await response.json();
      mostrarAlerta('Erro ao salvar: ' + error.error, 'error');
    }
  } catch (error) {
    mostrarAlerta('Erro ao salvar alterações', 'error');
  }
};

function toggleRecorrencia() {
  const checkbox = document.getElementById('detalhes-recorrente');
  const camposRecorrencia = document.getElementById('campos-recorrencia');
  
  if (checkbox.checked) {
    camposRecorrencia.style.display = 'block';
  } else {
    camposRecorrencia.style.display = 'none';
    document.getElementById('detalhes-tipo-recorrencia').value = '';
    document.getElementById('detalhes-intervalo-dias').value = '';
    document.getElementById('detalhes-num-repeticoes').value = '';
    document.getElementById('campo-intervalo-personalizado').style.display = 'none';
  }
}

function toggleRecorrenciaPersonalizada() {
  const tipoRecorrencia = document.getElementById('detalhes-tipo-recorrencia').value;
  const campoIntervalo = document.getElementById('campo-intervalo-personalizado');
  
  if (tipoRecorrencia === 'personalizado') {
    campoIntervalo.style.display = 'block';
  } else {
    campoIntervalo.style.display = 'none';
    document.getElementById('detalhes-intervalo-dias').value = '';
  }
}

window.marcarComoLiquidado = async function() {
  console.log('🔵 marcarComoLiquidado chamado!', { lancamentoAtual, tipoLancamentoAtual });
  
  if (!lancamentoAtual || !lancamentoAtual.id) {
    console.error('❌ Erro: lancamentoAtual não está definido ou não tem ID');
    mostrarAlerta('Erro: Lançamento não carregado. Tente fechar e abrir novamente.', 'error');
    return;
  }
  
  try {
    console.log('📡 Buscando contas bancárias e categorias...');
    const [contasBancRes, categoriasRes] = await Promise.all([
      fetch(`${API_URL}/contas-bancarias`, { credentials: 'include' }),
      fetch(`${API_URL}/categorias-plano-contas`, { credentials: 'include' })
    ]);
    
    console.log('📊 Status das respostas:', {
      contasBanc: contasBancRes.status,
      categorias: categoriasRes.status
    });
    
    if (!contasBancRes.ok) {
      throw new Error(`Erro ao carregar contas bancárias: ${contasBancRes.status}`);
    }
    if (!categoriasRes.ok) {
      throw new Error(`Erro ao carregar plano de contas: ${categoriasRes.status}`);
    }
    
    console.log('🔄 Fazendo parse de contas bancárias...');
    const contasBanc = await contasBancRes.json();
    console.log('✅ Contas bancárias carregadas:', contasBanc.length);
    
    console.log('🔄 Fazendo parse de categorias...');
    const todasCategorias = await categoriasRes.json();
    console.log('✅ Categorias carregadas:', todasCategorias.length);
    
    const categoriasDespesa = todasCategorias.filter(c => c.tipo === 'despesa');
    
    const valorTotal = parseFloat(lancamentoAtual.valor || 0);
    const saldoAberto = parseFloat(lancamentoAtual.saldo_em_aberto || valorTotal);
    
    const tituloModal = tipoLancamentoAtual === 'receber' ? 'LIQUIDAÇÃO - RECEBIMENTO' : 'LIQUIDAÇÃO - PAGAMENTO';
    const labelValor = tipoLancamentoAtual === 'receber' ? 'Valor Recebido' : 'Valor Pago';
    
    const modalHtml = `
      <div id="modal-liquidacao" class="modal" style="display: flex;">
        <div class="modal-content" style="max-width: 600px;">
          <div class="modal-header">
            <h2 class="modal-title">${tituloModal}</h2>
            <span class="close" onclick="fecharModalLiquidacao()">&times;</span>
          </div>
          <div class="modal-body">
            <div class="info-box" style="background: #f7fafc; padding: 12px; border-radius: 6px; margin-bottom: 20px;">
              <p style="margin: 4px 0;"><strong>Descrição:</strong> ${lancamentoAtual.descricao}</p>
              <p style="margin: 4px 0;"><strong>Valor Total:</strong> R$ ${valorTotal.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</p>
              <p style="margin: 4px 0;"><strong>Saldo em Aberto:</strong> <span style="color: #e53e3e; font-weight: 600;">R$ ${saldoAberto.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</span></p>
            </div>
            
            <form id="form-liquidacao">
              <div class="form-group">
                <label>Data ${tipoLancamentoAtual === 'receber' ? 'do Recebimento' : 'do Pagamento'} *</label>
                <input type="date" id="liq-data" value="${new Date().toISOString().split('T')[0]}" required>
              </div>
              
              <div class="form-group">
                <label>Forma de Pagamento *</label>
                <select id="liq-metodo" required onchange="toggleCamposTaxaCartao()">
                  <option value="">Selecione...</option>
                  <option value="dinheiro">💵 Dinheiro</option>
                  <option value="pix">📱 PIX</option>
                  <option value="cartao_credito">💳 Cartão de Crédito</option>
                  <option value="cartao_debito">💳 Cartão de Débito</option>
                  <option value="transferencia">🏦 Transferência</option>
                  <option value="boleto">📄 Boleto</option>
                  <option value="cheque">📝 Cheque</option>
                </select>
              </div>
              
              <div class="form-group">
                <label>Conta Bancária</label>
                <select id="liq-conta-bancaria">
                  <option value="">Selecione...</option>
                  ${contasBanc.map(c => `<option value="${c.id}">${c.nome} - ${c.banco}</option>`).join('')}
                </select>
              </div>
              
              <div id="campos-taxa-cartao" style="display: none; background: #fff5e6; padding: 15px; border-radius: 8px; margin: 15px 0; border: 2px dashed #ff9800;">
                <h4 style="margin: 0 0 15px 0; color: #ff9800; font-size: 14px;">💳 Taxa de Cartão</h4>
                
                <div class="form-group">
                  <label>Percentual da Taxa (%) *</label>
                  <input type="number" id="liq-taxa-percentual" step="0.01" min="0" max="100" oninput="calcularValorTaxaCartao()">
                  <small style="color: #718096;">Ex: 2.5 para 2,5% de taxa</small>
                </div>
                
                <div class="form-group">
                  <label>Valor da Taxa</label>
                  <input type="text" id="liq-taxa-valor-display" readonly style="background: #f7fafc; font-weight: 600; color: #e53e3e;">
                </div>
                
                <div class="form-group">
                  <label>Categoria de Despesa *</label>
                  <select id="liq-taxa-categoria">
                    <option value="">Selecione...</option>
                    ${categoriasDespesa.map(c => `<option value="${c.id}">${c.codigo} - ${c.descricao}</option>`).join('')}
                  </select>
                  <small style="color: #718096;">A taxa será lançada automaticamente nesta categoria</small>
                </div>
              </div>
              
              <div class="form-group">
                <label>Tipo de Liquidação *</label>
                <select id="liq-tipo" required onchange="toggleValorParcial()">
                  <option value="total">✅ Liquidação Total (R$ ${saldoAberto.toLocaleString('pt-BR', {minimumFractionDigits: 2})})</option>
                  <option value="parcial">📊 Liquidação Parcial</option>
                </select>
              </div>
              
              <div id="modal-liq-campo-valor-parcial" style="display: none;">
                <div class="form-group">
                  <label>${labelValor} *</label>
                  <input type="number" id="liq-valor-parcial" step="0.01" min="0.01" max="${saldoAberto}" oninput="calcularValorTaxaCartao(); calcularSaldoRestante()">
                  <small style="color: #718096;">Máximo: R$ ${saldoAberto.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</small>
                </div>
                
                <div id="modal-liq-info-saldo-restante" style="background: #fff3cd; padding: 12px; border-radius: 6px; margin-bottom: 12px; border-left: 4px solid #ffc107;">
                  <p style="margin: 0; font-size: 13px; color: #856404;">
                    <strong>💰 Saldo Restante:</strong> <span id="modal-liq-valor-saldo-restante" style="font-weight: 700; color: #e53e3e;">R$ 0,00</span>
                  </p>
                  <p style="margin: 8px 0 0 0; font-size: 12px; color: #856404;">
                    Uma nova conta será criada automaticamente com este valor.
                  </p>
                </div>
                
                <div class="form-group">
                  <label>Vencimento do Saldo Restante *</label>
                  <input type="date" id="liq-data-vencimento-restante" required>
                  <small style="color: #718096;">Quando o restante deverá ser pago/recebido</small>
                </div>
              </div>
              
              <div class="form-group">
                <label>Observações</label>
                <textarea id="liq-observacao" rows="3"></textarea>
              </div>
            </form>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" onclick="fecharModalLiquidacao()">Cancelar</button>
            <button type="button" class="btn btn-primary" onclick="confirmarLiquidacao()">
              ${tipoLancamentoAtual === 'receber' ? '💰 Confirmar Recebimento' : '💸 Confirmar Pagamento'}
            </button>
          </div>
        </div>
      </div>
    `;
    
    console.log('✅ Modal HTML gerado, inserindo no DOM...');
    document.body.insertAdjacentHTML('beforeend', modalHtml);
    console.log('✅ Modal inserido com sucesso!');
    
    // Garantir que os campos fiquem no estado correto (remover required de campos ocultos)
    setTimeout(() => {
      toggleValorParcial();
    }, 50);
  } catch (error) {
    console.error('❌ Erro ao abrir modal de liquidação:', error);
    mostrarAlerta('Erro ao abrir modal de liquidação: ' + error.message, 'error');
  }
};

window.toggleValorParcial = function() {
  console.log('🔄 toggleValorParcial chamado!');
  const tipo = document.getElementById('liq-tipo').value;
  console.log('📊 Tipo selecionado:', tipo);
  const campoParcial = document.getElementById('modal-liq-campo-valor-parcial');
  const dataVencimentoRestante = document.getElementById('liq-data-vencimento-restante');
  
  if (tipo === 'parcial') {
    console.log('✅ Mostrando campo de valor parcial');
    campoParcial.style.display = 'block';
    document.getElementById('liq-valor-parcial').required = true;
    dataVencimentoRestante.required = true;
  } else {
    console.log('❌ Ocultando campo de valor parcial');
    campoParcial.style.display = 'none';
    document.getElementById('liq-valor-parcial').required = false;
    dataVencimentoRestante.required = false;
  }
  calcularValorTaxaCartao();
  calcularSaldoRestante();
};

window.calcularSaldoRestante = function() {
  const tipo = document.getElementById('liq-tipo').value;
  if (tipo !== 'parcial') return;
  
  const saldoAberto = parseFloat(lancamentoAtual.saldo_em_aberto || lancamentoAtual.valor);
  const valorParcial = parseFloat(document.getElementById('liq-valor-parcial').value) || 0;
  const saldoRestante = saldoAberto - valorParcial;
  
  const spanSaldoRestante = document.getElementById('modal-liq-valor-saldo-restante');
  if (spanSaldoRestante) {
    spanSaldoRestante.textContent = `R$ ${saldoRestante.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    spanSaldoRestante.style.color = saldoRestante > 0 ? '#e53e3e' : '#48bb78';
  }
};

window.toggleCamposTaxaCartao = function() {
  const metodo = document.getElementById('liq-metodo').value;
  const camposTaxa = document.getElementById('campos-taxa-cartao');
  const percentualInput = document.getElementById('liq-taxa-percentual');
  const categoriaSelect = document.getElementById('liq-taxa-categoria');
  
  if (metodo === 'cartao_credito' || metodo === 'cartao_debito') {
    camposTaxa.style.display = 'block';
    percentualInput.required = true;
    categoriaSelect.required = true;
  } else {
    camposTaxa.style.display = 'none';
    percentualInput.required = false;
    categoriaSelect.required = false;
    percentualInput.value = '';
    categoriaSelect.value = '';
    document.getElementById('liq-taxa-valor-display').value = '';
  }
};

window.calcularValorTaxaCartao = function() {
  const metodo = document.getElementById('liq-metodo').value;
  if (metodo !== 'cartao_credito' && metodo !== 'cartao_debito') {
    return;
  }
  
  const tipo = document.getElementById('liq-tipo').value;
  const saldoAberto = parseFloat(lancamentoAtual.saldo_em_aberto || lancamentoAtual.valor);
  const valorLiquidacao = tipo === 'total' 
    ? saldoAberto 
    : (parseFloat(document.getElementById('liq-valor-parcial').value) || 0);
  
  const percentual = parseFloat(document.getElementById('liq-taxa-percentual').value) || 0;
  const valorTaxa = (valorLiquidacao * percentual) / 100;
  
  document.getElementById('liq-taxa-valor-display').value = valorTaxa > 0 
    ? `R$ ${valorTaxa.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`
    : '';
};

window.fecharModalLiquidacao = function() {
  const modal = document.getElementById('modal-liquidacao');
  if (modal) modal.remove();
};

window.confirmarLiquidacao = async function() {
  const form = document.getElementById('form-liquidacao');
  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }
  
  try {
    const tipo = document.getElementById('liq-tipo').value;
    const saldoAberto = parseFloat(lancamentoAtual.saldo_em_aberto || lancamentoAtual.valor);
    const valorLiquidacao = tipo === 'total' 
      ? saldoAberto 
      : parseFloat(document.getElementById('liq-valor-parcial').value);
    
    if (tipo === 'parcial' && valorLiquidacao >= saldoAberto) {
      mostrarAlerta('Para liquidação parcial, o valor deve ser menor que o saldo em aberto', 'error');
      return;
    }
    
    const metodo = document.getElementById('liq-metodo').value;
    
    const endpoint = tipoLancamentoAtual === 'receber'
      ? `/financeiro/contas-receber/${lancamentoAtual.id}/recebimento`
      : `/financeiro/contas-pagar/${lancamentoAtual.id}/pagamento`;
    
    const dados = {
      metodo_pagamento: metodo,
      conta_bancaria_id: document.getElementById('liq-conta-bancaria').value || null,
      observacao: document.getElementById('liq-observacao').value || null
    };
    
    if (metodo === 'cartao_credito' || metodo === 'cartao_debito') {
      const percentual = parseFloat(document.getElementById('liq-taxa-percentual').value) || 0;
      const categoriaId = document.getElementById('liq-taxa-categoria').value;
      
      if (percentual > 0 && categoriaId) {
        const valorTaxa = (valorLiquidacao * percentual) / 100;
        dados.taxa_cartao_percentual = percentual;
        dados.taxa_cartao_valor = valorTaxa;
        dados.taxa_cartao_categoria_id = categoriaId;
      }
    }
    
    if (tipoLancamentoAtual === 'receber') {
      dados.data_recebimento = document.getElementById('liq-data').value;
      dados.valor_recebido = valorLiquidacao;
    } else {
      dados.data_pagamento = document.getElementById('liq-data').value;
      dados.valor_pago = valorLiquidacao;
    }
    
    const response = await fetch(`${API_URL}${endpoint}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(dados)
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao processar liquidação');
    }
    
    const result = await response.json();
    
    if (tipo === 'parcial') {
      const saldoRestante = saldoAberto - valorLiquidacao;
      const dataVencimentoRestante = document.getElementById('liq-data-vencimento-restante').value;
      
      const novaContaDados = {
        descricao: `${lancamentoAtual.descricao} (Saldo Restante)`,
        valor: saldoRestante,
        data_vencimento: dataVencimentoRestante,
        observacao: `Saldo restante da liquidação parcial realizada em ${document.getElementById('liq-data').value}. Ref: ${lancamentoAtual.descricao}`,
        categoria_id: lancamentoAtual.categoria_id || null,
        conta_bancaria_id: lancamentoAtual.conta_bancaria_id || null,
        venda_id: lancamentoAtual.venda_id || null
      };
      
      if (tipoLancamentoAtual === 'receber') {
        novaContaDados.pessoa_id = lancamentoAtual.pessoa_id || null;
        novaContaDados.fornecedor_id = lancamentoAtual.fornecedor_id || null;
      } else {
        novaContaDados.fornecedor_id = lancamentoAtual.fornecedor_id || null;
        novaContaDados.pessoa_id = lancamentoAtual.pessoa_id || null;
      }
      
      const endpointNovaConta = tipoLancamentoAtual === 'receber'
        ? '/financeiro/contas-receber'
        : '/financeiro/contas-pagar';
      
      const respNovaConta = await fetch(`${API_URL}${endpointNovaConta}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(novaContaDados)
      });
      
      if (!respNovaConta.ok) {
        console.error('Erro ao criar segunda parcela');
      }
    }
    
    fecharModalLiquidacao();
    mostrarAlerta(
      tipo === 'total' 
        ? (tipoLancamentoAtual === 'receber' ? 'Recebimento confirmado!' : 'Pagamento confirmado!')
        : `Liquidação parcial registrada! Saldo restante lançado como nova conta.`,
      'success'
    );
    await carregarWidgets();
    abrirDetalhesLancamento(tipoLancamentoAtual, lancamentoAtual.id);
  } catch (error) {
    mostrarAlerta('Erro ao confirmar liquidação: ' + error.message, 'error');
  }
};

window.excluirLancamentoDetalhes = async function() {
  const motivo = prompt('Digite o motivo do cancelamento:');
  if (!motivo || motivo.trim() === '') {
    mostrarAlerta('Motivo do cancelamento é obrigatório', 'error');
    return;
  }
  
  if (!confirm('Tem certeza que deseja excluir este lançamento?')) return;
  
  try {
    const endpoint = tipoLancamentoAtual === 'receber'
      ? `/financeiro/contas-receber/${lancamentoAtual.id}`
      : `/financeiro/contas-pagar/${lancamentoAtual.id}`;
    
    const response = await fetch(`${API_URL}${endpoint}`, { 
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo_cancelamento: motivo.trim() })
    });
    
    if (response.ok) {
      mostrarAlerta('Lançamento excluído com sucesso!', 'success');
      await carregarWidgets();
      voltarParaListaLancamentos();
    } else {
      let errorMessage = 'Erro ao excluir lançamento';
      try {
        const error = await response.json();
        errorMessage = error.error || errorMessage;
      } catch (e) {
        console.error('Erro ao fazer parse da resposta:', e);
        errorMessage = `Erro ${response.status}: ${response.statusText}`;
      }
      mostrarAlerta(errorMessage, 'error');
    }
  } catch (error) {
    console.error('Erro ao excluir:', error);
    mostrarAlerta('Erro ao excluir lançamento: ' + error.message, 'error');
  }
}

function voltarParaListaLancamentos() {
  if (lancamentoAtual && lancamentoAtual.venda_id) {
    verDetalhes(lancamentoAtual.venda_id);
    showPage('vendas');
  } else {
    showPage('contas-receber-pagar');
  }
}

window.imprimirRecibo = async function() {
  mostrarAlerta('Função de impressão de recibo em desenvolvimento', 'info');
};

window.clonarLancamento = async function() {
  mostrarAlerta('Função de clonar lançamento em desenvolvimento', 'info');
};

async function carregarHistoricoLancamento(tipo, id) {
  try {
    const response = await fetch(`${API_URL}/financeiro/lancamentos-audit-log?tipo=${tipo}&lancamento_id=${id}`);
    const historico = await response.json();
    
    const container = document.getElementById('detalhes-historico');
    
    if (historico.length === 0) {
      container.innerHTML = '<div style="padding: 20px; text-align: center; color: #a0aec0;">Nenhum histórico disponível</div>';
      return;
    }
    
    let html = '<div style="position: relative; padding-left: 20px;">';
    
    historico.forEach((log, index) => {
      const data = new Date(log.timestamp).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      const isLast = index === historico.length - 1;
      
      html += `
        <div style="position: relative; padding-bottom: 20px; ${!isLast ? 'border-left: 2px solid #e2e8f0;' : ''} padding-left: 24px; margin-left: -20px;">
          <div style="position: absolute; left: -6px; top: 4px; width: 12px; height: 12px; background: #4fd1c5; border-radius: 50%; border: 2px solid white;"></div>
          <div style="font-size: 11px; color: #a0aec0; margin-bottom: 4px;">${data}</div>
          <div style="font-size: 13px; color: #2d3748; font-weight: 500;">${log.usuario_nome || 'Sistema'}</div>
          <div style="font-size: 12px; color: #718096; margin-top: 2px;">${log.operacao} - ${log.detalhes || 'Alteração registrada'}</div>
        </div>
      `;
    });
    
    html += '</div>';
    container.innerHTML = html;
  } catch (error) {
    console.error('Erro ao carregar histórico:', error);
    document.getElementById('detalhes-historico').innerHTML = '<div style="padding: 20px; text-align: center; color: #f56565;">Erro ao carregar histórico</div>';
  }
}

let todasConversas = []; // Armazenar todas as conversas para busca
let filtroSLAAtivo = 'todas'; // Controla o filtro de SLA ativo
let filtroAtendenteAtivo = ''; // Controla o filtro de atendente ativo
let conversasCriticasAnteriores = new Set(); // Rastrear conversas já alertadas

async function carregarConversas() {
  try {
    const response = await fetch('/api/whatsapp/conversas', {
      credentials: 'include'
    });
    if (!response.ok) throw new Error('Erro ao carregar conversas');
    
    todasConversas = await response.json();
    renderizarListaConversas();
    verificarConversasCriticas(); // ✅ Verificar conversas atrasadas
  } catch (error) {
    console.error('Erro ao carregar conversas:', error);
  }
}

async function carregarAtendentesNoFiltro() {
  try {
    const response = await fetch('/api/usuarios', {
      credentials: 'include'
    });
    if (!response.ok) throw new Error('Erro ao carregar usuários');
    
    const usuarios = await response.json();
    const select = document.getElementById('filtro-atendente');
    
    if (!select) return;
    
    // Filtrar apenas usuários ativos
    const atendentes = usuarios.filter(u => u.ativo !== false);
    
    // Ordenar alfabeticamente
    atendentes.sort((a, b) => a.nome.localeCompare(b.nome));
    
    // Popular o dropdown
    select.innerHTML = '<option value="">👥 Todos os atendentes</option>' +
      atendentes.map(u => {
        const cargo = u.cargo || (u.cargos && u.cargos.length > 0 ? u.cargos[0].cargo : '');
        const cargoTexto = cargo ? ` (${cargo})` : '';
        return `<option value="${u.id}">${u.nome}${cargoTexto}</option>`;
      }).join('');
    
  } catch (error) {
    console.error('Erro ao carregar atendentes:', error);
  }
}

async function carregarEstatisticasPorAtendente() {
  try {
    console.log('📊 Carregando estatísticas por atendente...');
    const response = await fetch(`${API_URL}/whatsapp/estatisticas-por-atendente`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      console.error('❌ Erro ao carregar estatísticas por atendente:', response.status);
      return;
    }
    
    const estatisticas = await response.json();
    console.log('✅ Estatísticas recebidas:', estatisticas);
    console.log('📊 Total de atendentes com conversas:', estatisticas.length);
    renderizarTabsAtendentes(estatisticas);
  } catch (error) {
    console.error('❌ Erro ao carregar estatísticas por atendente:', error);
  }
}

function renderizarTabsAtendentes(estatisticas) {
  console.log('🎨 renderizarTabsAtendentes chamada com:', estatisticas);
  
  const modalContent = document.getElementById('modal-distribuicao-content');
  const badge = document.getElementById('distribuicao-total-badge');
  
  if (!modalContent) {
    console.error('❌ Container modal-distribuicao-content NÃO encontrado!');
    return;
  }
  
  if (!estatisticas || estatisticas.length === 0) {
    console.log('⚠️ Nenhuma estatística para renderizar');
    modalContent.innerHTML = `
      <div style="padding: 40px; text-align: center; color: #a0aec0;">
        <div style="font-size: 48px; margin-bottom: 16px;">👥</div>
        <div style="font-size: 14px; color: #718096;">Nenhuma conversa distribuída no momento</div>
      </div>
    `;
    if (badge) {
      badge.style.display = 'none';
    }
    return;
  }
  
  console.log(`✅ Renderizando ${estatisticas.length} atendentes no modal...`);
  
  // Calcular total de conversas
  const totalConversas = estatisticas.reduce((sum, stat) => sum + (parseInt(stat.total_conversas) || 0), 0);
  
  // Atualizar badge
  if (badge) {
    badge.textContent = totalConversas;
    badge.style.display = totalConversas > 0 ? 'inline-block' : 'none';
  }
  
  const html = estatisticas.map((stat, index) => {
    const atendenteId = stat.atendente_id;
    const nome = stat.atendente_nome;
    const total = parseInt(stat.total_conversas) || 0;
    const hoje = parseInt(stat.conversas_hoje) || 0;
    
    const isAtivo = filtroAtendenteAtivo === atendenteId.toString();
    
    console.log(`  👤 ${nome}: ${total} conversas (${hoje} hoje)`);
    
    // Cores alternadas
    const bgColor = index % 2 === 0 ? '#f9fafb' : '#ffffff';
    const borderColor = isAtivo ? '#8b5cf6' : '#e5e7eb';
    const borderWidth = isAtivo ? '2px' : '1px';
    
    return `
      <div onclick="filtrarPorAtendenteEFecharModal(${atendenteId}, '${escapeHtml(nome)}')" 
           style="background: ${bgColor}; border: ${borderWidth} solid ${borderColor}; border-radius: 8px; padding: 16px; cursor: pointer; transition: all 0.2s; ${isAtivo ? 'box-shadow: 0 4px 12px rgba(139, 92, 246, 0.2);' : ''}"
           onmouseover="this.style.background='#f3f4f6'; this.style.borderColor='#8b5cf6';"
           onmouseout="this.style.background='${bgColor}'; this.style.borderColor='${borderColor}';">
        <div style="display: flex; align-items: center; justify-content: space-between;">
          <div style="display: flex; align-items: center; gap: 12px; flex: 1;">
            <div style="width: 48px; height: 48px; border-radius: 50%; background: linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%); display: flex; align-items: center; justify-content: center; color: white; font-size: 20px; font-weight: 700; box-shadow: 0 2px 8px rgba(139, 92, 246, 0.3);">
              ${nome.charAt(0).toUpperCase()}
            </div>
            <div style="flex: 1;">
              <div style="font-weight: 600; font-size: 15px; color: #2d3748; margin-bottom: 2px;">${escapeHtml(nome)}</div>
              <div style="font-size: 12px; color: #718096;">
                ${total} ${total === 1 ? 'conversa' : 'conversas'} ativa${total === 1 ? '' : 's'}
              </div>
            </div>
          </div>
          <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
            <div style="background: linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%); color: white; padding: 6px 12px; border-radius: 20px; font-size: 16px; font-weight: 700; min-width: 40px; text-align: center;">
              ${total}
            </div>
            ${hoje > 0 ? `
              <div style="background: #fef3c7; color: #92400e; padding: 4px 10px; border-radius: 12px; font-size: 11px; font-weight: 600;">
                ${hoje} ${hoje === 1 ? 'nova' : 'novas'} hoje
              </div>
            ` : ''}
            ${isAtivo ? '<div style="color: #8b5cf6; font-size: 12px; font-weight: 600;">✓ Filtro ativo</div>' : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  modalContent.innerHTML = html;
  console.log('✅ Distribuição renderizada no modal!');
}

// Toggle modal de distribuição
function toggleModalDistribuicao() {
  const modal = document.getElementById('modal-distribuicao');
  const overlay = document.getElementById('modal-overlay');
  
  if (!modal || !overlay) return;
  
  const isVisible = modal.style.display === 'block';
  
  if (isVisible) {
    modal.style.display = 'none';
    overlay.style.display = 'none';
  } else {
    modal.style.display = 'block';
    overlay.style.display = 'block';
    // Recarregar estatísticas ao abrir
    carregarEstatisticasPorAtendente();
  }
}

// Filtrar por atendente e fechar o modal
function filtrarPorAtendenteEFecharModal(atendenteId, nomeAtendente) {
  filtrarPorAtendente(atendenteId, nomeAtendente);
  toggleModalDistribuicao();
}

function filtrarPorAtendente(atendenteId, nomeAtendente) {
  if (filtroAtendenteAtivo === atendenteId.toString()) {
    filtroAtendenteAtivo = '';
    console.log('Filtro de atendente removido');
  } else {
    filtroAtendenteAtivo = atendenteId.toString();
    console.log(`Filtrando conversas do atendente: ${nomeAtendente} (ID: ${atendenteId})`);
  }
  
  renderizarListaConversas();
  carregarEstatisticasPorAtendente();
}

// ✅ RENDERIZAÇÃO COMPLETA - Nova versão com visual moderno
function renderizarListaConversas() {
  try {
    const listaEl = document.getElementById('lista-conversas');
    if (!listaEl) return;
    
    // Separar conversas fixadas e não fixadas (filtrar apenas as fixadas pelo usuário logado)
    const fixadas = todasConversas.filter(c => c.fixada_por_mim);
    const naoFixadas = todasConversas.filter(c => !c.fixada_por_mim);
    
    // Ordenar não fixadas por última mensagem (mais recente primeiro)
    naoFixadas.sort((a, b) => {
      const dataA = new Date(a.ultima_mensagem_em || a.atualizado_em || 0);
      const dataB = new Date(b.ultima_mensagem_em || b.atualizado_em || 0);
      return dataB - dataA;
    });
    
    // Ordenar fixadas por data de fixação (mais recente primeiro)
    fixadas.sort((a, b) => {
      const dataA = new Date(a.minha_fixada_em || 0);
      const dataB = new Date(b.minha_fixada_em || 0);
      return dataB - dataA;
    });
    
    // Combinar: fixadas primeiro, depois não fixadas
    let conversas = [...fixadas, ...naoFixadas];
    
    // Aplicar busca
    const termoBusca = document.getElementById('busca-conversas')?.value?.toLowerCase() || '';
    if (termoBusca) {
      conversas = conversas.filter(c => {
        const nome = (c.pessoa_nome || '').toLowerCase();
        const telefone = (c.numero_whatsapp || '').toLowerCase();
        return nome.includes(termoBusca) || telefone.includes(termoBusca);
      });
    }
    
    // Aplicar filtro
    let conversasFiltradas = conversas;
    
    if (filtroAtivo === 'minhas') {
      conversasFiltradas = conversas.filter(c => Number(c.atendente_id) === Number(usuarioLogado?.id));
    } else if (filtroAtivo === 'aguardando') {
      conversasFiltradas = conversas.filter(c => c.status === 'aguardando');
    } else if (filtroAtivo === 'em_atendimento') {
      conversasFiltradas = conversas.filter(c => c.status === 'em_atendimento');
    } else if (filtroAtivo === 'resolvidas') {
      conversasFiltradas = conversas.filter(c => c.status === 'resolvida');
    }
    
    // ✅ APLICAR FILTRO DE SLA
    if (filtroSLAAtivo !== 'todas') {
      conversasFiltradas = conversasFiltradas.filter(c => {
        // 🔔 Filtro de Não Respondidas (Pendentes)
        if (filtroSLAAtivo === 'pendentes') {
          return c.pendente_resposta === true;
        }
        
        const agora = Date.now();
        const ultimaMensagemData = new Date(c.ultima_mensagem_em || c.criado_em);
        const tempoDesdeUltima = Math.floor((agora - ultimaMensagemData.getTime()) / 1000);
        
        // Se já foi respondida, não aplicar filtro crítico/alerta
        if (c.primeira_resposta_em && (filtroSLAAtivo === 'alerta' || filtroSLAAtivo === 'critico')) {
          return false;
        }
        
        if (filtroSLAAtivo === 'ok') {
          return tempoDesdeUltima < 300; // < 5 min
        } else if (filtroSLAAtivo === 'alerta') {
          return tempoDesdeUltima >= 300 && tempoDesdeUltima < 1800; // 5-30 min
        } else if (filtroSLAAtivo === 'critico') {
          return tempoDesdeUltima >= 1800; // > 30 min
        }
        
        return true;
      });
    }
    
    // ✅ APLICAR FILTRO DE ATENDENTE
    if (filtroAtendenteAtivo) {
      conversasFiltradas = conversasFiltradas.filter(c => {
        return Number(c.atendente_id) === Number(filtroAtendenteAtivo);
      });
    }
    
    // Atualizar badges
    const badgeMinhas = document.getElementById('badge-minhas');
    const badgeAguardando = document.getElementById('badge-aguardando');
    const badgeEmAtendimento = document.getElementById('badge-em-atendimento');
    
    if (badgeMinhas) badgeMinhas.textContent = todasConversas.filter(c => c.atendente_id === usuarioLogado?.id).length;
    if (badgeAguardando) badgeAguardando.textContent = todasConversas.filter(c => c.status === 'aguardando').length;
    if (badgeEmAtendimento) badgeEmAtendimento.textContent = todasConversas.filter(c => c.status === 'em_atendimento').length;
    
    if (conversasFiltradas.length === 0) {
      listaEl.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 40px 20px; font-size: 13px;">Nenhuma conversa neste filtro</p>';
      return;
    }
    
    listaEl.innerHTML = conversasFiltradas.map(c => {
      const nomeExibicao = c.pessoa_nome || c.numero_whatsapp;
      const nomeExibicaoSafe = escapeHtml(nomeExibicao); // Escapar para prevenir XSS
      const iniciais = nomeExibicao.substring(0, 2).toUpperCase();
      const isActive = conversaAtiva && conversaAtiva.id === c.id ? 'active' : '';
      const isFixada = c.fixada_por_mim ? 'fixada' : '';
      
      // Avatar (escapar URL de foto de perfil)
      const fotoPerfilSafe = escapeHtml(c.foto_perfil_url || '');
      const avatar = c.foto_perfil_url 
        ? `<div class="conversa-avatar"><img src="${fotoPerfilSafe}"></div>`
        : `<div class="conversa-avatar">${iniciais}</div>`;
      
      // Informação do atendente (escapar nome do atendente)
      const atendenteClass = c.atendente_nome ? '' : 'sem-atendente';
      const atendenteTexto = escapeHtml(c.atendente_nome || 'Sem atendente');
      
      // 🟢 Indicador de status ONLINE do atendente
      const usuariosOnlineList = window.usuariosOnline || [];
      const atendenteOnline = c.atendente_id && usuariosOnlineList.some(u => u.id === c.atendente_id);
      const indicadorOnline = atendenteOnline ? '<span class="status-online" title="Online agora">🟢</span> ' : '';
      
      // ✅ CALCULAR SLA (tempo desde última mensagem)
      const agora = Date.now();
      const ultimaMensagemData = new Date(c.ultima_mensagem_em || c.criado_em);
      const tempoDesdeUltima = Math.floor((agora - ultimaMensagemData.getTime()) / 1000); // em segundos
      
      let slaBadge = '';
      let slaTexto = '';
      let slaClass = '';
      
      // Se já foi respondida, mostrar tempo decorrido
      if (c.primeira_resposta_em) {
        // Conversa já respondida - mostrar apenas tempo
        if (tempoDesdeUltima < 60) {
          slaTexto = 'agora';
          slaClass = 'sla-ok';
        } else if (tempoDesdeUltima < 3600) {
          slaTexto = `há ${Math.floor(tempoDesdeUltima / 60)} min`;
          slaClass = 'sla-ok';
        } else if (tempoDesdeUltima < 86400) {
          slaTexto = `há ${Math.floor(tempoDesdeUltima / 3600)}h`;
          slaClass = 'sla-ok';
        } else {
          slaTexto = `há ${Math.floor(tempoDesdeUltima / 86400)}d`;
          slaClass = 'sla-ok';
        }
      } else {
        // Conversa pendente (sem primeira resposta) - aplicar SLA
        if (tempoDesdeUltima < 60) {
          slaTexto = 'agora';
          slaClass = 'sla-ok';
        } else if (tempoDesdeUltima < 300) { // < 5 min
          slaTexto = `há ${Math.floor(tempoDesdeUltima / 60)} min`;
          slaClass = 'sla-ok';
        } else if (tempoDesdeUltima < 1800) { // 5-30 min
          slaTexto = `há ${Math.floor(tempoDesdeUltima / 60)} min`;
          slaClass = 'sla-alerta';
        } else if (tempoDesdeUltima < 3600) { // 30-60 min
          slaTexto = `há ${Math.floor(tempoDesdeUltima / 60)} min`;
          slaClass = 'sla-critico';
        } else if (tempoDesdeUltima < 86400) { // 1-24h
          slaTexto = `há ${Math.floor(tempoDesdeUltima / 3600)}h`;
          slaClass = 'sla-critico';
        } else { // > 24h
          slaTexto = `há ${Math.floor(tempoDesdeUltima / 86400)}d`;
          slaClass = 'sla-critico';
        }
      }
      
      slaBadge = `<span class="conversa-sla ${slaClass}">${slaTexto}</span>`;
      
      // Hora da última mensagem (UHT Brasília - UTC-3)
      const horaUltimaMensagem = new Date(c.ultima_mensagem_em || c.criado_em);
      const horaFormatada = horaUltimaMensagem.toLocaleTimeString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit'
      });
      const horaBadge = `<span class="conversa-hora" style="color: #718096; font-size: 10px; margin-left: 6px;">${horaFormatada}</span>`;
      
      // Badge de linha telefônica
      let linhaBadge = '';
      if (c.phone_number_id) {
        const linhaInfo = obterInfoLinha(c.phone_number_id);
        linhaBadge = `<span class="linha-badge ${linhaInfo.classe}" title="${linhaInfo.numeroCompleto}">${linhaInfo.numeroExibicao}</span>`;
      }
      
      // Badge de status resolvida
      const statusBadge = c.status === 'resolvida' ? '<span style="background: #48bb78; color: white; padding: 2px 8px; border-radius: 8px; font-size: 10px; font-weight: 600; margin-left: 6px;">✓ RESOLVIDA</span>' : '';
      
      // Badge de alerta de tempo de resposta
      let alertaBadge = '';
      if (!c.nao_requer_resposta && c.ultima_mensagem_em) {
        const minutosPassados = Math.floor((agora - ultimaMensagemData.getTime()) / 1000 / 60);
        if (minutosPassados >= 60) {
          alertaBadge = '<span class="alerta-badge alerta-urgente" title="Cliente aguardando há mais de 1 hora">🔴</span>';
        } else if (minutosPassados >= 30) {
          alertaBadge = '<span class="alerta-badge alerta-moderado" title="Cliente aguardando há mais de 30 minutos">⚠️</span>';
        }
      }
      
      // Menu de ações (dropdown)
      const isDiretor = usuarioLogado?.cargo === 'diretor';
      const menuAcoes = `
        <div class="conversa-menu-wrapper">
          <button class="conversa-menu-btn" onclick="event.stopPropagation(); toggleMenuConversa(${c.id})" title="Mais ações">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5" r="2"/>
              <circle cx="12" cy="12" r="2"/>
              <circle cx="12" cy="19" r="2"/>
            </svg>
          </button>
          <div class="conversa-dropdown-menu" id="menu-conversa-${c.id}" style="display: none;">
            <div class="menu-item" onclick="event.stopPropagation(); toggleMarcarNaoLida(${c.id}); fecharMenuConversa(${c.id})">
              <span class="menu-icon">${c.marcada_nao_lida ? '✅' : '📧'}</span>
              <span>${c.marcada_nao_lida ? 'Desmarcar como não lida' : 'Marcar como não lida'}</span>
            </div>
            <div class="menu-item" onclick="event.stopPropagation(); toggleFixarConversa(${c.id}, ${!c.fixada_por_mim}); fecharMenuConversa(${c.id})">
              <span class="menu-icon">${c.fixada_por_mim ? '📌' : '📍'}</span>
              <span>${c.fixada_por_mim ? 'Desfixar conversa' : 'Fixar conversa'}</span>
            </div>
            ${isDiretor ? `
            <div class="menu-divider"></div>
            <div class="menu-item danger" onclick="event.stopPropagation(); excluirConversa(${c.id}); fecharMenuConversa(${c.id})">
              <span class="menu-icon">🗑️</span>
              <span>Excluir conversa</span>
            </div>
            ` : ''}
          </div>
        </div>
      `;
      
      // Escapar última mensagem
      const ultimaMensagemSafe = escapeHtml(c.ultima_mensagem || 'Sem mensagens');
      
      // Renderizar etiquetas (máximo 3 visíveis)
      let etiquetasHtml = '';
      if (c.etiquetas && c.etiquetas.length > 0) {
        const etiquetasVisiveis = c.etiquetas.slice(0, 3);
        const etiquetasExtras = c.etiquetas.length - 3;
        
        etiquetasHtml = `<div class="conversa-etiquetas">`;
        etiquetasVisiveis.forEach(etiqueta => {
          const iconeHtml = etiqueta.icone ? escapeHtml(etiqueta.icone) + ' ' : '';
          etiquetasHtml += `<span class="etiqueta-pill" style="background-color: ${escapeHtml(etiqueta.cor || '#718096')};" title="${escapeHtml(etiqueta.nome)}">${iconeHtml}${escapeHtml(etiqueta.nome)}</span>`;
        });
        
        if (etiquetasExtras > 0) {
          etiquetasHtml += `<span class="etiqueta-pill etiqueta-mais" style="background-color: #a0aec0;" title="Mais ${etiquetasExtras} etiqueta(s)">+${etiquetasExtras}</span>`;
        }
        
        etiquetasHtml += `</div>`;
      }
      
      return `
        <div class="conversa-item ${isActive} ${isFixada}" data-conversa-id="${c.id}" onclick="window.abrirConversaNovo ? window.abrirConversaNovo(${c.id}) : abrirConversa(${c.id})">
          ${avatar}
          <div class="conversa-content">
            <p class="conversa-nome">${nomeExibicaoSafe} ${linhaBadge} ${slaBadge} ${horaBadge} ${statusBadge} ${alertaBadge}</p>
            ${etiquetasHtml}
            <p class="conversa-ultima-mensagem">${ultimaMensagemSafe}</p>
            <div class="conversa-atendente ${atendenteClass}">
              <span>${indicadorOnline}👤</span>
              <span>${atendenteTexto}</span>
            </div>
          </div>
          ${c.mensagens_nao_lidas > 0 || c.marcada_nao_lida ? `<span class="conversa-badge ${c.marcada_nao_lida ? 'manual' : ''}">${c.marcada_nao_lida ? '🔴' : c.mensagens_nao_lidas}</span>` : ''}
          ${menuAcoes}
        </div>
      `;
    }).join('');
  } catch (error) {
    console.error('Erro ao renderizar conversas:', error);
  }
}

// ✅ NOVA FUNÇÃO: Atualiza conversa em memória quando chega nova mensagem
function atualizarConversaEmMemoria(data) {
  const { conversaId, mensagem, conversa } = data;
  
  // Buscar conversa na memória
  const index = todasConversas.findIndex(c => c.id === conversaId);
  
  if (index !== -1) {
    // Se vieram dados completos do servidor, usar eles
    if (conversa) {
      todasConversas[index] = { ...todasConversas[index], ...conversa };
    } else {
      // Senão, atualizar campos manualmente
      todasConversas[index].ultima_mensagem = mensagem.conteudo || mensagem.texto || 'Nova mensagem';
      todasConversas[index].ultima_mensagem_em = mensagem.enviado_em || new Date().toISOString();
      
      // Incrementar mensagens não lidas se não for da conversa ativa
      if (!conversaAtiva || conversaAtiva.id !== conversaId) {
        todasConversas[index].mensagens_nao_lidas = (todasConversas[index].mensagens_nao_lidas || 0) + 1;
      }
    }
  } else if (conversa) {
    // Adicionar nova conversa
    todasConversas.unshift(conversa);
  }
  
  // Re-renderizar lista
  renderizarListaConversas();
}

// ✅ NOVA FUNÇÃO: Atualiza conversa completa (status, atendente, etc)
function atualizarConversaCompleta(conversa) {
  const index = todasConversas.findIndex(c => c.id === conversa.id);
  
  if (index !== -1) {
    // Mesclar dados mantendo o que já existe
    todasConversas[index] = { ...todasConversas[index], ...conversa };
  } else {
    // Adicionar se não existir
    todasConversas.unshift(conversa);
  }
  
  // Re-renderizar lista
  renderizarListaConversas();
}

function atualizarListaConversas() {
  renderizarListaConversas();
}

// 🟢 Função para atualizar indicadores visuais de status online
function atualizarIndicadoresOnline() {
  console.log('🟢 Atualizando indicadores de status online...');
  renderizarListaConversas();
}

function filtrarConversasPorBusca(termo) {
  renderizarListaConversas();
}

function atualizarPainelInformativoConversa(conversa) {
  const painel = document.getElementById('painel-info-conversa');
  if (!painel) return;
  
  // Mostrar painel
  painel.style.display = 'block';
  
  // 📞 DETECTAR LINHA baseada no phone_number_id
  const phoneNumberId = conversa?.phone_number_id;
  const badgeLinha = document.getElementById('badge-linha-numero');
  
  if (phoneNumberId === '837596492770358') {
    badgeLinha.innerHTML = '📞 5472';
    badgeLinha.style.background = 'rgba(37, 99, 235, 0.4)'; // Azul
  } else if (phoneNumberId === '823281037535923') {
    badgeLinha.innerHTML = '📞 1106';
    badgeLinha.style.background = 'rgba(249, 115, 22, 0.4)'; // Laranja
  } else {
    badgeLinha.innerHTML = '📞 Linha Desconhecida';
    badgeLinha.style.background = 'rgba(255, 255, 255, 0.25)';
  }
  
  // 🕐 CALCULAR TEMPO RESTANTE DA JANELA 24H
  // A janela é de 24h a partir da ÚLTIMA MENSAGEM RECEBIDA do cliente
  const ultimaMsgRecebidaEm = conversa?.ultima_mensagem_recebida_em || conversa?.criado_em;
  
  if (!ultimaMsgRecebidaEm) {
    // Sem mensagem recebida ainda
    document.getElementById('icone-janela-status').textContent = '⚪';
    document.getElementById('texto-janela-status').textContent = 'Aguardando primeira mensagem do cliente';
    return;
  }
  
  const agora = Date.now();
  const dataUltimaMsgRecebida = new Date(ultimaMsgRecebidaEm).getTime();
  const tempoDecorrido = agora - dataUltimaMsgRecebida; // em ms
  const JANELA_24H_MS = 24 * 60 * 60 * 1000; // 24 horas em ms
  const tempoRestante = JANELA_24H_MS - tempoDecorrido;
  
  const iconeStatus = document.getElementById('icone-janela-status');
  const textoStatus = document.getElementById('texto-janela-status');
  
  if (tempoRestante <= 0) {
    // ❌ JANELA EXPIRADA
    iconeStatus.textContent = '🔴';
    const horasPassadas = Math.floor(Math.abs(tempoRestante) / (1000 * 60 * 60));
    textoStatus.textContent = `Expirada há ${horasPassadas}h - Use Templates`;
    textoStatus.style.fontWeight = '700';
  } else {
    const horasRestantes = Math.floor(tempoRestante / (1000 * 60 * 60));
    const minutosRestantes = Math.floor((tempoRestante % (1000 * 60 * 60)) / (1000 * 60));
    
    if (horasRestantes >= 2) {
      // ✅ JANELA ABERTA (mais de 2h)
      iconeStatus.textContent = '🟢';
      textoStatus.textContent = `Aberta - ${horasRestantes}h ${minutosRestantes}min restantes`;
      textoStatus.style.fontWeight = '600';
    } else if (horasRestantes >= 1) {
      // ⚠️ ATENÇÃO (1-2h)
      iconeStatus.textContent = '🟡';
      textoStatus.textContent = `Atenção - ${horasRestantes}h ${minutosRestantes}min restantes`;
      textoStatus.style.fontWeight = '700';
    } else {
      // 🔴 CRÍTICO (menos de 1h)
      iconeStatus.textContent = '🔴';
      textoStatus.textContent = `Crítico - ${minutosRestantes} minutos restantes`;
      textoStatus.style.fontWeight = '700';
    }
  }
}

async function abrirConversa(conversaId) {
  console.log('🔵 [DEBUG] abrirConversa CHAMADA com ID:', conversaId);
  try {
    // 🔥 CRITICAL FIX: Limpar COMPLETAMENTE o chat antes de carregar nova conversa
    const chatEl = document.getElementById('area-chat');
    chatEl.innerHTML = '<div style="text-align: center; padding: 40px; color: #a0aec0;">Carregando mensagens...</div>';
    
    const response = await fetch(`/api/whatsapp/conversas/${conversaId}/mensagens`, {
      credentials: 'include'
    });
    if (!response.ok) throw new Error('Erro ao carregar mensagens');
    
    const data = await response.json();
    const mensagens = data.mensagens || data;
    const conversa = data.conversa;
    
    // Validar que temos o número do WhatsApp
    if (!conversa?.numero_whatsapp) {
      console.error('❌ [ERRO CRÍTICO] Conversa sem numero_whatsapp:', conversa);
      mostrarAlerta('❌ Erro: Conversa sem número WhatsApp. Contate o suporte.', 'error');
      chatEl.innerHTML = '<div style="text-align: center; padding: 40px; color: #ef4444;">Erro ao carregar conversa</div>';
      return;
    }
    
    conversaAtiva = { 
      id: conversaId, 
      numeroWhatsapp: conversa.numero_whatsapp,
      conversa: conversa
    };
    
    // Armazenar conversa para acesso global (usado nas mensagens)
    window.conversaSelecionadaAtual = {
      nome_cliente: conversa?.pessoa_nome || conversa?.numero_whatsapp || 'Cliente',
      numero_whatsapp: conversa?.numero_whatsapp
    };
    
    console.log('✅ [DEBUG] conversaAtiva configurada:', conversaAtiva);
    
    // 📊 ATUALIZAR PAINEL INFORMATIVO DA CONVERSA
    atualizarPainelInformativoConversa(conversa);
    
    // ✅ CORREÇÃO: Zerar mensagens não lidas em memória e re-renderizar
    const index = todasConversas.findIndex(c => c.id === conversaId);
    if (index !== -1) {
      todasConversas[index].mensagens_nao_lidas = 0;
      renderizarListaConversas();
    }

    document.querySelectorAll('.conversa-item').forEach(el => el.classList.remove('active'));
    const conversaEl = document.querySelector(`.conversa-item[onclick="abrirConversa(${conversaId})"]`);
    if (conversaEl) conversaEl.classList.add('active');
    
    const nomeExibicao = conversa?.pessoa_nome || conversa?.numero_whatsapp || 'Contato';
    const iniciais = nomeExibicao.substring(0, 2).toUpperCase();
    
    // Atualizar header clean com avatar
    const chatAvatar = document.getElementById('chat-avatar-header');
    if (chatAvatar) {
      chatAvatar.textContent = iniciais;
    }
    
    document.getElementById('chat-titulo').textContent = nomeExibicao;
    
    // ✅ Calcular e exibir tempo desde última mensagem com indicador SLA
    const agora = Date.now();
    const ultimaMensagemData = new Date(conversa?.ultima_mensagem_em || conversa?.criado_em);
    const tempoDesdeUltima = Math.floor((agora - ultimaMensagemData.getTime()) / 1000);
    
    let tempoTexto = '';
    let slaIcon = '🟢'; // Verde = OK
    
    if (tempoDesdeUltima < 60) {
      tempoTexto = 'agora mesmo';
      slaIcon = '🟢';
    } else if (tempoDesdeUltima < 300) { // < 5 min
      tempoTexto = `há ${Math.floor(tempoDesdeUltima / 60)} min`;
      slaIcon = '🟢';
    } else if (tempoDesdeUltima < 1800) { // 5-30 min
      tempoTexto = `há ${Math.floor(tempoDesdeUltima / 60)} min`;
      slaIcon = '🟡'; // Amarelo = Atenção
    } else if (tempoDesdeUltima < 3600) { // 30-60 min
      tempoTexto = `há ${Math.floor(tempoDesdeUltima / 60)} min`;
      slaIcon = '🔴'; // Vermelho = Crítico
    } else if (tempoDesdeUltima < 86400) { // 1-24h
      tempoTexto = `há ${Math.floor(tempoDesdeUltima / 3600)}h`;
      slaIcon = '🔴';
    } else { // > 24h
      tempoTexto = `há ${Math.floor(tempoDesdeUltima / 86400)} dia(s)`;
      slaIcon = '🔴';
    }
    
    // 🔴 IMPORTANTE: Usar janela24h_ativa calculada no backend (UTC puro)
    // Backend calcula baseado na última mensagem RECEBIDA do cliente
    const janela24hAtiva = conversa?.janela24h_ativa;
    const janela24hExpirada = !janela24hAtiva;
    
    console.log('🕐 [JANELA 24H] Status do backend:', janela24hAtiva === true ? '✅ ATIVA' : janela24hAtiva === false ? '❌ EXPIRADA' : '⚠️ SEM DADOS');
    console.log('🕐 [JANELA 24H] janela24hExpirada:', janela24hExpirada);
    
    document.getElementById('chat-subtitulo').textContent = `${slaIcon} Última mensagem: ${tempoTexto}`;
    
    const indicadorJanela = document.getElementById('notification-metric-janela24h');
    const iconeJanela = document.getElementById('janela24h-icon');
    const textoJanela = document.getElementById('janela24h-texto');
    
    if (janela24hExpirada) {
      // Marcar que a janela expirou
      conversaAtiva.janela24hExpirada = true;
      
      // Atualizar indicador na barra superior - AMARELO
      if (indicadorJanela) {
        indicadorJanela.className = 'notification-metric notification-metric-warning';
        iconeJanela.textContent = '⚠️';
        textoJanela.textContent = 'Janela 24h Expirada - Use Templates';
      }
      
      // DESABILITAR completamente envio normal e destacar botão de templates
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
      // Marcar que a janela está OK
      conversaAtiva.janela24hExpirada = false;
      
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
    
    // Mostrar botões corretos baseado no status
    const statusConversa = conversa?.status || 'ativa';
    if (statusConversa === 'resolvida') {
      document.getElementById('btn-resolver').style.display = 'none';
      document.getElementById('btn-reabrir').style.display = 'flex';
    } else {
      document.getElementById('btn-resolver').style.display = 'flex';
      document.getElementById('btn-reabrir').style.display = 'none';
    }
    document.getElementById('btn-transferir').style.display = 'flex';
    
    // Mostrar botão "Não requer resposta"
    const btnNaoRequerResposta = document.getElementById('btn-nao-requer-resposta');
    if (btnNaoRequerResposta) {
      btnNaoRequerResposta.style.display = 'flex';
      if (conversa?.nao_requer_resposta === true) {
        btnNaoRequerResposta.innerHTML = '🔔 Requer resposta';
        btnNaoRequerResposta.classList.remove('muted');
        btnNaoRequerResposta.classList.add('active');
      } else {
        btnNaoRequerResposta.innerHTML = '🔕 Não requer resposta';
        btnNaoRequerResposta.classList.remove('active');
        btnNaoRequerResposta.classList.add('muted');
      }
    }
    
    // Mostrar botão de desmarcar pendência se conversa estiver pendente
    const btnDesmarcarPendencia = document.getElementById('btn-desmarcar-pendencia');
    if (btnDesmarcarPendencia) {
      if (conversa?.pendente_resposta === true) {
        btnDesmarcarPendencia.style.display = 'flex';
      } else {
        btnDesmarcarPendencia.style.display = 'none';
      }
    }
    
    // ✅ Atualizar indicador a cada 30 segundos
    if (window.slaUpdateInterval) {
      clearInterval(window.slaUpdateInterval);
    }
    window.slaUpdateInterval = setInterval(() => {
      if (conversaAtiva && conversaAtiva.id === conversaId) {
        const agoraUpdate = Date.now();
        const tempoAtual = Math.floor((agoraUpdate - ultimaMensagemData.getTime()) / 1000);
        let textoAtualizado = '';
        let iconAtualizado = '🟢';
        
        if (tempoAtual < 60) {
          textoAtualizado = 'agora mesmo';
          iconAtualizado = '🟢';
        } else if (tempoAtual < 300) {
          textoAtualizado = `há ${Math.floor(tempoAtual / 60)} min`;
          iconAtualizado = '🟢';
        } else if (tempoAtual < 1800) {
          textoAtualizado = `há ${Math.floor(tempoAtual / 60)} min`;
          iconAtualizado = '🟡';
        } else if (tempoAtual < 3600) {
          textoAtualizado = `há ${Math.floor(tempoAtual / 60)} min`;
          iconAtualizado = '🔴';
        } else if (tempoAtual < 86400) {
          textoAtualizado = `há ${Math.floor(tempoAtual / 3600)}h`;
          iconAtualizado = '🔴';
        } else {
          textoAtualizado = `há ${Math.floor(tempoAtual / 86400)} dia(s)`;
          iconAtualizado = '🔴';
        }
        
        document.getElementById('chat-subtitulo').textContent = `${iconAtualizado} Última mensagem: ${textoAtualizado}`;
      }
    }, 30000); // Atualizar a cada 30 segundos
    
    // Atualizar painel lateral clean
    document.getElementById('info-avatar').textContent = iniciais;
    document.getElementById('info-nome').innerHTML = nomeExibicao;
    document.getElementById('info-telefone').textContent = conversa?.numero_whatsapp || '';
    document.getElementById('info-celular').textContent = conversa?.numero_whatsapp || '';
    
    // Atualizar info do atendente no painel lateral
    const atendenteNomeEl = document.getElementById('info-atendente-nome');
    if (atendenteNomeEl) {
      atendenteNomeEl.textContent = conversa?.atendente_nome || 'Sem atribuição';
    }
    
    // Atualizar badge do atendente no header
    const chatAtendenteBadge = document.getElementById('chat-atendente-badge');
    const chatAtendenteNome = document.getElementById('chat-atendente-nome');
    if (chatAtendenteBadge && chatAtendenteNome) {
      if (conversa?.atendente_nome) {
        chatAtendenteBadge.style.display = 'inline-flex';
        chatAtendenteNome.textContent = conversa.atendente_nome;
      } else {
        chatAtendenteBadge.style.display = 'none';
      }
    }
    
    // Mostrar/ocultar botão de cadastro de cliente
    const btnCadastrar = document.getElementById('btn-cadastrar-cliente-chat');
    if (btnCadastrar) {
      if (conversa?.pessoa_id) {
        btnCadastrar.style.display = 'none';
      } else {
        btnCadastrar.style.display = 'inline-block';
      }
    }
    
    document.getElementById('painel-info').style.display = 'block';
    
    // chatEl já foi declarado no início da função (linha 12408)
    
    if (mensagens.length === 0) {
      chatEl.innerHTML = '<p style="text-align: center; color: #888; padding: 40px 0;">Nenhuma mensagem ainda</p>';
      return;
    }
    
    // 💾 Salvar posição atual do scroll antes de atualizar
    const scrollAnterior = chatEl.scrollTop;
    const scrollMaxAnterior = chatEl.scrollHeight - chatEl.clientHeight;
    const estaNoFinal = scrollAnterior >= scrollMaxAnterior - 50; // Margem de 50px
    
    // 🔧 GARANTIR ordenação cronológica CORRETA (mensagens antigas PRIMEIRO)
    mensagens.sort((a, b) => {
      const dataA = new Date(a.enviado_em);
      const dataB = new Date(b.enviado_em);
      return dataA - dataB; // ASC: mais antigas PRIMEIRO (10:16 antes de 12:00)
    });
    
    // 🔥 LIMPAR CHAT e usar função consistente para renderizar
    chatEl.innerHTML = '';
    
    // Agrupar mensagens por data
    const mensagensAgrupadas = agruparMensagensPorData(mensagens);
    
    // Renderizar cada mensagem usando a mesma função que Socket.IO usa
    mensagensAgrupadas.forEach(m => {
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
      
      // Mensagens de sistema
      if (m.tipo === 'sistema') {
        const dataHora = new Date(m.enviado_em).toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        });
        
        const sistemaMsgEl = document.createElement('div');
        sistemaMsgEl.style.cssText = 'display: flex; justify-content: center; margin: 16px 0;';
        sistemaMsgEl.innerHTML = `
          <div style="background: #edf2f7; color: #4a5568; padding: 8px 16px; border-radius: 8px; font-size: 13px; font-style: italic; text-align: center; max-width: 80%;">
            ${m.conteudo}
            <div style="font-size: 11px; color: #a0aec0; margin-top: 4px;">${dataHora}</div>
          </div>
        `;
        chatEl.appendChild(sistemaMsgEl);
        return;
      }
      
      // ✅ Usar a mesma função que Socket.IO usa para mensagens normais
      adicionarMensagemNoChat(m);
    });
    
    // 🎵 Adicionar event listeners para controlar reprodução de áudio
    const todosAudios = chatEl.querySelectorAll('audio');
    todosAudios.forEach(audio => {
      // Quando áudio começar a tocar
      audio.addEventListener('play', () => {
        console.log('🎵 Áudio iniciado - pausando polling');
        audioTocando = true;
      });
      
      // Quando áudio terminar
      audio.addEventListener('ended', () => {
        console.log('✅ Áudio finalizado - retomando polling');
        audioTocando = false;
      });
      
      // Quando áudio for pausado
      audio.addEventListener('pause', () => {
        console.log('⏸️ Áudio pausado - retomando polling');
        audioTocando = false;
      });
    });
    
    // 📜 Restaurar posição do scroll ou ir para o final
    if (estaNoFinal || scrollAnterior === 0) {
      // Se estava no final ou é primeira abertura, ir para o final (respeitando área protegida)
      const AREA_PROTEGIDA = 180;
      chatEl.scrollTop = chatEl.scrollHeight - chatEl.clientHeight - AREA_PROTEGIDA;
    } else {
      // Senão, manter na mesma posição proporcional
      const scrollMaxNovo = chatEl.scrollHeight - chatEl.clientHeight;
      const proporcao = scrollMaxAnterior > 0 ? scrollAnterior / scrollMaxAnterior : 0;
      chatEl.scrollTop = proporcao * scrollMaxNovo;
    }
    
    // Carregar reservas vinculadas
    await carregarReservasVinculadas();
    
  } catch (error) {
    console.error('❌ [ERRO CRÍTICO] Erro ao abrir conversa:', error);
    console.error('Stack trace:', error.stack);
    mostrarAlerta(`❌ Erro ao abrir conversa: ${error.message}`, 'error');
    
    // Mostrar erro também no chat
    const chatEl = document.getElementById('area-chat');
    if (chatEl) {
      chatEl.innerHTML = `
        <div style="text-align: center; padding: 40px; color: #ef4444;">
          <h3>❌ Erro ao carregar conversa</h3>
          <p style="margin-top: 10px; font-size: 14px; color: #6b7280;">${error.message}</p>
          <p style="margin-top: 10px; font-size: 12px; color: #9ca3af;">Verifique o console para mais detalhes</p>
        </div>
      `;
    }
  }
}

function atualizarStatusMensagem(whatsappMessageId, novoStatus) {
  const mensagemEl = document.querySelector(`[data-message-id="${whatsappMessageId}"]`);
  if (!mensagemEl) return;
  
  // Buscar o elemento de status dentro da mensagem
  const statusSpan = mensagemEl.querySelector('div > div:last-child span:last-child');
  if (!statusSpan) return;
  
  // Atualizar ícone conforme status
  if (novoStatus === 'sent') {
    statusSpan.innerHTML = '✓';
    statusSpan.style.color = 'inherit';
  } else if (novoStatus === 'delivered') {
    statusSpan.innerHTML = '✓✓';
    statusSpan.style.color = 'inherit';
  } else if (novoStatus === 'read') {
    statusSpan.innerHTML = '✓✓';
    statusSpan.style.color = '#53bdeb';
  } else if (novoStatus === 'failed') {
    statusSpan.innerHTML = '⚠';
    statusSpan.style.color = '#f56565';
  }
}

async function editarNomeContato() {
  if (!conversaAtiva || !conversaAtiva.pessoa_id) {
    alert('Não é possível editar o nome desta conversa.');
    return;
  }
  
  const nomeAtual = conversaAtiva.pessoa_nome || conversaAtiva.numero_whatsapp;
  const novoNome = prompt('Digite o novo nome do contato:', nomeAtual);
  
  if (!novoNome || novoNome.trim() === '' || novoNome === nomeAtual) {
    return;
  }
  
  try {
    const response = await fetch(`/api/pessoas/${conversaAtiva.pessoa_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ nome: novoNome.trim() })
    });
    
    if (!response.ok) throw new Error('Erro ao atualizar nome');
    
    // Atualizar na conversa ativa
    conversaAtiva.pessoa_nome = novoNome.trim();
    
    // Atualizar interface
    const iniciais = novoNome.trim().split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
    document.getElementById('info-avatar').textContent = iniciais;
    document.getElementById('info-nome').innerHTML = `${novoNome.trim()} <span id="info-status-indicator" style="width: 8px; height: 8px; border-radius: 50%; background: #48bb78; display: inline-block;"></span>`;
    
    // Atualizar lista de conversas
    atualizarListaConversas();
    
    alert('Nome atualizado com sucesso! ✅');
  } catch (error) {
    console.error('Erro ao editar nome:', error);
    alert('Erro ao atualizar nome. Tente novamente.');
  }
}

// Função helper para gerar iniciais do nome
function gerarIniciaisNome(nomeCompleto) {
  if (!nomeCompleto) return '?';
  
  const palavras = nomeCompleto.trim().split(' ').filter(p => p.length > 0);
  
  if (palavras.length === 1) {
    // Se só tem uma palavra, pega as duas primeiras letras
    return palavras[0].substring(0, 2).toUpperCase();
  }
  
  // Pega primeira letra do primeiro nome + primeira letra do último nome
  const primeiraLetra = palavras[0][0];
  const ultimaLetra = palavras[palavras.length - 1][0];
  
  return (primeiraLetra + ultimaLetra).toUpperCase();
}

// Função para gerar cor de fundo do avatar baseada no nome
function gerarCorAvatar(nome) {
  if (!nome) return '#a0aec0';
  
  const cores = [
    '#f56565', // vermelho
    '#ed8936', // laranja
    '#ecc94b', // amarelo
    '#48bb78', // verde
    '#38b2ac', // teal
    '#4299e1', // azul
    '#667eea', // indigo
    '#9f7aea', // roxo
    '#ed64a6'  // rosa
  ];
  
  // Usar primeiro caractere do nome para escolher cor de forma consistente
  const indice = nome.charCodeAt(0) % cores.length;
  return cores[indice];
}

// ========== FUNÇÕES DE AGRUPAMENTO POR DATA ==========

function formatarDataSeparador(data) {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  
  const ontem = new Date(hoje);
  ontem.setDate(ontem.getDate() - 1);
  
  const msgData = new Date(data);
  msgData.setHours(0, 0, 0, 0);
  
  // Hoje
  if (msgData.getTime() === hoje.getTime()) {
    return 'Hoje';
  }
  
  // Ontem
  if (msgData.getTime() === ontem.getTime()) {
    return 'Ontem';
  }
  
  // Últimos 7 dias - mostrar dia da semana
  const diffDias = Math.floor((hoje - msgData) / (1000 * 60 * 60 * 24));
  if (diffDias < 7) {
    const diasSemana = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    return diasSemana[new Date(data).getDay()];
  }
  
  // Mais antigo - mostrar data completa
  return new Date(data).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: new Date(data).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined
  });
}

function agruparMensagensPorData(mensagens) {
  if (!mensagens || mensagens.length === 0) return [];
  
  // 🔥 NOVA LÓGICA SIMPLIFICADA: SEM AGRUPAMENTO DE IMAGENS
  // Cada mensagem é renderizada INDIVIDUALMENTE com seu próprio data-message-id
  const grupos = [];
  let dataAtual = null;
  
  mensagens.forEach((msg) => {
    const msgData = new Date(msg.enviado_em);
    msgData.setHours(0, 0, 0, 0);
    const msgDataStr = msgData.toISOString();
    
    // Adicionar separador de data quando mudar o dia
    if (msgDataStr !== dataAtual) {
      dataAtual = msgDataStr;
      grupos.push({
        tipo: 'separador_data',
        data: msg.enviado_em,
        texto: formatarDataSeparador(msg.enviado_em)
      });
    }
    
    // Adicionar mensagem individual (incluindo imagens)
    grupos.push(msg);
  });
  
  return grupos;
}

function adicionarMensagemNoChat(mensagem) {
  const chatEl = document.getElementById('area-chat');
  
  if (chatEl.innerHTML.includes('Nenhuma mensagem ainda') || chatEl.innerHTML.includes('Selecione uma conversa')) {
    chatEl.innerHTML = '';
  }
  
  // Evitar duplicação: verificar se mensagem já existe
  const messageId = mensagem.whatsapp_message_id || mensagem.id;
  if (messageId) {
    const existente = chatEl.querySelector(`[data-message-id="${messageId}"]`);
    if (existente) {
      console.log('⚠️ Mensagem duplicada ignorada:', messageId);
      return;
    }
  }
  
  // 🔥 IDEMPOTÊNCIA GARANTIDA: Verificar se já existe separador para esta data
  const msgData = new Date(mensagem.enviado_em);
  msgData.setHours(0, 0, 0, 0);
  const msgDataStr = msgData.toISOString();
  const separadorId = `date-sep-${msgDataStr}`;
  
  // Buscar separador existente por ID único (não apenas o último)
  const separadorExistente = chatEl.querySelector(`#${CSS.escape(separadorId)}`);
  
  if (!separadorExistente) {
    const separador = document.createElement('div');
    separador.id = separadorId;
    separador.style.cssText = 'display: flex; justify-content: center; margin: 24px 0 16px 0;';
    separador.setAttribute('data-separador-data', msgDataStr);
    separador.innerHTML = `
      <div style="background: #e2e8f0; color: #4a5568; padding: 6px 16px; border-radius: 16px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
        ${formatarDataSeparador(mensagem.enviado_em)}
      </div>
    `;
    chatEl.appendChild(separador);
  }
  
  const isRecebida = mensagem.tipo === 'recebida';
  const align = isRecebida ? 'flex-start' : 'flex-end';
  const bg = isRecebida ? '#f7fafc' : '#4a90e2';
  const color = isRecebida ? '#2d3748' : 'white';
  
  let conteudoHtml = '';
  if (mensagem.midia_tipo === 'audio' && mensagem.midia_url && mensagem.midia_url.trim() !== '') {
    // Calcular idade da mensagem para detectar áudios antigos
    const idadeMensagem = mensagem.enviado_em ? Math.floor((Date.now() - new Date(mensagem.enviado_em).getTime()) / (1000 * 60 * 60 * 24)) : 0;
    const avisoExpiracao = idadeMensagem > 25 ? '<div style="font-size: 10px; color: #f6ad55; margin-top: 2px;">⚠️ Áudio pode expirar em breve (30 dias)</div>' : '';
    
    // Determinar mensagem de erro baseada na idade real do áudio
    const idadeEmDias = idadeMensagem;
    
    conteudoHtml = `
      <div style="display: flex; flex-direction: column; gap: 4px;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span>🎤</span>
          <audio controls preload="metadata" style="max-width: 250px;" data-idade-dias="${idadeEmDias}"
            onloadstart="console.log('🔄 Carregando áudio...')"
            oncanplay="console.log('✅ Áudio pronto')"
            onerror="(function(elem){console.error('❌ Erro ao carregar áudio'); var dias=parseInt(elem.getAttribute('data-idade-dias')||'0'); var msg = dias > 30 ? '<div style=&quot;display: flex; flex-direction: column; gap: 4px;&quot;><span style=&quot;color: #f56565;&quot;>⏱️ Áudio expirado</span><span style=&quot;font-size: 11px; color: #a0aec0;&quot;>Áudios do WhatsApp expiram após 30 dias</span></div>' : '<div style=&quot;display: flex; flex-direction: column; gap: 4px;&quot;><span style=&quot;color: #f59e0b;&quot;>⚠️ Erro ao carregar áudio</span><span style=&quot;font-size: 11px; color: #a0aec0;&quot;>Tente recarregar a página ou verifique sua conexão</span></div>'; elem.parentElement.parentElement.innerHTML=msg;})(this)">
            <source src="/api/whatsapp/media/${mensagem.midia_url}" type="audio/ogg; codecs=opus">
            <source src="/api/whatsapp/media/${mensagem.midia_url}" type="audio/mpeg">
            <source src="/api/whatsapp/media/${mensagem.midia_url}" type="audio/mp4">
            Seu navegador não suporta áudio.
          </audio>
        </div>
        ${avisoExpiracao}
      </div>
    `;
  } else if (mensagem.midia_tipo === 'audio') {
    conteudoHtml = `<div style="font-size: 13px; color: #f56565;">🎤 Áudio indisponível</div>`;
  } else if (mensagem.midia_tipo === 'image' && mensagem.midia_url && mensagem.midia_url.trim() !== '') {
    // Filtrar captions que são apenas nomes de arquivo (ex: "1.jpg", "foto.png", etc)
    const isNomeArquivo = mensagem.conteudo && /^[^\/]+\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(mensagem.conteudo.trim());
    const caption = mensagem.conteudo && mensagem.conteudo !== '📷 Imagem' && !isNomeArquivo ? `<div style="margin-top: 8px; font-size: 14px;">${mensagem.conteudo}</div>` : '';
    conteudoHtml = `
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <img src="/api/whatsapp/media/${mensagem.midia_url}" 
          alt="Imagem" 
          style="max-width: 280px; max-height: 280px; border-radius: 8px; cursor: pointer;"
          onclick="abrirGaleriaImagens('/api/whatsapp/media/${mensagem.midia_url}')"
          onerror="this.parentElement.innerHTML='<span style=\\'color: #f56565;\\'>📷 Erro ao carregar imagem</span>'"
        />
        ${caption}
      </div>
    `;
  } else if (mensagem.midia_tipo === 'document' && mensagem.midia_url && mensagem.midia_url.trim() !== '') {
    const fileName = mensagem.conteudo && mensagem.conteudo.startsWith('📄') ? mensagem.conteudo.replace('📄 ', '') : 'arquivo';
    conteudoHtml = `
      <a href="/api/whatsapp/media/${mensagem.midia_url}" 
         target="_blank" 
         style="display: flex; align-items: center; gap: 8px; text-decoration: none; color: inherit;">
        📄 ${fileName}
      </a>
    `;
  } else if (mensagem.tipo === 'template' && mensagem.metadata) {
    // Mensagem de template aprovado
    const metadata = typeof mensagem.metadata === 'string' ? JSON.parse(mensagem.metadata) : mensagem.metadata;
    const templateName = metadata.template_name || 'Template';
    const categoria = metadata.categoria || '';
    
    conteudoHtml = `
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <div style="background: rgba(72, 187, 120, 0.1); padding: 6px 10px; border-radius: 8px; border-left: 3px solid #48bb78; margin-bottom: 4px;">
          <div style="font-size: 10px; font-weight: 600; color: #2f855a; text-transform: uppercase; letter-spacing: 0.5px;">📋 Template Aprovado</div>
          <div style="font-size: 11px; color: #38a169; margin-top: 2px;">${escapeHtml(templateName)}</div>
        </div>
        <div style="font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(mensagem.conteudo)}</div>
      </div>
    `;
  } else if (mensagem.metadata && typeof mensagem.metadata === 'object' && mensagem.metadata.type === 'contacts') {
    const contacts = mensagem.metadata.contacts || [];
    conteudoHtml = `
      <div style="display: flex; flex-direction: column; gap: 12px; min-width: 280px;">
        ${contacts.map((contact, idx) => {
          const nome = escapeHtml(contact.name?.formatted_name || contact.name?.first_name || 'Sem nome');
          const telefones = contact.phones || [];
          const emails = contact.emails || [];
          const orgRaw = contact.org?.company || '';
          const org = orgRaw ? ` · ${escapeHtml(orgRaw)}` : '';
          
          return `
            <div style="background: ${isRecebida ? 'white' : 'rgba(255,255,255,0.15)'}; padding: 12px; border-radius: 8px; border: 1px solid ${isRecebida ? '#e2e8f0' : 'rgba(255,255,255,0.2)'};">
              <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
                <div style="width: 40px; height: 40px; border-radius: 50%; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); display: flex; align-items: center; justify-content: center; color: white; font-size: 16px; font-weight: 600;">
                  ${escapeHtml(nome).substring(0, 2).toUpperCase()}
                </div>
                <div style="flex: 1;">
                  <div style="font-weight: 600; font-size: 14px; color: ${isRecebida ? '#2d3748' : 'white'};">${nome}${org}</div>
                  ${telefones.length > 0 ? `<div style="font-size: 12px; color: ${isRecebida ? '#718096' : 'rgba(255,255,255,0.8)'}; margin-top: 2px;">📞 ${escapeHtml(telefones[0].phone)}</div>` : ''}
                </div>
              </div>
              
              ${telefones.length > 1 ? `
                <div style="margin-bottom: 8px;">
                  ${telefones.slice(1).map(phone => `
                    <div style="font-size: 12px; color: ${isRecebida ? '#4a5568' : 'rgba(255,255,255,0.9)'}; margin-top: 4px; display: flex; align-items: center; gap: 6px;">
                      <span>📱</span>
                      <span>${escapeHtml(phone.phone)}</span>
                      ${phone.type ? `<span style="font-size: 10px; color: ${isRecebida ? '#a0aec0' : 'rgba(255,255,255,0.6)'};">(${escapeHtml(phone.type)})</span>` : ''}
                    </div>
                  `).join('')}
                </div>
              ` : ''}
              
              ${emails.length > 0 ? `
                <div style="margin-bottom: 8px;">
                  ${emails.map(email => `
                    <div style="font-size: 12px; color: ${isRecebida ? '#4a5568' : 'rgba(255,255,255,0.9)'}; margin-top: 4px; display: flex; align-items: center; gap: 6px;">
                      <span>📧</span>
                      <span>${escapeHtml(email.email)}</span>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
              
              <button 
                onclick="salvarContatoComoCliente(${JSON.stringify(escapeHtml(nome))}, ${JSON.stringify(escapeHtml(telefones[0]?.phone || ''))}, ${JSON.stringify(escapeHtml(emails[0]?.email || ''))})"
                style="width: 100%; padding: 8px 12px; background: ${isRecebida ? '#48bb78' : 'rgba(72, 187, 120, 0.9)'}; color: white; border: none; border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer; transition: all 0.2s;"
                onmouseover="this.style.background='${isRecebida ? '#38a169' : 'rgba(56, 161, 105, 0.9)'}'"
                onmouseout="this.style.background='${isRecebida ? '#48bb78' : 'rgba(72, 187, 120, 0.9)'}'"
              >
                💾 Salvar como Cliente
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else {
    const textoMensagem = mensagem.conteudo && mensagem.conteudo.trim() !== '' 
      ? mensagem.conteudo 
      : '<em style="color: #a0aec0;">Mensagem sem conteúdo</em>';
    conteudoHtml = `<div style="font-size: 14px; word-wrap: break-word; white-space: pre-wrap;">${textoMensagem}</div>`;
  }
  
  // Indicador de status (checks) para mensagens enviadas
  let statusIcon = '';
  if (!isRecebida) {
    const status = mensagem.status || 'sent';
    if (status === 'sent') {
      statusIcon = '<span style="margin-left: 4px;">✓</span>';
    } else if (status === 'delivered') {
      statusIcon = '<span style="margin-left: 4px;">✓✓</span>';
    } else if (status === 'read') {
      statusIcon = '<span style="margin-left: 4px; color: #53bdeb;">✓✓</span>';
    } else if (status === 'failed') {
      statusIcon = '<span style="margin-left: 4px; color: #f56565;">⚠</span>';
    }
  }
  
  const div = document.createElement('div');
  div.style.cssText = `display: flex; justify-content: ${align}; margin-bottom: 12px;`;
  
  // Para mensagens enviadas - SEMPRE mostrar nome do usuário e status
  if (!isRecebida) {
    // Buscar nome do usuário (do objeto mensagem ou nome neutro para mensagens antigas)
    const nomeUsuario = mensagem.usuario_nome || 'Equipe';
    const iniciais = gerarIniciaisNome(nomeUsuario);
    const corAvatar = gerarCorAvatar(nomeUsuario);
    
    div.innerHTML = `
      <div style="display: flex; flex-direction: column; align-items: flex-end; max-width: 75%;">
        <!-- Nome e horário acima -->
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
          <span style="font-size: 12px; font-weight: 500; color: #4a5568;">${nomeUsuario}</span>
          <span style="font-size: 11px; color: #a0aec0;">
            ${new Date(mensagem.enviado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </span>
          ${statusIcon}
        </div>
        
        <!-- Mensagem + Avatar -->
        <div style="display: flex; align-items: flex-end; gap: 8px;">
          <div class="msg-bubble" style="background: ${bg}; color: ${color}; padding: 10px 14px; border-radius: 12px; box-shadow: 0 1px 2px rgba(0,0,0,0.1); position: relative;">
            <button 
              class="btn-responder-msg" 
              data-msg-id="${mensagem.id}" 
              data-msg-whatsapp-id="${mensagem.whatsapp_message_id || ''}"
              data-msg-conteudo="${escapeHtml(mensagem.conteudo || '').replace(/"/g, '&quot;')}"
              style="position: absolute; top: 4px; left: 4px; background: rgba(255,255,255,0.95); border: 1px solid rgba(255,255,255,0.3); border-radius: 6px; padding: 4px 8px; font-size: 11px; cursor: pointer; display: none; transition: all 0.2s; color: #4a90e2; box-shadow: 0 2px 4px rgba(0,0,0,0.15);"
              onmouseover="this.style.background='white'"
              onmouseout="this.style.background='rgba(255,255,255,0.95)'"
            >
              ↩️ Responder
            </button>
            ${conteudoHtml}
          </div>
          
          <!-- Avatar -->
          <div style="
            width: 32px;
            height: 32px;
            border-radius: 50%;
            background: ${corAvatar};
            color: white;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            font-weight: 600;
            flex-shrink: 0;
          ">
            ${iniciais}
          </div>
        </div>
      </div>
    `;
  } else {
    // Mensagens recebidas - SEMPRE mostrar nome do cliente
    const conversaSelecionada = window.conversaSelecionadaAtual || {};
    const nomeCliente = conversaSelecionada.nome_cliente || mensagem.nome_cliente || 'Cliente';
    const iniciais = gerarIniciaisNome(nomeCliente);
    const corAvatar = gerarCorAvatar(nomeCliente);
    
    div.innerHTML = `
      <div style="display: flex; flex-direction: column; align-items: flex-start; max-width: 75%;">
        <!-- Nome e horário acima -->
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
          <span style="font-size: 12px; font-weight: 500; color: #4a5568;">${nomeCliente}</span>
          <span style="font-size: 11px; color: #a0aec0;">
            ${new Date(mensagem.enviado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
        
        <!-- Avatar + Mensagem -->
        <div style="display: flex; align-items: flex-end; gap: 8px;">
          <!-- Avatar -->
          <div style="
            width: 32px;
            height: 32px;
            border-radius: 50%;
            background: ${corAvatar};
            color: white;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            font-weight: 600;
            flex-shrink: 0;
          ">
            ${iniciais}
          </div>
          
          <div class="msg-bubble" style="background: ${bg}; color: ${color}; padding: 10px 14px; border-radius: 12px; box-shadow: 0 1px 2px rgba(0,0,0,0.1); position: relative;">
            <button 
              class="btn-responder-msg" 
              data-msg-id="${mensagem.id}" 
              data-msg-whatsapp-id="${mensagem.whatsapp_message_id || ''}"
              data-msg-conteudo="${escapeHtml(mensagem.conteudo || '').replace(/"/g, '&quot;')}"
              style="position: absolute; top: 4px; right: 4px; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; font-size: 11px; cursor: pointer; display: none; transition: all 0.2s; color: #4a90e2; box-shadow: 0 2px 4px rgba(0,0,0,0.1);"
              onmouseover="this.style.background='#f7fafc'"
              onmouseout="this.style.background='#fff'"
            >
              ↩️ Responder
            </button>
            ${conteudoHtml}
          </div>
        </div>
      </div>
    `;
  }
  
  // 🔑 SETAR ATRIBUTOS DEPOIS DO innerHTML (crítico para detecção de duplicatas no auto-refresh)
  if (messageId) {
    div.setAttribute('data-message-id', messageId);
  }
  // Sempre adicionar o ID do banco para facilitar localização
  if (mensagem.id) {
    div.setAttribute('data-db-id', mensagem.id);
  }
  
  // 🎯 EXIBIR CARD DE ANÚNCIO CLICK-TO-WHATSAPP (se houver dados)
  // IMPORTANTE: Inserir o card ANTES da mensagem de texto
  if (mensagem.ad_referral_data) {
    const adData = typeof mensagem.ad_referral_data === 'string' 
      ? JSON.parse(mensagem.ad_referral_data) 
      : mensagem.ad_referral_data;
    
    const cardAnuncio = document.createElement('div');
    cardAnuncio.style.cssText = 'display: flex; justify-content: flex-start; margin-bottom: 16px;';
    
    const imageHtml = adData.image_url 
      ? `<img src="${escapeHtml(adData.image_url)}" alt="Imagem do anúncio" style="width: 100%; border-radius: 12px 12px 0 0; object-fit: cover; max-height: 200px;" onerror="this.style.display='none'">`
      : '';
    
    const videoHtml = !adData.image_url && adData.video_url 
      ? `<video controls style="width: 100%; border-radius: 12px 12px 0 0; max-height: 200px;"><source src="${escapeHtml(adData.video_url)}" type="video/mp4"></video>`
      : '';
    
    const linkHtml = adData.source_url 
      ? `<a href="${escapeHtml(adData.source_url)}" target="_blank" style="font-size: 12px; color: #3182ce; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; margin-top: 8px;">🔗 Ver anúncio original <span style="font-size: 10px;">↗</span></a>`
      : '';
    
    const headlineHtml = adData.headline 
      ? `<div style="font-weight: 600; font-size: 15px; color: #2d3748; margin-bottom: 6px;">${escapeHtml(adData.headline)}</div>`
      : '';
    
    const bodyHtml = adData.body 
      ? `<div style="font-size: 13px; color: #4a5568; line-height: 1.5; margin-bottom: 8px;">${escapeHtml(adData.body)}</div>`
      : '';
    
    const detalhesHtml = adData.source_id || adData.ctwa_clid 
      ? `<details style="margin-top: 8px;"><summary style="font-size: 11px; color: #718096; cursor: pointer;">Detalhes técnicos</summary><div style="font-size: 10px; color: #a0aec0; margin-top: 6px; padding: 8px; background: #f7fafc; border-radius: 6px;">${adData.source_id ? `<div>ID: ${escapeHtml(adData.source_id)}</div>` : ''}${adData.ctwa_clid ? `<div>Click ID: ${escapeHtml(adData.ctwa_clid)}</div>` : ''}</div></details>`
      : '';
    
    cardAnuncio.innerHTML = `
      <div style="max-width: 75%; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(102, 126, 234, 0.3);">
        ${imageHtml}${videoHtml}
        <div style="padding: 16px; background: white;">
          <div style="display: inline-flex; align-items: center; gap: 6px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 4px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px;">
            🎯 Anúncio Click-to-WhatsApp
          </div>
          ${headlineHtml}
          ${bodyHtml}
          ${linkHtml}
          ${detalhesHtml}
        </div>
      </div>
    `;
    
    // Inserir o card ANTES da mensagem de texto
    chatEl.appendChild(cardAnuncio);
  }
  
  chatEl.appendChild(div);
  
  // ↩️ ADICIONAR EVENT LISTENERS PARA BOTÃO DE RESPONDER (TODAS as mensagens)
  const bubble = div.querySelector('.msg-bubble');
  const btnResponder = bubble?.querySelector('.btn-responder-msg');
  
  if (bubble && btnResponder) {
    // Mostrar/esconder botão em hover
    bubble.addEventListener('mouseenter', () => {
      btnResponder.style.setProperty('display', 'block', 'important');
    });
    
    bubble.addEventListener('mouseleave', () => {
      btnResponder.style.setProperty('display', 'none', 'important');
    });
    
    // Click para responder
    btnResponder.addEventListener('click', (e) => {
      e.stopPropagation();
      const msgId = btnResponder.getAttribute('data-msg-id');
      const msgWhatsappId = btnResponder.getAttribute('data-msg-whatsapp-id');
      const msgConteudo = btnResponder.getAttribute('data-msg-conteudo');
      
      // Armazenar dados da mensagem para responder
      window.mensagemParaResponder = {
        id: msgId,
        whatsappMessageId: msgWhatsappId,
        conteudo: msgConteudo
      };
      
      // Mostrar preview
      mostrarPreviewResposta(msgConteudo);
      
      // Focar no campo de texto
      const textarea = document.getElementById('mensagem-texto');
      if (textarea) textarea.focus();
    });
  }
  
  // Auto-scroll respeitando área protegida
  const AREA_PROTEGIDA = 180;
  chatEl.scrollTop = chatEl.scrollHeight - chatEl.clientHeight - AREA_PROTEGIDA;
}

function mostrarIndicadorDigitando(usuarioNome, digitando) {
  const chatEl = document.getElementById('area-chat');
  const indicadorId = 'indicador-digitando';
  let indicador = document.getElementById(indicadorId);
  
  if (digitando) {
    if (!indicador) {
      indicador = document.createElement('div');
      indicador.id = indicadorId;
      indicador.style.cssText = 'display: flex; justify-content: flex-start; margin-bottom: 12px; align-items: center; gap: 8px;';
      indicador.innerHTML = `
        <div style="background: #f7fafc; padding: 8px 12px; border-radius: 12px; font-size: 13px; color: #718096;">
          <strong>${usuarioNome}</strong> está digitando...
        </div>
      `;
      chatEl.appendChild(indicador);
      
      // Auto-scroll respeitando área protegida
      const AREA_PROTEGIDA = 180;
      chatEl.scrollTop = chatEl.scrollHeight - chatEl.clientHeight - AREA_PROTEGIDA;
    }
  } else {
    if (indicador) {
      indicador.remove();
    }
  }
}

async function enviarAudio(audioBlob) {
  if (!conversaAtiva || !conversaAtiva.numeroWhatsapp) {
    alert('Selecione uma conversa primeiro');
    return;
  }
  
  try {
    const formData = new FormData();
    formData.append('audio', audioBlob, 'audio.ogg');
    formData.append('numeroWhatsapp', conversaAtiva.numeroWhatsapp);
    
    const response = await fetch('/api/whatsapp/enviar-audio', {
      method: 'POST',
      credentials: 'include',
      body: formData
    });
    
    if (!response.ok) throw new Error('Erro ao enviar áudio');
    
    const data = await response.json();
    adicionarMensagemNoChat({
      tipo: 'enviada',
      conteudo: '🎤 Áudio',
      enviado_em: new Date()
    });
  } catch (error) {
    console.error('Erro ao enviar áudio:', error);
    alert('Erro ao enviar áudio');
  }
}

async function carregarMetas() {
  const container = document.getElementById('metas-list');
  if (!container) return;
  
  try {
    container.innerHTML = '<div class="loading">Carregando metas...</div>';
    
    const response = await fetch('/api/metas', {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar metas');
    
    const metas = await response.json();
    
    if (metas.length === 0) {
      container.innerHTML = '<div class="empty-state">Nenhuma meta cadastrada</div>';
      return;
    }
    
    const html = metas.map(meta => {
      const statusBadge = meta.ativa 
        ? '<span style="background: #c6f6d5; color: #22543d; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 600;">ATIVA</span>'
        : '<span style="background: #e2e8f0; color: #718096; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 600;">INATIVA</span>';
      
      const tipoLabel = meta.tipo === 'vendas' ? 'Vendas' : meta.tipo === 'lucro' ? 'Lucro' : 'Reservas';
      const periodoLabel = meta.periodo === 'semanal' ? 'Semanal' : meta.periodo === 'mensal' ? 'Mensal' : 'Personalizado';
      
      const incentivos = [];
      if (meta.dobra_comissao) {
        incentivos.push(`📈 Dobra comissão acima de R$ ${parseFloat(meta.dobra_valor_minimo || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`);
      }
      if (meta.bonus_fixo) {
        incentivos.push(`💰 Bônus de R$ ${parseFloat(meta.bonus_valor || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})} ao atingir R$ ${parseFloat(meta.bonus_valor_minimo || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`);
      }
      if (meta.premiacao_folga) {
        incentivos.push(`🎁 ${meta.premiacao_folga_descricao}`);
      }
      
      return `
        <div class="list-item" style="display: flex; justify-content: space-between; align-items: start;">
          <div style="flex: 1;">
            <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 8px;">
              <h3 style="margin: 0; font-size: 16px; font-weight: 600;">${meta.titulo}</h3>
              ${statusBadge}
            </div>
            <div style="display: flex; gap: 16px; margin-bottom: 8px; color: #718096; font-size: 14px;">
              <span>📊 ${tipoLabel}</span>
              <span>📅 ${periodoLabel}</span>
              <span>🎯 Meta: ${meta.tipo === 'reservas' ? meta.valor_alvo : 'R$ ' + parseFloat(meta.valor_alvo).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</span>
            </div>
            <div style="color: #718096; font-size: 14px;">
              ${new Date(meta.data_inicio).toLocaleDateString('pt-BR')} até ${new Date(meta.data_fim).toLocaleDateString('pt-BR')}
            </div>
            ${incentivos.length > 0 ? `
              <div style="margin-top: 12px; padding: 12px; background: #f7fafc; border-radius: 6px; border-left: 3px solid #9f7aea;">
                <div style="font-weight: 600; font-size: 13px; color: #553c9a; margin-bottom: 6px;">Incentivos:</div>
                ${incentivos.map(i => `<div style="font-size: 13px; color: #4a5568; margin-top: 4px;">${i}</div>`).join('')}
              </div>
            ` : ''}
          </div>
          <div style="display: flex; gap: 8px;">
            <button class="btn btn-sm" onclick="window.open('/ranking-meta.html?meta_id=${meta.id}', '_blank')" style="background: linear-gradient(135deg, #10b981, #059669); color: white; border: none;">
              🏆 Ver Ranking
            </button>
            <button class="btn btn-sm" onclick="editarMeta(${meta.id})" style="background: white; border: 1px solid #e2e8f0;">
              ✏️ Editar
            </button>
            <button class="btn btn-sm btn-danger" onclick="excluirMeta(${meta.id})">
              🗑️
            </button>
          </div>
        </div>
      `;
    }).join('');
    
    container.innerHTML = html;
  } catch (error) {
    console.error('Erro ao carregar metas:', error);
    container.innerHTML = '<div class="error-state">Erro ao carregar metas</div>';
  }
}

async function carregarDashboardMetas() {
  const container = document.getElementById('dashboard-metas-container');
  if (!container) return;
  
  try {
    container.innerHTML = '<div style="text-align: center; padding: 40px; color: #718096;">⏳ Carregando dashboard...</div>';
    
    console.log('📊 [DEBUG] Carregando dashboard de metas diretor...');
    const response = await fetch('/api/metas/dashboard-diretor', {
      credentials: 'include'
    });
    
    console.log('📊 [DEBUG] Response status:', response.status);
    
    if (response.status === 403) {
      container.innerHTML = '<div style="text-align: center; padding: 40px; color: #e53e3e;">⚠️ Acesso negado. Apenas diretores podem acessar este dashboard.</div>';
      return;
    }
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('📊 [DEBUG] Error response:', errorText);
      throw new Error(`Erro ao carregar dashboard: ${response.status} - ${errorText}`);
    }
    
    const metas = await response.json();
    console.log('📊 [DEBUG] Metas recebidas:', metas);
    
    if (metas.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 60px 20px;">
          <div style="font-size: 48px; margin-bottom: 16px;">📊</div>
          <div style="font-size: 18px; font-weight: 600; color: #2d3748; margin-bottom: 8px;">Nenhuma meta ativa no momento</div>
          <div style="color: #718096;">Crie metas para acompanhar o desempenho da equipe</div>
        </div>
      `;
      return;
    }
    
    const html = metas.map(meta => {
      const tipoEmoji = meta.tipo === 'vendas' ? '💰' : meta.tipo === 'lucro' ? '📈' : '📋';
      const tipoLabel = meta.tipo === 'vendas' ? 'Vendas' : meta.tipo === 'lucro' ? 'Lucro' : 'Reservas';
      const modalidadeBadge = meta.modalidade === 'conjunta' 
        ? '<span style="background: #bee3f8; color: #2c5282; padding: 4px 12px; border-radius: 16px; font-size: 13px; font-weight: 600;">🤝 EQUIPE</span>'
        : '<span style="background: #feebc8; color: #7c2d12; padding: 4px 12px; border-radius: 16px; font-size: 13px; font-weight: 600;">👤 INDIVIDUAL</span>';
      
      const dataInicio = new Date(meta.data_inicio).toLocaleDateString('pt-BR');
      const dataFim = new Date(meta.data_fim).toLocaleDateString('pt-BR');
      
      let progressoEquipeHTML = '';
      if (meta.modalidade === 'conjunta') {
        const percentual = Math.min(100, meta.percentual_equipe || 0);
        const corBarra = percentual >= 100 ? '#10b981' : percentual >= 75 ? '#f59e0b' : '#3b82f6';
        progressoEquipeHTML = `
          <div style="margin-top: 16px; padding: 16px; background: #f7fafc; border-radius: 8px; border-left: 4px solid ${corBarra};">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span style="font-weight: 600; color: #2d3748;">Progresso da Equipe</span>
              <span style="font-size: 18px; font-weight: 700; color: ${corBarra};">${percentual.toFixed(1)}%</span>
            </div>
            <div style="background: #e2e8f0; border-radius: 8px; height: 12px; overflow: hidden;">
              <div style="background: ${corBarra}; height: 100%; width: ${percentual}%; transition: width 0.3s;"></div>
            </div>
            <div style="display: flex; justify-content: space-between; margin-top: 8px; font-size: 13px; color: #718096;">
              <span>Atual: ${meta.tipo === 'reservas' ? meta.valor_total_equipe : 'R$ ' + (meta.valor_total_equipe || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</span>
              <span>Meta: ${meta.tipo === 'reservas' ? meta.valor_alvo : 'R$ ' + parseFloat(meta.valor_alvo).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</span>
            </div>
          </div>
        `;
      } else {
        progressoEquipeHTML = `
          <div style="margin-top: 16px; padding: 12px; background: #f7fafc; border-radius: 8px; text-align: center; color: #718096; font-size: 14px;">
            ${meta.num_participantes_atingiram || 0} de ${meta.total_participantes || 0} participantes atingiram a meta
          </div>
        `;
      }
      
      const tabelaParticipantes = meta.progresso_participantes && meta.progresso_participantes.length > 0 ? `
        <div style="margin-top: 20px;">
          <div style="font-weight: 600; font-size: 15px; color: #2d3748; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
            <span>👥</span>
            <span>Progresso Individual (${meta.progresso_participantes.length} participantes)</span>
          </div>
          <div style="overflow-x: auto;">
            <table style="width: 100%; border-collapse: collapse;">
              <thead>
                <tr style="background: #f7fafc; border-bottom: 2px solid #e2e8f0;">
                  <th style="padding: 12px; text-align: left; font-weight: 600; font-size: 13px; color: #4a5568;">#</th>
                  <th style="padding: 12px; text-align: left; font-weight: 600; font-size: 13px; color: #4a5568;">Vendedor</th>
                  <th style="padding: 12px; text-align: right; font-weight: 600; font-size: 13px; color: #4a5568;">Valor Atual</th>
                  <th style="padding: 12px; text-align: center; font-weight: 600; font-size: 13px; color: #4a5568;">Progresso</th>
                  <th style="padding: 12px; text-align: center; font-weight: 600; font-size: 13px; color: #4a5568;">Bonificações</th>
                  <th style="padding: 12px; text-align: center; font-weight: 600; font-size: 13px; color: #4a5568;">Ações</th>
                </tr>
              </thead>
              <tbody>
                ${meta.progresso_participantes.map((p, index) => {
                  const percentual = Math.min(100, p.percentual);
                  const corBarra = percentual >= 100 ? '#10b981' : percentual >= 75 ? '#f59e0b' : '#3b82f6';
                  const atingiu = p.atingiu_meta;
                  
                  const bonificacoesIcons = [];
                  if (p.bonificacoes.comissao_dobrada.habilitada && p.bonificacoes.comissao_dobrada.ativa) {
                    bonificacoesIcons.push('📈');
                  }
                  if (p.bonificacoes.bonus_dinheiro.habilitado && p.bonificacoes.bonus_dinheiro.conquistado) {
                    bonificacoesIcons.push('💰');
                  }
                  if (p.bonificacoes.ferias.habilitadas && p.bonificacoes.ferias.conquistadas) {
                    bonificacoesIcons.push('🏖️');
                  }
                  
                  const proximasBonificacoes = [];
                  if (p.bonificacoes.comissao_dobrada.habilitada && !p.bonificacoes.comissao_dobrada.ativa && p.bonificacoes.comissao_dobrada.falta > 0) {
                    const falta = meta.tipo === 'reservas' 
                      ? `${Math.ceil(p.bonificacoes.comissao_dobrada.falta)} reservas`
                      : `R$ ${p.bonificacoes.comissao_dobrada.falta.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
                    proximasBonificacoes.push(`📈 Comissão 2x: falta ${falta}`);
                  }
                  if (p.bonificacoes.bonus_dinheiro.habilitado && !p.bonificacoes.bonus_dinheiro.conquistado && p.bonificacoes.bonus_dinheiro.falta > 0) {
                    const falta = meta.tipo === 'reservas' 
                      ? `${Math.ceil(p.bonificacoes.bonus_dinheiro.falta)} reservas`
                      : `R$ ${p.bonificacoes.bonus_dinheiro.falta.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
                    const bonus = `R$ ${(p.bonificacoes.bonus_dinheiro.valor_bonus || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
                    proximasBonificacoes.push(`💰 Bônus ${bonus}: falta ${falta}`);
                  }
                  if (!atingiu && p.falta_para_meta > 0) {
                    const falta = meta.tipo === 'reservas' 
                      ? `${Math.ceil(p.falta_para_meta)} reservas`
                      : `R$ ${p.falta_para_meta.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
                    proximasBonificacoes.push(`🎯 Meta: falta ${falta}`);
                  }
                  
                  return `
                    <tr style="border-bottom: 1px solid #e2e8f0;">
                      <td style="padding: 12px; font-weight: 600; color: #718096; font-size: 14px;">${index + 1}º</td>
                      <td style="padding: 12px;">
                        <div style="font-weight: 600; color: #2d3748; font-size: 14px;">${p.nome}</div>
                        <div style="font-size: 12px; color: #718096; text-transform: capitalize;">${p.cargo}</div>
                      </td>
                      <td style="padding: 12px; text-align: right; font-weight: 600; font-size: 14px; color: ${atingiu ? '#10b981' : '#2d3748'};">
                        ${meta.tipo === 'reservas' ? p.valor_atual : 'R$ ' + (p.valor_atual || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}
                      </td>
                      <td style="padding: 12px;">
                        <div style="display: flex; align-items: center; gap: 8px;">
                          <div style="flex: 1; background: #e2e8f0; border-radius: 8px; height: 8px; overflow: hidden;">
                            <div style="background: ${corBarra}; height: 100%; width: ${percentual}%;"></div>
                          </div>
                          <span style="font-weight: 600; font-size: 13px; color: ${corBarra}; min-width: 50px; text-align: right;">${percentual.toFixed(1)}%</span>
                        </div>
                      </td>
                      <td style="padding: 12px; text-align: center;">
                        ${bonificacoesIcons.length > 0 ? `
                          <div style="font-size: 20px; margin-bottom: 4px;">${bonificacoesIcons.join(' ')}</div>
                        ` : ''}
                        ${proximasBonificacoes.length > 0 ? `
                          <div style="font-size: 11px; color: #718096;">
                            ${proximasBonificacoes.map(b => `<div style="margin-top: 2px;">${b}</div>`).join('')}
                          </div>
                        ` : bonificacoesIcons.length === 0 ? '<span style="color: #cbd5e0;">—</span>' : ''}
                      </td>
                      <td style="padding: 12px; text-align: center;">
                        <button 
                          onclick="abrirExtratoVendasMeta(${meta.id}, ${p.usuario_id}, '${p.nome.replace(/'/g, "\\'")}', '${meta.titulo.replace(/'/g, "\\'")}', '${meta.tipo}')"
                          style="background: linear-gradient(135deg, #2563eb 0%, #1e40af 100%); color: white; border: none; border-radius: 6px; padding: 8px 12px; font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: all 0.2s;"
                          onmouseover="this.style.transform='scale(1.05)'; this.style.boxShadow='0 4px 12px rgba(37,99,235,0.3)'"
                          onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='none'"
                          title="Ver vendas detalhadas">
                          📊 Ver Vendas
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : '';
      
      return `
        <div style="background: white; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); padding: 24px; margin-bottom: 24px;">
          <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 16px;">
            <div>
              <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 8px;">
                <span style="font-size: 28px;">${tipoEmoji}</span>
                <h2 style="margin: 0; font-size: 22px; font-weight: 700; color: #1a202c;">${meta.titulo}</h2>
                ${modalidadeBadge}
              </div>
              <div style="display: flex; gap: 20px; color: #718096; font-size: 14px; margin-top: 8px;">
                <span>📊 ${tipoLabel}</span>
                <span>📅 ${dataInicio} até ${dataFim}</span>
                <span>🎯 Meta: ${meta.tipo === 'reservas' ? meta.valor_alvo : 'R$ ' + parseFloat(meta.valor_alvo).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</span>
              </div>
            </div>
          </div>
          
          ${progressoEquipeHTML}
          ${tabelaParticipantes}
        </div>
      `;
    }).join('');
    
    container.innerHTML = html;
  } catch (error) {
    console.error('Erro ao carregar dashboard de metas:', error);
    container.innerHTML = '<div style="text-align: center; padding: 40px; color: #e53e3e;">❌ Erro ao carregar dashboard</div>';
  }
}

async function mostrarFormMeta() {
  const metaId = document.getElementById('meta-id');
  const metaForm = document.getElementById('meta-form');
  const modalTitulo = document.getElementById('modal-meta-titulo');
  const metaAtiva = document.getElementById('meta-ativa');
  
  if (metaId) metaId.value = '';
  if (modalTitulo) modalTitulo.textContent = 'Nova Meta';
  if (metaForm) metaForm.reset();
  if (metaAtiva) metaAtiva.checked = true;
  
  const campoDobraValor = document.getElementById('campo-dobra-valor');
  const campoBonus = document.getElementById('campo-bonus');
  const campoPremiacaoFolga = document.getElementById('campo-premiacao-folga');
  
  if (campoDobraValor) campoDobraValor.style.display = 'none';
  if (campoBonus) campoBonus.style.display = 'none';
  if (campoPremiacaoFolga) campoPremiacaoFolga.style.display = 'none';
  
  abrirModal('modal-meta');
  
  await carregarUsuariosParticipantes();
}

async function editarMeta(id) {
  try {
    const response = await fetch(`${API_URL}/metas/${id}`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      console.error('Erro ao buscar meta:', response.status, response.statusText);
      throw new Error('Erro ao carregar meta');
    }
    
    const meta = await response.json();
    
    document.getElementById('meta-id').value = meta.id;
    document.getElementById('modal-meta-titulo').textContent = 'Editar Meta';
    document.getElementById('meta-titulo').value = meta.titulo;
    document.getElementById('meta-tipo').value = meta.tipo;
    document.getElementById('meta-periodo').value = meta.periodo;
    document.getElementById('meta-valor-alvo').value = meta.valor_alvo;
    document.getElementById('meta-data-inicio').value = meta.data_inicio ? meta.data_inicio.split('T')[0] : '';
    document.getElementById('meta-data-fim').value = meta.data_fim ? meta.data_fim.split('T')[0] : '';
    document.getElementById('meta-ativa').checked = meta.ativa;
    
    document.getElementById('meta-dobra-comissao').checked = meta.dobra_comissao;
    if (meta.dobra_comissao) {
      document.getElementById('campo-dobra-valor').style.display = 'block';
      document.getElementById('meta-dobra-valor-minimo').value = meta.dobra_valor_minimo;
    }
    
    document.getElementById('meta-bonus-fixo').checked = meta.bonus_fixo;
    if (meta.bonus_fixo) {
      document.getElementById('campo-bonus').style.display = 'block';
      document.getElementById('meta-bonus-valor').value = meta.bonus_valor;
      document.getElementById('meta-bonus-valor-minimo').value = meta.bonus_valor_minimo;
    }
    
    document.getElementById('meta-premiacao-folga').checked = meta.premiacao_folga;
    if (meta.premiacao_folga) {
      document.getElementById('campo-premiacao-folga').style.display = 'block';
      document.getElementById('meta-premiacao-folga-descricao').value = meta.premiacao_folga_descricao;
    }
    
    abrirModal('modal-meta');
    
    await carregarUsuariosParticipantes();
    
    document.getElementById('meta-modalidade').value = meta.modalidade || 'individual';
    toggleExplicacaoModalidade();
    
    if (meta.participantes && meta.participantes.length > 0) {
      meta.participantes.forEach(p => {
        const checkbox = document.querySelector(`input[name="participante"][value="${p.id}"]`);
        if (checkbox) checkbox.checked = true;
      });
    }
  } catch (error) {
    console.error('Erro ao carregar meta:', error);
    alert('Erro ao carregar meta');
  }
}

async function salvarMeta(event) {
  event.preventDefault();
  
  const id = document.getElementById('meta-id').value;
  
  const participantesSelecionados = Array.from(document.querySelectorAll('input[name="participante"]:checked')).map(cb => parseInt(cb.value));
  
  if (participantesSelecionados.length === 0) {
    alert('Por favor, selecione pelo menos 1 participante para a meta');
    return;
  }
  
  const metaData = {
    titulo: document.getElementById('meta-titulo').value,
    tipo: document.getElementById('meta-tipo').value,
    periodo: document.getElementById('meta-periodo').value,
    valor_alvo: parseFloat(document.getElementById('meta-valor-alvo').value),
    data_inicio: document.getElementById('meta-data-inicio').value,
    data_fim: document.getElementById('meta-data-fim').value,
    ativa: document.getElementById('meta-ativa').checked,
    modalidade: document.getElementById('meta-modalidade').value,
    participantes: participantesSelecionados,
    dobra_comissao: document.getElementById('meta-dobra-comissao').checked,
    dobra_valor_minimo: document.getElementById('meta-dobra-comissao').checked ? parseFloat(document.getElementById('meta-dobra-valor-minimo').value || 0) : null,
    bonus_fixo: document.getElementById('meta-bonus-fixo').checked,
    bonus_valor: document.getElementById('meta-bonus-fixo').checked ? parseFloat(document.getElementById('meta-bonus-valor').value || 0) : null,
    bonus_valor_minimo: document.getElementById('meta-bonus-fixo').checked ? parseFloat(document.getElementById('meta-bonus-valor-minimo').value || 0) : null,
    premiacao_folga: document.getElementById('meta-premiacao-folga').checked,
    premiacao_folga_descricao: document.getElementById('meta-premiacao-folga').checked ? document.getElementById('meta-premiacao-folga-descricao').value : null
  };
  
  console.log('Dados da meta sendo enviados:', metaData);
  
  try {
    const url = id ? `/api/metas/${id}` : '/api/metas';
    const method = id ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(metaData)
    });
    
    if (!response.ok) {
      const errorData = await response.json();
      console.error('Erro do servidor:', errorData);
      
      if (errorData.errors && Array.isArray(errorData.errors)) {
        const mensagens = errorData.errors.map(e => e.msg).join('\n');
        throw new Error(mensagens);
      }
      
      throw new Error(errorData.error || 'Erro ao salvar meta');
    }
    
    const resultado = await response.json();
    console.log('Meta salva com sucesso:', resultado);
    
    fecharModal('modal-meta');
    await carregarMetas();
    alert('Meta salva com sucesso!');
  } catch (error) {
    console.error('Erro ao salvar meta:', error);
    alert('Erro ao salvar meta: ' + error.message);
  }
}

async function excluirMeta(id) {
  if (!confirm('Tem certeza que deseja excluir esta meta?')) return;
  
  try {
    const response = await fetch(`/api/metas/${id}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao excluir meta');
    
    await carregarMetas();
    alert('Meta excluída com sucesso!');
  } catch (error) {
    console.error('Erro ao excluir meta:', error);
    alert('Erro ao excluir meta');
  }
}

function toggleDobraComissao() {
  const checkbox = document.getElementById('meta-dobra-comissao');
  const campo = document.getElementById('campo-dobra-valor');
  campo.style.display = checkbox.checked ? 'block' : 'none';
}

function toggleBonusFixo() {
  const checkbox = document.getElementById('meta-bonus-fixo');
  const campo = document.getElementById('campo-bonus');
  campo.style.display = checkbox.checked ? 'block' : 'none';
}

function togglePremiacaoFolga() {
  const checkbox = document.getElementById('meta-premiacao-folga');
  const campo = document.getElementById('campo-premiacao-folga');
  campo.style.display = checkbox.checked ? 'block' : 'none';
}

async function carregarUsuariosParticipantes() {
  try {
    const response = await fetch('/api/usuarios', { credentials: 'include' });
    const usuarios = await response.json();
    
    const vendedores = usuarios.filter(u => u.ativo && (u.cargo === 'vendedor' || u.cargo === 'Vendedor' || u.cargo === 'supervisor' || u.cargo === 'Supervisor'));
    
    const container = document.getElementById('lista-participantes');
    container.innerHTML = vendedores.map(v => `
      <label style="display: flex; align-items: center; gap: 8px; padding: 6px; cursor: pointer; border-radius: 4px; transition: background 0.2s;" onmouseover="this.style.background='#edf2f7'" onmouseout="this.style.background='transparent'">
        <input type="checkbox" name="participante" value="${v.id}" style="cursor: pointer;">
        <span style="font-size: 14px; color: #2d3748;">${v.nome} <span style="color: #718096; font-size: 12px;">(${v.cargo})</span></span>
      </label>
    `).join('');
  } catch (error) {
    console.error('Erro ao carregar usuários:', error);
  }
}

function toggleExplicacaoModalidade() {
  const select = document.getElementById('meta-modalidade');
  const explicacao = document.getElementById('explicacao-modalidade');
  
  if (select.value === 'individual') {
    explicacao.innerHTML = '<strong>Individual:</strong> Cada vendedor tem sua própria meta. O sistema calcula progresso individual e cria ranking.';
  } else {
    explicacao.innerHTML = '<strong>Conjunta:</strong> O time trabalha junto para atingir uma meta compartilhada. Soma-se o resultado de todos.';
  }
}

function ajustarPeriodoMeta() {
  const periodo = document.getElementById('meta-periodo').value;
  const dataInicio = document.getElementById('meta-data-inicio');
  const dataFim = document.getElementById('meta-data-fim');
  
  if (!periodo || !dataInicio.value) return;
  
  const inicio = new Date(dataInicio.value + 'T00:00:00');
  let fim = new Date(inicio);
  
  if (periodo === 'semanal') {
    fim.setDate(fim.getDate() + 6);
  } else if (periodo === 'mensal') {
    fim.setMonth(fim.getMonth() + 1);
    fim.setDate(fim.getDate() - 1);
  }
  
  if (periodo !== 'personalizado') {
    dataFim.value = fim.toISOString().split('T')[0];
  }
}

async function carregarVendedoresComissoes() {
  try {
    const response = await fetch(`${API_URL}/usuarios`, {
      credentials: 'include'
    });
    const usuarios = await response.json();
    
    const vendedores = usuarios.filter(u => ['vendedor', 'supervisor', 'diretor'].includes(u.cargo));
    const select = document.getElementById('filtro-comissao-vendedor');
    
    if (select) {
      select.innerHTML = vendedores.map(v => 
        `<option value="${v.id}">${v.nome}</option>`
      ).join('');
    }
  } catch (error) {
    console.error('Erro ao carregar vendedores:', error);
  }
}

async function carregarComissoes(filtros = {}) {
  try {
    const container = document.getElementById('comissoes-list');
    container.innerHTML = '<div class="loading">Carregando comissões...</div>';
    
    const params = new URLSearchParams();
    if (filtros.vendedor_ids && filtros.vendedor_ids.length > 0) {
      params.append('vendedor_ids', filtros.vendedor_ids.join(','));
    }
    if (filtros.data_inicio) params.append('data_inicio', filtros.data_inicio);
    if (filtros.data_fim) params.append('data_fim', filtros.data_fim);
    if (filtros.status) params.append('status', filtros.status);
    
    const response = await fetch(`${API_URL}/comissoes/relatorio?${params}`, {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar comissões');
    
    const data = await response.json();
    
    document.getElementById('total-comissoes-pagas').textContent = 
      `R$ ${parseFloat(data.resumo.total_pagas || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    document.getElementById('total-comissoes-aberto').textContent = 
      `R$ ${parseFloat(data.resumo.total_em_aberto || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    document.getElementById('total-comissoes-cancelado').textContent = 
      `R$ ${parseFloat(data.resumo.total_cancelado || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    document.getElementById('total-comissoes-prejuizo').textContent = 
      `R$ ${parseFloat(data.resumo.total_prejuizo || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    
    if (data.comissoes.length === 0) {
      container.innerHTML = '<div class="empty-state">Nenhuma comissão encontrada</div>';
      return;
    }
    
    const getStatusBadge = (status) => {
      const badges = {
        'liquidado': '<span style="background: #d1fae5; color: #065f46; padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 600;">✅ Liquidado</span>',
        'em_aberto': '<span style="background: #fef3c7; color: #d97706; padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 600;">⏳ Em Aberto</span>',
        'parcial': '<span style="background: #dbeafe; color: #1e40af; padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 600;">📊 Parcial</span>',
        'cancelado': '<span style="background: #fee2e2; color: #dc2626; padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 600;">❌ Cancelado</span>',
        'prejuizo': '<span style="background: #fef3c7; color: #b45309; padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 600;">⚠️ Prejuízo</span>'
      };
      return badges[status] || status;
    };
    
    const getCargoLabel = (cargo) => {
      const labels = {
        'vendedor': 'Vendedor',
        'supervisor': 'Supervisor',
        'diretor': 'Diretor'
      };
      return labels[cargo] || cargo;
    };
    
    // Agrupar comissões por vendedor
    const comissoesPorVendedor = {};
    data.comissoes.forEach(c => {
      if (!comissoesPorVendedor[c.vendedor_id]) {
        comissoesPorVendedor[c.vendedor_id] = {
          nome: c.vendedor_nome,
          cargo: c.vendedor_cargo,
          comissoes: [],
          total: 0
        };
      }
      comissoesPorVendedor[c.vendedor_id].comissoes.push(c);
      comissoesPorVendedor[c.vendedor_id].total += parseFloat(c.valor_comissao || 0);
    });
    
    const totalComissoes = data.comissoes.reduce((sum, c) => sum + parseFloat(c.valor_comissao || 0), 0);
    
    let htmlContent = '';
    Object.values(comissoesPorVendedor).forEach((vendedor, index) => {
      htmlContent += `
        <div style="margin-bottom: 32px;">
          <div style="background: linear-gradient(135deg, #2563eb 0%, #1e40af 100%); padding: 16px; border-radius: 8px 8px 0 0; display: flex; justify-content: space-between; align-items: center;">
            <div>
              <h3 style="margin: 0; color: white; font-size: 18px; font-weight: 700;">${vendedor.nome}</h3>
              <p style="margin: 4px 0 0 0; color: #dbeafe; font-size: 13px;">${getCargoLabel(vendedor.cargo)}</p>
            </div>
            <div style="text-align: right;">
              <div style="color: #dbeafe; font-size: 12px; margin-bottom: 4px;">Total de Comissões</div>
              <div style="color: white; font-size: 20px; font-weight: 700;">R$ ${vendedor.total.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</div>
            </div>
          </div>
          
          <div style="overflow-x: auto; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
            <table style="margin: 0;">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Venda/Reserva</th>
                  <th>Valor da Venda</th>
                  <th>%</th>
                  <th>Valor Comissão</th>
                  <th>Status</th>
                  <th>Pagamento</th>
                  <th>Observações</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                ${vendedor.comissoes.map(c => {
                  const saldoAberto = parseFloat(c.saldo_em_aberto || 0);
                  const valorPago = parseFloat(c.valor_pago || 0);
                  const valorTotal = parseFloat(c.valor_total_comissao || c.valor_comissao || 0);
                  const temPagamentoParcial = saldoAberto > 0 && valorPago > 0;
                  
                  let statusComissao = c.status_comissao;
                  if (temPagamentoParcial && statusComissao === 'em_aberto') {
                    statusComissao = 'parcial';
                  }
                  
                  return `
                  <tr>
                    <td>${new Date(c.data_venda).toLocaleDateString('pt-BR')}</td>
                    <td>
                      <a href="#" onclick="verDetalhes(${c.venda_id}); showPage('vendas'); return false;" 
                         style="color: #667eea; font-weight: 600; text-decoration: none;">
                        #${c.numero_venda.replace('VND-', '')}
                      </a>
                    </td>
                    <td style="font-weight: 600;">R$ ${parseFloat(c.valor_venda).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
                    <td>${parseFloat(c.percentual).toFixed(2)}%</td>
                    <td>
                      ${temPagamentoParcial ? `
                        <div style="font-size: 11px; color: #718096; margin-bottom: 2px;">Total: R$ ${valorTotal.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</div>
                        <div style="font-size: 11px; color: #48bb78;">Pago: R$ ${valorPago.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</div>
                        <div style="font-size: 11px; color: #f56565; font-weight: 600;">Aberto: R$ ${saldoAberto.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</div>
                      ` : `
                        <div style="font-weight: 600; color: #10b981;">R$ ${parseFloat(c.valor_comissao).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</div>
                      `}
                    </td>
                    <td>${getStatusBadge(statusComissao)}</td>
                    <td>${c.data_pagamento ? new Date(c.data_pagamento).toLocaleDateString('pt-BR') : '-'}</td>
                    <td style="max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" 
                        title="${c.observacoes || ''}">${c.observacoes || '-'}</td>
                    <td>
                      ${c.status_comissao === 'em_aberto' || statusComissao === 'parcial' ? `
                        <button class="btn btn-sm btn-primary" onclick="liquidarComissao(${c.id})" style="font-size: 11px; padding: 4px 8px;">
                          ${statusComissao === 'parcial' ? 'Liquidar Restante' : 'Liquidar'}
                        </button>
                      ` : '-'}
                    </td>
                  </tr>
                `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    });
    
    container.innerHTML = `
      <div>
        ${htmlContent}
        
        <div style="background: #f7fafc; border: 2px solid #e2e8f0; border-radius: 8px; padding: 20px; text-align: right;">
          <div style="color: #4a5568; font-size: 14px; margin-bottom: 8px;">TOTAL GERAL DE COMISSÕES</div>
          <div style="color: #10b981; font-size: 28px; font-weight: 700;">R$ ${totalComissoes.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</div>
        </div>
      </div>
    `;
  } catch (error) {
    console.error('Erro ao carregar comissões:', error);
    document.getElementById('comissoes-list').innerHTML = '<div class="error-state">Erro ao carregar comissões</div>';
  }
}

function aplicarFiltrosComissoes() {
  const vendedorSelect = document.getElementById('filtro-comissao-vendedor');
  const vendedorIds = Array.from(vendedorSelect.selectedOptions).map(opt => opt.value).filter(v => v);
  
  const filtros = {
    vendedor_ids: vendedorIds,
    data_inicio: document.getElementById('filtro-comissao-data-inicio').value,
    data_fim: document.getElementById('filtro-comissao-data-fim').value,
    status: document.getElementById('filtro-comissao-status').value
  };
  
  carregarComissoes(filtros);
}

function limparFiltrosComissoes() {
  document.getElementById('filtro-comissao-vendedor').selectedIndex = -1;
  document.getElementById('filtro-comissao-data-inicio').value = '';
  document.getElementById('filtro-comissao-data-fim').value = '';
  document.getElementById('filtro-comissao-status').value = '';
  carregarComissoes();
}

async function liquidarComissao(comissaoId) {
  const dataPagamento = prompt('Data do pagamento (deixe vazio para hoje):');
  const observacoes = prompt('Observações (opcional):');
  
  try {
    const response = await fetch(`${API_URL}/comissoes/liquidar/${comissaoId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        data_pagamento: dataPagamento || new Date().toISOString().split('T')[0],
        observacoes
      })
    });
    
    if (!response.ok) throw new Error('Erro ao liquidar comissão');
    
    alert('Comissão liquidada com sucesso!');
    aplicarFiltrosComissoes();
  } catch (error) {
    console.error('Erro ao liquidar comissão:', error);
    alert('Erro ao liquidar comissão');
  }
}

function exportarComissoesPDF() {
  alert('Funcionalidade de exportação PDF em desenvolvimento');
}

function exportarComissoesExcel() {
  alert('Funcionalidade de exportação Excel em desenvolvimento');
}

window.carregarTaxasCartao = async function() {
  try {
    const response = await fetch(`${API_URL}/taxas-cartao`);
    const taxas = await response.json();
    
    const container = document.getElementById('lista-taxas-cartao');
    
    if (taxas.length === 0) {
      container.innerHTML = '<div style="padding: 48px; text-align: center; color: #a0aec0;">Nenhuma taxa cadastrada. Clique em "+ Nova Taxa" para começar.</div>';
      return;
    }
    
    container.innerHTML = taxas.map(taxa => `
      <div style="padding: 20px; background: white; border: 1px solid #e2e8f0; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
        <div>
          <div style="font-weight: 600; font-size: 16px; color: #2d3748; margin-bottom: 4px;">
            ${taxa.tipo === 'debito' ? '💳' : '💳'} ${taxa.nome}
          </div>
          <div style="font-size: 14px; color: #718096; margin-bottom: 8px;">
            <span style="font-weight: 600; color: #4299e1;">${parseFloat(taxa.percentual).toFixed(2)}%</span>
            <span style="margin: 0 8px;">•</span>
            <span style="text-transform: capitalize;">${taxa.tipo}</span>
          </div>
          ${taxa.categoria_descricao ? `
            <div style="font-size: 13px; color: #a0aec0;">
              Categoria: ${taxa.categoria_descricao}
            </div>
          ` : ''}
        </div>
        <div style="display: flex; gap: 8px;">
          <button class="btn btn-sm" onclick="editarTaxaCartao(${taxa.id})" style="background: white; border: 1px solid #e2e8f0;">
            ✏️ Editar
          </button>
          <button class="btn btn-sm btn-danger" onclick="excluirTaxaCartao(${taxa.id})">
            🗑️
          </button>
        </div>
      </div>
    `).join('');
  } catch (error) {
    console.error('Erro ao carregar taxas de cartão:', error);
    mostrarAlerta('Erro ao carregar taxas de cartão', 'error');
  }
};

window.abrirModalTaxaCartao = async function(taxaId = null) {
  try {
    const categoriasResp = await fetch(`${API_URL}/categorias-plano-contas?tipo=despesa`);
    const categorias = await categoriasResp.json();
    
    const selectCategoria = document.getElementById('taxa-cartao-categoria');
    selectCategoria.innerHTML = '<option value="">Selecione uma categoria...</option>' +
      categorias.map(c => `<option value="${c.id}">${c.descricao}</option>`).join('');
    
    if (taxaId) {
      const response = await fetch(`${API_URL}/taxas-cartao/${taxaId}`);
      const taxa = await response.json();
      
      document.getElementById('modal-taxa-cartao-titulo').textContent = 'Editar Taxa de Cartão';
      document.getElementById('taxa-cartao-id').value = taxa.id;
      document.getElementById('taxa-cartao-nome').value = taxa.nome;
      document.getElementById('taxa-cartao-tipo').value = taxa.tipo;
      document.getElementById('taxa-cartao-percentual').value = taxa.percentual;
      document.getElementById('taxa-cartao-categoria').value = taxa.categoria_despesa_id || '';
    } else {
      document.getElementById('modal-taxa-cartao-titulo').textContent = 'Nova Taxa de Cartão';
      document.getElementById('taxa-cartao-form').reset();
      document.getElementById('taxa-cartao-id').value = '';
    }
    
    document.getElementById('modal-taxa-cartao').style.display = 'flex';
  } catch (error) {
    console.error('Erro ao abrir modal:', error);
    mostrarAlerta('Erro ao carregar dados', 'error');
  }
};

window.salvarTaxaCartao = async function(event) {
  event.preventDefault();
  
  try {
    const id = document.getElementById('taxa-cartao-id').value;
    const dados = {
      nome: document.getElementById('taxa-cartao-nome').value,
      tipo: document.getElementById('taxa-cartao-tipo').value,
      percentual: parseFloat(document.getElementById('taxa-cartao-percentual').value),
      categoria_despesa_id: document.getElementById('taxa-cartao-categoria').value || null
    };
    
    const url = id ? `${API_URL}/taxas-cartao/${id}` : `${API_URL}/taxas-cartao`;
    const method = id ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados)
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao salvar taxa');
    }
    
    fecharModal('modal-taxa-cartao');
    mostrarAlerta(id ? 'Taxa atualizada com sucesso!' : 'Taxa cadastrada com sucesso!', 'success');
    await carregarTaxasCartao();
  } catch (error) {
    console.error('Erro ao salvar taxa:', error);
    mostrarAlerta('Erro ao salvar taxa: ' + error.message, 'error');
  }
};

window.editarTaxaCartao = function(id) {
  abrirModalTaxaCartao(id);
};

window.excluirTaxaCartao = async function(id) {
  if (!confirm('Tem certeza que deseja desativar esta taxa de cartão?')) return;
  
  try {
    const response = await fetch(`${API_URL}/taxas-cartao/${id}`, {
      method: 'DELETE'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao excluir taxa');
    }
    
    mostrarAlerta('Taxa desativada com sucesso!', 'success');
    await carregarTaxasCartao();
  } catch (error) {
    console.error('Erro ao excluir taxa:', error);
    mostrarAlerta('Erro ao excluir taxa', 'error');
  }
};

let graficoPizzaDespesas = null;
let graficoBarrasDespesas = null;

window.atualizarDatasAnalise = function() {
  const periodo = document.getElementById('analise-periodo').value;
  const container = document.getElementById('analise-datas-personalizadas');
  const dataInicio = document.getElementById('analise-data-inicio');
  const dataFim = document.getElementById('analise-data-fim');
  
  if (periodo === 'personalizado') {
    container.style.display = 'flex';
  } else {
    container.style.display = 'none';
    
    const hoje = new Date();
    let inicio, fim;
    
    if (periodo === 'mes-atual') {
      inicio = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
      fim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
    } else if (periodo === 'mes-anterior') {
      inicio = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
      fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
    } else if (periodo === 'trimestre') {
      inicio = new Date(hoje.getFullYear(), hoje.getMonth() - 2, 1);
      fim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
    } else if (periodo === 'ano') {
      inicio = new Date(hoje.getFullYear(), 0, 1);
      fim = new Date(hoje.getFullYear(), 11, 31);
    }
    
    if (inicio && fim) {
      dataInicio.value = inicio.toISOString().split('T')[0];
      dataFim.value = fim.toISOString().split('T')[0];
    }
  }
};

window.carregarAnaliseDespesas = async function() {
  try {
    const dataInicio = document.getElementById('analise-data-inicio').value;
    const dataFim = document.getElementById('analise-data-fim').value;
    const categoriaId = document.getElementById('analise-categoria').value;
    
    if (!dataInicio || !dataFim) {
      mostrarAlerta('Selecione o período para análise', 'error');
      return;
    }
    
    let url = `${API_URL}/financeiro/analise-despesas?data_inicio=${dataInicio}&data_fim=${dataFim}`;
    if (categoriaId) {
      url += `&categoria_id=${categoriaId}`;
    }
    
    const response = await fetch(url);
    if (!response.ok) throw new Error('Erro ao carregar análise');
    
    const dados = await response.json();
    
    atualizarCardsResumo(dados, dataInicio, dataFim);
    renderizarGraficoPizza(dados);
    renderizarGraficoBarras(dados);
    renderizarDetalhamento(dados);
    
  } catch (error) {
    console.error('Erro ao carregar análise:', error);
    mostrarAlerta('Erro ao carregar análise de despesas', 'error');
  }
};

function atualizarCardsResumo(dados, dataInicio, dataFim) {
  const totalGeral = dados.resumo.total_geral;
  document.getElementById('analise-total').textContent = formatarMoeda(totalGeral);
  
  const categoriasPorTotal = {};
  dados.detalhes.forEach(item => {
    const catId = item.categoria_id || 'sem_categoria';
    const catDesc = item.categoria_descricao || 'Sem Categoria';
    if (!categoriasPorTotal[catId]) {
      categoriasPorTotal[catId] = {
        descricao: catDesc,
        total: 0
      };
    }
    categoriasPorTotal[catId].total += parseFloat(item.total_valor);
  });
  
  const categorias = Object.values(categoriasPorTotal);
  categorias.sort((a, b) => b.total - a.total);
  
  if (categorias.length > 0) {
    const maiorCategoria = categorias[0];
    document.getElementById('analise-maior-categoria').textContent = maiorCategoria.descricao;
    document.getElementById('analise-maior-valor').textContent = formatarMoeda(maiorCategoria.total);
  } else {
    document.getElementById('analise-maior-categoria').textContent = '-';
    document.getElementById('analise-maior-valor').textContent = 'R$ 0,00';
  }
  
  const inicio = new Date(dataInicio);
  const fim = new Date(dataFim);
  const diffTime = Math.abs(fim - inicio);
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  const meses = diffDays / 30;
  const mediaMensal = meses > 0 ? totalGeral / meses : totalGeral;
  
  document.getElementById('analise-media-mensal').textContent = formatarMoeda(mediaMensal);
}

function renderizarGraficoPizza(dados) {
  const categoriasPorTotal = {};
  dados.detalhes.forEach(item => {
    const catId = item.categoria_id || 'sem_categoria';
    const catDesc = item.categoria_descricao || 'Sem Categoria';
    if (!categoriasPorTotal[catId]) {
      categoriasPorTotal[catId] = {
        descricao: catDesc,
        total: 0
      };
    }
    categoriasPorTotal[catId].total += parseFloat(item.total_valor);
  });
  
  const labels = [];
  const valores = [];
  const cores = [
    '#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6',
    '#ec4899', '#f97316', '#14b8a6', '#6366f1', '#84cc16'
  ];
  
  Object.values(categoriasPorTotal).forEach(cat => {
    labels.push(cat.descricao);
    valores.push(cat.total);
  });
  
  const ctx = document.getElementById('grafico-pizza-despesas');
  if (graficoPizzaDespesas) {
    graficoPizzaDespesas.destroy();
  }
  
  graficoPizzaDespesas = new Chart(ctx, {
    type: 'pie',
    data: {
      labels: labels,
      datasets: [{
        data: valores,
        backgroundColor: cores.slice(0, valores.length),
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: {
          position: 'right',
          labels: {
            padding: 15,
            font: { size: 12 }
          }
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              const valor = context.parsed;
              const total = context.dataset.data.reduce((a, b) => a + b, 0);
              const percentual = ((valor / total) * 100).toFixed(1);
              return `${context.label}: R$ ${valor.toFixed(2)} (${percentual}%)`;
            }
          }
        }
      }
    }
  });
}

function renderizarGraficoBarras(dados) {
  const mesesCategorias = {};
  
  dados.detalhes.forEach(item => {
    const mes = item.mes_ano;
    const catDesc = item.categoria_descricao || 'Sem Categoria';
    
    if (!mesesCategorias[mes]) {
      mesesCategorias[mes] = {};
    }
    
    if (!mesesCategorias[mes][catDesc]) {
      mesesCategorias[mes][catDesc] = 0;
    }
    
    mesesCategorias[mes][catDesc] += parseFloat(item.total_valor);
  });
  
  const mesesOrdenados = Object.keys(mesesCategorias).sort();
  const todasCategorias = new Set();
  Object.values(mesesCategorias).forEach(mes => {
    Object.keys(mes).forEach(cat => todasCategorias.add(cat));
  });
  
  const cores = [
    '#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6',
    '#ec4899', '#f97316', '#14b8a6', '#6366f1', '#84cc16'
  ];
  
  const datasets = Array.from(todasCategorias).map((cat, index) => ({
    label: cat,
    data: mesesOrdenados.map(mes => mesesCategorias[mes][cat] || 0),
    backgroundColor: cores[index % cores.length],
    borderColor: cores[index % cores.length],
    borderWidth: 1
  }));
  
  const ctx = document.getElementById('grafico-barras-despesas');
  if (graficoBarrasDespesas) {
    graficoBarrasDespesas.destroy();
  }
  
  graficoBarrasDespesas = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: mesesOrdenados.map(mes => {
        const [ano, mesNum] = mes.split('-');
        const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
        return `${meses[parseInt(mesNum) - 1]}/${ano}`;
      }),
      datasets: datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      scales: {
        x: {
          stacked: true
        },
        y: {
          stacked: true,
          ticks: {
            callback: function(value) {
              return 'R$ ' + value.toFixed(0);
            }
          }
        }
      },
      plugins: {
        legend: {
          position: 'top'
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              return `${context.dataset.label}: R$ ${context.parsed.y.toFixed(2)}`;
            }
          }
        }
      }
    }
  });
}

function renderizarDetalhamento(dados) {
  const categoriasPorTotal = {};
  dados.detalhes.forEach(item => {
    const catId = item.categoria_id || 'sem_categoria';
    const catDesc = item.categoria_descricao || 'Sem Categoria';
    if (!categoriasPorTotal[catId]) {
      categoriasPorTotal[catId] = {
        descricao: catDesc,
        codigo: item.categoria_codigo || '',
        total: 0,
        quantidade: 0
      };
    }
    categoriasPorTotal[catId].total += parseFloat(item.total_valor);
    categoriasPorTotal[catId].quantidade += parseInt(item.total_lancamentos);
  });
  
  const categorias = Object.entries(categoriasPorTotal).map(([id, dados]) => ({
    id,
    ...dados
  }));
  categorias.sort((a, b) => b.total - a.total);
  
  const totalGeral = categorias.reduce((sum, cat) => sum + cat.total, 0);
  
  let html = `
    <table style="width: 100%; border-collapse: collapse;">
      <thead>
        <tr style="background: #f8fafc; border-bottom: 2px solid #e2e8f0;">
          <th style="padding: 16px; text-align: left; font-weight: 600; color: #475569;">Categoria</th>
          <th style="padding: 16px; text-align: center; font-weight: 600; color: #475569;">Quantidade</th>
          <th style="padding: 16px; text-align: right; font-weight: 600; color: #475569;">Valor Total</th>
          <th style="padding: 16px; text-align: center; font-weight: 600; color: #475569;">% do Total</th>
          <th style="padding: 16px; text-align: center; font-weight: 600; color: #475569;">Ações</th>
        </tr>
      </thead>
      <tbody>
  `;
  
  categorias.forEach((cat, index) => {
    const percentual = totalGeral > 0 ? ((cat.total / totalGeral) * 100).toFixed(1) : 0;
    const bgColor = index % 2 === 0 ? '#ffffff' : '#f8fafc';
    
    html += `
      <tr style="background: ${bgColor}; border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 16px;">
          <div style="font-weight: 600; color: #1e293b;">${cat.codigo ? cat.codigo + ' - ' : ''}${cat.descricao}</div>
        </td>
        <td style="padding: 16px; text-align: center; color: #64748b;">${cat.quantidade}</td>
        <td style="padding: 16px; text-align: right; font-weight: 600; color: #ef4444; font-size: 16px;">${formatarMoeda(cat.total)}</td>
        <td style="padding: 16px; text-align: center;">
          <span style="background: #fee2e2; color: #dc2626; padding: 4px 12px; border-radius: 12px; font-weight: 600; font-size: 13px;">
            ${percentual}%
          </span>
        </td>
        <td style="padding: 16px; text-align: center;">
          <button onclick="verDetalhesCategoria('${cat.id}')" class="btn btn-sm" style="background: #3b82f6; color: white; border: none; padding: 6px 16px; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 600;">
            📋 Ver Detalhes
          </button>
        </td>
      </tr>
    `;
  });
  
  html += `
      </tbody>
    </table>
  `;
  
  document.getElementById('analise-detalhamento').innerHTML = html;
}

window.verDetalhesCategoria = async function(categoriaId) {
  const dataInicio = document.getElementById('analise-data-inicio').value;
  const dataFim = document.getElementById('analise-data-fim').value;
  
  try {
    let url = `${API_URL}/financeiro/contas-pagar?`;
    const params = new URLSearchParams();
    
    if (categoriaId !== 'sem_categoria') {
      params.append('categoria_id', categoriaId);
    }
    
    const response = await fetch(url + params.toString());
    if (!response.ok) throw new Error('Erro ao carregar lançamentos');
    
    const lancamentos = await response.json();
    
    const lancamentosFiltrados = lancamentos.filter(l => {
      const dataVenc = l.data_vencimento.split('T')[0];
      return dataVenc >= dataInicio && dataVenc <= dataFim && l.status !== 'cancelado';
    });
    
    if (lancamentosFiltrados.length === 0) {
      mostrarAlerta('Nenhum lançamento encontrado para esta categoria no período', 'info');
      return;
    }
    
    tipoLancamentoAtual = 'pagar';
    showPage('contas-receber-pagar');
    trocarAbaFinanceiro('pagar');
    
  } catch (error) {
    console.error('Erro ao carregar detalhes:', error);
    mostrarAlerta('Erro ao carregar detalhes da categoria', 'error');
  }
};

async function carregarCategoriasAnalise() {
  try {
    const response = await fetch(`${API_URL}/categorias-plano-contas`);
    if (!response.ok) throw new Error('Erro ao carregar categorias');
    
    const categorias = await response.json();
    const select = document.getElementById('analise-categoria');
    
    select.innerHTML = '<option value="">Todas as Categorias</option>' +
      categorias.map(c => `<option value="${c.id}">${c.codigo} - ${c.descricao}</option>`).join('');
    
  } catch (error) {
    console.error('Erro ao carregar categorias:', error);
  }
}

function toggleSection(sectionName) {
  const section = document.getElementById(`section-${sectionName}`);
  const arrow = document.getElementById(`arrow-${sectionName}`);
  
  if (section.style.display === 'none') {
    section.style.display = 'block';
    arrow.textContent = '▼';
  } else {
    section.style.display = 'none';
    arrow.textContent = '▶';
  }
}

async function abrirTransferirConversa() {
  if (!conversaAtiva) return;
  
  try {
    const response = await fetch(`${API_URL}/usuarios`, {
      credentials: 'include'
    });
    const usuarios = await response.json();
    
    // Filtrar apenas usuários ativos
    const usuariosAtivos = usuarios.filter(u => u.ativo === true);

    const dialogHtml = `
      <div id="transferir-conversa-dialog" style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 9999; backdrop-filter: blur(2px);">
        <div style="background: white; border-radius: 12px; padding: 28px; max-width: 480px; width: 90%; box-shadow: 0 20px 60px rgba(0,0,0,0.15);">
          <h3 style="margin: 0 0 8px 0; color: #1f2937; font-size: 18px; font-weight: 600;">Transferir Atendimento</h3>
          <p style="margin: 0 0 24px 0; color: #6b7280; font-size: 13px;">Selecione o atendente para transferir esta conversa:</p>
          
          <select id="atendente-destino-select" style="width: 100%; padding: 12px 14px; background: white; border: 1.5px solid #d1d5db; border-radius: 8px; color: #1f2937; margin-bottom: 24px; font-size: 14px; cursor: pointer; transition: all 0.2s;">
            <option value="" style="color: #9ca3af;">✓ Selecione um atendente...</option>
            ${usuariosAtivos.map(u => `<option value="${u.id}">${u.nome} - ${u.cargo}</option>`).join('')}
          </select>

          <div style="display: flex; gap: 12px; justify-content: flex-end;">
            <button onclick="fecharTransferirConversaDialog()" style="background: white; border: 1px solid #e2e8f0; color: #6b7280; padding: 10px 20px; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 500; transition: all 0.2s;" onmouseover="this.style.background='#f9fafb'" onmouseout="this.style.background='white'">Cancelar</button>
            <button onclick="confirmarTransferenciaConversa()" style="background: #4a90e2; border: none; color: white; padding: 10px 24px; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 600; transition: all 0.2s; box-shadow: 0 2px 8px rgba(74, 144, 226, 0.25);" onmouseover="this.style.background='#357abd'" onmouseout="this.style.background='#4a90e2'">Transferir</button>
          </div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', dialogHtml);
    
    const select = document.getElementById('atendente-destino-select');
    select.addEventListener('focus', function() {
      this.style.borderColor = '#4a90e2';
      this.style.boxShadow = '0 0 0 3px rgba(74, 144, 226, 0.1)';
    });
    select.addEventListener('blur', function() {
      this.style.borderColor = '#d1d5db';
      this.style.boxShadow = 'none';
    });
  } catch (error) {
    console.error('Erro ao abrir diálogo de transferência:', error);
    mostrarToast('error', 'Erro', 'Não foi possível carregar a lista de atendentes');
  }
}

function fecharTransferirConversaDialog() {
  const dialog = document.getElementById('transferir-conversa-dialog');
  if (dialog) {
    dialog.remove();
  }
}

// ========== SISTEMA DE NOTIFICAÇÕES TOAST ==========
function mostrarToast(tipo, titulo, mensagem, duracao = 5000, detalhesExtras = null) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  
  const toastId = `toast-${Date.now()}`;
  const iconMap = {
    success: '✅',
    error: '❌',
    info: 'ℹ️',
    warning: '⚠️'
  };
  
  const toastHtml = `
    <div class="toast ${tipo}" id="${toastId}">
      <div class="toast-icon">${iconMap[tipo] || 'ℹ️'}</div>
      <div class="toast-content">
        <div class="toast-title">${titulo}</div>
        <div class="toast-message">${mensagem}</div>
        ${detalhesExtras || ''}
      </div>
      <button class="toast-close" onclick="fecharToast('${toastId}')">×</button>
    </div>
  `;
  
  container.insertAdjacentHTML('beforeend', toastHtml);
  
  setTimeout(() => {
    fecharToast(toastId);
  }, duracao);
}

function mostrarToastTransferencia(de, para, clienteNome) {
  const detalhes = `
    <div class="toast-transfer">
      <div class="toast-user">
        <div class="toast-user-avatar">${de ? de.charAt(0).toUpperCase() : '?'}</div>
        <span>${de || 'Sem atribuição'}</span>
      </div>
      <div class="toast-arrow">→</div>
      <div class="toast-user">
        <div class="toast-user-avatar">${para ? para.charAt(0).toUpperCase() : '?'}</div>
        <span>${para || 'Sem atribuição'}</span>
      </div>
    </div>
  `;
  
  mostrarToast(
    'success', 
    'Conversa Transferida', 
    `Cliente: ${clienteNome}`,
    6000,
    detalhes
  );
}

function fecharToast(toastId) {
  const toast = document.getElementById(toastId);
  if (toast) {
    toast.classList.add('removing');
    setTimeout(() => {
      toast.remove();
    }, 300);
  }
}

async function confirmarTransferenciaConversa() {
  try {
    const atendenteDestinoId = document.getElementById('atendente-destino-select').value;
    const selectElement = document.getElementById('atendente-destino-select');
    
    if (!atendenteDestinoId) {
      mostrarToast('warning', 'Atenção', 'Selecione um atendente para transferir');
      return;
    }

    const atendenteDestinoNome = selectElement.options[selectElement.selectedIndex].text;
    const atendenteAnteriorNome = conversaAtiva.atendente_nome || 'Sem atribuição';
    const clienteNome = conversaAtiva.pessoa_nome || conversaAtiva.numero_whatsapp;

    const response = await fetch(`/api/whatsapp/conversas/${conversaAtiva.id}/transferir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ atendenteId: atendenteDestinoId })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao transferir atendimento');
    }

    const data = await response.json();
    
    const atendenteNome = document.getElementById('chat-atendente-nome');
    if (atendenteNome) {
      atendenteNome.textContent = data.conversa.atendente_nome || 'Sem atribuição';
    }
    
    const atendenteInfo = document.getElementById('chat-atendente-info');
    if (atendenteInfo && data.conversa.atendente_nome) {
      atendenteInfo.style.background = '#e6f7ff';
      atendenteInfo.style.color = '#2d3748';
    }

    await carregarConversas();
    
    // Recarregar histórico de transferências
    if (typeof window.carregarHistoricoTransferencias === 'function') {
      await window.carregarHistoricoTransferencias(conversaAtiva.id);
    }
    
    mostrarToastTransferencia(atendenteAnteriorNome, atendenteDestinoNome, clienteNome);
    fecharTransferirConversaDialog();
  } catch (error) {
    console.error('Erro ao transferir atendimento:', error);
    mostrarToast('error', 'Erro ao Transferir', error.message);
  }
}

async function resolverConversa() {
  if (!conversaAtiva) return;
  
  if (!confirm('✅ Deseja marcar esta conversa como resolvida?\n\nA conversa será removida da fila ativa e poderá ser reaberta posteriormente.')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/whatsapp/conversas/${conversaAtiva.id}/resolver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include'
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao resolver conversa');
    }

    const data = await response.json();
    
    alert('✅ Conversa resolvida com sucesso!');
    
    conversaAtiva = null;
    document.getElementById('chat-titulo').textContent = 'Selecione uma conversa';
    document.getElementById('chat-subtitulo').textContent = '';
    document.getElementById('btn-resolver').style.display = 'none';
    document.getElementById('btn-reabrir').style.display = 'none';
    document.getElementById('btn-transferir').style.display = 'none';
    if (document.getElementById('painel-info')) {
      document.getElementById('painel-info').style.display = 'none';
    }
    document.getElementById('area-chat').innerHTML = '<div class="chat-empty-state"><div class="empty-icon">💬</div><p>Selecione uma conversa para começar</p></div>';
    
    await carregarConversas();
    
  } catch (error) {
    console.error('Erro ao resolver conversa:', error);
    alert('❌ Erro ao resolver conversa: ' + error.message);
  }
}

async function reabrirConversa() {
  if (!conversaAtiva) return;
  
  if (!confirm('🔄 Deseja reabrir esta conversa?\n\nA conversa voltará para a fila ativa.')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/whatsapp/conversas/${conversaAtiva.id}/reabrir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include'
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao reabrir conversa');
    }

    const data = await response.json();
    
    alert('🔄 Conversa reaberta com sucesso!');
    
    document.getElementById('btn-resolver').style.display = 'inline-block';
    document.getElementById('btn-reabrir').style.display = 'none';
    
    await carregarConversas();
    
  } catch (error) {
    console.error('Erro ao reabrir conversa:', error);
    alert('❌ Erro ao reabrir conversa: ' + error.message);
  }
}

async function toggleNaoRequerResposta() {
  if (!conversaAtiva) return;
  
  try {
    const response = await fetch(`${API_URL}/whatsapp/conversas/${conversaAtiva.id}/nao-requer-resposta`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include'
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao alternar flag');
    }

    const data = await response.json();
    const naoRequer = data.nao_requer_resposta;
    
    const btn = document.getElementById('btn-nao-requer-resposta');
    if (btn) {
      if (naoRequer) {
        btn.innerHTML = '🔔 Requer resposta';
        btn.classList.remove('muted');
        btn.classList.add('active');
        mostrarToast('info', 'Alerta desativado', 'Esta conversa não gerará mais alertas de tempo');
      } else {
        btn.innerHTML = '🔕 Não requer resposta';
        btn.classList.remove('active');
        btn.classList.add('muted');
        mostrarToast('success', 'Alerta ativado', 'Esta conversa voltará a gerar alertas de tempo');
      }
    }
    
    conversaAtiva.nao_requer_resposta = naoRequer;
    
    if (naoRequer) {
      alertasJaExibidos.delete(`${conversaAtiva.id}-30`);
      alertasJaExibidos.delete(`${conversaAtiva.id}-60`);
    }
    
    await carregarConversas();
    
  } catch (error) {
    console.error('Erro ao alternar flag nao_requer_resposta:', error);
    mostrarToast('error', 'Erro', error.message);
  }
}

async function desmarcarPendencia() {
  if (!conversaAtiva) return;
  
  try {
    const response = await fetch(`${API_URL}/whatsapp/conversas/${conversaAtiva.id}/desmarcar-pendencia`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include'
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao desmarcar pendência');
    }

    const data = await response.json();
    
    mostrarToast('success', 'Pendência Desmarcada', 'Conversa marcada como "não precisa resposta"');
    
    // Atualizar estado da conversa
    conversaAtiva.pendente_resposta = false;
    conversaAtiva.pendente_resposta_em = null;
    
    // Ocultar botão
    document.getElementById('btn-desmarcar-pendencia').style.display = 'none';
    
    await carregarConversas();
    
  } catch (error) {
    console.error('Erro ao desmarcar pendência:', error);
    mostrarToast('error', 'Erro', error.message);
  }
}

// Função para cadastrar cliente rapidamente pelo chat
function abrirCadastroRapidoCliente() {
  console.log('🔧 [DEBUG] Abrindo cadastro rápido de cliente...');
  console.log('🔧 [DEBUG] conversaAtiva:', conversaAtiva);
  
  if (!conversaAtiva || !conversaAtiva.conversa) {
    console.error('❌ Nenhuma conversa ativa!');
    alert('Selecione uma conversa primeiro!');
    return;
  }
  
  const conversa = conversaAtiva.conversa;
  console.log('🔧 [DEBUG] Dados da conversa:', conversa);
  
  // Resetar formulário
  pessoaEditandoId = null;
  document.querySelector('#modal-cliente .modal-title').textContent = 'Cadastrar Cliente';
  
  // Preencher com dados da conversa
  document.getElementById('cliente-nome').value = conversa.pessoa_nome || conversa.numero_whatsapp || '';
  document.getElementById('cliente-telefone').value = conversa.numero_whatsapp || '';
  document.getElementById('cliente-email').value = '';
  document.getElementById('cliente-cpf').value = '';
  document.getElementById('cliente-data-nasc').value = '';
  document.getElementById('cliente-endereco').value = '';
  
  // Marcar que veio do chat para vincular após salvar
  window.cadastroVeioDoChat = true;
  window.conversaParaVincular = conversaAtiva.id;
  
  console.log('✅ Abrindo modal de cadastro...');
  
  // Abrir modal com z-index alto para aparecer sobre o WhatsApp
  const modalCliente = document.getElementById('modal-cliente');
  if (modalCliente) {
    modalCliente.style.display = 'flex';
    modalCliente.style.zIndex = '10000'; // Z-index alto para sobrepor o módulo WhatsApp
    console.log('✅ Modal exibido com display:', modalCliente.style.display, 'z-index:', modalCliente.style.zIndex);
  } else {
    console.error('❌ Modal #modal-cliente não encontrado no DOM!');
  }
}

// Função para salvar contato compartilhado como cliente
async function salvarContatoComoCliente(nome, telefone, email) {
  try {
    console.log('💾 [DEBUG] Salvando contato como cliente:', { nome, telefone, email });
    
    // Verificar se já existe cliente com este telefone
    const responseVerificar = await fetch(`${API_URL}/pessoas?telefone=${encodeURIComponent(telefone)}`, {
      credentials: 'include'
    });
    
    const clientes = await responseVerificar.json();
    
    if (clientes && clientes.length > 0) {
      mostrarToast('warning', 'Cliente Já Existe', `Cliente com telefone ${telefone} já está cadastrado como: ${clientes[0].nome}`);
      return;
    }
    
    // Preparar dados do cliente
    const dadosCliente = {
      nome: nome,
      telefone: telefone,
      email: email || ''
    };
    
    // Salvar cliente
    const response = await fetch(`${API_URL}/pessoas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(dadosCliente)
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao salvar cliente');
    }
    
    const novoCliente = await response.json();
    console.log('✅ Cliente salvo:', novoCliente);
    
    // Vincular à conversa atual se houver
    if (conversaAtiva && conversaAtiva.id) {
      const responseVincular = await fetch(`${API_URL}/whatsapp/conversas/${conversaAtiva.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ pessoa_id: novoCliente.id })
      });
      
      if (responseVincular.ok) {
        console.log('✅ Cliente vinculado à conversa');
        conversaAtiva.conversa.pessoa_id = novoCliente.id;
        conversaAtiva.conversa.pessoa_nome = novoCliente.nome;
        
        // Atualizar painel de informações
        const infoNome = document.getElementById('info-nome');
        if (infoNome) infoNome.textContent = novoCliente.nome;
        
        // Atualizar título do chat
        const chatTitulo = document.getElementById('chat-titulo');
        if (chatTitulo) chatTitulo.textContent = novoCliente.nome;
        
        // Mostrar botão de editar e esconder botão de cadastrar
        const btnCadastrar = document.getElementById('btn-cadastrar-cliente-chat');
        const btnEditar = document.getElementById('btn-editar-cliente-chat');
        if (btnCadastrar) btnCadastrar.style.display = 'none';
        if (btnEditar) btnEditar.style.display = 'inline-block';
      }
    }
    
    mostrarToast('success', 'Cliente Salvo', `${nome} foi cadastrado com sucesso!`);
    
    // Recarregar lista de conversas para atualizar os nomes
    await carregarConversas();
    
  } catch (error) {
    console.error('❌ Erro ao salvar cliente:', error);
    mostrarToast('error', 'Erro', error.message || 'Erro ao salvar cliente');
  }
}

// ========== VINCULAR RESERVAS À CONVERSA ==========

let vendaSelecionadaParaVincular = null;

async function abrirVincularReserva() {
  if (!conversaAtiva) {
    alert('Selecione uma conversa primeiro!');
    return;
  }

  vendaSelecionadaParaVincular = null;
  document.getElementById('lista-vendas-pessoa').innerHTML = '';
  
  // Carregar clientes
  await carregarClientesParaVinculo();
  
  // Abrir modal
  document.getElementById('modal-vincular-reserva').style.display = 'flex';
}

async function carregarClientesParaVinculo() {
  try {
    const response = await fetch(`${API_URL}/pessoas`, {
      credentials: 'include'
    });
    const pessoas = await response.json();
    
    const select = document.getElementById('select-pessoa-reserva');
    select.innerHTML = '<option value="">Selecione um cliente...</option>';
    
    pessoas.forEach(pessoa => {
      const option = document.createElement('option');
      option.value = pessoa.id;
      option.textContent = pessoa.nome;
      select.appendChild(option);
    });
    
    // Evento de mudança
    select.onchange = async () => {
      if (select.value) {
        await carregarVendasDaPessoa(select.value);
      } else {
        document.getElementById('lista-vendas-pessoa').innerHTML = '';
        vendaSelecionadaParaVincular = null;
      }
    };
  } catch (error) {
    console.error('Erro ao carregar clientes:', error);
  }
}

async function carregarVendasDaPessoa(pessoaId) {
  try {
    const response = await fetch(`${API_URL}/vendas?pagante_id=${pessoaId}`, {
      credentials: 'include'
    });
    const vendas = await response.json();
    
    const listaDiv = document.getElementById('lista-vendas-pessoa');
    
    if (vendas.length === 0) {
      listaDiv.innerHTML = '<p style="text-align: center; color: #718096; padding: 20px;">Nenhuma reserva encontrada para este cliente</p>';
      return;
    }
    
    listaDiv.innerHTML = '<h4 style="margin-bottom: 12px; font-size: 14px; color: #2d3748;">Selecione uma reserva:</h4>';
    
    vendas.forEach(venda => {
      const vendaCard = document.createElement('div');
      vendaCard.style.cssText = 'padding: 12px; border: 2px solid #e2e8f0; border-radius: 8px; margin-bottom: 8px; cursor: pointer; transition: all 0.2s;';
      vendaCard.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <div style="font-weight: 600; color: #2d3748;">Reserva #${venda.numero_venda}</div>
            <div style="font-size: 12px; color: #718096;">Valor: R$ ${parseFloat(venda.total_venda || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</div>
            <div style="font-size: 12px; color: #718096;">Data: ${venda.data_venda ? new Date(venda.data_venda).toLocaleDateString('pt-BR') : '-'}</div>
          </div>
          <div style="width: 20px; height: 20px; border: 2px solid #cbd5e0; border-radius: 50%;"></div>
        </div>
      `;
      
      vendaCard.onclick = () => {
        // Remover seleção anterior
        listaDiv.querySelectorAll('div[style*="cursor: pointer"]').forEach(card => {
          card.style.border = '2px solid #e2e8f0';
          card.querySelector('div[style*="border-radius: 50%"]').innerHTML = '';
        });
        
        // Marcar como selecionado
        vendaCard.style.border = '2px solid #805ad5';
        vendaCard.querySelector('div[style*="border-radius: 50%"]').innerHTML = '✓';
        vendaCard.querySelector('div[style*="border-radius: 50%"]').style.background = '#805ad5';
        vendaCard.querySelector('div[style*="border-radius: 50%"]').style.color = 'white';
        vendaCard.querySelector('div[style*="border-radius: 50%"]').style.display = 'flex';
        vendaCard.querySelector('div[style*="border-radius: 50%"]').style.alignItems = 'center';
        vendaCard.querySelector('div[style*="border-radius: 50%"]').style.justifyContent = 'center';
        
        vendaSelecionadaParaVincular = venda;
      };
      
      listaDiv.appendChild(vendaCard);
    });
  } catch (error) {
    console.error('Erro ao carregar vendas:', error);
  }
}

function alterarTipoVinculoReserva() {
  const tipo = document.getElementById('tipo-vinculo-reserva').value;
  
  if (tipo === 'pessoa') {
    document.getElementById('vinculo-por-pessoa').style.display = 'block';
    document.getElementById('vinculo-por-reserva').style.display = 'none';
  } else {
    document.getElementById('vinculo-por-pessoa').style.display = 'none';
    document.getElementById('vinculo-por-reserva').style.display = 'block';
    document.getElementById('lista-vendas-pessoa').innerHTML = '';
  }
  
  vendaSelecionadaParaVincular = null;
}

async function vincularReservaSelecionada() {
  const tipo = document.getElementById('tipo-vinculo-reserva').value;
  let vendaId = null;
  
  if (tipo === 'pessoa') {
    if (!vendaSelecionadaParaVincular) {
      alert('Selecione uma reserva para vincular');
      return;
    }
    vendaId = vendaSelecionadaParaVincular.id;
  } else {
    const numeroReserva = document.getElementById('input-numero-reserva').value.trim();
    if (!numeroReserva) {
      alert('Digite o número da reserva');
      return;
    }
    
    // Buscar venda pelo número
    try {
      const response = await fetch(`${API_URL}/vendas?numero=${numeroReserva}`, {
        credentials: 'include'
      });
      const vendas = await response.json();
      
      if (vendas.length === 0) {
        alert('Reserva não encontrada');
        return;
      }
      
      vendaId = vendas[0].id;
    } catch (error) {
      alert('Erro ao buscar reserva: ' + error.message);
      return;
    }
  }
  
  // Vincular
  try {
    const response = await fetch(`${API_URL}/whatsapp/conversas/${conversaAtiva.id}/vincular-venda`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ vendaId })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao vincular reserva');
    }
    
    alert('✅ Reserva vinculada com sucesso!');
    fecharModal('modal-vincular-reserva');
    await carregarReservasVinculadas();
  } catch (error) {
    alert('❌ Erro ao vincular reserva: ' + error.message);
  }
}

async function carregarReservasVinculadas() {
  if (!conversaAtiva) return;
  
  try {
    const response = await fetch(`${API_URL}/whatsapp/conversas/${conversaAtiva.id}/vendas`, {
      credentials: 'include'
    });
    const vendas = await response.json();
    
    const secao = document.getElementById('secao-reservas-vinculadas');
    const lista = document.getElementById('lista-reservas-vinculadas');
    
    if (vendas.length === 0) {
      secao.style.display = 'none';
      return;
    }
    
    secao.style.display = 'block';
    lista.innerHTML = '';
    
    vendas.forEach(venda => {
      const card = document.createElement('div');
      card.style.cssText = 'padding: 12px; background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 8px;';
      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
          <div>
            <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">Reserva #${venda.numero_venda}</div>
            <div style="font-size: 12px; color: #718096;">R$ ${parseFloat(venda.total_venda || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</div>
          </div>
          <button onclick="desvincularReserva(${venda.id})" style="background: #f56565; color: white; border: none; padding: 4px 8px; border-radius: 4px; font-size: 11px; cursor: pointer;">
            ✕ Remover
          </button>
        </div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
          <button onclick="irParaReserva(${venda.id})" style="flex: 1; background: #4299e1; color: white; border: none; padding: 6px; border-radius: 6px; font-size: 12px; cursor: pointer;">
            📋 Ir para Reserva
          </button>
          <button onclick="verAnexosReserva(${venda.id})" style="flex: 1; background: #48bb78; color: white; border: none; padding: 6px; border-radius: 6px; font-size: 12px; cursor: pointer;">
            📎 Ver Anexos
          </button>
        </div>
      `;
      lista.appendChild(card);
    });
  } catch (error) {
    console.error('Erro ao carregar reservas vinculadas:', error);
  }
}

async function desvincularReserva(vendaId) {
  if (!confirm('Deseja remover o vínculo com esta reserva?')) return;
  
  try {
    const response = await fetch(`${API_URL}/whatsapp/conversas/${conversaAtiva.id}/desvincular-venda/${vendaId}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao desvincular');
    
    alert('✅ Reserva desvinculada!');
    await carregarReservasVinculadas();
  } catch (error) {
    alert('❌ Erro: ' + error.message);
  }
}

function irParaReserva(vendaId) {
  // Fechar módulo WhatsApp e ir para vendas
  pararPolling();
  document.getElementById('whatsapp-360-page').classList.add('page-hidden');
  
  // Abrir página de vendas
  showPage('vendas-page');
  
  // Buscar e abrir a venda
  setTimeout(() => {
    editarVenda(vendaId);
  }, 500);
}

async function verAnexosReserva(vendaId) {
  // Implementar visualização de anexos
  alert('🚧 Funcionalidade em desenvolvimento - Ver anexos da reserva #' + vendaId);
}

// ✅ FUNÇÃO: Abrir/fechar menu dropdown de conversa
window.toggleMenuConversa = function(conversaId) {
  const menu = document.getElementById(`menu-conversa-${conversaId}`);
  if (!menu) return;
  
  const todosMenus = document.querySelectorAll('.conversa-dropdown-menu');
  todosMenus.forEach(m => {
    if (m.id !== `menu-conversa-${conversaId}`) {
      m.style.display = 'none';
    }
  });
  
  menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
};

window.fecharMenuConversa = function(conversaId) {
  const menu = document.getElementById(`menu-conversa-${conversaId}`);
  if (menu) {
    menu.style.display = 'none';
  }
};

document.addEventListener('click', function(event) {
  if (!event.target.closest('.conversa-menu-wrapper')) {
    const todosMenus = document.querySelectorAll('.conversa-dropdown-menu');
    todosMenus.forEach(m => m.style.display = 'none');
  }
});

// ✅ FUNÇÃO: Fixar/desfixar conversa
async function toggleFixarConversa(conversaId, fixar) {
  try {
    const response = await fetch(`/api/whatsapp/conversas/${conversaId}/fixar`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ fixar })
    });
    
    if (!response.ok) throw new Error('Erro ao fixar conversa');
    
    const data = await response.json();
    
    // Atualizar em memória
    const index = todasConversas.findIndex(c => c.id === conversaId);
    if (index !== -1) {
      todasConversas[index].fixada = fixar;
      todasConversas[index].fixada_por_mim = fixar;
      todasConversas[index].fixada_em = fixar ? new Date().toISOString() : null;
    }
    
    // Re-renderizar
    renderizarListaConversas();
    
  } catch (error) {
    console.error('Erro ao fixar conversa:', error);
    alert('Erro ao fixar conversa: ' + error.message);
  }
}

// ✅ FUNÇÃO: Marcar/desmarcar conversa como não lida
async function toggleMarcarNaoLida(conversaId) {
  try {
    const response = await fetch(`/api/whatsapp/conversas/${conversaId}/marcar-nao-lida`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao marcar como não lida');
    
    const data = await response.json();
    
    // Atualizar em memória
    const index = todasConversas.findIndex(c => c.id === conversaId);
    if (index !== -1) {
      todasConversas[index].marcada_nao_lida = data.marcada_nao_lida;
    }
    
    // Re-renderizar
    renderizarListaConversas();
    
  } catch (error) {
    console.error('Erro ao marcar como não lida:', error);
    alert('Erro ao marcar conversa: ' + error.message);
  }
}

// ✅ FUNÇÃO: Excluir conversa (apenas diretores)
async function excluirConversa(conversaId) {
  if (usuarioLogado?.cargo !== 'diretor') {
    alert('Apenas diretores podem excluir conversas');
    return;
  }
  
  if (!confirm('Deseja realmente excluir esta conversa? Esta ação não pode ser desfeita.')) {
    return;
  }
  
  try {
    const response = await fetch(`/api/whatsapp/conversas/${conversaId}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao excluir conversa');
    
    // Remover da memória
    todasConversas = todasConversas.filter(c => c.id !== conversaId);
    
    // Se era a conversa ativa, limpar
    if (conversaAtiva && conversaAtiva.id === conversaId) {
      conversaAtiva = null;
      document.getElementById('chat-titulo').textContent = 'Selecione uma conversa';
      document.getElementById('chat-subtitulo').textContent = '';
      document.getElementById('btn-resolver').style.display = 'none';
      document.getElementById('btn-transferir').style.display = 'none';
      document.getElementById('painel-info').style.display = 'none';
      document.getElementById('area-chat').innerHTML = '<p style="text-align: center; color: #888; padding: 40px 0;">Selecione uma conversa para iniciar</p>';
    }
    
    // Re-renderizar
    renderizarListaConversas();
    
    alert('Conversa excluída com sucesso');
    
  } catch (error) {
    console.error('Erro ao excluir conversa:', error);
    alert('Erro ao excluir conversa: ' + error.message);
  }
}

// Função removida - não é mais necessária

function criarVendaDoAtendimento() {
  showPage('nova-venda');
  document.body.classList.remove('mode-atendimento');
}

function toggleAtendimentoMenu() {
  const container = document.getElementById('whatsapp-container-main');
  const icon = document.getElementById('menu-toggle-icon');
  
  if (container.classList.contains('menu-collapsed')) {
    container.classList.remove('menu-collapsed');
    icon.textContent = '☰';
  } else {
    container.classList.add('menu-collapsed');
    icon.textContent = '→';
  }
}

let filtroAtivo = 'todas';

function filtrarConversas(filtro) {
  const menuItems = document.querySelectorAll('.atendimento-menu-item');
  menuItems.forEach(item => item.classList.remove('active'));
  event.currentTarget.classList.add('active');
  
  filtroAtivo = filtro;
  console.log('Filtrar conversas por:', filtro);
  
  carregarConversas();
}

function abrirRelatorioAtendimento() {
  alert('Relatório de Atendimento - Em desenvolvimento');
}

let mediaRecorder = null;
let audioChunks = [];
let audioBlob = null;
let isRecording = false;
let enviandoAudio = false;

function mostrarErroWhatsAppDetalhado(detalhes) {
  const html = `
    <div style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.7); z-index: 10000; display: flex; align-items: center; justify-content: center; padding: 20px;" onclick="this.remove()">
      <div style="background: white; border-radius: 16px; max-width: 500px; width: 100%; max-height: 80vh; overflow-y: auto; box-shadow: 0 20px 60px rgba(0,0,0,0.3);" onclick="event.stopPropagation()">
        
        <!-- Header -->
        <div style="background: linear-gradient(135deg, #f56565 0%, #e53e3e 100%); padding: 24px; border-radius: 16px 16px 0 0;">
          <div style="display: flex; justify-content: space-between; align-items: start;">
            <div>
              <div style="font-size: 24px; margin-bottom: 4px;">⚠️</div>
              <h3 style="margin: 0; color: white; font-size: 18px; font-weight: 600;">${detalhes.titulo}</h3>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.9); font-size: 14px;">Código: ${detalhes.codigo}</p>
            </div>
            <button onclick="this.closest('[style*=fixed]').remove()" style="background: rgba(255,255,255,0.2); border: none; color: white; width: 32px; height: 32px; border-radius: 50%; cursor: pointer; font-size: 20px; display: flex; align-items: center; justify-content: center;">×</button>
          </div>
        </div>

        <!-- Corpo -->
        <div style="padding: 24px;">
          <p style="margin: 0 0 20px 0; color: #2d3748; font-size: 15px; line-height: 1.6;">${detalhes.mensagem}</p>
          
          ${detalhes.causas && detalhes.causas.length > 0 ? `
            <div style="margin-bottom: 20px;">
              <h4 style="margin: 0 0 12px 0; color: #2d3748; font-size: 14px; font-weight: 600;">📋 Possíveis Causas:</h4>
              <ul style="margin: 0; padding-left: 20px; color: #4a5568; font-size: 14px; line-height: 1.8;">
                ${detalhes.causas.map(causa => `<li>${causa}</li>`).join('')}
              </ul>
            </div>
          ` : ''}

          ${detalhes.sugestoes && detalhes.sugestoes.length > 0 ? `
            <div style="margin-bottom: 20px;">
              <h4 style="margin: 0 0 12px 0; color: #2d3748; font-size: 14px; font-weight: 600;">💡 Sugestões:</h4>
              <ul style="margin: 0; padding-left: 20px; color: #4a5568; font-size: 14px; line-height: 1.8;">
                ${detalhes.sugestoes.map(sugestao => `<li>${sugestao}</li>`).join('')}
              </ul>
            </div>
          ` : ''}

          <!-- Ações -->
          <div style="display: flex; gap: 12px; margin-top: 24px;">
            ${detalhes.acao === 'marcar_invalido' ? `
              <button onclick="marcarNumeroInvalido(); this.closest('[style*=fixed]').remove();" style="flex: 1; background: #f56565; color: white; border: none; padding: 12px 16px; border-radius: 8px; font-size: 14px; font-weight: 500; cursor: pointer;">
                ❌ Marcar como Inválido
              </button>
            ` : ''}
            ${detalhes.acao === 'usar_template' ? `
              <button onclick="abrirSeletorTemplates(); this.closest('[style*=fixed]').remove();" style="flex: 1; background: #48bb78; color: white; border: none; padding: 12px 16px; border-radius: 8px; font-size: 14px; font-weight: 500; cursor: pointer;">
                📋 Usar Template
              </button>
            ` : ''}
            <button onclick="this.closest('[style*=fixed]').remove()" style="flex: 1; background: #e2e8f0; color: #2d3748; border: none; padding: 12px 16px; border-radius: 8px; font-size: 14px; font-weight: 500; cursor: pointer;">
              OK, Entendi
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
  
  document.body.insertAdjacentHTML('beforeend', html);
}

function marcarNumeroInvalido() {
  if (!conversaAtiva) return;
  
  const confirmacao = confirm(`Deseja marcar o número ${conversaAtiva.numeroWhatsapp} como inválido?\n\nIsso adicionará uma observação na conversa.`);
  
  if (confirmacao) {
    // Adicionar nota interna na conversa
    const nota = `⚠️ NÚMERO MARCADO COMO INVÁLIDO - ${new Date().toLocaleString('pt-BR')}`;
    mostrarToast('warning', 'Número Marcado', 'Este número foi marcado como inválido');
    
    // Aqui você pode adicionar lógica para salvar isso no banco se necessário
    console.log('Número marcado como inválido:', conversaAtiva.numeroWhatsapp);
  }
}

async function enviarMensagem() {
  console.log('🚀 [DEBUG] enviarMensagem() chamada');
  
  const textarea = document.getElementById('mensagem-texto');
  const mensagem = textarea.value.trim();
  const btnEnviar = document.querySelector('.input-btn-send');
  
  console.log('📋 [DEBUG] conversaAtiva:', conversaAtiva);
  console.log('📋 [DEBUG] janela24hExpirada:', conversaAtiva?.janela24hExpirada);
  console.log('📋 [DEBUG] mensagem:', mensagem);
  console.log('📋 [DEBUG] btnEnviar.disabled:', btnEnviar?.disabled);
  
  if (!conversaAtiva || !conversaAtiva.numeroWhatsapp) {
    console.log('❌ [DEBUG] Sem conversa ativa');
    mostrarToast('warning', 'Atenção', 'Selecione uma conversa primeiro');
    return;
  }
  
  // BLOQUEIO: Verificar se janela de 24h expirou
  if (conversaAtiva.janela24hExpirada === true) {
    console.log('❌ [DEBUG] Janela 24h expirada, bloqueando envio');
    mostrarToast('error', 'Janela de 24h Expirada', 
      'Não é possível enviar mensagens normais. Clique no botão 📋 verde pulsando para usar mensagens template aprovadas.');
    return;
  }
  
  if (!mensagem && anexosSelecionados.length === 0) {
    console.log('❌ [DEBUG] Mensagem vazia, cancelando envio');
    return;
  }
  
  if (btnEnviar && btnEnviar.disabled) {
    console.log('⚠️ [DEBUG] Botão já está desabilitado, bloqueando envio duplicado');
    return;
  }
  
  console.log('✅ [DEBUG] Todas as validações passaram, prosseguindo com envio...');
  
  console.log('📤 [DEBUG] Enviando mensagem:', mensagem);
  
  // 🛡️ Bloquear polling durante envio
  enviandoMensagem = true;
  
  const textoOriginalBtn = btnEnviar ? btnEnviar.innerHTML : '📤';
  if (btnEnviar) {
    btnEnviar.disabled = true;
    btnEnviar.innerHTML = '<span style="display: inline-block; animation: spin 1s linear infinite;">⏳</span>';
    btnEnviar.style.opacity = '0.6';
    btnEnviar.style.cursor = 'not-allowed';
  }
  
  try {
    if (anexosSelecionados.length > 0) {
      console.log(`📎 Enviando ${anexosSelecionados.length} anexo(s)...`);
      
      let contador = 0;
      for (const file of anexosSelecionados) {
        contador++;
        console.log(`📤 [${contador}/${anexosSelecionados.length}] Enviando: ${file.name} (${(file.size / 1024).toFixed(2)} KB)`);
        
        const formData = new FormData();
        formData.append('arquivo', file);
        formData.append('numeroWhatsapp', conversaAtiva.numeroWhatsapp);
        
        const response = await fetch('/api/whatsapp/enviar-anexo', {
          method: 'POST',
          credentials: 'include',
          body: formData
        });
        
        if (!response.ok) {
          const error = await response.json();
          console.error(`❌ Erro ao enviar ${file.name}:`, error);
          throw new Error(error.error || 'Erro ao enviar anexo');
        }
        
        console.log(`✅ [${contador}/${anexosSelecionados.length}] ${file.name} enviado com sucesso!`);
      }
      
      console.log(`🎉 Todos os ${anexosSelecionados.length} anexos foram enviados!`);
      
      if (mensagem) {
        const payload = {
          numeroWhatsapp: conversaAtiva.numeroWhatsapp,
          mensagem
        };
        
        // Adicionar contexto se estiver respondendo uma mensagem
        if (window.mensagemSendoRespondida && window.mensagemSendoRespondida.whatsappMessageId) {
          payload.context = {
            message_id: window.mensagemSendoRespondida.whatsappMessageId
          };
        }
        
        const response = await fetch('/api/whatsapp/enviar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload)
        });
        
        if (!response.ok) {
          const error = await response.json();
          const err = new Error(error.error || 'Erro ao enviar mensagem');
          err.detalhes = error.detalhes;
          throw err;
        }
      }
      
      textarea.value = '';
      anexosSelecionados = [];
      mostrarPreviewAnexos();
      
      // Limpar preview de resposta se existir
      if (window.cancelarResposta) {
        window.cancelarResposta();
      }
    } else {
      console.log('💬 Enviando mensagem de texto...');
      
      const payload = {
        numeroWhatsapp: conversaAtiva.numeroWhatsapp,
        mensagem
      };
      
      // Adicionar contexto se estiver respondendo uma mensagem
      if (window.mensagemSendoRespondida && window.mensagemSendoRespondida.whatsappMessageId) {
        payload.context = {
          message_id: window.mensagemSendoRespondida.whatsappMessageId
        };
        console.log('↩️ Enviando resposta citando mensagem:', window.mensagemSendoRespondida.whatsappMessageId);
      }
      
      const response = await fetch('/api/whatsapp/enviar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      
      if (!response.ok) {
        const error = await response.json();
        console.error('❌ [DEBUG] Erro na resposta:', error);
        const err = new Error(error.error || 'Erro ao enviar mensagem');
        err.detalhes = error.detalhes;
        throw err;
      }
      
      const data = await response.json();
      console.log('✅ [DEBUG] Mensagem enviada com sucesso:', data);
      
      // Adicionar feedback instantâneo
      adicionarMensagemNoChat({
        tipo: 'enviada',
        conteudo: mensagem,
        enviado_em: new Date(),
        whatsapp_message_id: data.data?.messages?.[0]?.id || `temp-${Date.now()}`
      });
      
      textarea.value = '';
      
      // Limpar preview de resposta se existir
      if (window.cancelarResposta) {
        window.cancelarResposta();
      }
    }
  } catch (error) {
    console.error('❌ Erro ao enviar:', error);
    
    // Mostrar erro detalhado se disponível
    if (error.detalhes) {
      mostrarErroWhatsAppDetalhado(error.detalhes);
    } else if (error.message && error.message.includes('24 hours')) {
      mostrarToast('error', 'Janela de 24h Expirada', 
        'Use mensagens template aprovadas. Clique no botão 📋 para selecionar um template.');
    } else {
      mostrarToast('error', 'Erro ao Enviar', error.message);
    }
  } finally {
    // 🛡️ Liberar polling novamente
    enviandoMensagem = false;
    
    if (btnEnviar) {
      btnEnviar.disabled = false;
      btnEnviar.innerHTML = textoOriginalBtn;
      btnEnviar.style.opacity = '';
      btnEnviar.style.cursor = '';
    }
  }
}

async function iniciarGravacaoAudio() {
  const btnAudio = document.getElementById('btn-gravar-audio');
  
  if (isRecording) {
    pararGravacao();
    return;
  }
  
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    audioChunks = [];
    
    mediaRecorder.ondataavailable = (event) => {
      audioChunks.push(event.data);
    };
    
    mediaRecorder.onstop = () => {
      audioBlob = new Blob(audioChunks, { type: 'audio/ogg; codecs=opus' });
      mostrarPreviewAudio(audioBlob);
      
      stream.getTracks().forEach(track => track.stop());
    };
    
    mediaRecorder.start();
    isRecording = true;
    
    btnAudio.innerHTML = '<span style="color: #f56565;">⏹</span>';
    btnAudio.title = 'Parar gravação';
    
  } catch (error) {
    console.error('Erro ao acessar microfone:', error);
    alert('Não foi possível acessar o microfone. Verifique as permissões do navegador.');
  }
}

function pararGravacao() {
  console.log('🔵 [DEBUG] pararGravacao() chamada');
  console.log('🔵 [DEBUG] mediaRecorder:', mediaRecorder);
  console.log('🔵 [DEBUG] isRecording:', isRecording);
  
  if (mediaRecorder && isRecording) {
    console.log('🔵 [DEBUG] Parando gravação...');
    mediaRecorder.stop();
    isRecording = false;
    
    const btnAudio = document.getElementById('btn-gravar-audio');
    btnAudio.innerHTML = '<span>🎤</span>';
    btnAudio.title = 'Gravar áudio';
  } else {
    console.log('❌ [DEBUG] Não pode parar - mediaRecorder ou isRecording inválido');
  }
}

function mostrarPreviewAudio(blob) {
  console.log('🔵 [DEBUG] mostrarPreviewAudio() chamada');
  console.log('🔵 [DEBUG] blob:', blob);
  console.log('🔵 [DEBUG] blob.size:', blob?.size);
  
  const audioUrl = URL.createObjectURL(blob);
  console.log('🔵 [DEBUG] audioUrl criado:', audioUrl);
  
  const previewHtml = `
    <div id="audio-preview" style="position: fixed; bottom: 80px; left: 50%; transform: translateX(-50%); background: white; padding: 16px 24px; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); z-index: 1000; display: flex; align-items: center; gap: 12px;">
      <span style="font-size: 24px;">🎤</span>
      <audio controls style="max-width: 250px;">
        <source src="${audioUrl}" type="audio/ogg">
      </audio>
      <button onclick="cancelarAudio()" style="background: transparent; border: 1px solid #e2e8f0; color: #718096; padding: 8px 16px; border-radius: 6px; cursor: pointer; font-size: 13px;">
        ✕ Cancelar
      </button>
      <button onclick="enviarAudioGravado()" style="background: #4a90e2; border: none; color: white; padding: 8px 16px; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500;">
        📤 Enviar
      </button>
    </div>
  `;
  
  document.body.insertAdjacentHTML('beforeend', previewHtml);
  console.log('✅ [DEBUG] Preview de áudio inserido no DOM');
}

function cancelarAudio() {
  const preview = document.getElementById('audio-preview');
  if (preview) {
    preview.remove();
  }
  audioBlob = null;
  audioChunks = [];
}

async function enviarAudioGravado() {
  console.log('🔵 [DEBUG] enviarAudioGravado() chamada');
  console.log('🔵 [DEBUG] enviandoAudio:', enviandoAudio);
  console.log('🔵 [DEBUG] audioBlob:', audioBlob);
  console.log('🔵 [DEBUG] conversaAtiva:', conversaAtiva);
  
  if (enviandoAudio) {
    console.log('⚠️ Áudio já está sendo enviado, aguarde...');
    return;
  }
  
  if (!audioBlob) {
    console.error('❌ audioBlob está vazio!');
    alert('Erro: áudio não gravado corretamente');
    return;
  }
  
  if (!conversaAtiva) {
    console.error('❌ Nenhuma conversa selecionada!');
    alert('Selecione uma conversa primeiro');
    return;
  }
  
  enviandoAudio = true;
  
  const btnEnviar = document.querySelector('#audio-preview button[onclick="enviarAudioGravado()"]');
  const textoOriginal = btnEnviar?.innerHTML;
  
  try {
    if (btnEnviar) {
      btnEnviar.disabled = true;
      btnEnviar.innerHTML = '⏳ Enviando...';
    }
    
    const formData = new FormData();
    formData.append('audio', audioBlob, 'audio.ogg');
    formData.append('numeroWhatsapp', conversaAtiva.numeroWhatsapp);
    
    console.log('🎤 Enviando áudio para:', conversaAtiva.numeroWhatsapp);
    console.log('🎤 Tamanho do blob:', audioBlob.size, 'bytes');
    
    const response = await fetch('/api/whatsapp/enviar-audio', {
      method: 'POST',
      credentials: 'include',
      body: formData
    });
    
    console.log('📡 Resposta recebida. Status:', response.status);
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao enviar áudio');
    }
    
    const data = await response.json();
    console.log('✅ Áudio enviado com sucesso!', data);
    
    cancelarAudio();
    
  } catch (error) {
    console.error('❌ Erro ao enviar áudio:', error);
    alert('Erro ao enviar áudio: ' + error.message);
    
    if (btnEnviar) {
      btnEnviar.disabled = false;
      btnEnviar.innerHTML = textoOriginal;
    }
  } finally {
    enviandoAudio = false;
  }
}

let anexosSelecionados = [];

function handleAnexoSelecionado(event) {
  const files = Array.from(event.target.files);
  
  if (files.length === 0) return;
  
  anexosSelecionados = [...anexosSelecionados, ...files];
  mostrarPreviewAnexos();
  
  event.target.value = '';
}

async function handlePasteImagem(event) {
  const items = event.clipboardData?.items;
  if (!items) return;
  
  const imageFiles = [];
  
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    
    if (item.type.startsWith('image/')) {
      const blob = item.getAsFile();
      if (blob) {
        const timestamp = Date.now();
        const extension = blob.type.split('/')[1] || 'png';
        const fileName = `imagem-colada-${timestamp}-${i}.${extension}`;
        const file = new File([blob], fileName, { type: blob.type });
        imageFiles.push(file);
      }
    }
  }
  
  if (imageFiles.length > 0) {
    event.preventDefault();
    anexosSelecionados = [...anexosSelecionados, ...imageFiles];
    mostrarPreviewAnexos();
    mostrarToast('success', 'Imagens Coladas', `${imageFiles.length} imagem(ns) adicionada(s)`);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const mensagemTexto = document.getElementById('mensagem-texto');
  if (mensagemTexto) {
    mensagemTexto.addEventListener('paste', handlePasteImagem);
  }
});

function mostrarPreviewAnexos() {
  const previewContainer = document.getElementById('preview-anexos');
  
  if (anexosSelecionados.length === 0) {
    previewContainer.style.display = 'none';
    return;
  }
  
  previewContainer.style.display = 'flex';
  previewContainer.style.flexDirection = 'row';
  previewContainer.innerHTML = anexosSelecionados.map((file, index) => {
    const isImage = file.type.startsWith('image/');
    const icon = isImage ? '🖼️' : getFileIcon(file.type);
    const preview = isImage ? URL.createObjectURL(file) : null;
    
    return `
      <div style="position: relative; padding: 8px 12px; background: white; border: 1px solid #e2e8f0; border-radius: 8px; display: flex; align-items: center; gap: 8px; min-width: 150px;">
        ${preview ? `<img src="${preview}" style="width: 40px; height: 40px; object-fit: cover; border-radius: 4px;">` : `<span style="font-size: 24px;">${icon}</span>`}
        <div style="flex: 1; min-width: 0;">
          <div style="font-size: 12px; font-weight: 500; color: #2d3748; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${file.name}</div>
          <div style="font-size: 11px; color: #718096;">${formatFileSize(file.size)}</div>
        </div>
        <button onclick="removerAnexoWhatsApp(${index})" style="background: transparent; border: none; color: #f56565; cursor: pointer; font-size: 18px; padding: 0; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center;" title="Remover">×</button>
      </div>
    `;
  }).join('');
}

function getFileIcon(mimeType) {
  if (mimeType.includes('pdf')) return '📄';
  if (mimeType.includes('zip') || mimeType.includes('rar')) return '📦';
  if (mimeType.includes('word') || mimeType.includes('doc')) return '📝';
  if (mimeType.includes('excel') || mimeType.includes('sheet')) return '📊';
  return '📎';
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

window.removerAnexoWhatsApp = function(index) {
  anexosSelecionados.splice(index, 1);
  mostrarPreviewAnexos();
}

function abrirSeletorEmoji() {
  const emojis = [
    '😊', '😂', '❤️', '👍', '👏', '🙏', '✨', '🎉', '🔥', '💯',
    '😍', '🥰', '😘', '😉', '😎', '🤔', '😢', '😭', '😡', '🤗',
    '👋', '✋', '👌', '🙌', '💪', '🎂', '🎁', '⭐', '🌟', '💫',
    '🌈', '☀️', '⛅', '🌙', '💖', '💕', '💗', '💙', '💚', '💛'
  ];
  
  const seletorHtml = `
    <div id="emoji-selector" style="position: fixed; bottom: 80px; left: 50%; transform: translateX(-50%); background: white; padding: 16px; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); z-index: 1000; max-width: 400px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
        <h4 style="margin: 0; font-size: 14px; color: #2d3748;">Selecionar Emoji</h4>
        <button onclick="fecharSeletorEmoji()" style="background: transparent; border: none; color: #718096; cursor: pointer; font-size: 20px; padding: 0;">×</button>
      </div>
      <div style="display: grid; grid-template-columns: repeat(10, 1fr); gap: 4px;">
        ${emojis.map(emoji => `
          <button onclick="inserirEmoji('${emoji}')" style="background: transparent; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; cursor: pointer; font-size: 20px; transition: all 0.2s;" onmouseover="this.style.background='#f7fafc'" onmouseout="this.style.background='transparent'">
            ${emoji}
          </button>
        `).join('')}
      </div>
    </div>
  `;
  
  const existente = document.getElementById('emoji-selector');
  if (existente) {
    existente.remove();
    return;
  }
  
  document.body.insertAdjacentHTML('beforeend', seletorHtml);
}

function fecharSeletorEmoji() {
  const selector = document.getElementById('emoji-selector');
  if (selector) {
    selector.remove();
  }
}

function inserirEmoji(emoji) {
  const textarea = document.getElementById('mensagem-texto');
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const text = textarea.value;
  
  textarea.value = text.substring(0, start) + emoji + text.substring(end);
  textarea.focus();
  textarea.setSelectionRange(start + emoji.length, start + emoji.length);
  
  fecharSeletorEmoji();
}

function formatarTelefoneNovaConversa(input) {
  let valor = input.value.replace(/\D/g, '');
  
  if (valor.length <= 10) {
    // Formato: (00) 0000-0000
    valor = valor.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, '($1) $2-$3');
  } else {
    // Formato: (00) 00000-0000
    valor = valor.replace(/^(\d{2})(\d{5})(\d{0,4}).*/, '($1) $2-$3');
  }
  
  input.value = valor;
}

async function abrirNovaConversa() {
  // Buscar templates aprovados do WhatsApp Business API (Facebook)
  let templatesWhatsApp = [];
  
  try {
    const response = await fetch('/api/whatsapp/templates', {
      credentials: 'include'
    });
    
    if (response.ok) {
      const data = await response.json();
      templatesWhatsApp = data.templates || [];
      console.log('📋 Templates WhatsApp carregados:', templatesWhatsApp.length);
    } else {
      console.warn('⚠️ Não foi possível carregar templates do WhatsApp');
    }
  } catch (error) {
    console.error('❌ Erro ao carregar templates WhatsApp:', error);
  }
  
  const formHtml = `
    <div id="modal-nova-conversa" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 2000; display: flex; align-items: center; justify-content: center;">
      <div style="background: white; border-radius: 12px; padding: 24px; max-width: 450px; width: 90%; box-shadow: 0 8px 24px rgba(0,0,0,0.2);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
          <h3 style="margin: 0; font-size: 18px; color: #2d3748;">Nova Conversa</h3>
          <button onclick="fecharModalNovaConversa()" style="background: transparent; border: none; color: #718096; cursor: pointer; font-size: 24px; padding: 0; width: 32px; height: 32px;">×</button>
        </div>
        
        <form id="form-nova-conversa" onsubmit="criarNovaConversa(event)" style="display: flex; flex-direction: column; gap: 16px;">
          <div>
            <label style="display: block; margin-bottom: 6px; font-size: 13px; color: #2d3748; font-weight: 500;">Nome do Cliente *</label>
            <input type="text" id="novo-cliente-nome" required style="width: 100%; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 13px; box-sizing: border-box;" placeholder="Digite o nome completo">
          </div>
          
          <div>
            <label style="display: block; margin-bottom: 6px; font-size: 13px; color: #2d3748; font-weight: 500;">Telefone (WhatsApp) *</label>
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
              <select id="novo-cliente-ddi" style="padding: 10px 8px; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 13px; background: white; cursor: pointer; width: 110px; flex-shrink: 0;">
                <option value="55">🇧🇷 +55</option>
                <option value="1">🇺🇸 +1</option>
                <option value="54">🇦🇷 +54</option>
                <option value="56">🇨🇱 +56</option>
                <option value="57">🇨🇴 +57</option>
                <option value="34">🇪🇸 +34</option>
                <option value="33">🇫🇷 +33</option>
                <option value="39">🇮🇹 +39</option>
                <option value="52">🇲🇽 +52</option>
                <option value="595">🇵🇾 +595</option>
                <option value="51">🇵🇪 +51</option>
                <option value="351">🇵🇹 +351</option>
                <option value="44">🇬🇧 +44</option>
                <option value="598">🇺🇾 +598</option>
              </select>
              <input type="tel" id="novo-cliente-telefone" required maxlength="15" style="flex: 1; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 13px; box-sizing: border-box;" placeholder="(00) 00000-0000" oninput="formatarTelefoneNovaConversa(this)">
            </div>
            <div style="background: #edf2f7; padding: 8px 12px; border-radius: 6px; border-left: 3px solid #4a90e2;">
              <p style="margin: 0; font-size: 11px; color: #4a5568; line-height: 1.5;">
                <strong>Formato:</strong> +55 (DDD) Número<br>
                <strong>Exemplo:</strong> +55 (11) 98765-4321
              </p>
            </div>
          </div>
          
          <div>
            <label style="display: block; margin-bottom: 6px; font-size: 13px; color: #2d3748; font-weight: 500;">Linha Telefônica *</label>
            <select id="nova-conversa-phone-number-id" required style="width: 100%; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 13px; box-sizing: border-box; background: white; cursor: pointer;">
              <option value="837596492770358">📞 5472 - +55 64 9 8103-5472</option>
              <option value="823281037535923">📞 1106 - +55 64 9 9291-1106</option>
            </select>
            <div style="background: #edf2f7; padding: 8px 12px; border-radius: 6px; border-left: 3px solid #f97316; margin-top: 8px;">
              <p style="margin: 0; font-size: 11px; color: #4a5568; line-height: 1.5;">
                <strong>🔔 Importante:</strong> Escolha de qual linha telefônica você vai enviar a mensagem.
              </p>
            </div>
          </div>
          
          <div>
            <label style="display: block; margin-bottom: 6px; font-size: 13px; color: #2d3748; font-weight: 500;">Mensagem Pronta (opcional)</label>
            <select id="nova-mensagem-pronta-id" style="width: 100%; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 13px; box-sizing: border-box; background: white; cursor: pointer;" onchange="visualizarMensagemProntaSelecionada()">
            </select>
            <div id="preview-mensagem-pronta" style="margin-top: 8px; padding: 10px; background: #f7fafc; border-radius: 6px; font-size: 12px; color: #4a5568; display: none;"></div>
          </div>
          
          <div style="display: flex; gap: 12px; margin-top: 8px;">
            <button type="button" onclick="fecharModalNovaConversa()" style="flex: 1; background: transparent; border: 1px solid #e2e8f0; color: #718096; padding: 10px 16px; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500;">
              Cancelar
            </button>
            <button type="submit" style="flex: 1; background: #4a90e2; border: none; color: white; padding: 10px 16px; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500;">
              Iniciar Conversa
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
  
  document.body.insertAdjacentHTML('beforeend', formHtml);
  
  window.templatesWhatsAppNovaConversa = templatesWhatsApp;
  
  const selectMensagens = document.getElementById('nova-mensagem-pronta-id');
  
  const optionVazia = document.createElement('option');
  optionVazia.value = '';
  optionVazia.textContent = templatesWhatsApp.length > 0 ? 'Selecione um template do WhatsApp...' : 'Nenhum template disponível';
  selectMensagens.appendChild(optionVazia);
  
  templatesWhatsApp.forEach(template => {
    const option = document.createElement('option');
    option.value = template.name;
    option.textContent = template.name;
    option.dataset.language = template.language || 'pt_BR';
    option.dataset.components = JSON.stringify(template.components || []);
    selectMensagens.appendChild(option);
  });
  
  document.getElementById('novo-cliente-nome').focus();
}

function visualizarMensagemProntaSelecionada() {
  const selectMensagem = document.getElementById('nova-mensagem-pronta-id');
  const previewDiv = document.getElementById('preview-mensagem-pronta');
  
  if (!selectMensagem || !previewDiv) return;
  
  const templateName = selectMensagem.value;
  
  if (!templateName) {
    previewDiv.style.display = 'none';
    return;
  }
  
  const templateSelecionado = window.templatesWhatsAppNovaConversa?.find(t => t.name === templateName);
  
  if (templateSelecionado) {
    previewDiv.innerHTML = '';
    
    const labelPreview = document.createElement('strong');
    labelPreview.textContent = 'Template do WhatsApp:';
    labelPreview.style.color = '#25D366';
    previewDiv.appendChild(labelPreview);
    
    previewDiv.appendChild(document.createElement('br'));
    
    // Mostrar categoria
    const categoria = document.createElement('div');
    categoria.textContent = `📁 Categoria: ${templateSelecionado.category || 'Não especificada'}`;
    categoria.style.fontSize = '11px';
    categoria.style.marginTop = '4px';
    previewDiv.appendChild(categoria);
    
    // Mostrar status
    const status = document.createElement('div');
    status.textContent = `✅ Status: ${templateSelecionado.status || 'APPROVED'}`;
    status.style.fontSize = '11px';
    status.style.color = '#10b981';
    previewDiv.appendChild(status);
    
    previewDiv.style.display = 'block';
  } else {
    previewDiv.style.display = 'none';
  }
}

function fecharModalNovaConversa() {
  const modal = document.getElementById('modal-nova-conversa');
  if (modal) {
    modal.remove();
  }
  delete window.templatesWhatsAppNovaConversa;
}

async function criarNovaConversa(event) {
  console.log('🚀 [DEBUG] criarNovaConversa() chamada', event);
  event.preventDefault();
  
  const nome = document.getElementById('novo-cliente-nome').value.trim();
  const ddi = document.getElementById('novo-cliente-ddi').value;
  const telefone = document.getElementById('novo-cliente-telefone').value.trim();
  const phoneNumberId = document.getElementById('nova-conversa-phone-number-id').value;
  const templateName = document.getElementById('nova-mensagem-pronta-id')?.value || '';
  
  // Montar número completo com DDI (ex: +55 11 99999-9999)
  const telefoneCompleto = `+${ddi} ${telefone}`;
  
  let mensagemInicial = '';
  let templateSelecionado = null;
  
  if (templateName && window.templatesWhatsAppNovaConversa) {
    templateSelecionado = window.templatesWhatsAppNovaConversa.find(t => t.name === templateName);
    if (templateSelecionado) {
      console.log('📋 Template WhatsApp selecionado:', templateSelecionado.name);
    }
  }
  
  console.log('📝 [DEBUG] Dados do formulário:', { nome, ddi, telefone, telefoneCompleto, phoneNumberId, templateName, templateSelecionado });
  
  if (!nome || !telefone || !phoneNumberId) {
    alert('Por favor, preencha todos os campos');
    return;
  }
  
  const btnSubmit = event.target.querySelector('button[type="submit"]');
  const textoOriginal = btnSubmit.innerHTML;
  
  try {
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = '⏳ Criando conversa...';
    
    console.log('📞 Criando nova conversa:', { nome, telefone: telefoneCompleto, phoneNumberId, mensagemInicial });
    
    const response = await fetch('/api/whatsapp/nova-conversa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ nome, telefone: telefoneCompleto, phoneNumberId, mensagemInicial })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      if (data.conversaId) {
        fecharModalNovaConversa();
        await carregarConversas();
        abrirConversa(data.conversaId);
        alert('Atenção: Já existe uma conversa com este número. A conversa foi selecionada.');
      } else {
        throw new Error(data.error || 'Erro ao criar conversa');
      }
      return;
    }
    
    console.log('✅ Conversa criada com sucesso!', data.conversa);
    
    // Se template foi selecionado, enviar via WhatsApp
    if (templateSelecionado) {
      btnSubmit.innerHTML = '📤 Enviando template...';
      console.log('📤 Enviando template WhatsApp:', templateSelecionado.name);
      
      try {
        const templateResponse = await fetch('/api/whatsapp/enviar-template', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            numeroWhatsapp: telefoneCompleto,
            templateName: templateSelecionado.name,
            languageCode: templateSelecionado.language || 'pt_BR',
            components: templateSelecionado.components || []
          })
        });
        
        if (templateResponse.ok) {
          console.log('✅ Template enviado com sucesso!');
        } else {
          const errorData = await templateResponse.json();
          console.warn('⚠️ Erro ao enviar template:', errorData);
          alert('Conversa criada, mas houve erro ao enviar o template: ' + (errorData.error || 'Erro desconhecido'));
        }
      } catch (templateError) {
        console.error('❌ Erro ao enviar template:', templateError);
      }
    }
    
    fecharModalNovaConversa();
    await carregarConversas();
    abrirConversa(data.conversa.id);
    
  } catch (error) {
    console.error('❌ Erro ao criar conversa:', error);
    alert('Erro ao criar nova conversa: ' + error.message);
    btnSubmit.disabled = false;
    btnSubmit.innerHTML = textoOriginal;
  }
}

async function testarCredenciaisWhatsApp() {
  try {
    const response = await fetch('/api/whatsapp/testar-credenciais', {
      credentials: 'include'
    });
    
    const resultado = await response.json();
    
    let mensagem = '🔬 DIAGNÓSTICO DE CREDENCIAIS WHATSAPP\n\n';
    
    if (resultado.diagnostico) {
      const d = resultado.diagnostico;
      
      mensagem += `📋 CONFIGURAÇÃO:\n`;
      mensagem += `• Token: ${d.token_configurado ? '✅ Configurado (' + d.token_primeiros_chars + ')' : '❌ Não configurado'}\n`;
      mensagem += `• Phone ID: ${d.phone_id_configurado ? '✅ ' + d.phone_id : '❌ Não configurado'}\n\n`;
      
      if (d.testes.phone_info) {
        mensagem += `🧪 TESTE DE CONEXÃO:\n`;
        if (d.testes.phone_info.sucesso) {
          const dados = d.testes.phone_info.dados;
          mensagem += `✅ Conexão bem-sucedida!\n`;
          mensagem += `• Número: ${dados.display_phone_number || 'N/A'}\n`;
          mensagem += `• Nome: ${dados.verified_name || 'N/A'}\n`;
          mensagem += `• Qualidade: ${dados.quality_rating || 'N/A'}\n`;
        } else {
          mensagem += `❌ Falha na conexão\n`;
          mensagem += `• Erro: ${d.testes.phone_info.erro}\n`;
          if (d.testes.phone_info.detalhes?.error?.error_user_msg) {
            mensagem += `• Detalhes: ${d.testes.phone_info.detalhes.error.error_user_msg}\n`;
          }
        }
      }
      
      if (!resultado.sucesso) {
        mensagem += `\n⚠️ AÇÃO NECESSÁRIA:\n`;
        mensagem += `1. Verifique se o token não está expirado\n`;
        mensagem += `2. Gere um novo token permanente no Meta Business Manager\n`;
        mensagem += `3. Confirme se o Phone ID está correto\n`;
      }
    }
    
    alert(mensagem);
  } catch (error) {
    alert('❌ Erro ao testar credenciais:\n\n' + error.message);
  }
}

async function abrirSeletorTemplates() {
  if (!conversaAtiva || !conversaAtiva.numeroWhatsapp) {
    mostrarToast('warning', 'Atenção', 'Selecione uma conversa primeiro');
    return;
  }

  try {
    const response = await fetch(`${API_URL}/whatsapp/templates`, {
      credentials: 'include'
    });

    if (!response.ok) {
      throw new Error('Erro ao carregar templates');
    }

    const data = await response.json();
    const templates = data.templates || [];

    if (templates.length === 0) {
      mostrarToast('warning', 'Sem Templates', 'Nenhum template aprovado encontrado. Crie templates no Meta Business Manager.');
      return;
    }

    const templateHtml = `
      <div id="modal-templates" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 2000; display: flex; align-items: center; justify-content: center;">
        <div style="background: white; border-radius: 12px; padding: 24px; max-width: 600px; width: 90%; max-height: 80vh; display: flex; flex-direction: column; box-shadow: 0 8px 24px rgba(0,0,0,0.2);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
            <h3 style="margin: 0; font-size: 18px; color: #2d3748;">📋 Mensagens Template</h3>
            <button onclick="fecharSeletorTemplates()" style="background: transparent; border: none; color: #718096; cursor: pointer; font-size: 24px; padding: 0; width: 32px; height: 32px;">×</button>
          </div>
          
          <p style="margin: 0 0 16px 0; font-size: 12px; color: #718096;">
            Templates pré-aprovados que podem ser enviados a qualquer momento, mesmo fora da janela de 24h.
          </p>
          
          <div style="flex: 1; overflow-y: auto; margin-bottom: 16px;">
            ${templates.map(template => {
              const bodyComponent = template.components?.find(c => c.type === 'BODY');
              const bodyText = bodyComponent?.text || `Template: ${template.name}`;
              const escapedBody = bodyText.replace(/'/g, "\\'").replace(/\n/g, '\\n');
              
              return `
                <div onclick="enviarTemplate('${template.name}', '${template.language}', '${escapedBody}')" style="background: #f7fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 12px; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.background='#edf2f7'; this.style.borderColor='#4a90e2'" onmouseout="this.style.background='#f7fafc'; this.style.borderColor='#e2e8f0'">
                  <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
                    <h4 style="margin: 0; font-size: 14px; color: #2d3748;">${template.name}</h4>
                    <span style="background: #48bb78; color: white; padding: 2px 8px; border-radius: 4px; font-size: 10px; font-weight: 500;">APROVADO</span>
                  </div>
                  <p style="margin: 4px 0 0 0; font-size: 11px; color: #718096;">Categoria: ${template.category || 'N/A'}</p>
                  ${template.components ? `
                    <div style="margin-top: 8px; padding: 8px; background: white; border-radius: 4px; border-left: 3px solid #4a90e2;">
                      ${template.components.map(comp => {
                        if (comp.type === 'BODY') {
                          return `<p style="margin: 0; font-size: 11px; color: #4a5568;">${comp.text || ''}</p>`;
                        }
                        return '';
                      }).join('')}
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', templateHtml);
  } catch (error) {
    console.error('Erro ao carregar templates:', error);
    mostrarToast('error', 'Erro', 'Não foi possível carregar os templates: ' + error.message);
  }
}

function fecharSeletorTemplates() {
  const modal = document.getElementById('modal-templates');
  if (modal) {
    modal.remove();
  }
}

async function enviarTemplate(templateName, language, templateBody) {
  if (!conversaAtiva || !conversaAtiva.numeroWhatsapp) {
    mostrarToast('warning', 'Atenção', 'Selecione uma conversa primeiro');
    return;
  }

  try {
    fecharSeletorTemplates();

    const response = await fetch(`${API_URL}/whatsapp/enviar-template`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        numeroWhatsapp: conversaAtiva.numeroWhatsapp,
        templateName: templateName,
        languageCode: language,
        templateBody: templateBody || `📋 Template: ${templateName}`
      })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao enviar template');
    }

    const data = await response.json();
    
    mostrarToast('success', 'Template Enviado', `Template enviado com sucesso!`);
    
    // Recarregar mensagens
    if (conversaAtiva.id) {
      await abrirConversa(conversaAtiva.id);
    }
  } catch (error) {
    console.error('Erro ao enviar template:', error);
    mostrarToast('error', 'Erro ao Enviar', error.message);
  }
}

function abrirRegistroWhatsApp() {
  document.getElementById('modal-registro-whatsapp').style.display = 'flex';
  mostrarTabRegistro('direto');
}

async function abrirConfiguracoesAtendimento() {
  try {
    console.log('🔧 Buscando configuração de distribuição automática...');
    const response = await fetch(`${API_URL}/whatsapp/config/distribuicao_automatica`, {
      credentials: 'include'
    });
    
    console.log('📡 Status da resposta:', response.status);
    
    if (!response.ok) {
      const errorData = await response.json();
      console.error('❌ Erro na resposta:', errorData);
      alert(`❌ Erro: ${errorData.error || 'Falha ao buscar configuração'}`);
      return;
    }
    
    const config = await response.json();
    console.log('✅ Configuração carregada:', config);
    
    const habilitado = config.valor === 'true';
    
    const resultado = confirm(
      `⚙️ DISTRIBUIÇÃO AUTOMÁTICA DE CONVERSAS\n\n` +
      `Status atual: ${habilitado ? '✅ HABILITADA' : '❌ DESABILITADA'}\n\n` +
      `Quando habilitada, novas conversas são automaticamente atribuídas aos atendentes de forma sequencial (round-robin).\n\n` +
      `Deseja ${habilitado ? 'DESABILITAR' : 'HABILITAR'}?`
    );
    
    if (resultado) {
      const novoValor = !habilitado;
      
      const updateResponse = await fetch(`${API_URL}/whatsapp/config/distribuicao_automatica`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ valor: novoValor.toString() })
      });
      
      if (updateResponse.ok) {
        alert(`✅ Distribuição automática ${novoValor ? 'HABILITADA' : 'DESABILITADA'} com sucesso!`);
      } else {
        const error = await updateResponse.json();
        alert(`❌ Erro: ${error.error || 'Falha ao atualizar configuração'}`);
      }
    }
  } catch (error) {
    console.error('❌ Erro ao carregar configurações:', error);
    alert(`❌ Erro ao carregar configurações de atendimento: ${error.message}`);
  }
}

function mostrarTabRegistro(tipo) {
  const tabDireto = document.getElementById('tab-direto');
  const tabPassoAPasso = document.getElementById('tab-passo-a-passo');
  const divDireto = document.getElementById('registro-direto');
  const divPassoAPasso = document.getElementById('registro-passo-a-passo');
  
  if (tipo === 'direto') {
    tabDireto.style.background = '#4a90e2';
    tabDireto.style.color = 'white';
    tabPassoAPasso.style.background = '#e2e8f0';
    tabPassoAPasso.style.color = '#718096';
    divDireto.style.display = 'block';
    divPassoAPasso.style.display = 'none';
    document.getElementById('resultado-direto').style.display = 'none';
  } else {
    tabDireto.style.background = '#e2e8f0';
    tabDireto.style.color = '#718096';
    tabPassoAPasso.style.background = '#4a90e2';
    tabPassoAPasso.style.color = 'white';
    divDireto.style.display = 'none';
    divPassoAPasso.style.display = 'block';
    document.getElementById('registro-passo-1').style.display = 'block';
    document.getElementById('registro-passo-2').style.display = 'none';
    document.getElementById('registro-passo-3').style.display = 'none';
    document.getElementById('resultado-passo-1').style.display = 'none';
    document.getElementById('resultado-passo-2').style.display = 'none';
    document.getElementById('resultado-passo-3').style.display = 'none';
  }
}

async function registrarDiretoWhatsApp() {
  const pin = document.getElementById('pin-direto').value.trim();
  const btn = document.getElementById('btn-registro-direto');
  const resultado = document.getElementById('resultado-direto');
  
  if (!pin || pin.length !== 6) {
    alert('Digite um PIN de 6 dígitos');
    return;
  }
  
  if (!/^\d+$/.test(pin)) {
    alert('O PIN deve conter apenas números');
    return;
  }
  
  btn.disabled = true;
  btn.innerHTML = '⏳ Registrando...';
  
  try {
    const response = await fetch('/api/whatsapp/registro/registrar-numero', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ pin })
    });

    const data = await response.json();
    
    if (response.ok) {
      resultado.innerHTML = `
        <div style="padding: 16px; background: #c6f6d5; color: #22543d; border-radius: 8px; font-size: 14px;">
          <strong>✅ ${data.message || 'Número registrado com sucesso!'}</strong><br><br>
          📌 <strong>Importante:</strong> Anote seu PIN <strong>${pin}</strong><br>
          Você precisará dele para acessar o WhatsApp no futuro.
        </div>
      `;
      resultado.style.display = 'block';
      
      setTimeout(() => {
        fecharModal('modal-registro-whatsapp');
        alert('✅ WhatsApp registrado com sucesso!\n\n📝 PIN: ' + pin + '\n\nGuarde este PIN em local seguro!');
      }, 3000);
    } else {
      let errorMsg = data.error || 'Erro desconhecido';
      
      if (data.details && data.details.error) {
        errorMsg += '\n\nDetalhes: ' + (data.details.error.message || data.details.error.error_user_msg || JSON.stringify(data.details.error));
      }
      
      throw new Error(errorMsg);
    }
  } catch (error) {
    console.error('Erro completo:', error);
    resultado.innerHTML = `
      <div style="padding: 12px; background: #fed7d7; color: #742a2a; border-radius: 8px; font-size: 13px; white-space: pre-wrap;">
        ❌ ${error.message}
      </div>
    `;
    resultado.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.innerHTML = '✅ Registrar Agora';
  }
}

async function solicitarCodigoWhatsApp() {
  const btn = document.getElementById('btn-solicitar-codigo');
  const resultado = document.getElementById('resultado-passo-1');
  
  btn.disabled = true;
  btn.innerHTML = '⏳ Enviando...';
  
  try {
    const response = await fetch('/api/whatsapp/registro/solicitar-codigo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        phoneNumber: '5564981035472',
        method: 'SMS',
        language: 'pt_BR'
      })
    });

    const data = await response.json();
    
    if (response.ok) {
      resultado.innerHTML = `
        <div style="padding: 12px; background: #c6f6d5; color: #22543d; border-radius: 8px; font-size: 13px;">
          ✅ ${data.message || 'Código SMS enviado com sucesso!'}
        </div>
      `;
      resultado.style.display = 'block';
      
      setTimeout(() => {
        document.getElementById('registro-passo-1').style.display = 'none';
        document.getElementById('registro-passo-2').style.display = 'block';
      }, 2000);
    } else {
      let errorMsg = data.error || 'Erro desconhecido';
      
      if (data.details && data.details.error) {
        errorMsg += '\n\nDetalhes: ' + (data.details.error.message || data.details.error.error_user_msg || JSON.stringify(data.details.error));
      }
      
      throw new Error(errorMsg);
    }
  } catch (error) {
    console.error('Erro completo:', error);
    resultado.innerHTML = `
      <div style="padding: 12px; background: #fed7d7; color: #742a2a; border-radius: 8px; font-size: 13px; white-space: pre-wrap;">
        ❌ ${error.message}
      </div>
    `;
    resultado.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.innerHTML = '📨 Enviar Código SMS';
  }
}

async function verificarCodigoWhatsApp() {
  const codigo = document.getElementById('codigo-sms').value.trim();
  const btn = document.getElementById('btn-verificar-codigo');
  const resultado = document.getElementById('resultado-passo-2');
  
  if (!codigo || codigo.length !== 6) {
    alert('Digite o código de 6 dígitos');
    return;
  }
  
  btn.disabled = true;
  btn.innerHTML = '⏳ Verificando...';
  
  try {
    const response = await fetch('/api/whatsapp/registro/verificar-codigo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ code: codigo })
    });

    const data = await response.json();
    
    if (response.ok) {
      resultado.innerHTML = `
        <div style="padding: 12px; background: #c6f6d5; color: #22543d; border-radius: 8px; font-size: 13px;">
          ✅ ${data.message || 'Código verificado!'}
        </div>
      `;
      resultado.style.display = 'block';
      
      setTimeout(() => {
        document.getElementById('registro-passo-2').style.display = 'none';
        document.getElementById('registro-passo-3').style.display = 'block';
      }, 2000);
    } else {
      throw new Error(data.error || 'Código inválido');
    }
  } catch (error) {
    resultado.innerHTML = `
      <div style="padding: 12px; background: #fed7d7; color: #742a2a; border-radius: 8px; font-size: 13px;">
        ❌ ${error.message}
      </div>
    `;
    resultado.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.innerHTML = '🔐 Verificar Código';
  }
}

async function registrarNumeroWhatsApp() {
  const pin = document.getElementById('pin-whatsapp').value.trim();
  const btn = document.getElementById('btn-registrar-numero');
  const resultado = document.getElementById('resultado-passo-3');
  
  if (!pin || pin.length !== 6) {
    alert('Digite o PIN de 6 dígitos');
    return;
  }
  
  btn.disabled = true;
  btn.innerHTML = '⏳ Registrando...';
  
  try {
    const response = await fetch('/api/whatsapp/registro/registrar-numero', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ pin })
    });

    const data = await response.json();
    
    if (response.ok) {
      resultado.innerHTML = `
        <div style="padding: 12px; background: #c6f6d5; color: #22543d; border-radius: 8px; font-size: 13px;">
          ✅ ${data.message || 'Número registrado com sucesso!'}
        </div>
      `;
      resultado.style.display = 'block';
      
      setTimeout(() => {
        fecharModal('modal-registro-whatsapp');
        alert('✅ WhatsApp registrado com sucesso!\n\nAgora você já pode enviar mensagens.');
      }, 2000);
    } else {
      throw new Error(data.error || 'Erro ao registrar número');
    }
  } catch (error) {
    resultado.innerHTML = `
      <div style="padding: 12px; background: #fed7d7; color: #742a2a; border-radius: 8px; font-size: 13px;">
        ❌ ${error.message}
      </div>
    `;
    resultado.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.innerHTML = '✅ Registrar Número';
  }
}

// ========== SISTEMA DE LOGOUT AUTOMÁTICO POR INATIVIDADE ==========

let inactivityTimer;
const INACTIVITY_TIMEOUT = 60 * 60 * 1000; // 1 hora em millisegundos

function resetInactivityTimer() {
  clearTimeout(inactivityTimer);
  
  inactivityTimer = setTimeout(() => {
    alert('Sua sessão expirou por inatividade. Você será redirecionado para o login.');
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include'
    }).then(() => {
      window.location.href = '/login.html';
    }).catch(() => {
      window.location.href = '/login.html';
    });
  }, INACTIVITY_TIMEOUT);
}

function iniciarMonitoramentoInatividade() {
  const eventos = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click'];
  
  eventos.forEach(evento => {
    document.addEventListener(evento, resetInactivityTimer, true);
  });
  
  resetInactivityTimer();
}

document.addEventListener('DOMContentLoaded', async () => {
  await verificarAutenticacao();
  
  // Iniciar monitoramento de inatividade após autenticação bem-sucedida
  iniciarMonitoramentoInatividade();
  
  // Carregar contagem de tarefas urgentes na inicialização
  carregarContagemTarefasUrgentes();
  
  // Auto-refresh de tarefas urgentes a cada 60 segundos
  setInterval(() => {
    carregarContagemTarefasUrgentes();
  }, 60000);
  
  // Listener para evento customizado de abrir conversa (vindo da barra de notificações)
  window.addEventListener('abrirConversaPorId', (e) => {
    if (e.detail && e.detail.conversaId) {
      abrirConversaPorId(e.detail.conversaId);
    }
  });
  
  if (document.getElementById('analise-periodo')) {
    atualizarDatasAnalise();
  }

  // ========== ATALHOS DE TECLADO ==========
  
  // Atalho para campo de mensagem (Enter/Shift+Enter)
  const mensagemInput = document.getElementById('mensagem-texto');
  if (mensagemInput) {
    mensagemInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        enviarMensagem();
      }
      // Shift+Enter já funciona nativamente para quebra de linha
    });
  }
  
  // Atalhos globais (Ctrl+K para busca, Esc para fechar painéis, Alt para funções)
  document.addEventListener('keydown', (e) => {
    // Ctrl+K: Abrir busca de conversas
    if (e.ctrlKey && e.key === 'k') {
      e.preventDefault();
      const buscaInput = document.querySelector('.busca-conversas input');
      if (buscaInput) {
        buscaInput.focus();
        buscaInput.select();
      }
    }
    
    // Alt+E: Abrir seletor de emoji
    if (e.altKey && e.key === 'e') {
      e.preventDefault();
      if (typeof abrirSeletorEmoji === 'function') {
        abrirSeletorEmoji();
      }
    }
    
    // Alt+A: Abrir seletor de anexo
    if (e.altKey && e.key === 'a') {
      e.preventDefault();
      const inputAnexo = document.getElementById('input-anexo');
      if (inputAnexo) {
        inputAnexo.click();
      }
    }
    
    // Alt+R: Iniciar gravação de áudio
    if (e.altKey && e.key === 'r') {
      e.preventDefault();
      if (typeof iniciarGravacaoAudio === 'function') {
        iniciarGravacaoAudio();
      }
    }
    
    // Esc: Fechar painéis abertos
    if (e.key === 'Escape') {
      // Fechar modal de transferência se estiver aberto
      const modalTransferencia = document.getElementById('transferir-conversa-dialog');
      if (modalTransferencia && modalTransferencia.style.display === 'flex') {
        fecharTransferirConversaDialog();
        return;
      }
      
      // Fechar modal de nova conversa se estiver aberto
      const modalNovaConversa = document.getElementById('modal-nova-conversa');
      if (modalNovaConversa && modalNovaConversa.style.display === 'flex') {
        fecharModalNovaConversa();
        return;
      }
      
      // Fechar painel lateral de contato se estiver aberto
      const painelContato = document.querySelector('.painel-contato');
      if (painelContato && painelContato.classList.contains('aberto')) {
        fecharPainelContato();
        return;
      }
    }
  });

  // ========== SISTEMA DE MENSAGENS PRONTAS / AUTOCOMPLETE ==========
  
  // Carregar mensagens prontas ao iniciar
  carregarMensagensProntas();
  
  // Listener para autocomplete no campo de mensagem
  const campoMensagem = document.getElementById('mensagem-texto');
  if (campoMensagem) {
    campoMensagem.addEventListener('input', (e) => {
      const texto = e.target.value;
      const cursorPos = e.target.selectionStart;
      
      // Verificar se há "/" no texto
      const textoAteCursor = texto.substring(0, cursorPos);
      const ultimaBarra = textoAteCursor.lastIndexOf('/');
      
      if (ultimaBarra !== -1) {
        const atalhoDigitado = textoAteCursor.substring(ultimaBarra);
        console.log('🔍 [AUTOCOMPLETE] Atalho digitado:', atalhoDigitado, 'Mensagens disponíveis:', mensagensProntas.length);
        mostrarAutocompleteMensagens(atalhoDigitado, e.target);
      } else {
        esconderAutocompleteMensagens();
      }
    });
    console.log('✅ [AUTOCOMPLETE] Listener adicionado ao campo mensagem-texto');
  } else {
    console.warn('⚠️ [AUTOCOMPLETE] Campo mensagem-texto não encontrado!');
  }
});

// ========== FUNÇÕES DE MENSAGENS PRONTAS ==========

async function carregarMensagensProntas() {
  try {
    const response = await fetch('/api/whatsapp/mensagens-prontas', {
      credentials: 'include'
    });
    
    if (response.ok) {
      const agrupado = await response.json();
      
      // Converter objeto agrupado em array plano para compatibilidade
      mensagensProntas = [
        ...agrupado.geral,
        ...agrupado['follow-up'],
        ...agrupado.cobranca
      ];
      
      console.log('✅ Mensagens prontas carregadas:', mensagensProntas.length);
    }
  } catch (error) {
    console.error('Erro ao carregar mensagens prontas:', error);
  }
}

async function abrirGerenciadorMensagensProntas() {
  const modal = document.getElementById('modal-mensagens-prontas');
  modal.style.display = 'flex';
  
  await carregarListaMensagensProntas();
  await carregarUsuariosParaSelect();
}

function fecharGerenciadorMensagensProntas() {
  document.getElementById('modal-mensagens-prontas').style.display = 'none';
  cancelarFormularioMP();
}

async function carregarListaMensagensProntas() {
  const lista = document.getElementById('lista-mensagens-prontas');
  
  if (mensagensProntas.length === 0) {
    lista.innerHTML = '<p style="color: #718096; text-align: center; padding: 40px 0;">Nenhuma mensagem pronta cadastrada</p>';
    return;
  }
  
  // Agrupar mensagens por categoria
  const categorias = {
    'geral': { nome: '📝 Geral', cor: '#718096', mensagens: [] },
    'follow-up': { nome: '📢 Follow-up', cor: '#3b82f6', mensagens: [] },
    'cobranca': { nome: '💰 Cobrança', cor: '#f59e0b', mensagens: [] }
  };
  
  mensagensProntas.forEach(mp => {
    const cat = mp.categoria || 'geral';
    if (categorias[cat]) {
      categorias[cat].mensagens.push(mp);
    }
  });
  
  // Renderizar por categoria
  let html = '';
  
  Object.keys(categorias).forEach(catKey => {
    const cat = categorias[catKey];
    if (cat.mensagens.length === 0) return;
    
    html += `
      <div style="margin-bottom: 24px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 2px solid ${cat.cor};">
          <h3 style="margin: 0; color: ${cat.cor}; font-size: 14px; font-weight: 600;">${cat.nome}</h3>
          <span style="background: ${cat.cor}20; color: ${cat.cor}; padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600;">${cat.mensagens.length}</span>
        </div>
        ${cat.mensagens.map(mp => `
          <div style="background: white; border: 1px solid #e2e8f0; border-left: 3px solid ${cat.cor}; border-radius: 8px; padding: 16px; margin-bottom: 12px;">
            <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
              <div style="flex: 1;">
                <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 4px;">
                  <code style="background: #edf2f7; padding: 2px 8px; border-radius: 4px; color: #4a90e2; font-weight: 600; font-size: 11px;">${mp.atalho}</code>
                  <span style="color: #2d3748; font-weight: 600; font-size: 13px;">${mp.titulo}</span>
                </div>
                <p style="margin: 8px 0; color: #4a5568; font-size: 12px; line-height: 1.5; background: #f7fafc; padding: 8px; border-radius: 4px;">${mp.mensagem.substring(0, 150)}${mp.mensagem.length > 150 ? '...' : ''}</p>
                <div style="display: flex; gap: 12px; font-size: 11px; color: #718096;">
                  <span>👁️ ${mp.visibilidade === 'todos' ? 'Todos' : mp.visibilidade === 'diretor' ? 'Diretores' : mp.usuario_nome || 'Específico'}</span>
                  <span>👤 ${mp.criador_nome || 'Sistema'}</span>
                </div>
              </div>
              <div style="display: flex; gap: 8px; margin-left: 12px;">
                <button onclick="editarMensagemPronta(${mp.id})" class="btn btn-sm" style="padding: 6px 12px; font-size: 12px;">✏️</button>
                <button onclick="deletarMensagemPronta(${mp.id})" class="btn btn-sm" style="padding: 6px 12px; background: #f56565; color: white; font-size: 12px;">🗑️</button>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  });
  
  lista.innerHTML = html;
}

function abrirFormularioMensagemPronta() {
  document.getElementById('form-mensagem-pronta').style.display = 'block';
  document.querySelector('#form-mensagem-pronta h3').textContent = 'Nova Mensagem Pronta';
  limparFormularioMP();
}

function limparFormularioMP() {
  document.getElementById('mp-id').value = '';
  document.getElementById('mp-atalho').value = '';
  document.getElementById('mp-titulo').value = '';
  document.getElementById('mp-mensagem').value = '';
  document.getElementById('mp-categoria').value = 'geral';
  document.getElementById('mp-visibilidade').value = 'todos';
  document.getElementById('mp-usuario-id').value = '';
  toggleUsuarioEspecificoMP();
}

function cancelarFormularioMP() {
  document.getElementById('form-mensagem-pronta').style.display = 'none';
  limparFormularioMP();
}

function toggleUsuarioEspecificoMP() {
  const visibilidade = document.getElementById('mp-visibilidade').value;
  const container = document.getElementById('mp-usuario-container');
  container.style.display = visibilidade === 'especifico' ? 'block' : 'none';
}

async function carregarUsuariosParaSelect() {
  try {
    const response = await fetch('/api/usuarios', { credentials: 'include' });
    const usuarios = await response.json();
    const usuariosAtivos = usuarios.filter(u => u.ativo !== false);
    
    const select = document.getElementById('mp-usuario-id');
    select.innerHTML = '<option value="">Selecione...</option>' + 
      usuariosAtivos.map(u => `<option value="${u.id}">${u.nome} - ${u.cargo}</option>`).join('');
  } catch (error) {
    console.error('Erro ao carregar usuários:', error);
  }
}

async function salvarMensagemPronta() {
  const id = document.getElementById('mp-id').value;
  const atalho = document.getElementById('mp-atalho').value.trim();
  const titulo = document.getElementById('mp-titulo').value.trim();
  const mensagem = document.getElementById('mp-mensagem').value.trim();
  const categoria = document.getElementById('mp-categoria').value;
  const visibilidade = document.getElementById('mp-visibilidade').value;
  const usuarioId = document.getElementById('mp-usuario-id').value;
  
  if (!atalho || !titulo || !mensagem || !categoria || !visibilidade) {
    alert('Preencha todos os campos obrigatórios');
    return;
  }
  
  if (!atalho.startsWith('/')) {
    alert('O atalho deve começar com "/"');
    return;
  }
  
  if (visibilidade === 'especifico' && !usuarioId) {
    alert('Selecione um usuário');
    return;
  }
  
  try {
    const url = id ? `/api/whatsapp/mensagens-prontas/${id}` : '/api/whatsapp/mensagens-prontas';
    const method = id ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ atalho, titulo, mensagem, categoria, visibilidade, usuarioId: usuarioId || null })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao salvar');
    }
    
    await carregarMensagensProntas();
    await carregarListaMensagensProntas();
    cancelarFormularioMP();
    alert('Mensagem pronta salva com sucesso!');
    
  } catch (error) {
    alert('Erro: ' + error.message);
  }
}

async function editarMensagemPronta(id) {
  const mp = mensagensProntas.find(m => m.id === id);
  if (!mp) return;
  
  document.getElementById('mp-id').value = mp.id;
  document.getElementById('mp-atalho').value = mp.atalho;
  document.getElementById('mp-titulo').value = mp.titulo;
  document.getElementById('mp-mensagem').value = mp.mensagem;
  document.getElementById('mp-categoria').value = mp.categoria || 'geral';
  document.getElementById('mp-visibilidade').value = mp.visibilidade;
  document.getElementById('mp-usuario-id').value = mp.usuario_id || '';
  toggleUsuarioEspecificoMP();
  
  document.querySelector('#form-mensagem-pronta h3').textContent = 'Editar Mensagem Pronta';
  document.getElementById('form-mensagem-pronta').style.display = 'block';
  document.getElementById('form-mensagem-pronta').scrollIntoView({ behavior: 'smooth' });
}

async function deletarMensagemPronta(id) {
  if (!confirm('Deseja realmente deletar esta mensagem pronta?')) return;
  
  try {
    const response = await fetch(`/api/whatsapp/mensagens-prontas/${id}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao deletar');
    
    await carregarMensagensProntas();
    await carregarListaMensagensProntas();
    alert('Mensagem pronta deletada com sucesso!');
    
  } catch (error) {
    alert('Erro ao deletar: ' + error.message);
  }
}

// ========== AUTOCOMPLETE DE ATALHOS ==========

function mostrarAutocompleteMensagens(atalhoDigitado, inputElement) {
  const dropdown = document.getElementById('autocomplete-atalhos');
  
  const sugestoes = mensagensProntas.filter(mp => 
    mp.atalho.toLowerCase().startsWith(atalhoDigitado.toLowerCase())
  );
  
  if (sugestoes.length === 0) {
    esconderAutocompleteMensagens();
    return;
  }
  
  const rect = inputElement.getBoundingClientRect();
  
  const alturaMaxima = Math.min(300, sugestoes.length * 80);
  
  dropdown.style.left = rect.left + 'px';
  dropdown.style.bottom = (window.innerHeight - rect.top + 5) + 'px';
  dropdown.style.top = 'auto';
  dropdown.style.width = Math.max(450, rect.width) + 'px';
  dropdown.style.maxHeight = alturaMaxima + 'px';
  dropdown.style.overflowY = 'auto';
  dropdown.style.display = 'block';
  
  // Cores e ícones das categorias
  const categoriasInfo = {
    'geral': { icone: '📝', nome: 'Geral', cor: '#718096' },
    'follow-up': { icone: '📢', nome: 'Follow-up', cor: '#3b82f6' },
    'cobranca': { icone: '💰', nome: 'Cobrança', cor: '#f59e0b' }
  };
  
  dropdown.innerHTML = sugestoes.map((mp, index) => {
    const mensagemPreview = mp.mensagem.substring(0, 120) + (mp.mensagem.length > 120 ? '...' : '');
    const catInfo = categoriasInfo[mp.categoria || 'geral'];
    
    return `
    <div 
      onclick="selecionarMensagemPronta('${mp.atalho}', \`${mp.mensagem.replace(/`/g, '\\`')}\`)"
      style="padding: 12px; cursor: pointer; border-bottom: 1px solid #e2e8f0; border-left: 3px solid ${catInfo.cor}; transition: all 0.2s;"
      onmouseover="this.style.background='#f7fafc'"
      onmouseout="this.style.background='white'">
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
        <code style="background: #4a90e2; color: white; padding: 2px 6px; border-radius: 4px; font-size: 11px; font-weight: 600;">${mp.atalho}</code>
        <span style="color: #2d3748; font-weight: 600; font-size: 12px;">${mp.titulo}</span>
        <span style="background: ${catInfo.cor}20; color: ${catInfo.cor}; padding: 2px 6px; border-radius: 8px; font-size: 10px; font-weight: 600;">${catInfo.icone} ${catInfo.nome}</span>
      </div>
      <p style="margin: 0; color: #4a5568; font-size: 11px; line-height: 1.5; background: #fafafa; padding: 6px 8px; border-radius: 4px;">${mensagemPreview}</p>
    </div>
  `;
  }).join('');
}

function esconderAutocompleteMensagens() {
  const dropdown = document.getElementById('autocomplete-atalhos');
  dropdown.style.display = 'none';
}

function selecionarMensagemPronta(atalho, mensagem) {
  const campoMensagem = document.getElementById('mensagem-texto');
  const texto = campoMensagem.value;
  
  const ultimaBarra = texto.lastIndexOf('/');
  const textoAntes = texto.substring(0, ultimaBarra);
  
  campoMensagem.value = textoAntes + mensagem;
  campoMensagem.focus();
  
  esconderAutocompleteMensagens();
}

document.addEventListener('click', (e) => {
  const dropdown = document.getElementById('autocomplete-atalhos');
  const campoMensagem = document.getElementById('mensagem-texto');
  
  if (e.target !== campoMensagem && e.target !== dropdown) {
    esconderAutocompleteMensagens();
  }
});

// ========== INDICADOR "CLIENTE DIGITANDO..." ==========

let indicadorDigitandoTimeout = null;

if (socket) {
  socket.on('cliente_digitando', (data) => {
    if (!conversaAtiva || conversaAtiva.id !== data.conversaId) return;
    
    mostrarIndicadorDigitando(data.numeroWhatsapp);
    
    if (indicadorDigitandoTimeout) {
      clearTimeout(indicadorDigitandoTimeout);
    }
    
    indicadorDigitandoTimeout = setTimeout(() => {
      esconderIndicadorDigitando();
    }, 3000);
  });
}

function mostrarIndicadorDigitando(numero) {
  const chatSubtitulo = document.getElementById('chat-subtitulo');
  if (chatSubtitulo) {
    chatSubtitulo.innerHTML = '<span style="color: #4a90e2; font-weight: 500;">✍️ Digitando...</span>';
  }
}

function esconderIndicadorDigitando() {
  const chatSubtitulo = document.getElementById('chat-subtitulo');
  if (chatSubtitulo && conversaAtiva) {
    chatSubtitulo.textContent = conversaAtiva.numeroWhatsapp || '';
  }
}

// ========== DASHBOARD DE ATENDIMENTO ==========

let dashboardPeriodoAtual = 'hoje';
let dashboardDataInicio = null;
let dashboardDataFim = null;
let chartVolumeConversas = null;

async function abrirDashboardAtendimento() {
  const container = document.getElementById('whatsapp-container-main');
  const dashboard = document.getElementById('tela-dashboard-atendimento');
  
  // Esconder container de atendimento se existir
  if (container) {
    container.style.display = 'none';
  }
  
  // Mostrar tela de dashboard
  if (dashboard) {
    dashboard.style.display = 'block';
  }
  
  dashboardPeriodoAtual = 'hoje';
  ativarFiltroDashboard('hoje');
  
  await carregarDadosDashboard();
}

function fecharDashboardAtendimento() {
  const container = document.getElementById('whatsapp-container-main');
  const dashboard = document.getElementById('tela-dashboard-atendimento');
  
  // Esconder tela de dashboard
  if (dashboard) {
    dashboard.style.display = 'none';
  }
  
  // Mostrar container de atendimento
  if (container) {
    container.style.display = 'flex';
  }
}

function ativarFiltroDashboard(periodo) {
  document.querySelectorAll('.btn-filtro-dashboard').forEach(btn => {
    btn.style.background = 'white';
    btn.style.color = '#2d3748';
  });
  
  const btnAtivo = document.getElementById(`filtro-${periodo}`);
  if (btnAtivo) {
    btnAtivo.style.background = '#4a90e2';
    btnAtivo.style.color = 'white';
  }
  
  const filtroCustomizado = document.getElementById('filtro-data-customizado');
  if (periodo === 'customizado') {
    filtroCustomizado.style.display = 'flex';
    const hoje = new Date();
    const seteDiasAtras = new Date(hoje);
    seteDiasAtras.setDate(hoje.getDate() - 7);
    
    document.getElementById('data-inicio-dashboard').valueAsDate = seteDiasAtras;
    document.getElementById('data-fim-dashboard').valueAsDate = hoje;
  } else {
    filtroCustomizado.style.display = 'none';
  }
}

async function filtrarDashboard(periodo) {
  dashboardPeriodoAtual = periodo;
  ativarFiltroDashboard(periodo);
  
  if (periodo !== 'customizado') {
    await carregarDadosDashboard();
  }
}

async function aplicarFiltroCustomizado() {
  const dataInicio = document.getElementById('data-inicio-dashboard').value;
  const dataFim = document.getElementById('data-fim-dashboard').value;
  
  if (!dataInicio || !dataFim) {
    alert('Selecione ambas as datas');
    return;
  }
  
  dashboardDataInicio = dataInicio;
  dashboardDataFim = dataFim;
  
  await carregarDadosDashboard();
}

async function carregarDadosDashboard() {
  try {
    let url = `/api/whatsapp/dashboard/metricas?periodo=${dashboardPeriodoAtual}`;
    
    if (dashboardPeriodoAtual === 'customizado' && dashboardDataInicio && dashboardDataFim) {
      url += `&dataInicio=${dashboardDataInicio}&dataFim=${dashboardDataFim}`;
    }
    
    const response = await fetch(url, { credentials: 'include' });
    if (!response.ok) throw new Error('Erro ao carregar métricas');
    
    const data = await response.json();
    
    document.getElementById('dashboard-total-conversas').textContent = data.totalConversas || 0;
    document.getElementById('dashboard-total-variacao').textContent = `${data.variacao >= 0 ? '+' : ''}${data.variacao}% vs período anterior`;
    document.getElementById('dashboard-em-andamento').textContent = data.emAndamento || 0;
    document.getElementById('dashboard-aguardando').textContent = data.aguardando || 0;
    document.getElementById('dashboard-resolvidas').textContent = data.resolvidas || 0;
    document.getElementById('dashboard-atrasadas').textContent = data.atrasadas || 0;
    
    const taxaResolucao = data.totalConversas > 0 ? ((data.resolvidas / data.totalConversas) * 100).toFixed(1) : 0;
    document.getElementById('dashboard-taxa-resolucao').textContent = `${taxaResolucao}% taxa de resolução`;
    
    renderizarGraficoVolume(data.volumePorDia || []);
    
    await carregarDesempenhoAtendentes();
    
  } catch (error) {
    console.error('Erro ao carregar dashboard:', error);
    alert('Erro ao carregar dados do dashboard');
  }
}

function renderizarGraficoVolume(dados) {
  const ctx = document.getElementById('chart-volume-conversas').getContext('2d');
  
  if (chartVolumeConversas) {
    chartVolumeConversas.destroy();
  }
  
  const labels = dados.map(d => {
    const data = new Date(d.data);
    return data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  });
  
  const valores = dados.map(d => d.total);
  
  chartVolumeConversas = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Conversas',
        data: valores,
        borderColor: '#4a90e2',
        backgroundColor: 'rgba(74, 144, 226, 0.1)',
        tension: 0.4,
        fill: true,
        pointBackgroundColor: '#4a90e2',
        pointBorderColor: '#fff',
        pointBorderWidth: 2,
        pointRadius: 4,
        pointHoverRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          padding: 12,
          titleColor: '#fff',
          bodyColor: '#fff',
          borderColor: '#4a90e2',
          borderWidth: 1
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            stepSize: 1
          }
        }
      }
    }
  });
}

async function carregarDesempenhoAtendentes() {
  try {
    let url = `/api/whatsapp/dashboard/desempenho-atendentes?periodo=${dashboardPeriodoAtual}`;
    
    if (dashboardPeriodoAtual === 'customizado' && dashboardDataInicio && dashboardDataFim) {
      url += `&dataInicio=${dashboardDataInicio}&dataFim=${dashboardDataFim}`;
    }
    
    const response = await fetch(url, { credentials: 'include' });
    if (!response.ok) throw new Error('Erro ao carregar desempenho');
    
    const atendentes = await response.json();
    
    const tbody = document.getElementById('tabela-desempenho-atendentes');
    
    if (atendentes.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" style="padding: 40px; text-align: center; color: #a0aec0;">
            Nenhum dado de desempenho encontrado para este período
          </td>
        </tr>
      `;
      return;
    }
    
    tbody.innerHTML = atendentes.map(a => {
      const tempoMedio = a.tempo_medio_resposta 
        ? formatarTempoMinutos(a.tempo_medio_resposta) 
        : '-';
      
      const taxaConversao = a.total_atendidos > 0 
        ? ((a.conversoes / a.total_atendidos) * 100).toFixed(1) 
        : 0;
      
      return `
        <tr style="border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 12px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <div style="width: 32px; height: 32px; border-radius: 50%; background: #4a90e2; color: white; display: flex; align-items: center; justify-content: center; font-weight: 600;">
                ${a.nome.substring(0, 2).toUpperCase()}
              </div>
              <div>
                <div style="font-weight: 500; color: #2d3748;">${a.nome}</div>
                <div style="font-size: 12px; color: #718096;">${a.cargo}</div>
              </div>
            </div>
          </td>
          <td style="padding: 12px; text-align: center; color: #2d3748; font-weight: 500;">${a.total_atendidos}</td>
          <td style="padding: 12px; text-align: center; color: #2d3748; font-weight: 500;">${a.total_concluidos}</td>
          <td style="padding: 12px; text-align: center; color: #2d3748;">${tempoMedio}</td>
          <td style="padding: 12px; text-align: center;">
            <span style="background: #c6f6d5; color: #22543d; padding: 4px 12px; border-radius: 12px; font-weight: 500;">
              ${a.conversoes}
            </span>
          </td>
          <td style="padding: 12px; text-align: center;">
            <span style="background: ${taxaConversao >= 20 ? '#c6f6d5' : taxaConversao >= 10 ? '#feebc8' : '#fed7d7'}; color: ${taxaConversao >= 20 ? '#22543d' : taxaConversao >= 10 ? '#7c2d12' : '#742a2a'}; padding: 4px 12px; border-radius: 12px; font-weight: 500;">
              ${taxaConversao}%
            </span>
          </td>
        </tr>
      `;
    }).join('');
    
  } catch (error) {
    console.error('Erro ao carregar desempenho atendentes:', error);
  }
}

function formatarTempoMinutos(minutos) {
  if (!minutos || minutos === 0) return '-';
  
  if (minutos < 60) {
    return `${Math.round(minutos)}min`;
  }
  
  const horas = Math.floor(minutos / 60);
  const mins = Math.round(minutos % 60);
  return `${horas}h ${mins}min`;
}

// ========== CONTROLE DE PERMISSÕES MENU CRM ==========

// Verificar e mostrar menu de configurações apenas para diretores
function verificarPermissoesMenuCRM() {
  fetch('/api/auth/me', { credentials: 'include' })
    .then(res => res.json())
    .then(user => {
      if (user && user.cargo && user.cargo.toLowerCase() === 'diretor') {
        const menuConfig = document.getElementById('menu-configuracoes-crm');
        if (menuConfig) {
          menuConfig.style.display = 'block';
        }
      }
    })
    .catch(err => console.error('Erro ao verificar permissões:', err));
}

// Executar verificação quando entrar no modo atendimento
if (document.getElementById('container-atendimento')) {
  verificarPermissoesMenuCRM();
}

// ========== CONFIGURAÇÕES DA EMPRESA E PERSONALIZAÇÃO ==========

// Preview de imagens quando selecionadas
document.addEventListener('DOMContentLoaded', () => {
  const uploadLogomarca = document.getElementById('upload-logomarca');
  const uploadFundoLogin = document.getElementById('upload-fundo-login');
  const previewLogomarca = document.getElementById('preview-logomarca');
  const previewFundoLogin = document.getElementById('preview-fundo-login');

  if (uploadLogomarca) {
    uploadLogomarca.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (event) => {
          previewLogomarca.src = event.target.result;
          previewLogomarca.style.display = 'block';
        };
        reader.readAsDataURL(file);
      }
    });
  }

  if (uploadFundoLogin) {
    uploadFundoLogin.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (event) => {
          previewFundoLogin.src = event.target.result;
          previewFundoLogin.style.display = 'block';
        };
        reader.readAsDataURL(file);
      }
    });
  }
});

async function salvarConfiguracoes(event) {
  event.preventDefault();

  try {
    // Salvar dados básicos da empresa
    const dadosEmpresa = {
      razaoSocial: document.getElementById('config-razao-social')?.value,
      cnpj: document.getElementById('config-cnpj')?.value,
      telefone: document.getElementById('config-telefone')?.value,
      telefoneSuporte: document.getElementById('config-telefone-suporte')?.value,
      email: document.getElementById('config-email')?.value,
      website: document.getElementById('config-website')?.value,
      endereco: document.getElementById('config-endereco')?.value,
      logomarca: document.getElementById('config-logomarca')?.value,
      politicaPrivacidade: document.getElementById('config-politica-privacidade')?.value,
      nomeDpo: document.getElementById('config-nome-dpo')?.value,
      emailDpo: document.getElementById('config-email-dpo')?.value
    };

    // Upload da logomarca
    const uploadLogomarca = document.getElementById('upload-logomarca');
    if (uploadLogomarca && uploadLogomarca.files[0]) {
      const formData = new FormData();
      formData.append('image', uploadLogomarca.files[0]);
      formData.append('tipo', 'logomarca');
      
      const uploadResponse = await fetch('/api/config/upload-image', {
        method: 'POST',
        credentials: 'include',
        body: formData
      });
      
      if (uploadResponse.ok) {
        const data = await uploadResponse.json();
        console.log('Logomarca enviada:', data.url);
      }
    }

    // Upload da imagem de fundo
    const uploadFundoLogin = document.getElementById('upload-fundo-login');
    if (uploadFundoLogin && uploadFundoLogin.files[0]) {
      const formData = new FormData();
      formData.append('image', uploadFundoLogin.files[0]);
      formData.append('tipo', 'login-background');
      
      const uploadResponse = await fetch('/api/config/upload-image', {
        method: 'POST',
        credentials: 'include',
        body: formData
      });
      
      if (uploadResponse.ok) {
        const data = await uploadResponse.json();
        console.log('Imagem de fundo enviada:', data.url);
      }
    }

    // Salvar todas as configurações
    const response = await fetch('/api/config/empresa', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify(dadosEmpresa)
    });

    if (response.ok) {
      alert('Configurações salvas com sucesso!');
    } else {
      const error = await response.json();
      alert('Erro ao salvar configurações: ' + (error.error || 'Erro desconhecido'));
    }

  } catch (error) {
    console.error('Erro ao salvar configurações:', error);
    alert('Erro ao salvar configurações. Verifique o console para mais detalhes.');
  }
}

// ========================================
// GALERIA DE IMAGENS LIGHTBOX
// ========================================

function abrirGaleriaImagens(imagemUrl) {
  // Coletar todas as imagens da conversa atual
  const todasImagens = [];
  const mensagensComImagem = document.querySelectorAll('#area-chat img[src^="/api/whatsapp/media/"]');
  
  mensagensComImagem.forEach(img => {
    // Usar getAttribute para pegar URL relativa (mesma que vem do onclick)
    todasImagens.push(img.getAttribute('src'));
  });
  
  const indiceAtual = todasImagens.indexOf(imagemUrl);
  let indiceGaleria = indiceAtual >= 0 ? indiceAtual : 0;
  
  // Criar modal lightbox
  const modal = document.createElement('div');
  modal.id = 'lightbox-galeria';
  modal.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    background: rgba(0, 0, 0, 0.95);
    z-index: 10000;
    display: flex;
    align-items: center;
    justify-content: center;
    animation: fadeIn 0.2s ease;
  `;
  
  modal.innerHTML = `
    <style>
      @keyframes fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      @keyframes slideIn {
        from { transform: scale(0.9); opacity: 0; }
        to { transform: scale(1); opacity: 1; }
      }
    </style>
    
    <!-- Botão fechar -->
    <button onclick="fecharGaleriaImagens()" style="
      position: absolute;
      top: 20px;
      right: 20px;
      background: rgba(255,255,255,0.2);
      border: none;
      color: white;
      font-size: 32px;
      width: 50px;
      height: 50px;
      border-radius: 50%;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.3s;
      z-index: 10001;
    " onmouseover="this.style.background='rgba(255,255,255,0.3)'" onmouseout="this.style.background='rgba(255,255,255,0.2)'">
      ×
    </button>
    
    <!-- Contador de imagens -->
    <div id="contador-imagens" style="
      position: absolute;
      top: 20px;
      left: 50%;
      transform: translateX(-50%);
      color: white;
      font-size: 16px;
      background: rgba(0,0,0,0.5);
      padding: 8px 16px;
      border-radius: 20px;
      z-index: 10001;
    ">
      ${indiceGaleria + 1} / ${todasImagens.length}
    </div>
    
    <!-- Seta esquerda -->
    ${todasImagens.length > 1 ? `
      <button onclick="navegarGaleria(-1)" style="
        position: absolute;
        left: 20px;
        background: rgba(255,255,255,0.2);
        border: none;
        color: white;
        font-size: 40px;
        width: 60px;
        height: 60px;
        border-radius: 50%;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.3s;
        z-index: 10001;
      " onmouseover="this.style.background='rgba(255,255,255,0.3)'" onmouseout="this.style.background='rgba(255,255,255,0.2)'">
        ‹
      </button>
    ` : ''}
    
    <!-- Seta direita -->
    ${todasImagens.length > 1 ? `
      <button onclick="navegarGaleria(1)" style="
        position: absolute;
        right: 20px;
        background: rgba(255,255,255,0.2);
        border: none;
        color: white;
        font-size: 40px;
        width: 60px;
        height: 60px;
        border-radius: 50%;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.3s;
        z-index: 10001;
      " onmouseover="this.style.background='rgba(255,255,255,0.3)'" onmouseout="this.style.background='rgba(255,255,255,0.2)'">
        ›
      </button>
    ` : ''}
    
    <!-- Container da imagem -->
    <div style="
      max-width: 90vw;
      max-height: 90vh;
      display: flex;
      align-items: center;
      justify-content: center;
      animation: slideIn 0.3s ease;
    ">
      <img id="imagem-lightbox" src="${todasImagens[indiceGaleria]}" style="
        max-width: 100%;
        max-height: 90vh;
        object-fit: contain;
        border-radius: 8px;
        box-shadow: 0 10px 40px rgba(0,0,0,0.5);
      " />
    </div>
  `;
  
  // Adicionar ao DOM
  document.body.appendChild(modal);
  
  // Armazenar dados da galeria globalmente
  window.galeriaAtual = {
    imagens: todasImagens,
    indice: indiceGaleria
  };
  
  // Fechar com ESC ou clique no fundo
  modal.addEventListener('click', (e) => {
    if (e.target === modal) fecharGaleriaImagens();
  });
  
  document.addEventListener('keydown', handleGaleriaKeyboard);
}

function navegarGaleria(direcao) {
  if (!window.galeriaAtual) return;
  
  const { imagens, indice } = window.galeriaAtual;
  let novoIndice = indice + direcao;
  
  // Loop circular
  if (novoIndice < 0) novoIndice = imagens.length - 1;
  if (novoIndice >= imagens.length) novoIndice = 0;
  
  window.galeriaAtual.indice = novoIndice;
  
  // Atualizar imagem com animação
  const imgEl = document.getElementById('imagem-lightbox');
  imgEl.style.animation = 'slideIn 0.3s ease';
  imgEl.src = imagens[novoIndice];
  
  // Atualizar contador
  document.getElementById('contador-imagens').textContent = `${novoIndice + 1} / ${imagens.length}`;
}

function fecharGaleriaImagens() {
  const modal = document.getElementById('lightbox-galeria');
  if (modal) {
    modal.remove();
  }
  document.removeEventListener('keydown', handleGaleriaKeyboard);
  delete window.galeriaAtual;
}

function handleGaleriaKeyboard(e) {
  if (e.key === 'Escape') {
    fecharGaleriaImagens();
  } else if (e.key === 'ArrowLeft') {
    navegarGaleria(-1);
  } else if (e.key === 'ArrowRight') {
    navegarGaleria(1);
  }
}

// ==================== OVERPAYMENT MODAL ====================
window.abrirModalOverpayment = function() {
  if (!window.dadosOverpayment) {
    console.error('Dados de overpayment não encontrados');
    return;
  }
  
  const dados = window.dadosOverpayment;
  
  // Preencher valores no modal
  document.getElementById('overpayment-valor-pago').textContent = `R$ ${dados.valorPago.toFixed(2)}`;
  document.getElementById('overpayment-custo-total').textContent = `R$ ${dados.custoTotal.toFixed(2)}`;
  document.getElementById('overpayment-diferenca').textContent = `R$ ${dados.diferenca.toFixed(2)}`;
  
  // Definir data padrão (hoje)
  const hoje = new Date().toISOString().split('T')[0];
  document.getElementById('overpayment-data-recebimento').value = hoje;
  
  // Mostrar modal
  document.getElementById('modal-overpayment').style.display = 'flex';
};

window.fecharModalOverpayment = function() {
  if (confirm('Tem certeza? O overpayment não será registrado como receita.')) {
    document.getElementById('modal-overpayment').style.display = 'none';
    delete window.dadosOverpayment;
    mostrarAlerta('✅ Lançamento REPASSE criado (receita de overpayment não registrada)', 'success');
    voltarParaVenda();
  }
};

window.confirmarOverpayment = async function() {
  if (!window.dadosOverpayment) {
    mostrarAlerta('❌ Dados de overpayment não encontrados', 'error');
    return;
  }
  
  const dataRecebimento = document.getElementById('overpayment-data-recebimento').value;
  
  if (!dataRecebimento) {
    mostrarAlerta('❌ Por favor, informe a data prevista de recebimento', 'error');
    return;
  }
  
  try {
    const dados = window.dadosOverpayment;
    
    const body = {
      venda_id: dados.vendaId,
      fornecedor_id: dados.fornecedorId,
      diferenca: dados.diferenca,
      custo_total: dados.custoTotal,
      valor_pago: dados.valorPago,
      descricao_base: dados.descricaoBase,
      categoria_id: dados.categoriaId,
      conta_bancaria_id: dados.contaBancariaId,
      metodo_pagamento: dados.metodoPagamento,
      data_vencimento: dados.dataVencimento,
      data_competencia: dados.dataCompetencia,
      data_recebimento_prevista: dataRecebimento
    };
    
    const response = await fetch(`${API_URL}/vendas/overpayment-receita`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    
    if (response.ok) {
      document.getElementById('modal-overpayment').style.display = 'none';
      delete window.dadosOverpayment;
      mostrarAlerta('✅ REPASSE criado + Receita de Overpayment registrada com sucesso!', 'success');
      voltarParaVenda();
    } else {
      const error = await response.json();
      mostrarAlerta(`❌ Erro ao criar receita de overpayment: ${error.error}`, 'error');
    }
  } catch (error) {
    console.error('Erro ao criar receita de overpayment:', error);
    mostrarAlerta(`❌ Erro ao criar receita de overpayment: ${error.message}`, 'error');
  }
};

// ==================== CONFIGURAÇÕES WHATSAPP ====================

async function abrirConfiguracoesWhatsApp() {
  try {
    // Carregar configurações atuais
    const response = await fetch(`${API_URL}/configuracoes/config-whatsapp`, {
      credentials: 'include'
    });
    
    if (response.ok) {
      const config = await response.json();
      document.getElementById('toggle-atribuicao-automatica').checked = config.atribuicao_automatica || false;
    }
    
    // Verificar se usuário é Diretor para mostrar ferramentas admin
    const usuario = JSON.parse(localStorage.getItem('usuario') || '{}');
    console.log('👤 [CONFIG WHATSAPP] Usuário:', usuario);
    console.log('👤 [CONFIG WHATSAPP] Cargo:', usuario.cargo);
    
    const isDiretor = usuario.cargo === 'Diretor' || usuario.cargo === 'diretor';
    console.log('👤 [CONFIG WHATSAPP] É Diretor?', isDiretor);
    
    const ferramentasAdmin = document.getElementById('ferramentas-admin-whatsapp');
    console.log('🔧 [CONFIG WHATSAPP] Elemento ferramentas admin:', ferramentasAdmin);
    
    if (ferramentasAdmin) {
      ferramentasAdmin.style.display = isDiretor ? 'block' : 'none';
      console.log('🔧 [CONFIG WHATSAPP] Display definido para:', ferramentasAdmin.style.display);
    }
    
    // Abrir modal
    document.getElementById('modal-config-whatsapp').style.display = 'flex';
  } catch (error) {
    console.error('Erro ao carregar configurações WhatsApp:', error);
    mostrarAlerta('❌ Erro ao carregar configurações', 'error');
  }
}

function fecharConfiguracoesWhatsApp() {
  document.getElementById('modal-config-whatsapp').style.display = 'none';
}

async function salvarConfiguracoesWhatsApp() {
  try {
    const atribuicaoAutomatica = document.getElementById('toggle-atribuicao-automatica').checked;
    
    const response = await fetch(`${API_URL}/configuracoes/config-whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        atribuicao_automatica: atribuicaoAutomatica
      })
    });
    
    if (response.ok) {
      mostrarAlerta('✅ Configurações salvas com sucesso!', 'success');
      fecharConfiguracoesWhatsApp();
    } else {
      const error = await response.json();
      mostrarAlerta(`❌ Erro ao salvar configurações: ${error.error}`, 'error');
    }
  } catch (error) {
    console.error('Erro ao salvar configurações WhatsApp:', error);
    mostrarAlerta('❌ Erro ao salvar configurações', 'error');
  }
}

async function atualizarNumerosWhatsApp() {
  try {
    const confirmacao = confirm(
      '⚠️ Esta ação irá:\n\n' +
      '1. Corrigir números brasileiros antigos (sem o 9)\n' +
      '2. Unificar conversas duplicadas do mesmo número\n' +
      '3. Migrar mensagens para a conversa principal\n\n' +
      'Deseja continuar?'
    );
    
    if (!confirmacao) return;
    
    mostrarAlerta('🔄 Atualizando números... Por favor, aguarde.', 'info');
    
    const response = await fetch(`${API_URL}/whatsapp/atualizar-numeros`, {
      method: 'POST',
      credentials: 'include'
    });
    
    if (response.ok) {
      const resultado = await response.json();
      const { detalhes } = resultado;
      
      let mensagem = `✅ Atualização concluída!\n\n`;
      mensagem += `📞 Números corrigidos:\n`;
      mensagem += `   • Conversas: ${detalhes.numerosCorrigidos.conversas}\n`;
      mensagem += `   • Pessoas: ${detalhes.numerosCorrigidos.pessoas}\n`;
      mensagem += `   • Total: ${detalhes.numerosCorrigidos.total}\n\n`;
      mensagem += `🔗 Conversas unificadas: ${detalhes.conversasUnificadas}\n`;
      mensagem += `🗑️ Conversas deletadas (duplicadas): ${detalhes.conversasDeletadas}`;
      
      alert(mensagem);
      mostrarAlerta(resultado.message, 'success');
      
      // Recarregar conversas se estiver na aba WhatsApp
      if (document.getElementById('tela-whatsapp').style.display !== 'none') {
        carregarConversas();
      }
    } else {
      const error = await response.json();
      mostrarAlerta(`❌ Erro ao atualizar números: ${error.error}`, 'error');
    }
  } catch (error) {
    console.error('Erro ao atualizar números WhatsApp:', error);
    mostrarAlerta('❌ Erro ao atualizar números', 'error');
  }
}

async function corrigirConversasSemNumero() {
  try {
    const confirmacao = confirm(
      '🔧 Esta ação irá:\n\n' +
      '1. Buscar conversas com número WhatsApp ausente (NULL)\n' +
      '2. Tentar recuperar o número da pessoa vinculada\n' +
      '3. Atualizar as conversas corrigidas\n\n' +
      'Deseja continuar?'
    );
    
    if (!confirmacao) return;
    
    mostrarAlerta('🔄 Corrigindo conversas... Por favor, aguarde.', 'info');
    
    const response = await fetch(`${API_URL}/whatsapp/corrigir-conversas-sem-numero`, {
      method: 'POST',
      credentials: 'include'
    });
    
    if (response.ok) {
      const resultado = await response.json();
      const { detalhes, conversasCorrigidas, errosCorreção } = resultado;
      
      let mensagem = `✅ Correção concluída!\n\n`;
      mensagem += `📊 Estatísticas:\n`;
      mensagem += `   • Conversas encontradas: ${detalhes.totalEncontradas}\n`;
      mensagem += `   • Conversas corrigidas: ${detalhes.corrigidas}\n`;
      mensagem += `   • Conversas com erro: ${detalhes.erros}\n`;
      
      if (conversasCorrigidas.length > 0) {
        mensagem += `\n✅ Conversas corrigidas:\n`;
        conversasCorrigidas.slice(0, 5).forEach(c => {
          mensagem += `   • ID ${c.id}: ${c.numero} (${c.fonte})\n`;
        });
        if (conversasCorrigidas.length > 5) {
          mensagem += `   ... e mais ${conversasCorrigidas.length - 5}\n`;
        }
      }
      
      if (errosCorreção.length > 0) {
        mensagem += `\n⚠️ Conversas que precisam correção manual:\n`;
        errosCorreção.slice(0, 5).forEach(e => {
          mensagem += `   • Conversa ID ${e.id}`;
          if (e.pessoa_id) {
            mensagem += ` (Pessoa ${e.pessoa_id})`;
          }
          mensagem += `:\n     ${e.motivo}\n`;
        });
        if (errosCorreção.length > 5) {
          mensagem += `   ... e mais ${errosCorreção.length - 5} conversas\n`;
        }
        mensagem += `\n💡 Dica: Cadastre o telefone nas pessoas vinculadas e execute novamente.`;
      }
      
      alert(mensagem);
      mostrarAlerta(resultado.message, 'success');
      
      // Recarregar conversas se estiver na aba WhatsApp
      if (document.getElementById('tela-whatsapp').style.display !== 'none') {
        carregarConversas();
      }
    } else {
      const error = await response.json();
      mostrarAlerta(`❌ Erro ao corrigir conversas: ${error.error}`, 'error');
    }
  } catch (error) {
    console.error('Erro ao corrigir conversas sem número:', error);
    mostrarAlerta('❌ Erro ao corrigir conversas', 'error');
  }
}

async function unificarConversasDuplicadas() {
  try {
    const confirmacao = confirm(
      '🔗 Esta ação irá:\n\n' +
      '1. Identificar conversas duplicadas (mesmo número com/sem o 9º dígito)\n' +
      '2. Manter a conversa mais antiga como principal\n' +
      '3. Migrar todas as mensagens para a conversa principal\n' +
      '4. Deletar conversas duplicadas\n\n' +
      'Deseja continuar?'
    );
    
    if (!confirmacao) return;
    
    mostrarAlerta('🔄 Unificando conversas duplicadas... Por favor, aguarde.', 'info');
    
    const response = await fetch(`${API_URL}/whatsapp/unificar-duplicadas`, {
      method: 'POST',
      credentials: 'include'
    });
    
    if (response.ok) {
      const resultado = await response.json();
      const { detalhes } = resultado;
      
      let mensagem = `✅ Unificação concluída!\n\n`;
      mensagem += `📊 Estatísticas:\n`;
      mensagem += `   • Grupos unificados: ${detalhes.gruposUnificados}\n`;
      mensagem += `   • Conversas deletadas: ${detalhes.conversasDeletadas}\n`;
      mensagem += `   • Mensagens migradas: ${detalhes.mensagensMigradas}\n`;
      
      if (detalhes.gruposUnificados === 0) {
        mensagem += `\n✨ Nenhuma conversa duplicada encontrada!`;
      }
      
      alert(mensagem);
      mostrarAlerta(resultado.message, 'success');
      
      // Recarregar conversas se estiver na aba WhatsApp
      if (document.getElementById('tela-whatsapp').style.display !== 'none') {
        carregarConversas();
      }
    } else {
      const error = await response.json();
      mostrarAlerta(`❌ Erro ao unificar conversas: ${error.error}`, 'error');
    }
  } catch (error) {
    console.error('Erro ao unificar conversas duplicadas:', error);
    mostrarAlerta('❌ Erro ao unificar conversas', 'error');
  }
}

// ========== CALENDÁRIO DE RESERVAS ==========

let calendarioFiltroAtual = 'partindo';
let calendarioReservasCache = [];

async function carregarVendedoresCalendario() {
  try {
    const response = await fetch(`${API_URL}/vendedores`);
    const vendedores = await response.json();
    
    const select = document.getElementById('calendario-filtro-vendedor');
    if (select) {
      select.innerHTML = '<option value="">Todos os vendedores</option>' +
        vendedores.map(v => `<option value="${v.id}">${v.nome}</option>`).join('');
    }
  } catch (error) {
    console.error('Erro ao carregar vendedores:', error);
  }
}

async function carregarCalendarioReservas() {
  const contentEl = document.getElementById('calendario-reservas-content');
  if (!contentEl) return;
  
  contentEl.innerHTML = '<div class="loading">Carregando reservas...</div>';
  
  try {
    const response = await fetch(`${API_URL}/reservas/calendario?filtro=${calendarioFiltroAtual}`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao carregar calendário');
    }
    
    const data = await response.json();
    calendarioReservasCache = data.reservas || [];
    renderizarReservasCalendario(data.reservas || []);
  } catch (error) {
    console.error('Erro ao carregar calendário:', error);
    contentEl.innerHTML = `
      <div style="text-align: center; padding: 40px; color: #e53e3e;">
        <div style="font-size: 48px; margin-bottom: 16px;">⚠️</div>
        <div style="font-size: 14px; font-weight: 600; margin-bottom: 8px;">Erro ao carregar reservas</div>
        <div style="font-size: 12px; color: #718096;">${error.message}</div>
      </div>
    `;
  }
}

window.trocarAbaCalendario = function(filtro) {
  calendarioFiltroAtual = filtro;
  
  document.querySelectorAll('#calendario-reservas-page .tab').forEach(tab => {
    tab.classList.remove('active');
    if (tab.dataset.filtro === filtro) {
      tab.classList.add('active');
    }
  });
  
  carregarCalendarioReservas();
}

window.aplicarFiltrosCalendario = function() {
  const vendedorId = document.getElementById('calendario-filtro-vendedor')?.value || '';
  const clienteNome = document.getElementById('calendario-filtro-cliente')?.value.toLowerCase() || '';
  const destino = document.getElementById('calendario-filtro-destino')?.value.toLowerCase() || '';
  
  let reservasFiltradas = [...calendarioReservasCache];
  
  if (vendedorId) {
    reservasFiltradas = reservasFiltradas.filter(r => r.vendedor_id == vendedorId);
  }
  
  if (clienteNome) {
    reservasFiltradas = reservasFiltradas.filter(r => 
      (r.cliente_nome || '').toLowerCase().includes(clienteNome)
    );
  }
  
  if (destino) {
    reservasFiltradas = reservasFiltradas.filter(r => {
      const itensText = (r.itens || []).map(i => 
        `${i.tipo || ''} ${i.descricao || ''} ${i.destino || ''}`
      ).join(' ').toLowerCase();
      return itensText.includes(destino);
    });
  }
  
  renderizarReservasCalendario(reservasFiltradas);
}

window.limparFiltrosCalendario = function() {
  document.getElementById('calendario-filtro-vendedor').value = '';
  document.getElementById('calendario-filtro-cliente').value = '';
  document.getElementById('calendario-filtro-destino').value = '';
  renderizarReservasCalendario(calendarioReservasCache);
}

function renderizarReservasCalendario(reservas) {
  const contentEl = document.getElementById('calendario-reservas-content');
  if (!contentEl) return;
  
  if (!reservas || reservas.length === 0) {
    const mensagens = {
      partindo: 'Nenhuma reserva partindo em breve',
      viagem: 'Nenhuma reserva em viagem',
      retornando: 'Nenhuma reserva retornando em breve'
    };
    
    contentEl.innerHTML = `
      <div style="text-align: center; padding: 60px 20px; color: #a0aec0;">
        <div style="font-size: 64px; margin-bottom: 16px;">📭</div>
        <div style="font-size: 16px; font-weight: 600; margin-bottom: 8px;">${mensagens[calendarioFiltroAtual]}</div>
        <div style="font-size: 13px;">Tente ajustar os filtros ou verificar outra aba</div>
      </div>
    `;
    return;
  }
  
  const cardsHTML = reservas.map(reserva => {
    const itensHTML = (reserva.itens || []).slice(0, 3).map(item => `
      <div style="font-size: 11px; color: #718096; display: flex; align-items: center; gap: 6px;">
        <span>${getTipoIcon(item.tipo_servico)}</span>
        <span>${item.descricao || item.tipo_servico || 'Serviço'}</span>
      </div>
    `).join('');
    
    const maisItens = (reserva.itens || []).length > 3 ? 
      `<div style="font-size: 10px; color: #a0aec0; margin-top: 4px;">+${reserva.itens.length - 3} mais</div>` : '';
    
    const tarefasPendentes = reserva.tarefas_pendentes || 0;
    const tarefasUrgentes = reserva.tarefas_urgentes || 0;
    
    const badgeUrgente = tarefasUrgentes > 0 ? 
      `<span style="background: #fed7d7; color: #c53030; padding: 4px 10px; border-radius: 20px; font-size: 11px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">
        <span>🔴</span> ${tarefasUrgentes} urgente${tarefasUrgentes > 1 ? 's' : ''}
      </span>` : '';
    
    return `
      <div class="reserva-card" onclick="abrirModalTarefas(${reserva.venda_id})" style="
        background: white;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 20px;
        margin-bottom: 16px;
        cursor: pointer;
        transition: all 0.3s ease;
        box-shadow: 0 1px 3px rgba(0,0,0,0.05);
      " onmouseover="this.style.boxShadow='0 8px 20px rgba(79, 209, 197, 0.15)'; this.style.transform='translateY(-2px)'" 
         onmouseout="this.style.boxShadow='0 1px 3px rgba(0,0,0,0.05)'; this.style.transform='translateY(0)'">
        
        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 16px;">
          <div>
            <div style="font-size: 15px; font-weight: 600; color: #2d3748; margin-bottom: 4px;">
              ${reserva.cliente_nome || 'Cliente não informado'}
            </div>
            <div style="font-size: 11px; color: #718096;">
              ${reserva.cliente_telefone || 'Telefone não informado'}
            </div>
          </div>
          <div style="text-align: right;">
            ${badgeUrgente}
          </div>
        </div>
        
        <div style="background: #f7fafc; border-radius: 8px; padding: 12px; margin-bottom: 16px;">
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 12px;">
            <div>
              <div style="font-size: 10px; color: #a0aec0; margin-bottom: 2px;">Vendedor</div>
              <div style="font-size: 12px; color: #2d3748; font-weight: 500;">${reserva.vendedor_nome || 'N/A'}</div>
            </div>
            <div>
              <div style="font-size: 10px; color: #a0aec0; margin-bottom: 2px;">Período</div>
              <div style="font-size: 12px; color: #2d3748; font-weight: 500;">${formatarPeriodoReserva(reserva)}</div>
            </div>
            <div>
              <div style="font-size: 10px; color: #a0aec0; margin-bottom: 2px;">Reserva</div>
              <div style="font-size: 12px; color: #2d3748; font-weight: 500;">#${reserva.venda_id}</div>
            </div>
          </div>
          
          <div style="border-top: 1px solid #e2e8f0; padding-top: 12px;">
            <div style="font-size: 10px; color: #a0aec0; margin-bottom: 6px;">Serviços</div>
            ${itensHTML}
            ${maisItens}
          </div>
        </div>
        
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div style="font-size: 11px; color: #718096;">
            ${tarefasPendentes > 0 ? 
              `<span style="color: #4fd1c5; font-weight: 600;">${tarefasPendentes} tarefa${tarefasPendentes > 1 ? 's' : ''} pendente${tarefasPendentes > 1 ? 's' : ''}</span>` :
              '<span style="color: #48bb78;">✓ Sem tarefas pendentes</span>'
            }
          </div>
          <div style="font-size: 12px; color: #4fd1c5; font-weight: 500;">
            Ver detalhes →
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  contentEl.innerHTML = cardsHTML;
}

function getTipoIcon(tipo) {
  const icons = {
    'aereo': '✈️',
    'hotel': '🏨',
    'transfer': '🚗',
    'passeio': '🎭',
    'seguro': '🛡️',
    'pacote': '📦',
    'ingresso': '🎫'
  };
  return icons[tipo?.toLowerCase()] || '📋';
}

function formatarPeriodoReserva(reserva) {
  function formatarDataSemTimezone(dataStr) {
    if (!dataStr) return null;
    const dataLimpa = dataStr.split('T')[0];
    const [ano, mes, dia] = dataLimpa.split('-');
    return `${dia}/${mes}`;
  }
  
  // Tentar extrair datas do array de itens
  if (reserva.itens && reserva.itens.length > 0) {
    const datasInicio = [];
    const datasFim = [];
    
    reserva.itens.forEach(item => {
      if (item.data_inicio) datasInicio.push(new Date(item.data_inicio));
      if (item.data_fim) datasFim.push(new Date(item.data_fim));
    });
    
    if (datasInicio.length > 0 && datasFim.length > 0) {
      const dataInicio = new Date(Math.min(...datasInicio));
      const dataFim = new Date(Math.max(...datasFim));
      
      const inicioFormatado = formatarDataSemTimezone(dataInicio.toISOString());
      const fimFormatado = formatarDataSemTimezone(dataFim.toISOString());
      
      if (inicioFormatado === fimFormatado) {
        return inicioFormatado;
      }
      return `${inicioFormatado} - ${fimFormatado}`;
    } else if (datasInicio.length > 0) {
      const dataInicio = new Date(Math.min(...datasInicio));
      return formatarDataSemTimezone(dataInicio.toISOString());
    }
  }
  
  return 'N/A';
}

// ========== TASK MANAGEMENT FOR RESERVATIONS ==========

let tarefasReservaAtual = [];
let reservaAtualTarefas = null;

window.abrirModalTarefas = async function(vendaId) {
  try {
    const modal = document.getElementById('modal-tarefas-reserva');
    if (!modal) {
      console.error('Modal de tarefas não encontrado');
      return;
    }

    modal.style.display = 'flex';
    reservaAtualTarefas = vendaId;
    
    document.getElementById('tarefas-reserva-info').innerHTML = '<div style="text-align: center; padding: 10px;"><span style="display: inline-block; width: 16px; height: 16px; border: 2px solid white; border-top-color: transparent; border-radius: 50%; animation: spin 0.6s linear infinite;"></span> Carregando...</div>';
    
    await Promise.all([
      carregarDadosReserva(vendaId),
      carregarTarefasReserva(vendaId),
      carregarUsuariosParaTarefas()
    ]);
    
  } catch (error) {
    console.error('Erro ao abrir modal de tarefas:', error);
    mostrarAlerta('Erro ao carregar tarefas da reserva', 'error');
  }
}

window.fecharModalTarefas = function() {
  const modal = document.getElementById('modal-tarefas-reserva');
  if (modal) {
    modal.style.display = 'none';
  }
  reservaAtualTarefas = null;
  tarefasReservaAtual = [];
  
  const form = document.getElementById('form-tarefa-customizada');
  if (form && form.style.display !== 'none') {
    toggleFormTarefaCustomizada();
  }
}

window.irParaReserva = function() {
  if (!reservaAtualTarefas) {
    mostrarAlerta('Nenhuma reserva selecionada', 'error');
    return;
  }
  
  fecharModalTarefas();
  showPage('vendas');
  
  setTimeout(() => {
    verDetalhes(reservaAtualTarefas);
  }, 300);
}

async function carregarDadosReserva(vendaId) {
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaId}`, {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar dados da reserva');
    
    const venda = await response.json();
    
    const infoEl = document.getElementById('tarefas-reserva-info');
    if (infoEl) {
      infoEl.innerHTML = `
        <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
          <span style="font-weight: 600;">Venda #${venda.numero_venda || venda.id}</span>
          <span>•</span>
          <span>${venda.pagante_nome || venda.cliente_nome || 'Cliente não identificado'}</span>
          <span>•</span>
          <span>${venda.destino || 'Destino não especificado'}</span>
        </div>
      `;
    }
  } catch (error) {
    console.error('Erro ao carregar dados da reserva:', error);
    const infoEl = document.getElementById('tarefas-reserva-info');
    if (infoEl) {
      infoEl.innerHTML = '<span style="color: #feb2b2;">Erro ao carregar informações</span>';
    }
  }
}

async function carregarTarefasReserva(vendaId) {
  try {
    const response = await fetch(`${API_URL}/reservas/${vendaId}/tarefas`, {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar tarefas');
    
    const data = await response.json();
    tarefasReservaAtual = data.tarefas || [];
    renderizarListaTarefas(data.tarefas || []);
  } catch (error) {
    console.error('Erro ao carregar tarefas:', error);
    const listaEl = document.getElementById('lista-tarefas-reserva');
    if (listaEl) {
      listaEl.innerHTML = '<div style="text-align: center; padding: 20px; color: #e53e3e;">Erro ao carregar tarefas</div>';
    }
  }
}

async function carregarUsuariosParaTarefas() {
  try {
    const response = await fetch(`${API_URL}/usuarios`, {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar usuários');
    
    const usuarios = await response.json();
    const selectEl = document.getElementById('tarefa-responsavel-custom');
    
    if (selectEl) {
      selectEl.innerHTML = '<option value="">Selecione um responsável...</option>' +
        usuarios.map(u => `<option value="${u.id}">${u.nome} (${u.cargo})</option>`).join('');
    }
  } catch (error) {
    console.error('Erro ao carregar usuários:', error);
    const selectEl = document.getElementById('tarefa-responsavel-custom');
    if (selectEl) {
      selectEl.innerHTML = '<option value="">Erro ao carregar usuários</option>';
    }
  }
}

function renderizarListaTarefas(tarefas) {
  const listaEl = document.getElementById('lista-tarefas-reserva');
  if (!listaEl) return;
  
  if (!tarefas || tarefas.length === 0) {
    listaEl.innerHTML = '<div style="text-align: center; padding: 40px 0; color: #a0aec0; font-size: 12px;">Nenhuma tarefa criada ainda</div>';
    return;
  }
  
  const tarefasPendentes = tarefas.filter(t => !t.concluida);
  const tarefasConcluidas = tarefas.filter(t => t.concluida);
  
  let html = '';
  
  if (tarefasPendentes.length > 0) {
    html += '<div style="margin-bottom: 16px;"><h4 style="font-size: 11px; font-weight: 600; color: #718096; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px;">Pendentes</h4>';
    html += tarefasPendentes.map(t => renderizarTarefaCard(t, false)).join('');
    html += '</div>';
  }
  
  if (tarefasConcluidas.length > 0) {
    html += '<div style="margin-bottom: 16px;"><h4 style="font-size: 11px; font-weight: 600; color: #718096; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px;">Concluídas</h4>';
    html += tarefasConcluidas.map(t => renderizarTarefaCard(t, true)).join('');
    html += '</div>';
  }
  
  listaEl.innerHTML = html;
}

function renderizarTarefaCard(tarefa, concluida) {
  const tipoIcons = {
    'checkin-antecipado': '✈️',
    'enviar-cartinha': '🏨',
    'enviar-vouchers': '📄',
    'confirmar-transfers': '🚗',
    'followup-pos-viagem': '⭐',
    'tarefa-urgente': '⚡',
    'outro': '📌'
  };
  
  const icon = tipoIcons[tarefa.tipo] || '📌';
  const isUrgent = tarefa.tipo === 'tarefa-urgente';
  const dataVencimento = tarefa.data_vencimento ? new Date(tarefa.data_vencimento).toLocaleDateString('pt-BR') : 'Sem prazo';
  const isVencida = tarefa.data_vencimento && new Date(tarefa.data_vencimento) < new Date() && !concluida;
  
  const podeExcluir = usuarioLogado && (usuarioLogado.cargo === 'diretor' || usuarioLogado.cargo === 'supervisor');
  
  return `
    <div style="background: ${concluida ? '#f7fafc' : 'white'}; border: 1px solid ${concluida ? '#e2e8f0' : '#cbd5e0'}; border-radius: 8px; padding: 12px; display: flex; align-items: start; gap: 12px; ${concluida ? 'opacity: 0.7;' : ''}">
      <input type="checkbox" ${concluida ? 'checked' : ''} onchange="concluirTarefa(${tarefa.id}, this.checked)" style="margin-top: 4px; width: 18px; height: 18px; cursor: pointer;">
      
      <div style="flex: 1;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
          <span style="font-size: 14px;">${icon}</span>
          <span style="font-size: 12px; font-weight: 600; color: #2d3748; ${concluida ? 'text-decoration: line-through;' : ''}">${tarefa.titulo}</span>
          ${isUrgent ? '<span style="background: #fed7d7; color: #c53030; padding: 2px 8px; border-radius: 12px; font-size: 10px; font-weight: 700;">URGENTE!</span>' : ''}
          ${isVencida ? '<span style="background: #fed7d7; color: #c53030; padding: 2px 8px; border-radius: 12px; font-size: 10px; font-weight: 700;">VENCIDA</span>' : ''}
        </div>
        
        ${tarefa.descricao ? `<div style="font-size: 11px; color: #718096; margin-bottom: 6px; ${concluida ? 'text-decoration: line-through;' : ''}">${tarefa.descricao}</div>` : ''}
        
        <div style="display: flex; gap: 12px; font-size: 11px; color: #a0aec0;">
          <span>📅 ${dataVencimento}</span>
          ${tarefa.responsavel_nome ? `<span>👤 ${tarefa.responsavel_nome}</span>` : ''}
        </div>
      </div>
      
      ${podeExcluir && !concluida ? `
        <button onclick="excluirTarefa(${tarefa.id})" class="btn btn-icon" style="background: #fed7d7; color: #c53030; padding: 6px; width: 32px; height: 32px; border-radius: 6px; border: none; cursor: pointer; font-size: 12px;">
          🗑️
        </button>
      ` : ''}
    </div>
  `;
}

window.adicionarTarefaRapida = async function(tipo) {
  if (!reservaAtualTarefas) {
    mostrarAlerta('Erro: Nenhuma reserva selecionada', 'error');
    return;
  }
  
  try {
    const tipoTitulos = {
      'checkin-antecipado': 'Check-in Antecipado (48h antes)',
      'enviar-cartinha': 'Enviar Cartinha do Hotel',
      'enviar-vouchers': 'Enviar Vouchers ao Cliente',
      'confirmar-transfers': 'Confirmar Transfers',
      'followup-pos-viagem': 'Follow-up Pós-Viagem',
      'tarefa-urgente': 'Tarefa Urgente'
    };
    
    const response = await fetch(`${API_URL}/reservas/tarefas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({
        venda_id: reservaAtualTarefas,
        tipo: tipo,
        titulo: tipoTitulos[tipo] || 'Tarefa Rápida',
        auto_calcular_prazo: true
      })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Erro ao criar tarefa');
    }
    
    mostrarAlerta('✅ Tarefa criada com sucesso!', 'success');
    await carregarTarefasReserva(reservaAtualTarefas);
  } catch (error) {
    console.error('Erro ao adicionar tarefa rápida:', error);
    mostrarAlerta('Erro ao criar tarefa: ' + error.message, 'error');
  }
}

window.criarTodasTarefasAutomaticamente = async function() {
  if (!reservaAtualTarefas) {
    mostrarAlerta('Nenhuma reserva selecionada', 'error');
    return;
  }
  
  const confirmar = confirm('🚀 Isso vai criar automaticamente TODAS as 6 tarefas para esta reserva:\n\n✈️ Check-in Antecipado\n🏨 Cartinha do Hotel\n📄 Vouchers\n🚗 Transfers\n⭐ Follow-up\n⚡ Tarefa Urgente\n\nDeseja continuar?');
  
  if (!confirmar) return;
  
  const tiposTarefas = [
    'checkin-antecipado',
    'enviar-cartinha',
    'enviar-vouchers',
    'confirmar-transfers',
    'followup-pos-viagem',
    'tarefa-urgente'
  ];
  
  const tipoTitulos = {
    'checkin-antecipado': 'Check-in Antecipado (48h antes)',
    'enviar-cartinha': 'Enviar Cartinha do Hotel',
    'enviar-vouchers': 'Enviar Vouchers ao Cliente',
    'confirmar-transfers': 'Confirmar Transfers',
    'followup-pos-viagem': 'Follow-up Pós-Viagem',
    'tarefa-urgente': 'Tarefa Urgente'
  };
  
  try {
    let sucessos = 0;
    let erros = 0;
    
    for (const tipo of tiposTarefas) {
      try {
        const response = await fetch(`${API_URL}/reservas/tarefas`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          credentials: 'include',
          body: JSON.stringify({
            venda_id: reservaAtualTarefas,
            tipo: tipo,
            titulo: tipoTitulos[tipo],
            auto_calcular_prazo: true
          })
        });
        
        if (response.ok) {
          sucessos++;
        } else {
          erros++;
        }
      } catch (err) {
        erros++;
        console.error(`Erro ao criar tarefa ${tipo}:`, err);
      }
    }
    
    await carregarTarefasReserva(reservaAtualTarefas);
    
    if (erros === 0) {
      mostrarAlerta(`🎉 Todas as ${sucessos} tarefas foram criadas com sucesso!`, 'success');
    } else {
      mostrarAlerta(`✅ ${sucessos} tarefas criadas com sucesso. ${erros} falharam.`, 'warning');
    }
    
  } catch (error) {
    console.error('Erro ao criar tarefas automaticamente:', error);
    mostrarAlerta('Erro ao criar tarefas: ' + error.message, 'error');
  }
}

window.concluirTarefa = async function(tarefaId, concluir) {
  try {
    const response = await fetch(`${API_URL}/reservas/tarefas/${tarefaId}/concluir`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({ concluida: concluir })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Erro ao atualizar tarefa');
    }
    
    mostrarAlerta(concluir ? '✅ Tarefa concluída!' : '↩️ Tarefa reaberta', 'success');
    await carregarTarefasReserva(reservaAtualTarefas);
  } catch (error) {
    console.error('Erro ao concluir tarefa:', error);
    mostrarAlerta('Erro ao atualizar tarefa: ' + error.message, 'error');
    
    await carregarTarefasReserva(reservaAtualTarefas);
  }
}

window.excluirTarefa = async function(tarefaId) {
  if (!confirm('Tem certeza que deseja excluir esta tarefa?')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/reservas/tarefas/${tarefaId}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Erro ao excluir tarefa');
    }
    
    mostrarAlerta('🗑️ Tarefa excluída com sucesso', 'success');
    await carregarTarefasReserva(reservaAtualTarefas);
  } catch (error) {
    console.error('Erro ao excluir tarefa:', error);
    mostrarAlerta('Erro ao excluir tarefa: ' + error.message, 'error');
  }
}

window.toggleFormTarefaCustomizada = function() {
  const form = document.getElementById('form-tarefa-customizada');
  const icon = document.getElementById('icon-toggle-tarefa');
  
  if (form.style.display === 'none') {
    form.style.display = 'block';
    icon.style.transform = 'rotate(180deg)';
    
    const dataInput = document.getElementById('tarefa-data-vencimento-custom');
    if (dataInput) {
      const hoje = new Date();
      dataInput.min = hoje.toISOString().split('T')[0];
    }
  } else {
    form.style.display = 'none';
    icon.style.transform = 'rotate(0deg)';
    
    document.getElementById('tarefa-tipo-custom').value = 'checkin-antecipado';
    document.getElementById('tarefa-titulo-custom').value = '';
    document.getElementById('tarefa-descricao-custom').value = '';
    document.getElementById('tarefa-data-vencimento-custom').value = '';
    document.getElementById('tarefa-responsavel-custom').value = '';
  }
}

window.salvarTarefaCustomizada = async function() {
  if (!reservaAtualTarefas) {
    mostrarAlerta('Erro: Nenhuma reserva selecionada', 'error');
    return;
  }
  
  const tipo = document.getElementById('tarefa-tipo-custom').value;
  const titulo = document.getElementById('tarefa-titulo-custom').value.trim();
  const descricao = document.getElementById('tarefa-descricao-custom').value.trim();
  const dataVencimento = document.getElementById('tarefa-data-vencimento-custom').value;
  const responsavelId = document.getElementById('tarefa-responsavel-custom').value;
  
  if (!titulo) {
    mostrarAlerta('Por favor, preencha o título da tarefa', 'error');
    return;
  }
  
  if (!dataVencimento) {
    mostrarAlerta('Por favor, selecione a data de vencimento', 'error');
    return;
  }
  
  if (!responsavelId) {
    mostrarAlerta('Por favor, selecione o responsável', 'error');
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/reservas/tarefas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({
        venda_id: reservaAtualTarefas,
        tipo: tipo,
        titulo: titulo,
        descricao: descricao || null,
        data_vencimento: dataVencimento,
        responsavel_id: parseInt(responsavelId)
      })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Erro ao criar tarefa');
    }
    
    mostrarAlerta('✅ Tarefa customizada criada com sucesso!', 'success');
    toggleFormTarefaCustomizada();
    await carregarTarefasReserva(reservaAtualTarefas);
  } catch (error) {
    console.error('Erro ao salvar tarefa customizada:', error);
    mostrarAlerta('Erro ao criar tarefa: ' + error.message, 'error');
  }
}

async function carregarLeadsBlackFriday() {
  console.log('[DEBUG] Iniciando carregamento de leads Black Friday...');
  
  const loadingEl = document.getElementById('leads-bf-loading');
  const contentEl = document.getElementById('leads-bf-content');
  const noLeadsEl = document.getElementById('no-leads-bf');
  
  if (!loadingEl || !contentEl || !noLeadsEl) {
    console.error('[ERRO] Elementos do DOM não encontrados:', { loadingEl, contentEl, noLeadsEl });
    mostrarAlerta('Erro ao carregar página de leads.', 'error');
    return;
  }
  
  loadingEl.style.display = 'block';
  loadingEl.innerHTML = '⏳ Carregando leads...';
  contentEl.style.display = 'none';
  
  try {
    const response = await fetch('/api/leads/blackfriday/list', {
      credentials: 'include'
    });
    
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        mostrarAlerta('Acesso negado. Apenas diretores podem acessar esta página.', 'error');
        showPage('dashboard');
        return;
      }
      throw new Error('Erro ao carregar leads');
    }

    const data = await response.json();
    
    document.getElementById('total-pageviews-bf').textContent = data.totalPageviews;
    document.getElementById('total-clicks-bf').textContent = data.totalClicks;
    document.getElementById('total-leads-bf').textContent = data.totalLeads;
    
    const conversionRate = data.totalPageviews > 0 
      ? ((data.totalLeads / data.totalPageviews) * 100).toFixed(1) + '%'
      : '0%';
    document.getElementById('conversion-rate-bf').textContent = conversionRate;

    const tbody = document.getElementById('leads-bf-tbody');
    tbody.innerHTML = '';

    if (data.leads.length === 0) {
      noLeadsEl.style.display = 'block';
    } else {
      noLeadsEl.style.display = 'none';
      
      data.leads.forEach((lead, index) => {
        const tr = document.createElement('tr');
        
        const dataFormatada = new Date(lead.created_at).toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        });

        const whatsappClean = lead.whatsapp.replace(/\D/g, '');
        
        tr.innerHTML = `
          <td>${data.leads.length - index}</td>
          <td><strong>${lead.nome}</strong></td>
          <td>${lead.email}</td>
          <td>
            <a href="https://wa.me/55${whatsappClean}" target="_blank" class="whatsapp-link">
              📱 ${lead.whatsapp}
            </a>
          </td>
          <td><span class="date-badge">${dataFormatada}</span></td>
          <td style="font-size: 12px; color: #94a3b8;">${lead.ip_address || '-'}</td>
        `;
        
        tbody.appendChild(tr);
      });
    }

    loadingEl.style.display = 'none';
    contentEl.style.display = 'block';

  } catch (error) {
    console.error('Erro ao carregar leads:', error);
    loadingEl.innerHTML = '<p style="color: #ef4444;">❌ Erro ao carregar leads. Tente novamente.</p>';
    loadingEl.style.display = 'block';
    contentEl.style.display = 'none';
  }
}

window.abrirConfiguracoesWhatsApp = abrirConfiguracoesWhatsApp;
window.fecharConfiguracoesWhatsApp = fecharConfiguracoesWhatsApp;
window.salvarConfiguracoesWhatsApp = salvarConfiguracoesWhatsApp;
window.atualizarNumerosWhatsApp = atualizarNumerosWhatsApp;
window.corrigirConversasSemNumero = corrigirConversasSemNumero;
window.unificarConversasDuplicadas = unificarConversasDuplicadas;

// ========== FUNÇÕES DE EDIÇÃO DE CLIENTE ==========

let clienteEmEdicao = null;

function abrirEdicaoCliente() {
  console.log('🟢 Abrindo edição de cliente');
  
  if (!window.conversaAtiva || !window.conversaAtiva.pessoaId) {
    mostrarToast('warning', 'Atenção', 'Nenhum cliente vinculado a esta conversa');
    return;
  }
  
  const pessoaId = window.conversaAtiva.pessoaId;
  console.log('📋 ID da pessoa:', pessoaId);
  
  // Buscar dados completos da pessoa
  fetch(`/api/pessoas/${pessoaId}`, {
    method: 'GET',
    credentials: 'include'
  })
  .then(res => res.json())
  .then(pessoa => {
    console.log('✅ Dados do cliente carregados:', pessoa);
    clienteEmEdicao = pessoa;
    
    // Preencher formulário
    document.getElementById('edit-nome').value = pessoa.nome || '';
    document.getElementById('edit-cpf-cnpj').value = pessoa.cpf_cnpj || '';
    document.getElementById('edit-rg').value = pessoa.rg || '';
    document.getElementById('edit-data-nascimento').value = pessoa.data_nascimento ? pessoa.data_nascimento.split('T')[0] : '';
    document.getElementById('edit-sexo').value = pessoa.sexo || '';
    document.getElementById('edit-telefone').value = pessoa.telefone || '';
    document.getElementById('edit-email').value = pessoa.email || '';
    document.getElementById('edit-endereco').value = pessoa.endereco || '';
    
    // Documentos
    document.getElementById('edit-passaporte-numero').value = pessoa.passaporte_numero || '';
    document.getElementById('edit-passaporte-validade').value = pessoa.passaporte_validade ? pessoa.passaporte_validade.split('T')[0] : '';
    document.getElementById('edit-passaporte-pais').value = pessoa.passaporte_pais || '';
    document.getElementById('edit-vistos').value = pessoa.vistos || '';
    
    // Preferências
    document.getElementById('edit-preferencias-bagagem').value = pessoa.preferencias_bagagem || '';
    document.getElementById('edit-preferencias-assento').value = pessoa.preferencias_assento || '';
    document.getElementById('edit-preferencias-alimentacao').value = pessoa.preferencias_alimentacao || '';
    document.getElementById('edit-preferencias-assistencia').value = pessoa.preferencias_assistencia || '';
    
    // Corporativo
    const isCorporativo = pessoa.is_corporativo || false;
    document.getElementById('edit-is-corporativo').checked = isCorporativo;
    document.getElementById('campos-corporativos').style.display = isCorporativo ? 'block' : 'none';
    document.getElementById('edit-razao-social').value = pessoa.razao_social || '';
    document.getElementById('edit-cnpj-empresa').value = pessoa.cnpj_empresa || '';
    document.getElementById('edit-contrato').value = pessoa.contrato || '';
    document.getElementById('edit-aprovadores').value = pessoa.aprovadores || '';
    
    // Observações
    document.getElementById('edit-observacoes').value = pessoa.observacoes || '';
    
    // Abrir modal
    document.getElementById('modal-edicao-cliente').style.display = 'flex';
    mudarAbaEdicao('dados-principais');
  })
  .catch(error => {
    console.error('❌ Erro ao carregar dados do cliente:', error);
    mostrarToast('error', 'Erro', 'Não foi possível carregar os dados do cliente');
  });
}

function fecharModalEdicaoCliente() {
  document.getElementById('modal-edicao-cliente').style.display = 'none';
  clienteEmEdicao = null;
}

function mudarAbaEdicao(aba) {
  // Ocultar todas as abas
  document.querySelectorAll('.tab-content-edit').forEach(tab => {
    tab.style.display = 'none';
  });
  
  // Resetar estilos dos botões
  document.querySelectorAll('.tab-btn-edit').forEach(btn => {
    btn.style.background = '#f7fafc';
    btn.style.color = '#4a5568';
  });
  
  // Mostrar aba selecionada
  document.getElementById(`tab-${aba}`).style.display = 'block';
  
  // Destacar botão ativo
  const btnAtivo = document.querySelector(`.tab-btn-edit[data-tab="${aba}"]`);
  if (btnAtivo) {
    btnAtivo.style.background = '#2563eb';
    btnAtivo.style.color = 'white';
  }
}

function toggleCamposCorporativos() {
  const checkbox = document.getElementById('edit-is-corporativo');
  const campos = document.getElementById('campos-corporativos');
  campos.style.display = checkbox.checked ? 'block' : 'none';
}

async function salvarEdicaoCliente() {
  console.log('💾 Salvando edição de cliente');
  
  if (!clienteEmEdicao) {
    mostrarToast('error', 'Erro', 'Nenhum cliente em edição');
    return;
  }
  
  const nome = document.getElementById('edit-nome').value.trim();
  
  if (!nome) {
    mostrarToast('warning', 'Atenção', 'O nome é obrigatório');
    document.getElementById('edit-nome').focus();
    mudarAbaEdicao('dados-principais');
    return;
  }
  
  const dadosAtualizados = {
    nome,
    cpf_cnpj: document.getElementById('edit-cpf-cnpj').value.trim() || null,
    rg: document.getElementById('edit-rg').value.trim() || null,
    data_nascimento: document.getElementById('edit-data-nascimento').value || null,
    sexo: document.getElementById('edit-sexo').value || null,
    telefone: document.getElementById('edit-telefone').value.trim() || null,
    email: document.getElementById('edit-email').value.trim() || null,
    endereco: document.getElementById('edit-endereco').value.trim() || null,
    
    passaporte_numero: document.getElementById('edit-passaporte-numero').value.trim() || null,
    passaporte_validade: document.getElementById('edit-passaporte-validade').value || null,
    passaporte_pais: document.getElementById('edit-passaporte-pais').value.trim() || null,
    vistos: document.getElementById('edit-vistos').value.trim() || null,
    
    preferencias_bagagem: document.getElementById('edit-preferencias-bagagem').value.trim() || null,
    preferencias_assento: document.getElementById('edit-preferencias-assento').value.trim() || null,
    preferencias_alimentacao: document.getElementById('edit-preferencias-alimentacao').value.trim() || null,
    preferencias_assistencia: document.getElementById('edit-preferencias-assistencia').value.trim() || null,
    
    is_corporativo: document.getElementById('edit-is-corporativo').checked,
    razao_social: document.getElementById('edit-razao-social').value.trim() || null,
    cnpj_empresa: document.getElementById('edit-cnpj-empresa').value.trim() || null,
    contrato: document.getElementById('edit-contrato').value.trim() || null,
    aprovadores: document.getElementById('edit-aprovadores').value.trim() || null,
    
    observacoes: document.getElementById('edit-observacoes').value.trim() || null
  };
  
  console.log('📤 Dados a serem enviados:', dadosAtualizados);
  
  try {
    const response = await fetch(`/api/pessoas/${clienteEmEdicao.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(dadosAtualizados)
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao salvar cliente');
    }
    
    const pessoaAtualizada = await response.json();
    console.log('✅ Cliente atualizado:', pessoaAtualizada);
    
    mostrarToast('success', 'Sucesso', 'Dados do cliente atualizados com sucesso!');
    fecharModalEdicaoCliente();
    
    // Atualizar painel lateral se estiver aberto
    if (window.conversaAtiva && window.conversaAtiva.pessoaId === pessoaAtualizada.id) {
      const infoNome = document.getElementById('info-nome');
      if (infoNome) {
        infoNome.textContent = pessoaAtualizada.nome;
      }
    }
    
  } catch (error) {
    console.error('❌ Erro ao salvar cliente:', error);
    mostrarToast('error', 'Erro', error.message);
  }
}

window.abrirEdicaoCliente = abrirEdicaoCliente;
window.fecharModalEdicaoCliente = fecharModalEdicaoCliente;
window.mudarAbaEdicao = mudarAbaEdicao;
window.toggleCamposCorporativos = toggleCamposCorporativos;
window.salvarEdicaoCliente = salvarEdicaoCliente;

// ========================================
// TEMPLATES DO WHATSAPP
// ========================================

let templatesDisponiveis = {};
let templateSelecionado = null;

async function abrirSeletorTemplates() {
  if (!conversaAtiva) {
    mostrarToast('warning', 'Atenção', 'Selecione uma conversa primeiro');
    return;
  }

  const modal = document.getElementById('modal-templates-whatsapp');
  modal.style.display = 'flex';

  // Resetar para lista de templates
  document.getElementById('seletor-template-container').style.display = 'block';
  document.getElementById('formulario-variaveis-container').style.display = 'none';

  await carregarTemplates();
}

async function carregarTemplates() {
  try {
    const listaEl = document.getElementById('lista-templates');
    listaEl.innerHTML = '<div style="text-align: center; padding: 40px; color: #a0aec0;"><div style="font-size: 48px; margin-bottom: 12px;">⏳</div><div>Carregando templates...</div></div>';

    const response = await fetch(`${API_URL}/whatsapp/templates`, {
      credentials: 'include'
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || 'Erro ao carregar templates');
    }

    templatesDisponiveis = await response.json();
    const categorias = Object.keys(templatesDisponiveis || {});
    
    // 🔍 LOG DETALHADO: Mostrar templates carregados do banco
    console.log('🔍 [FRONTEND DEBUG] Templates carregados do banco de dados:');
    console.log(`   📊 Total de categorias: ${categorias.length}`);
    categorias.forEach(cat => {
      console.log(`   📂 ${cat}: ${templatesDisponiveis[cat].length} templates`);
      templatesDisponiveis[cat].forEach((t, i) => {
        console.log(`      ${i+1}. ${t.template_name} (${t.idioma})`);
      });
    });

    if (categorias.length === 0) {
      listaEl.innerHTML = `
        <div style="text-align: center; padding: 40px;">
          <div style="font-size: 48px; margin-bottom: 16px;">📋</div>
          <div style="font-size: 14px; color: #2d3748; margin-bottom: 8px; font-weight: 600;">Nenhum template encontrado</div>
          <div style="font-size: 12px; color: #718096; margin-bottom: 20px;">Você precisa sincronizar os templates do WhatsApp Business primeiro</div>
          <button onclick="sincronizarTemplates()" class="btn btn-primary" style="padding: 12px 24px;">
            🔄 Sincronizar Templates do WABA
          </button>
        </div>
      `;
      return;
    }

    listaEl.innerHTML = '';

    categorias.forEach(categoria => {
      const templates = templatesDisponiveis[categoria];

      // Header da categoria
      const headerCat = document.createElement('div');
      headerCat.style.cssText = 'font-size: 11px; font-weight: 700; color: #718096; text-transform: uppercase; letter-spacing: 0.5px; margin-top: 16px; margin-bottom: 8px; padding: 0 4px;';
      headerCat.textContent = categoria.replace(/_/g, ' ');
      listaEl.appendChild(headerCat);

      templates.forEach(template => {
        const card = document.createElement('div');
        card.style.cssText = `
          background: white;
          padding: 16px;
          border-radius: 8px;
          border: 2px solid #e2e8f0;
          cursor: pointer;
          transition: all 0.2s;
        `;
        card.onmouseover = () => {
          card.style.borderColor = '#48bb78';
          card.style.boxShadow = '0 4px 12px rgba(72, 187, 120, 0.2)';
        };
        card.onmouseout = () => {
          card.style.borderColor = '#e2e8f0';
          card.style.boxShadow = 'none';
        };
        card.onclick = () => selecionarTemplate(template);

        card.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
            <div style="font-weight: 600; color: #2d3748; font-size: 13px;">${escapeHtml(template.template_name)}</div>
            ${template.num_variaveis > 0 ? `<div style="background: #e6fffa; color: #047857; padding: 4px 8px; border-radius: 12px; font-size: 10px; font-weight: 600;">${template.num_variaveis} variáveis</div>` : ''}
          </div>
          <div style="font-size: 12px; color: #718096; line-height: 1.5; white-space: pre-wrap;">${escapeHtml(template.corpo_mensagem).substring(0, 150)}${template.corpo_mensagem.length > 150 ? '...' : ''}</div>
        `;

        listaEl.appendChild(card);
      });
    });

  } catch (error) {
    console.error('Erro ao carregar templates:', error);
    const listaEl = document.getElementById('lista-templates');
    listaEl.innerHTML = `
      <div style="text-align: center; padding: 40px; color: #f56565;">
        <div style="font-size: 48px; margin-bottom: 12px;">⚠️</div>
        <div>Erro ao carregar templates</div>
      </div>
    `;
  }
}

function selecionarTemplate(template) {
  templateSelecionado = template;

  // Ocultar lista, mostrar formulário
  document.getElementById('seletor-template-container').style.display = 'none';
  document.getElementById('formulario-variaveis-container').style.display = 'block';

  // Atualizar preview
  document.getElementById('preview-template').textContent = template.corpo_mensagem;

  // Criar campos para as variáveis
  const camposContainer = document.getElementById('campos-variaveis');
  camposContainer.innerHTML = '';

  if (template.num_variaveis > 0) {
    // Sugestões inteligentes baseadas na conversa e reservas vinculadas
    const sugestoes = obterSugestoesVariaveis(template.num_variaveis);

    for (let i = 1; i <= template.num_variaveis; i++) {
      const sugestao = sugestoes[i - 1] || '';

      const campo = document.createElement('div');
      campo.innerHTML = `
        <label style="display: block; font-weight: 600; color: #2d3748; margin-bottom: 6px; font-size: 12px;">
          Variável {{${i}}}
        </label>
        <input 
          type="text" 
          id="var-${i}" 
          class="form-control" 
          placeholder="Digite o valor para {{${i}}}"
          value="${escapeHtml(sugestao)}"
          style="width: 100%; padding: 10px 12px; border: 2px solid #e2e8f0; border-radius: 8px; font-size: 13px;"
          oninput="atualizarPreviewTemplate()"
        />
        <small style="font-size: 11px; color: #a0aec0; margin-top: 4px; display: block;">
          ${obterDescricaoVariavel(i)}
        </small>
      `;
      camposContainer.appendChild(campo);
    }

    // Atualizar preview inicial
    atualizarPreviewTemplate();
  }
}

function obterSugestoesVariaveis(numVariaveis) {
  const sugestoes = [];
  
  // {{1}} = Nome do cliente
  const nomeCliente = conversaAtiva?.conversa?.pessoa_nome || conversaAtiva?.conversa?.numero_whatsapp || '';
  sugestoes.push(nomeCliente);

  // {{2}} = Destino/Pacote (da reserva vinculada)
  // Vamos buscar da primeira reserva vinculada se houver
  const reservaVinculada = conversaAtiva?.vendas?.[0];
  if (reservaVinculada) {
    // Tentar extrair destino dos itens da venda
    sugestoes.push(reservaVinculada.destino || 'Pacote de Viagem');
  } else {
    sugestoes.push('');
  }

  // {{3}} = Número do protocolo/reserva
  if (reservaVinculada) {
    sugestoes.push(`MT-${reservaVinculada.numero}`);
  } else {
    sugestoes.push('');
  }

  // Preencher o restante vazio
  while (sugestoes.length < numVariaveis) {
    sugestoes.push('');
  }

  return sugestoes;
}

function obterDescricaoVariavel(index) {
  const descricoes = {
    1: 'Geralmente: Nome do cliente',
    2: 'Geralmente: Destino ou pacote',
    3: 'Geralmente: Número do protocolo/reserva'
  };
  return descricoes[index] || `Variável ${index} do template`;
}

function atualizarPreviewTemplate() {
  if (!templateSelecionado) return;

  let preview = templateSelecionado.corpo_mensagem;

  for (let i = 1; i <= templateSelecionado.num_variaveis; i++) {
    const input = document.getElementById(`var-${i}`);
    if (input) {
      const valor = input.value || `{{${i}}}`;
      preview = preview.replace(`{{${i}}}`, valor);
    }
  }

  document.getElementById('preview-template').textContent = preview;
}

async function enviarTemplateSelecionado() {
  if (!templateSelecionado) return;

  try {
    // Coletar valores das variáveis
    const variaveis = [];
    for (let i = 1; i <= templateSelecionado.num_variaveis; i++) {
      const input = document.getElementById(`var-${i}`);
      if (!input || !input.value.trim()) {
        mostrarToast('warning', 'Atenção', `Preencha a variável {{${i}}} antes de enviar`);
        input?.focus();
        return;
      }
      variaveis.push(input.value.trim());
    }

    const payload = {
      conversa_id: conversaAtiva.id,
      template_name: templateSelecionado.template_name,
      variaveis: variaveis
    };

    console.log('📤 Enviando template:', payload);

    const response = await fetch(`${API_URL}/whatsapp/enviar-template`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao enviar template');
    }

    const data = await response.json();
    console.log('✅ Template enviado:', data);

    mostrarToast('success', 'Template Enviado', 'Mensagem template enviada com sucesso!');
    fecharModalTemplates();

    // A mensagem já vai aparecer via Socket.IO, não precisa adicionar manualmente

  } catch (error) {
    console.error('❌ Erro ao enviar template:', error);
    mostrarToast('error', 'Erro', error.message);
  }
}

function voltarParaListaTemplates() {
  templateSelecionado = null;
  document.getElementById('seletor-template-container').style.display = 'block';
  document.getElementById('formulario-variaveis-container').style.display = 'none';
}

function fecharModalTemplates() {
  document.getElementById('modal-templates-whatsapp').style.display = 'none';
  templateSelecionado = null;
}

async function sincronizarTemplates(event) {
  try {
    const btn = event.target;
    btn.disabled = true;
    btn.textContent = '⏳ Sincronizando...';
    
    console.log('🔄 [FRONTEND] Iniciando sincronização de templates...');
    
    const response = await fetch(`${API_URL}/whatsapp/templates/sincronizar`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao sincronizar templates');
    }
    
    const data = await response.json();
    console.log('✅ [FRONTEND] Sincronização concluída:', data);
    console.log(`   📊 Total: ${data.total} templates`);
    console.log(`   ✨ Novos: ${data.novos}`);
    console.log(`   🔄 Atualizados: ${data.atualizados}`);
    
    mostrarToast('success', 'Sucesso', `Templates sincronizados! ${data.novos} novos, ${data.atualizados} atualizados`);
    
    // Recarregar templates e mostrar o que foi carregado
    console.log('📥 [FRONTEND] Recarregando lista de templates...');
    await carregarTemplates();
    
    // Restaurar botão
    btn.disabled = false;
    btn.innerHTML = '<span>🔄</span><span>Atualizar</span>';
    
  } catch (error) {
    console.error('❌ [FRONTEND] Erro ao sincronizar templates:', error);
    mostrarToast('error', 'Erro', error.message);
    
    // Restaurar botão
    const btn = event.target;
    btn.disabled = false;
    btn.innerHTML = '<span>🔄</span><span>Atualizar</span>';
  }
}

window.abrirSeletorTemplates = abrirSeletorTemplates;
window.fecharModalTemplates = fecharModalTemplates;
window.enviarTemplateSelecionado = enviarTemplateSelecionado;
window.voltarParaListaTemplates = voltarParaListaTemplates;
window.sincronizarTemplates = sincronizarTemplates;

// ========================================
// WHATSAPP BUSINESS CALLING
// ========================================

let chamadaAtiva = null;

async function iniciarChamada() {
  if (!conversaAtiva) {
    mostrarToast('warning', 'Atenção', 'Selecione uma conversa primeiro');
    return;
  }
  
  try {
    const nomeCliente = conversaAtiva.pessoaNome || conversaAtiva.numero_whatsapp || 'Cliente';
    
    // Exibir modal de chamada em estado "discando"
    exibirModalChamada({
      status: 'discando',
      cliente: nomeCliente,
      callId: null
    });
    
    const response = await fetch(`${API_URL}/whatsapp/iniciar-chamada`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        conversa_id: conversaAtiva.id
      })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao iniciar chamada');
    }
    
    const data = await response.json();
    chamadaAtiva = data.chamada;
    
    console.log('✅ Chamada iniciada:', chamadaAtiva);
    
    // Atualizar modal para status "tocando"
    exibirModalChamada({
      status: 'ringing',
      cliente: nomeCliente,
      callId: chamadaAtiva.call_id,
      iniciadaEm: chamadaAtiva.iniciada_em
    });
    
  } catch (error) {
    console.error('❌ Erro ao iniciar chamada:', error);
    mostrarToast('error', 'Erro', error.message);
    fecharModalChamada();
  }
}

function exibirModalChamada(info) {
  let modal = document.getElementById('modal-chamada-whatsapp');
  
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-chamada-whatsapp';
    modal.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.7);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
    `;
    document.body.appendChild(modal);
  }
  
  const statusInfo = {
    discando: { icone: '📞', texto: 'Discando...', cor: '#3b82f6' },
    ringing: { icone: '📞', texto: 'Chamando...', cor: '#3b82f6', pulsar: true },
    accepted: { icone: '📞', texto: 'Em chamada', cor: '#10b981' },
    rejected: { icone: '📵', texto: 'Chamada recusada', cor: '#ef4444' },
    ended: { icone: '📴', texto: 'Chamada encerrada', cor: '#6b7280' }
  };
  
  const status = statusInfo[info.status] || statusInfo.discando;
  
  let botoesHTML = '';
  if (info.status === 'ringing' || info.status === 'accepted') {
    botoesHTML = `
      <button onclick="encerrarChamada()" style="
        background: #ef4444;
        color: white;
        border: none;
        padding: 14px 28px;
        border-radius: 50px;
        font-size: 16px;
        font-weight: 600;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 8px;
        box-shadow: 0 4px 12px rgba(239, 68, 68, 0.3);
      ">
        📴 Encerrar
      </button>
    `;
  } else if (info.status === 'ended' || info.status === 'rejected') {
    botoesHTML = `
      <button onclick="fecharModalChamada()" style="
        background: #6b7280;
        color: white;
        border: none;
        padding: 14px 28px;
        border-radius: 50px;
        font-size: 16px;
        font-weight: 600;
        cursor: pointer;
      ">
        Fechar
      </button>
    `;
  }
  
  const pulsarStyle = status.pulsar ? `
    @keyframes pulsar {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.1); opacity: 0.8; }
    }
    animation: pulsar 1.5s ease-in-out infinite;
  ` : '';
  
  modal.innerHTML = `
    <style>${pulsarStyle}</style>
    <div style="
      background: white;
      border-radius: 20px;
      padding: 40px;
      min-width: 400px;
      text-align: center;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
    ">
      <div style="
        font-size: 80px;
        margin-bottom: 20px;
        ${status.pulsar ? 'animation: pulsar 1.5s ease-in-out infinite;' : ''}
      ">${status.icone}</div>
      
      <div style="font-size: 24px; font-weight: 600; color: #2d3748; margin-bottom: 8px;">
        ${escapeHtml(info.cliente)}
      </div>
      
      <div style="font-size: 16px; color: ${status.cor}; margin-bottom: 24px; font-weight: 500;">
        ${status.texto}
      </div>
      
      ${info.duracao ? `<div style="font-size: 14px; color: #718096; margin-bottom: 20px;">Duração: ${info.duracao}</div>` : ''}
      
      <div style="display: flex; gap: 12px; justify-content: center; margin-top: 24px;">
        ${botoesHTML}
      </div>
    </div>
  `;
  
  modal.style.display = 'flex';
}

async function encerrarChamada() {
  if (!chamadaAtiva) return;
  
  try {
    const response = await fetch(`${API_URL}/whatsapp/atualizar-chamada/${chamadaAtiva.call_id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ status: 'ended' })
    });
    
    if (!response.ok) {
      throw new Error('Erro ao encerrar chamada');
    }
    
    const nomeCliente = conversaAtiva?.pessoaNome || conversaAtiva?.numero_whatsapp || 'Cliente';
    
    exibirModalChamada({
      status: 'ended',
      cliente: nomeCliente,
      callId: chamadaAtiva.call_id
    });
    
    chamadaAtiva = null;
    
    setTimeout(() => {
      fecharModalChamada();
    }, 2000);
    
  } catch (error) {
    console.error('❌ Erro ao encerrar chamada:', error);
    mostrarToast('error', 'Erro', error.message);
  }
}

function fecharModalChamada() {
  const modal = document.getElementById('modal-chamada-whatsapp');
  if (modal) {
    modal.style.display = 'none';
  }
  chamadaAtiva = null;
}

// ========== NOVAS FUNÇÕES DE CHAMADA (MODAIS HTML) ==========

let timerChamadaInterval = null;
let chamadaInicio = null;

// 🎙️ Variáveis para áudio bidirecional
let audioContext = null;
let micStream = null;
let micSource = null;
let scriptProcessor = null;
let audioQueue = [];
let isPlayingAudio = false;
let currentCallId = null;

// 🎵 Função para iniciar captura de microfone
async function iniciarAudioBidirecional(callId) {
  try {
    console.log('═══════════════════════════════════════════════');
    console.log('🎙️ [AUDIO] INICIANDO ÁUDIO BIDIRECIONAL');
    console.log('═══════════════════════════════════════════════');
    console.log('📞 Call ID:', callId);
    currentCallId = callId;
    
    // 🔌 Verificar Socket.IO
    if (!socket || !socket.connected) {
      throw new Error('Socket.IO não está conectado! Reconecte antes de aceitar chamada.');
    }
    console.log('✅ [SOCKET] Socket.IO conectado:', socket.id);
    
    // Criar AudioContext
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    console.log('✅ [AUDIO] AudioContext criado');
    console.log('   - Sample rate:', audioContext.sampleRate, 'Hz');
    console.log('   - Estado:', audioContext.state);
    
    // 🔊 IMPORTANTE: Resumir AudioContext se estiver suspenso
    if (audioContext.state === 'suspended') {
      await audioContext.resume();
      console.log('✅ [AUDIO] AudioContext resumido (estava suspenso)');
    }
    
    // 🎤 Solicitar acesso ao microfone
    console.log('🎤 [AUDIO] Solicitando permissão de microfone...');
    micStream = await navigator.mediaDevices.getUserMedia({ 
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        sampleRate: 48000
      }
    });
    
    const tracks = micStream.getAudioTracks();
    console.log('✅ [AUDIO] Microfone capturado com sucesso!');
    console.log('   - Tracks:', tracks.length);
    if (tracks.length > 0) {
      console.log('   - Label:', tracks[0].label);
      console.log('   - Enabled:', tracks[0].enabled);
      console.log('   - Muted:', tracks[0].muted);
      console.log('   - Settings:', tracks[0].getSettings());
    }
    
    // Criar source do microfone
    micSource = audioContext.createMediaStreamSource(micStream);
    console.log('✅ [AUDIO] MediaStreamSource criado');
    
    // Criar processador de áudio para capturar samples
    scriptProcessor = audioContext.createScriptProcessor(4096, 1, 1);
    console.log('✅ [AUDIO] ScriptProcessor criado (buffer: 4096)');
    
    let audioFrameCount = 0;
    let primeiroEnvio = true;
    scriptProcessor.onaudioprocess = (event) => {
      const inputData = event.inputBuffer.getChannelData(0);
      audioFrameCount++;
      
      // 🔍 Detectar se há som no microfone (RMS > threshold)
      let rms = 0;
      for (let i = 0; i < inputData.length; i++) {
        rms += inputData[i] * inputData[i];
      }
      rms = Math.sqrt(rms / inputData.length);
      
      // Log a cada 50 frames (~5 segundos) ou no primeiro frame
      if (audioFrameCount === 1 || audioFrameCount % 50 === 0) {
        console.log(`🎤 [AUDIO] Frame ${audioFrameCount} - RMS: ${rms.toFixed(4)} (${rms > 0.01 ? '🔊 COM SOM' : '🔇 silêncio'})`);
      }
      
      // Converter Float32 para Int16
      const int16Data = new Int16Array(inputData.length);
      for (let i = 0; i < inputData.length; i++) {
        const s = Math.max(-1, Math.min(1, inputData[i]));
        int16Data[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
      }
      
      // 📦 Dividir buffer grande em chunks de 10ms (480 samples para 48kHz)
      const chunkSize = Math.floor(audioContext.sampleRate / 100); // 10ms chunks
      let chunksEnviados = 0;
      
      for (let offset = 0; offset < int16Data.length; offset += chunkSize) {
        const chunk = int16Data.slice(offset, offset + chunkSize);
        
        // Só enviar chunks completos de 10ms
        if (chunk.length === chunkSize) {
          if (!socket || !socket.connected) {
            if (audioFrameCount % 50 === 0) {
              console.error('❌ [AUDIO] Socket desconectado! Não é possível enviar áudio.');
            }
            continue;
          }
          
          socket.emit('browser_audio_outgoing', {
            callId: currentCallId,
            samples: Array.from(chunk),
            sampleRate: audioContext.sampleRate
          });
          chunksEnviados++;
          
          if (primeiroEnvio) {
            console.log('✅ [AUDIO] PRIMEIRO CHUNK ENVIADO AO SERVIDOR!');
            console.log('   - Chunk size:', chunk.length, 'samples');
            console.log('   - Sample rate:', audioContext.sampleRate, 'Hz');
            console.log('   - Duração:', (chunk.length / audioContext.sampleRate * 1000).toFixed(2), 'ms');
            primeiroEnvio = false;
          }
        }
      }
      
      if (audioFrameCount % 50 === 0) {
        console.log(`📤 [AUDIO] Frame ${audioFrameCount}: Enviados ${chunksEnviados} chunks de ${chunkSize} samples (10ms cada)`);
      }
    };
    
    // Conectar microfone → processador → destino
    micSource.connect(scriptProcessor);
    scriptProcessor.connect(audioContext.destination);
    
    console.log('═══════════════════════════════════════════════');
    console.log('✅ [AUDIO] PIPELINE CONECTADO COM SUCESSO!');
    console.log('═══════════════════════════════════════════════');
    console.log('🎤 Microfone → 🔄 ScriptProcessor → 🔊 Destino');
    console.log('📡 Socket.IO → Servidor → WhatsApp API');
    console.log('═══════════════════════════════════════════════');
    console.log('✅ Áudio bidirecional ATIVO - aguardando fala...');
    console.log('═══════════════════════════════════════════════');
    mostrarToast('success', 'Áudio Ativo', 'Microfone e alto-falante conectados');
    
  } catch (error) {
    console.error('═══════════════════════════════════════════════');
    console.error('❌ [AUDIO] ERRO AO INICIAR ÁUDIO!');
    console.error('═══════════════════════════════════════════════');
    console.error('Erro:', error);
    console.error('Nome:', error.name);
    console.error('Mensagem:', error.message);
    
    if (error.name === 'NotAllowedError') {
      console.error('🚫 Permissão de microfone NEGADA pelo usuário!');
      mostrarToast('error', 'Permissão Negada', 'Por favor, permita acesso ao microfone nas configurações do navegador');
    } else if (error.name === 'NotFoundError') {
      console.error('🎤 Nenhum microfone encontrado!');
      mostrarToast('error', 'Microfone Não Encontrado', 'Conecte um microfone e tente novamente');
    } else {
      console.error('❓ Erro desconhecido ao acessar microfone');
      mostrarToast('error', 'Erro de Áudio', error.message || 'Não foi possível acessar o microfone');
    }
    console.error('═══════════════════════════════════════════════');
  }
}

// 🔊 Função para parar áudio bidirecional
function pararAudioBidirecional() {
  console.log('🛑 [AUDIO] Parando áudio bidirecional...');
  
  if (scriptProcessor) {
    scriptProcessor.disconnect();
    scriptProcessor = null;
    console.log('✅ [AUDIO] ScriptProcessor desconectado');
  }
  
  if (micSource) {
    micSource.disconnect();
    micSource = null;
    console.log('✅ [AUDIO] MediaStreamSource desconectado');
  }
  
  if (micStream) {
    micStream.getTracks().forEach(track => track.stop());
    micStream = null;
    console.log('✅ [AUDIO] Microfone liberado');
  }
  
  if (audioContext) {
    audioContext.close();
    audioContext = null;
    console.log('✅ [AUDIO] AudioContext fechado');
  }
  
  audioQueue = [];
  currentCallId = null;
  
  // 🔄 Resetar contadores
  audioRecebidoCount = 0;
  audioScheduledUntil = 0;
  
  console.log('✅ [AUDIO] Áudio bidirecional parado completamente');
}

// 📥 Função para tocar áudio recebido do WhatsApp
let audioRecebidoCount = 0;
let audioScheduledUntil = 0; // Controle de agendamento para evitar sobreposição

function tocarAudioRecebido(samples, sampleRate) {
  if (!audioContext) {
    console.warn('⚠️ [AUDIO] AudioContext não disponível para tocar áudio');
    return;
  }
  
  // 🔊 Garantir que AudioContext está ativo
  if (audioContext.state === 'suspended') {
    audioContext.resume().then(() => {
      console.log('✅ [AUDIO] AudioContext resumido para reprodução');
    });
  }
  
  audioRecebidoCount++;
  
  // Log a cada 50 pacotes (~5 segundos) ou no primeiro
  if (audioRecebidoCount === 1 || audioRecebidoCount % 50 === 0) {
    console.log(`🔊 [AUDIO] Tocando áudio recebido (pacote ${audioRecebidoCount}): ${samples.length} samples @ ${sampleRate}Hz`);
  }
  
  try {
    // Criar buffer
    const buffer = audioContext.createBuffer(1, samples.length, sampleRate);
    const channelData = buffer.getChannelData(0);
    
    // Converter Int16 para Float32
    for (let i = 0; i < samples.length; i++) {
      channelData[i] = samples[i] / (samples[i] < 0 ? 0x8000 : 0x7FFF);
    }
    
    // 🎯 Agendar reprodução sem sobreposição
    const currentTime = audioContext.currentTime;
    const bufferDuration = buffer.duration;
    const startTime = Math.max(currentTime, audioScheduledUntil);
    
    // Criar source e tocar
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(audioContext.destination);
    source.start(startTime);
    
    // Atualizar tempo agendado
    audioScheduledUntil = startTime + bufferDuration;
    
    // Log detalhado no primeiro pacote
    if (audioRecebidoCount === 1) {
      console.log('✅ [AUDIO] PRIMEIRO PACOTE RECEBIDO E AGENDADO!');
      console.log('   - Duração:', (bufferDuration * 1000).toFixed(2), 'ms');
      console.log('   - Início:', startTime.toFixed(3), 's');
    }
    
  } catch (err) {
    console.error('❌ [AUDIO] Erro ao tocar áudio recebido:', err);
    console.error('   - Samples:', samples ? samples.length : 'null');
    console.error('   - Sample rate:', sampleRate);
  }
}

function mostrarModalChamadaRecebida(nomeCliente, numeroTelefone) {
  const modal = document.getElementById('modal-chamada-recebida');
  const nomeEl = document.getElementById('chamada-nome-cliente');
  const numeroEl = document.getElementById('chamada-numero');
  const fotoEl = document.getElementById('chamada-foto');
  
  nomeEl.textContent = nomeCliente;
  numeroEl.textContent = numeroTelefone;
  
  // Tentar carregar foto de perfil (se disponível)
  if (conversaAtiva && conversaAtiva.conversa && conversaAtiva.conversa.foto_perfil_url) {
    fotoEl.innerHTML = `<img src="${conversaAtiva.conversa.foto_perfil_url}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 50%;" />`;
  } else {
    fotoEl.textContent = '📞';
  }
  
  modal.style.display = 'flex';
  
  console.log('📱 Modal de chamada recebida exibido');
}

function esconderModalChamadaRecebida() {
  const modal = document.getElementById('modal-chamada-recebida');
  modal.style.display = 'none';
}

async function atenderChamada() {
  console.log('📞 Atendendo chamada...');
  
  // 🔇 PARAR RINGTONE E PISCAR
  pararRingtone();
  pararPiscarTitulo();
  
  if (!window.chamadaRecebida) {
    console.error('❌ Nenhuma chamada para atender');
    return;
  }
  
  try {
    // Aceitar chamada via API
    const response = await fetch(`${API_URL}/whatsapp/atualizar-chamada/${window.chamadaRecebida.callId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ status: 'accepted' })
    });
    
    if (!response.ok) {
      throw new Error('Erro ao aceitar chamada');
    }
    
    console.log('✅ Chamada aceita');
    
    // Esconder modal de chamada recebida
    esconderModalChamadaRecebida();
    
    // Mostrar modal de chamada ativa
    mostrarModalChamadaAtiva(window.chamadaRecebida.cliente, 'accepted');
    
    // Iniciar timer
    chamadaInicio = new Date();
    iniciarTimerChamada();
    
    // 🎙️ Iniciar áudio bidirecional
    await iniciarAudioBidirecional(window.chamadaRecebida.callId);
    
    mostrarToast('success', 'Chamada Aceita', 'Você está em chamada');
    
  } catch (error) {
    console.error('❌ Erro ao atender chamada:', error);
    mostrarToast('error', 'Erro', error.message);
  }
}

async function rejeitarChamada() {
  console.log('📞 Rejeitando chamada...');
  
  // 🔇 PARAR RINGTONE E PISCAR
  pararRingtone();
  pararPiscarTitulo();
  
  if (!window.chamadaRecebida) {
    console.error('❌ Nenhuma chamada para rejeitar');
    return;
  }
  
  try {
    // Rejeitar chamada via API
    const response = await fetch(`${API_URL}/whatsapp/atualizar-chamada/${window.chamadaRecebida.callId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ status: 'rejected' })
    });
    
    if (!response.ok) {
      throw new Error('Erro ao rejeitar chamada');
    }
    
    console.log('✅ Chamada rejeitada');
    
    // Esconder modal
    esconderModalChamadaRecebida();
    
    // Limpar dados
    window.chamadaRecebida = null;
    
    mostrarToast('info', 'Chamada Recusada', 'Você recusou a chamada');
    
  } catch (error) {
    console.error('❌ Erro ao rejeitar chamada:', error);
    mostrarToast('error', 'Erro', error.message);
  }
}

function mostrarModalChamadaAtiva(nomeCliente, status) {
  const modal = document.getElementById('modal-chamada-ativa');
  const nomeEl = document.getElementById('chamada-ativa-nome');
  const statusEl = document.getElementById('chamada-status');
  const fotoEl = document.getElementById('chamada-ativa-foto');
  
  nomeEl.textContent = nomeCliente;
  
  const statusTexto = {
    'ringing': 'TOCANDO...',
    'accepted': 'EM CHAMADA',
    'ended': 'CHAMADA ENCERRADA'
  };
  
  statusEl.textContent = statusTexto[status] || 'CONECTANDO...';
  
  // Tentar carregar foto de perfil
  if (conversaAtiva && conversaAtiva.conversa && conversaAtiva.conversa.foto_perfil_url) {
    fotoEl.innerHTML = `<img src="${conversaAtiva.conversa.foto_perfil_url}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 50%;" />`;
  } else {
    fotoEl.textContent = '📞';
  }
  
  modal.style.display = 'flex';
}

function esconderModalChamadaAtiva() {
  const modal = document.getElementById('modal-chamada-ativa');
  modal.style.display = 'none';
  
  // Parar timer
  if (timerChamadaInterval) {
    clearInterval(timerChamadaInterval);
    timerChamadaInterval = null;
  }
}

function iniciarTimerChamada() {
  const timerEl = document.getElementById('chamada-timer');
  
  timerChamadaInterval = setInterval(() => {
    if (!chamadaInicio) return;
    
    const agora = new Date();
    const segundosTotais = Math.floor((agora - chamadaInicio) / 1000);
    
    const minutos = Math.floor(segundosTotais / 60);
    const segundos = segundosTotais % 60;
    
    timerEl.textContent = `${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`;
  }, 1000);
}

async function encerrarChamadaAtiva() {
  console.log('📞 Encerrando chamada...');
  
  if (!window.chamadaRecebida) {
    console.error('❌ Nenhuma chamada para encerrar');
    return;
  }
  
  try {
    // Encerrar chamada via API
    const response = await fetch(`${API_URL}/whatsapp/atualizar-chamada/${window.chamadaRecebida.callId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ status: 'ended' })
    });
    
    if (!response.ok) {
      throw new Error('Erro ao encerrar chamada');
    }
    
    console.log('✅ Chamada encerrada');
    
    // Atualizar status no modal
    const statusEl = document.getElementById('chamada-status');
    statusEl.textContent = 'CHAMADA ENCERRADA';
    
    // Parar timer
    if (timerChamadaInterval) {
      clearInterval(timerChamadaInterval);
      timerChamadaInterval = null;
    }
    
    mostrarToast('info', 'Chamada Encerrada', 'A chamada foi encerrada');
    
    // Fechar modal após 2 segundos
    setTimeout(() => {
      esconderModalChamadaAtiva();
      window.chamadaRecebida = null;
      chamadaInicio = null;
    }, 2000);
    
  } catch (error) {
    console.error('❌ Erro ao encerrar chamada:', error);
    mostrarToast('error', 'Erro', error.message);
  }
}

// ========== 🔧 FERRAMENTAS DE DIAGNÓSTICO (CONSOLE DO NAVEGADOR) ==========

// Testar Socket.IO
window.testarSocket = function() {
  console.log('🔌 ========== DIAGNÓSTICO SOCKET.IO ==========');
  console.log('Socket exists:', typeof socket !== 'undefined');
  console.log('Socket connected:', socket ? socket.connected : 'N/A');
  console.log('Socket ID:', socket ? socket.id : 'N/A');
  console.log('Usuário logado:', usuarioLogado);
  console.log('==========================================');
  
  if (socket && socket.connected) {
    return '✅ Socket.IO está conectado!';
  } else {
    return '❌ Socket.IO NÃO está conectado!';
  }
};

// Testar ringtone
window.testarRingtone = async function() {
  console.log('🔔 ========== TESTANDO RINGTONE ==========');
  try {
    await tocarRingtone();
    console.log('✅ Ringtone iniciado!');
    console.log('⏱️ Vai parar automaticamente em 30 segundos');
    console.log('⏸️ Para parar antes, atualize a página');
    return '✅ Ringtone tocando! Você deve ouvir um som ALTO agora.';
  } catch (error) {
    console.error('❌ Erro ao tocar ringtone:', error);
    return '❌ Erro: ' + error.message;
  }
};

// Simular chamada recebida
window.simularChamada = async function() {
  console.log('📞 ========== SIMULANDO CHAMADA ==========');
  
  const dadosSimulados = {
    callId: 'teste-' + Date.now(),
    conversaId: null,
    from: '+5564999999999',
    cliente: 'TESTE - Cliente Simulado',
    status: 'ringing'
  };
  
  console.log('Dados da chamada simulada:', dadosSimulados);
  
  // Disparar evento manualmente
  console.log('📞 Chamada recebida:', dadosSimulados);
  
  const nomeCliente = dadosSimulados.cliente || dadosSimulados.from;
  
  // 🔔 TOCAR RINGTONE EM LOOP
  await tocarRingtone();
  
  // ✨ PISCAR TÍTULO DA ABA
  piscarTitulo(`📞 ${nomeCliente} ligando!`);
  
  // 🎯 FOCAR JANELA
  focarJanela();
  
  // 📢 EXIBIR NOTIFICAÇÃO DESKTOP
  exibirNotificacaoDesktop(
    'Chamada WhatsApp Recebida',
    `${nomeCliente} está ligando agora!`,
    '/favicon.ico'
  );
  
  // Som de notificação curto
  tocarSomNotificacao();
  
  mostrarToast('info', 'Chamada TESTE Recebida', `${nomeCliente} está ligando...`);
  
  // Armazenar dados da chamada recebida
  window.chamadaRecebida = dadosSimulados;
  
  // Exibir modal de chamada recebida
  mostrarModalChamadaRecebida(nomeCliente, dadosSimulados.from);
  
  return '✅ Chamada simulada! Você deve ver o modal e ouvir o ringtone.';
};

// Testar AudioContext
window.testarAudio = async function() {
  console.log('🎵 ========== DIAGNÓSTICO AUDIOCONTEXT ==========');
  
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    console.log('✅ AudioContext criado');
    console.log('   - Sample rate:', ctx.sampleRate, 'Hz');
    console.log('   - Estado:', ctx.state);
    
    if (ctx.state === 'suspended') {
      console.log('⚠️ AudioContext está SUSPENSO (autoplay bloqueado)');
      console.log('🔄 Tentando resumir...');
      await ctx.resume();
      console.log('✅ AudioContext resumido! Estado:', ctx.state);
    }
    
    // Tocar um beep simples
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 440;
    gain.gain.value = 0.3;
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
    
    console.log('✅ Beep de teste tocado (440Hz por 0.5s)');
    console.log('================================================');
    
    return '✅ AudioContext funcionando! Você deve ter ouvido um beep.';
  } catch (error) {
    console.error('❌ Erro no AudioContext:', error);
    return '❌ Erro: ' + error.message;
  }
};

// Status completo
window.diagnosticoCompleto = async function() {
  console.log('');
  console.log('═══════════════════════════════════════════════════');
  console.log('           🔧 DIAGNÓSTICO COMPLETO 🔧              ');
  console.log('═══════════════════════════════════════════════════');
  console.log('');
  
  // 1. Socket.IO
  const resultSocket = window.testarSocket();
  console.log('');
  
  // 2. AudioContext
  const resultAudio = await window.testarAudio();
  console.log('');
  
  console.log('═══════════════════════════════════════════════════');
  console.log('                   RESULTADOS                       ');
  console.log('═══════════════════════════════════════════════════');
  console.log('Socket.IO:', resultSocket);
  console.log('AudioContext:', resultAudio);
  console.log('═══════════════════════════════════════════════════');
  console.log('');
  console.log('📋 COMANDOS DISPONÍVEIS:');
  console.log('  • window.testarSocket()    - Testar Socket.IO');
  console.log('  • window.testarAudio()     - Testar AudioContext');
  console.log('  • window.testarRingtone()  - Testar som de notificação');
  console.log('  • window.simularChamada()  - Simular chamada recebida');
  console.log('');
  
  return '✅ Diagnóstico completo - veja os resultados acima';
};

console.log('');
console.log('🔧 ===== FERRAMENTAS DE DIAGNÓSTICO CARREGADAS =====');
console.log('Digite no console: window.diagnosticoCompleto()');
console.log('====================================================');
console.log('');

// Exportar funções globalmente
window.mostrarModalChamadaRecebida = mostrarModalChamadaRecebida;
window.atenderChamada = atenderChamada;
window.rejeitarChamada = rejeitarChamada;
window.encerrarChamada = encerrarChamadaAtiva;

window.iniciarChamada = iniciarChamada;
window.fecharModalChamada = fecharModalChamada;

async function carregarTarefasVenda() {
  if (!vendaAtualId) {
    console.error('Nenhuma venda carregada');
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/reservas/${vendaAtualId}/tarefas`, {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar tarefas');
    
    const data = await response.json();
    renderizarTarefasVenda(data.tarefas || []);
  } catch (error) {
    console.error('Erro ao carregar tarefas:', error);
    const conteudoEl = document.getElementById('conteudo-tarefas-venda');
    if (conteudoEl) {
      conteudoEl.innerHTML = '<div style="text-align: center; padding: 40px; color: #e53e3e;">Erro ao carregar tarefas</div>';
    }
  }
}

function renderizarTarefasVenda(tarefas) {
  const conteudoEl = document.getElementById('conteudo-tarefas-venda');
  if (!conteudoEl) return;
  
  if (!tarefas || tarefas.length === 0) {
    conteudoEl.innerHTML = '<div style="text-align: center; padding: 40px 0; color: #a0aec0; font-size: 14px;">Nenhuma tarefa criada ainda para esta reserva</div>';
    return;
  }
  
  const tarefasPendentes = tarefas.filter(t => !t.concluida);
  const tarefasConcluidas = tarefas.filter(t => t.concluida);
  
  let html = '';
  
  if (tarefasPendentes.length > 0) {
    html += '<div style="margin-bottom: 24px;"><h4 style="font-size: 12px; font-weight: 600; color: #718096; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px;">📋 Pendentes</h4>';
    html += tarefasPendentes.map(t => renderizarTarefaCardVenda(t, false)).join('');
    html += '</div>';
  }
  
  if (tarefasConcluidas.length > 0) {
    html += '<div style="margin-bottom: 24px;"><h4 style="font-size: 12px; font-weight: 600; color: #718096; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px;">✅ Concluídas</h4>';
    html += tarefasConcluidas.map(t => renderizarTarefaCardVenda(t, true)).join('');
    html += '</div>';
  }
  
  conteudoEl.innerHTML = html;
}

function renderizarTarefaCardVenda(tarefa, concluida) {
  const tipoIcons = {
    'checkin-antecipado': '✈️',
    'enviar-cartinha': '🏨',
    'enviar-vouchers': '📄',
    'confirmar-transfers': '🚗',
    'followup-pos-viagem': '⭐',
    'tarefa-urgente': '⚡',
    'outro': '📌'
  };
  
  const icon = tipoIcons[tarefa.tipo] || '📌';
  const isUrgent = tarefa.tipo === 'tarefa-urgente';
  const dataVencimento = tarefa.data_vencimento ? new Date(tarefa.data_vencimento).toLocaleDateString('pt-BR') : 'Sem prazo';
  const isVencida = tarefa.data_vencimento && new Date(tarefa.data_vencimento) < new Date() && !concluida;
  
  const podeExcluir = usuarioLogado && (usuarioLogado.cargo === 'diretor' || usuarioLogado.cargo === 'supervisor');
  
  return `
    <div style="background: ${concluida ? '#f7fafc' : 'white'}; border: 1px solid ${concluida ? '#e2e8f0' : '#cbd5e0'}; border-radius: 8px; padding: 16px; display: flex; align-items: start; gap: 14px; ${concluida ? 'opacity: 0.7;' : ''} margin-bottom: 12px;">
      <input type="checkbox" ${concluida ? 'checked' : ''} onchange="concluirTarefaVenda(${tarefa.id}, this.checked)" style="margin-top: 4px; width: 20px; height: 20px; cursor: pointer;">
      
      <div style="flex: 1;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <span style="font-size: 16px;">${icon}</span>
          <span style="font-size: 14px; font-weight: 600; color: #2d3748; ${concluida ? 'text-decoration: line-through;' : ''}">${tarefa.titulo}</span>
          ${isUrgent ? '<span style="background: #fed7d7; color: #c53030; padding: 3px 10px; border-radius: 12px; font-size: 10px; font-weight: 700;">URGENTE!</span>' : ''}
          ${isVencida ? '<span style="background: #fed7d7; color: #c53030; padding: 3px 10px; border-radius: 12px; font-size: 10px; font-weight: 700;">VENCIDA</span>' : ''}
        </div>
        
        ${tarefa.descricao ? `<div style="font-size: 13px; color: #718096; margin-bottom: 8px; ${concluida ? 'text-decoration: line-through;' : ''}">${tarefa.descricao}</div>` : ''}
        
        <div style="display: flex; gap: 16px; font-size: 12px; color: #a0aec0;">
          <span>📅 ${dataVencimento}</span>
          ${tarefa.responsavel_nome ? `<span>👤 ${tarefa.responsavel_nome}</span>` : ''}
        </div>
      </div>
      
      ${podeExcluir && !concluida ? `
        <button onclick="excluirTarefaVenda(${tarefa.id})" class="btn btn-icon" style="background: #fed7d7; color: #c53030; padding: 8px; width: 36px; height: 36px; border-radius: 6px; border: none; cursor: pointer; font-size: 14px;">
          🗑️
        </button>
      ` : ''}
    </div>
  `;
}

window.concluirTarefaVenda = async function(tarefaId, concluir) {
  try {
    const response = await fetch(`${API_URL}/reservas/tarefas/${tarefaId}/concluir`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify({ concluida: concluir })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Erro ao atualizar tarefa');
    }
    
    mostrarAlerta(concluir ? '✅ Tarefa concluída!' : '↩️ Tarefa reaberta', 'success');
    await carregarTarefasVenda();
  } catch (error) {
    console.error('Erro ao concluir tarefa:', error);
    mostrarAlerta('Erro ao atualizar tarefa: ' + error.message, 'error');
    await carregarTarefasVenda();
  }
}

window.excluirTarefaVenda = async function(tarefaId) {
  if (!confirm('Tem certeza que deseja excluir esta tarefa?')) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/reservas/tarefas/${tarefaId}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Erro ao excluir tarefa');
    }
    
    mostrarAlerta('🗑️ Tarefa excluída com sucesso', 'success');
    await carregarTarefasVenda();
  } catch (error) {
    console.error('Erro ao excluir tarefa:', error);
    mostrarAlerta('Erro ao excluir tarefa: ' + error.message, 'error');
  }
}

window.abrirModalNovaTarefaVenda = async function() {
  if (!vendaAtualId) {
    mostrarAlerta('Erro: Nenhuma venda carregada', 'error');
    return;
  }
  
  await abrirModalTarefas(vendaAtualId);
}

window.gerarCartinhaHotel = async function(vendaId) {
  console.log('🏨 [CARTINHA] Função gerarCartinhaHotel chamada!', { vendaId, vendaAtualId });
  try {
    const id = vendaId || vendaAtualId;
    
    if (!id) {
      console.error('🏨 [CARTINHA] ERRO: Nenhuma venda selecionada');
      mostrarAlerta('Erro: Nenhuma venda selecionada', 'error');
      return;
    }
    
    console.log('🏨 [CARTINHA] Buscando dados da venda:', id);

    const response = await fetch(`${API_URL}/vendas/${id}`, {
      credentials: 'include'
    });

    if (!response.ok) {
      throw new Error('Erro ao carregar dados da venda');
    }

    const venda = await response.json();
    console.log('🏨 [CARTINHA] Venda carregada:', venda);
    console.log('🏨 [CARTINHA] Passageiros na venda:', venda.passageiros);
    
    let passageiros = venda.passageiros || [];
    
    if (passageiros.length === 0 && venda.itens && venda.itens.length > 0) {
      console.log('🏨 [CARTINHA] Venda sem passageiros diretos. Buscando passageiros dos itens...');
      
      const passageiroIds = new Set();
      venda.itens.forEach(item => {
        if (item.passageiros && Array.isArray(item.passageiros)) {
          item.passageiros.forEach(pid => passageiroIds.add(pid));
        }
      });
      
      console.log('🏨 [CARTINHA] IDs de passageiros encontrados nos itens:', Array.from(passageiroIds));
      
      if (passageiroIds.size > 0) {
        const passageiroIdsArray = Array.from(passageiroIds).join(',');
        const passageirosResponse = await fetch(`${API_URL}/pessoas?ids=${passageiroIdsArray}`, {
          credentials: 'include'
        });
        
        if (passageirosResponse.ok) {
          passageiros = await passageirosResponse.json();
          console.log('🏨 [CARTINHA] Passageiros carregados dos itens:', passageiros);
        }
      }
    }
    
    console.log('🏨 [CARTINHA] Total de passageiros:', passageiros.length);
    
    if (passageiros.length === 0) {
      console.warn('🏨 [CARTINHA] Venda sem passageiros');
      mostrarAlerta('❌ Esta venda não possui passageiros vinculados. Adicione passageiros aos itens primeiro.', 'warning');
      return;
    }

    console.log('🏨 [CARTINHA] Abrindo modal com', passageiros.length, 'passageiros');
    abrirModalSelecaoPassageiros(id, passageiros);

  } catch (error) {
    console.error('🏨 [CARTINHA] Erro ao abrir modal de seleção:', error);
    mostrarAlerta('Erro ao abrir cartinha: ' + error.message, 'error');
  }
}

console.log('✅ [CARTINHA] Função gerarCartinhaHotel registrada no window');

window.abrirModalSelecaoPassageiros = function(vendaId, passageiros) {
  const modal = document.getElementById('modal-selecao-passageiros-cartinha');
  const lista = document.getElementById('lista-passageiros-cartinha');
  
  lista.innerHTML = '';
  
  passageiros.forEach((passageiro, index) => {
    const checkboxItem = document.createElement('div');
    checkboxItem.style.cssText = 'display: flex; align-items: center; padding: 12px; background: #f7fafc; border-radius: 8px; border: 2px solid #e2e8f0; transition: all 0.2s;';
    
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = `passageiro-${passageiro.id}`;
    checkbox.value = passageiro.id;
    checkbox.checked = index === 0;
    checkbox.style.cssText = 'width: 18px; height: 18px; cursor: pointer; margin-right: 12px;';
    
    const label = document.createElement('label');
    label.htmlFor = `passageiro-${passageiro.id}`;
    label.style.cssText = 'flex: 1; cursor: pointer; font-size: 14px; color: #2d3748; font-weight: 500;';
    label.textContent = passageiro.nome;
    
    checkboxItem.appendChild(checkbox);
    checkboxItem.appendChild(label);
    
    const updateStyle = () => {
      if (checkbox.checked) {
        checkboxItem.style.background = '#dbeafe';
        checkboxItem.style.borderColor = '#2563eb';
      } else {
        checkboxItem.style.background = '#f7fafc';
        checkboxItem.style.borderColor = '#e2e8f0';
      }
    };
    
    checkbox.addEventListener('change', updateStyle);
    
    if (index === 0) {
      updateStyle();
    }
    
    lista.appendChild(checkboxItem);
  });
  
  modal.dataset.vendaId = vendaId;
  modal.style.display = 'block';
}

window.fecharModalSelecaoPassageiros = function() {
  const modal = document.getElementById('modal-selecao-passageiros-cartinha');
  modal.style.display = 'none';
}

window.confirmarGerarCartinha = function() {
  const modal = document.getElementById('modal-selecao-passageiros-cartinha');
  const vendaId = modal.dataset.vendaId;
  
  const checkboxes = document.querySelectorAll('#lista-passageiros-cartinha input[type="checkbox"]:checked');
  
  if (checkboxes.length === 0) {
    mostrarAlerta('Selecione pelo menos um passageiro', 'warning');
    return;
  }
  
  const passageiroIds = Array.from(checkboxes).map(cb => cb.value);
  
  const url = `${API_URL}/documentos/cartinha-hotel/${vendaId}?passageiros=${passageiroIds.join(',')}`;
  window.open(url, '_blank');
  
  fecharModalSelecaoPassageiros();
}

window.uploadContrato = async function(tipoContrato, event) {
  try {
    const file = event.target.files[0];
    if (!file) return;
    
    if (file.type !== 'application/pdf') {
      mostrarAlerta('Apenas arquivos PDF são permitidos', 'error');
      event.target.value = '';
      return;
    }
    
    if (file.size > 10 * 1024 * 1024) {
      mostrarAlerta('Arquivo muito grande. Tamanho máximo: 10MB', 'error');
      event.target.value = '';
      return;
    }
    
    const formData = new FormData();
    formData.append('contrato', file);
    formData.append('tipo_contrato', tipoContrato);
    
    mostrarAlerta('Enviando contrato...', 'info');
    
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/contratos/upload`, {
      method: 'POST',
      body: formData,
      credentials: 'include'
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Erro ao enviar contrato');
    }
    
    mostrarAlerta('✅ Contrato enviado com sucesso!', 'success');
    
    await verDetalhes(vendaAtualId);
    
    event.target.value = '';
  } catch (error) {
    console.error('Erro ao enviar contrato:', error);
    mostrarAlerta('Erro ao enviar contrato: ' + error.message, 'error');
    event.target.value = '';
  }
}

window.carregarStatusContratos = async function(vendaId, venda) {
  try {
    const algumFornecedorExigeContrato = venda?.itens?.some(item => item.fornecedor_exige_contrato !== false) || false;
    
    const response = await fetch(`${API_URL}/vendas/${vendaId}/contratos/status`, {
      credentials: 'include'
    });
    const data = await response.json();
    
    const podeExcluir = parseInt(data.total_comissoes || 0) === 0;
    
    const statusAgencia = document.getElementById('status-contrato-agencia');
    const statusFornecedor = document.getElementById('status-contrato-fornecedor');
    const statusGeral = document.getElementById('status-geral-contratos');
    const colContratosContainer = document.querySelector('#secao-contratos .form-row');
    
    if (data.contrato_agencia_url) {
      statusAgencia.innerHTML = `
        <div style="display: flex; align-items: center; gap: 12px;">
          <div style="display: flex; align-items: center; gap: 8px; color: #48bb78; flex: 1;">
            <span style="font-size: 20px;">✅</span>
            <a href="javascript:void(0)" onclick="abrirModalContrato('${data.contrato_agencia_url}')" style="color: #4299e1; text-decoration: none; cursor: pointer;">Ver Contrato</a>
          </div>
          ${podeExcluir ? `
            <button onclick="excluirContrato('agencia')" style="padding: 6px 12px; background: #f56565; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 600;">
              🗑️ Excluir
            </button>
          ` : ''}
        </div>
      `;
    } else {
      statusAgencia.innerHTML = `
        <label style="display: inline-block; padding: 8px 16px; background: #4299e1; color: white; border-radius: 6px; cursor: pointer; font-size: 14px; font-weight: 600;">
          <input type="file" id="upload-contrato-agencia" accept=".pdf" style="display: none;" onchange="uploadContrato('agencia', event)">
          📎 Anexar Contrato
        </label>
      `;
    }
    
    if (algumFornecedorExigeContrato) {
      document.getElementById('col-contrato-fornecedor').style.display = 'block';
      
      if (data.contrato_fornecedor_url) {
        statusFornecedor.innerHTML = `
          <div style="display: flex; align-items: center; gap: 12px;">
            <div style="display: flex; align-items: center; gap: 8px; color: #48bb78; flex: 1;">
              <span style="font-size: 20px;">✅</span>
              <a href="javascript:void(0)" onclick="abrirModalContrato('${data.contrato_fornecedor_url}')" style="color: #4299e1; text-decoration: none; cursor: pointer;">Ver Contrato</a>
            </div>
            ${podeExcluir ? `
              <button onclick="excluirContrato('fornecedor')" style="padding: 6px 12px; background: #f56565; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 600;">
                🗑️ Excluir
              </button>
            ` : ''}
          </div>
        `;
      } else {
        statusFornecedor.innerHTML = `
          <label style="display: inline-block; padding: 8px 16px; background: #4299e1; color: white; border-radius: 6px; cursor: pointer; font-size: 14px; font-weight: 600;">
            <input type="file" id="upload-contrato-fornecedor" accept=".pdf" style="display: none;" onchange="uploadContrato('fornecedor', event)">
            📎 Anexar Contrato
          </label>
        `;
      }
    } else {
      document.getElementById('col-contrato-fornecedor').style.display = 'none';
    }
    
    const contratosCompletos = data.contrato_agencia_url && (algumFornecedorExigeContrato ? data.contrato_fornecedor_url : true);
    const faltaAgencia = !data.contrato_agencia_url;
    const faltaFornecedor = algumFornecedorExigeContrato && !data.contrato_fornecedor_url;
    
    let mensagemFaltam = '';
    if (faltaAgencia && faltaFornecedor) {
      mensagemFaltam = '2 contratos';
    } else if (faltaAgencia) {
      mensagemFaltam = 'contrato de agência';
    } else if (faltaFornecedor) {
      mensagemFaltam = 'contrato de fornecedor';
    }
    
    statusGeral.innerHTML = `
      <div style="padding: 12px; background: ${contratosCompletos ? '#c6f6d5' : '#fff5f5'}; border-radius: 6px; border: 1px solid ${contratosCompletos ? '#48bb78' : '#fc8181'};">
        ${contratosCompletos 
          ? `<div style="display: flex; align-items: center; gap: 8px; color: #22543d; font-weight: 600;">
              <span style="font-size: 18px;">✅</span>
              Contratos Completos - Comissões Liberadas
            </div>`
          : `<div style="display: flex; align-items: center; gap: 8px; color: #742a2a; font-weight: 600;">
              <span style="font-size: 18px;">⚠️</span>
              Aguardando ${mensagemFaltam} - Comissões Bloqueadas
            </div>`
        }
      </div>
    `;
  } catch (error) {
    console.error('Erro ao carregar status dos contratos:', error);
  }
}

window.excluirContrato = async function(tipoContrato) {
  if (!confirm(`Tem certeza que deseja excluir o contrato de ${tipoContrato === 'agencia' ? 'agência' : 'fornecedor'}?`)) {
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaAtualId}/contratos/${tipoContrato}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    if (response.status === 401) {
      mostrarAlerta('Sessão expirada. Por favor, faça login novamente.', 'error');
      setTimeout(() => window.location.reload(), 2000);
      return;
    }
    
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || 'Erro ao excluir contrato');
    }
    
    const data = await response.json();
    
    mostrarAlerta('✅ Contrato excluído com sucesso!', 'success');
    
    await verDetalhes(vendaAtualId);
  } catch (error) {
    console.error('Erro ao excluir contrato:', error);
    mostrarAlerta('Erro ao excluir contrato: ' + error.message, 'error');
  }
}

function atualizarPreviewPacote() {
  const destino = document.getElementById('pacote-destino').value.trim().toUpperCase();
  const dataInicio = document.getElementById('pacote-data-inicio').value;
  const dataFim = document.getElementById('pacote-data-fim').value;
  const adultos = parseInt(document.getElementById('pacote-adultos').value) || 0;
  const criancas = document.getElementById('pacote-criancas').value.trim();
  const hospedagem = document.getElementById('pacote-hospedagem').value.trim().toUpperCase();
  const trecho = document.getElementById('pacote-trecho').value.trim();
  const tipoVoo = document.getElementById('pacote-tipo-voo').value;
  const companhia = document.getElementById('pacote-companhia').value.trim().toUpperCase();
  const bagagem = document.getElementById('pacote-bagagem').value.trim();
  const valor = document.getElementById('pacote-valor').value.trim();
  const pagamento = document.getElementById('pacote-pagamento').value.trim();
  const promocao = document.getElementById('pacote-promocao').value.trim().toUpperCase();
  
  const preview = document.getElementById('preview-pacote');
  
  if (!destino && !dataInicio && !dataFim && adultos === 0 && !criancas && !hospedagem) {
    preview.innerHTML = '<div style="text-align: center; padding: 40px 20px; color: rgba(255,255,255,0.6);">Preencha os campos para ver a mensagem formatada</div>';
    return;
  }
  
  let mensagem = '';
  
  if (destino) {
    mensagem += `<strong style="font-size: 18px;">PACOTE AÉREO + HOTEL</strong>\n`;
    
    let periodo = '';
    if (dataInicio && dataFim) {
      const inicio = new Date(dataInicio + 'T00:00:00');
      const fim = new Date(dataFim + 'T00:00:00');
      const diaInicio = inicio.getDate();
      const diaFim = fim.getDate();
      const mesInicio = inicio.toLocaleDateString('pt-BR', { month: '2-digit' });
      const mesFim = fim.toLocaleDateString('pt-BR', { month: '2-digit' });
      const anoFim = fim.getFullYear();
      
      if (mesInicio === mesFim) {
        periodo = `${diaInicio} À ${diaFim}/${mesFim}/${anoFim}`;
      } else {
        periodo = `${diaInicio}/${mesInicio} À ${diaFim}/${mesFim}/${anoFim}`;
      }
    }
    
    mensagem += `<strong>${destino}</strong> 🌴 ${periodo}\n\n`;
  }
  
  if (adultos > 0 || criancas) {
    let passageiros = '👥 <strong>Passageiros:</strong> ';
    const partes = [];
    
    if (adultos > 0) {
      partes.push(`${adultos < 10 ? '0' + adultos : adultos} adulto${adultos > 1 ? 's' : ''}`);
    }
    
    if (criancas) {
      partes.push(criancas);
    }
    
    passageiros += partes.join(' e ');
    mensagem += passageiros + '\n\n';
  }
  
  if (hospedagem) {
    mensagem += `🏨 <strong>Hospedagem ${hospedagem}</strong>\n\n`;
  }
  
  if (trecho) {
    const vooTipo = tipoVoo === 'direto' ? 'Voo direto.' : 'Voo com conexão.';
    mensagem += `✈️ <strong>Trecho:</strong> ${trecho}. ${vooTipo}\n\n`;
  }
  
  if (companhia) {
    mensagem += `Companhia aérea: <strong>${companhia}</strong>\n\n`;
  }
  
  if (bagagem) {
    mensagem += `🧳 <strong>Bagagem inclusa por passageiro:</strong>\n\n${bagagem}\n\n`;
  }
  
  if (valor) {
    const totalPessoas = adultos + (criancas ? criancas.split(',').length : 0);
    const pessoasText = totalPessoas > 0 ? ` PARA ${totalPessoas < 10 ? '0' + totalPessoas : totalPessoas} PESSOA${totalPessoas > 1 ? 'S' : ''}` : '';
    mensagem += `💰 <strong>VALOR TOTAL${pessoasText}:</strong>\nR$ ${valor}\n\n`;
  }
  
  if (pagamento) {
    mensagem += `💳 <strong>Formas de pagamento:</strong>\n\n${pagamento}\n\n`;
  }
  
  if (promocao) {
    mensagem += `⚫ <strong>${promocao}</strong> ⚫\n\n`;
  }
  
  mensagem += `📝 <em>Isso é apenas um ORÇAMENTO! Sujeito à disponibilidade e alteração de tarifa.</em>`;
  
  preview.innerHTML = mensagem;
}

window.copiarMensagemPacote = async function() {
  const destino = document.getElementById('pacote-destino').value.trim().toUpperCase();
  const dataInicio = document.getElementById('pacote-data-inicio').value;
  const dataFim = document.getElementById('pacote-data-fim').value;
  const adultos = parseInt(document.getElementById('pacote-adultos').value) || 0;
  const criancas = document.getElementById('pacote-criancas').value.trim();
  const hospedagem = document.getElementById('pacote-hospedagem').value.trim().toUpperCase();
  const trecho = document.getElementById('pacote-trecho').value.trim();
  const tipoVoo = document.getElementById('pacote-tipo-voo').value;
  const companhia = document.getElementById('pacote-companhia').value.trim().toUpperCase();
  const bagagem = document.getElementById('pacote-bagagem').value.trim();
  const valor = document.getElementById('pacote-valor').value.trim();
  const pagamento = document.getElementById('pacote-pagamento').value.trim();
  const promocao = document.getElementById('pacote-promocao').value.trim().toUpperCase();
  
  if (!destino) {
    mostrarAlerta('⚠️ Preencha pelo menos o destino do pacote', 'error');
    return;
  }
  
  let mensagem = '';
  
  if (destino) {
    mensagem += `PACOTE AÉREO + HOTEL\n`;
    
    let periodo = '';
    if (dataInicio && dataFim) {
      const inicio = new Date(dataInicio + 'T00:00:00');
      const fim = new Date(dataFim + 'T00:00:00');
      const diaInicio = inicio.getDate();
      const diaFim = fim.getDate();
      const mesInicio = inicio.toLocaleDateString('pt-BR', { month: '2-digit' });
      const mesFim = fim.toLocaleDateString('pt-BR', { month: '2-digit' });
      const anoFim = fim.getFullYear();
      
      if (mesInicio === mesFim) {
        periodo = `${diaInicio} À ${diaFim}/${mesFim}/${anoFim}`;
      } else {
        periodo = `${diaInicio}/${mesInicio} À ${diaFim}/${mesFim}/${anoFim}`;
      }
    }
    
    mensagem += `${destino} 🌴 ${periodo}\n\n`;
  }
  
  if (adultos > 0 || criancas) {
    let passageiros = '👥 Passageiros: ';
    const partes = [];
    
    if (adultos > 0) {
      partes.push(`${adultos < 10 ? '0' + adultos : adultos} adulto${adultos > 1 ? 's' : ''}`);
    }
    
    if (criancas) {
      partes.push(criancas);
    }
    
    passageiros += partes.join(' e ');
    mensagem += passageiros + '\n\n';
  }
  
  if (hospedagem) {
    mensagem += `🏨 Hospedagem ${hospedagem}\n\n`;
  }
  
  if (trecho) {
    const vooTipo = tipoVoo === 'direto' ? 'Voo direto.' : 'Voo com conexão.';
    mensagem += `✈️ Trecho: ${trecho}. ${vooTipo}\n\n`;
  }
  
  if (companhia) {
    mensagem += `Companhia aérea: ${companhia}\n\n`;
  }
  
  if (bagagem) {
    mensagem += `🧳 Bagagem inclusa por passageiro:\n\n${bagagem}\n\n`;
  }
  
  if (valor) {
    const totalPessoas = adultos + (criancas ? criancas.split(',').length : 0);
    const pessoasText = totalPessoas > 0 ? ` PARA ${totalPessoas < 10 ? '0' + totalPessoas : totalPessoas} PESSOA${totalPessoas > 1 ? 'S' : ''}` : '';
    mensagem += `💰 VALOR TOTAL${pessoasText}:\nR$ ${valor}\n\n`;
  }
  
  if (pagamento) {
    mensagem += `💳 Formas de pagamento:\n\n${pagamento}\n\n`;
  }
  
  if (promocao) {
    mensagem += `⚫ ${promocao} ⚫\n\n`;
  }
  
  mensagem += `📝 Isso é apenas um ORÇAMENTO! Sujeito à disponibilidade e alteração de tarifa.`;
  
  try {
    await navigator.clipboard.writeText(mensagem);
    mostrarAlerta('✅ Mensagem copiada! Cole no WhatsApp do cliente.', 'success');
  } catch (error) {
    console.error('Erro ao copiar:', error);
    
    const textArea = document.createElement('textarea');
    textArea.value = mensagem;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    document.body.appendChild(textArea);
    textArea.select();
    
    try {
      document.execCommand('copy');
      mostrarAlerta('✅ Mensagem copiada! Cole no WhatsApp do cliente.', 'success');
    } catch (err) {
      mostrarAlerta('❌ Erro ao copiar mensagem', 'error');
    }
    
    document.body.removeChild(textArea);
  }
}

window.limparFormPacote = function() {
  document.getElementById('form-gerador-pacote').reset();
  atualizarPreviewPacote();
}

window.abrirGeradorPacotes = function() {
  document.getElementById('modal-gerador-pacotes').style.display = 'flex';
}

window.fecharModalGeradorPacotes = function() {
  document.getElementById('modal-gerador-pacotes').style.display = 'none';
  document.getElementById('form-pacote-chat').reset();
}

window.abrirExtratoVendasMeta = async function(metaId, vendedorId, nomeVendedor, tituloMeta, tipoMeta) {
  const modal = document.getElementById('modal-extrato-vendas-meta');
  const tituloExtrato = document.getElementById('titulo-extrato-vendas');
  const infoMeta = document.getElementById('info-meta-vendas');
  const loading = document.getElementById('loading-vendas-meta');
  const container = document.getElementById('container-tabela-vendas');
  const empty = document.getElementById('empty-vendas-meta');
  const tbody = document.getElementById('tbody-vendas-meta');
  const totalizadores = document.getElementById('totalizadores-vendas');
  
  tituloExtrato.textContent = `📊 Extrato de Vendas - ${nomeVendedor}`;
  
  modal.style.display = 'flex';
  loading.style.display = 'block';
  container.style.display = 'none';
  empty.style.display = 'none';
  
  try {
    const response = await fetch(`${API_URL}/metas/${metaId}/vendedor/${vendedorId}/vendas`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao carregar vendas');
    }
    
    const data = await response.json();
    
    infoMeta.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <div>
          <div style="font-size: 20px; font-weight: 700; margin-bottom: 6px;">🎯 ${escapeHtml(tituloMeta)}</div>
          <div style="opacity: 0.9; font-size: 14px;">
            ${new Date(data.meta.data_inicio).toLocaleDateString('pt-BR')} até ${new Date(data.meta.data_fim).toLocaleDateString('pt-BR')}
          </div>
        </div>
        <div style="text-align: right;">
          <div style="font-size: 12px; opacity: 0.8; margin-bottom: 4px;">Meta</div>
          <div style="font-size: 18px; font-weight: 700;">
            ${tipoMeta === 'reservas' ? data.meta.valor_alvo : 'R$ ' + parseFloat(data.meta.valor_alvo).toLocaleString('pt-BR', {minimumFractionDigits: 2})}
          </div>
        </div>
      </div>
    `;
    
    loading.style.display = 'none';
    
    if (data.vendas.length === 0) {
      empty.style.display = 'block';
      return;
    }
    
    container.style.display = 'block';
    
    tbody.innerHTML = data.vendas.map(venda => {
      const statusConfig = {
        'confirmada': { bg: '#d1fae5', color: '#065f46', text: 'Confirmada' },
        'pendente': { bg: '#fef3c7', color: '#92400e', text: 'Pendente' },
        'cancelada': { bg: '#fee2e2', color: '#991b1b', text: 'Cancelada' }
      };
      
      const status = statusConfig[venda.status] || statusConfig['pendente'];
      
      return `
        <tr style="border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 12px; font-weight: 600; color: #2563eb; cursor: pointer;" onclick="verDetalhes(${venda.id})">
            #${venda.numero_venda}
          </td>
          <td style="padding: 12px; color: #2d3748; font-size: 13px;">
            ${new Date(venda.data_venda).toLocaleDateString('pt-BR')}
          </td>
          <td style="padding: 12px;">
            <div style="font-weight: 600; color: #2d3748; font-size: 13px;">${escapeHtml(venda.cliente_nome || 'N/A')}</div>
            ${venda.cliente_cpf ? `<div style="font-size: 11px; color: #718096;">${escapeHtml(venda.cliente_cpf)}</div>` : ''}
          </td>
          <td style="padding: 12px; color: #2d3748; font-size: 13px;">
            ${escapeHtml(venda.destino || 'N/A')}
          </td>
          <td style="padding: 12px; text-align: right; font-weight: 600; color: #2d3748; font-size: 14px;">
            R$ ${parseFloat(venda.total_venda || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}
          </td>
          <td style="padding: 12px; text-align: right; font-weight: 600; color: #10b981; font-size: 14px;">
            R$ ${parseFloat(venda.total_recebido || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}
          </td>
          <td style="padding: 12px; text-align: center;">
            <span style="background: ${status.bg}; color: ${status.color}; padding: 4px 12px; border-radius: 12px; font-size: 11px; font-weight: 600;">
              ${status.text}
            </span>
          </td>
        </tr>
      `;
    }).join('');
    
    let tipoLabel = '';
    if (tipoMeta === 'vendas') {
      tipoLabel = 'Valor Total de Vendas';
    } else if (tipoMeta === 'recebimentos') {
      tipoLabel = 'Valor Total Recebido';
    } else if (tipoMeta === 'reservas') {
      tipoLabel = 'Número de Reservas';
    }
    
    totalizadores.innerHTML = `
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px;">
        <div>
          <div style="font-size: 13px; color: #718096; margin-bottom: 4px;">Quantidade</div>
          <div style="font-size: 24px; font-weight: 700; color: #2d3748;">${data.totalizadores.quantidade}</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 13px; color: #718096; margin-bottom: 4px;">Valor Total Vendido</div>
          <div style="font-size: 24px; font-weight: 700; color: #2563eb;">
            R$ ${data.totalizadores.valor_total_vendas.toLocaleString('pt-BR', {minimumFractionDigits: 2})}
          </div>
        </div>
        <div style="text-align: right;">
          <div style="font-size: 13px; color: #718096; margin-bottom: 4px;">Valor Total Recebido</div>
          <div style="font-size: 24px; font-weight: 700; color: #10b981;">
            R$ ${data.totalizadores.valor_total_recebido.toLocaleString('pt-BR', {minimumFractionDigits: 2})}
          </div>
        </div>
      </div>
      <div style="margin-top: 16px; padding-top: 16px; border-top: 2px solid #e2e8f0;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div style="font-size: 14px; font-weight: 600; color: #4a5568;">${tipoLabel}</div>
          <div style="font-size: 28px; font-weight: 700; color: #2563eb;">
            ${tipoMeta === 'reservas' ? data.totalizadores.valor_principal : 'R$ ' + data.totalizadores.valor_principal.toLocaleString('pt-BR', {minimumFractionDigits: 2})}
          </div>
        </div>
      </div>
    `;
  } catch (error) {
    console.error('Erro ao carregar extrato de vendas:', error);
    loading.style.display = 'none';
    mostrarAlerta('Erro ao carregar extrato de vendas', 'error');
  }
}

window.fecharModalExtratoVendas = function() {
  document.getElementById('modal-extrato-vendas-meta').style.display = 'none';
}

window.inserirMensagemPacote = function() {
  const destino = document.getElementById('chat-pacote-destino').value.trim().toUpperCase();
  const dataInicio = document.getElementById('chat-pacote-data-inicio').value;
  const dataFim = document.getElementById('chat-pacote-data-fim').value;
  const adultos = parseInt(document.getElementById('chat-pacote-adultos').value) || 0;
  const criancas = document.getElementById('chat-pacote-criancas').value.trim();
  const hospedagem = document.getElementById('chat-pacote-hospedagem').value.trim().toUpperCase();
  const trecho = document.getElementById('chat-pacote-trecho').value.trim();
  const tipoVoo = document.getElementById('chat-pacote-tipo-voo').value;
  const companhia = document.getElementById('chat-pacote-companhia').value.trim().toUpperCase();
  const bagagem = document.getElementById('chat-pacote-bagagem').value.trim();
  const valor = document.getElementById('chat-pacote-valor').value.trim();
  const pagamento = document.getElementById('chat-pacote-pagamento').value.trim();
  const promocao = document.getElementById('chat-pacote-promocao').value.trim().toUpperCase();
  
  if (!destino) {
    mostrarAlerta('⚠️ Preencha pelo menos o destino do pacote', 'error');
    return;
  }
  
  let mensagem = '';
  
  if (destino) {
    mensagem += `PACOTE AÉREO + HOTEL\n`;
    
    let periodo = '';
    if (dataInicio && dataFim) {
      const inicio = new Date(dataInicio + 'T00:00:00');
      const fim = new Date(dataFim + 'T00:00:00');
      const diaInicio = inicio.getDate();
      const diaFim = fim.getDate();
      const mesInicio = inicio.toLocaleDateString('pt-BR', { month: '2-digit' });
      const mesFim = fim.toLocaleDateString('pt-BR', { month: '2-digit' });
      const anoFim = fim.getFullYear();
      
      if (mesInicio === mesFim) {
        periodo = `${diaInicio} À ${diaFim}/${mesFim}/${anoFim}`;
      } else {
        periodo = `${diaInicio}/${mesInicio} À ${diaFim}/${mesFim}/${anoFim}`;
      }
    }
    
    mensagem += `${destino} 🌴 ${periodo}\n\n`;
  }
  
  if (adultos > 0 || criancas) {
    let passageiros = '👥 Passageiros: ';
    const partes = [];
    
    if (adultos > 0) {
      partes.push(`${adultos < 10 ? '0' + adultos : adultos} adulto${adultos > 1 ? 's' : ''}`);
    }
    
    if (criancas) {
      partes.push(criancas);
    }
    
    passageiros += partes.join(' e ');
    mensagem += passageiros + '\n\n';
  }
  
  if (hospedagem) {
    mensagem += `🏨 Hospedagem ${hospedagem}\n\n`;
  }
  
  if (trecho) {
    const vooTipo = tipoVoo === 'direto' ? 'Voo direto.' : 'Voo com conexão.';
    mensagem += `✈️ Trecho: ${trecho}. ${vooTipo}\n\n`;
  }
  
  if (companhia) {
    mensagem += `Companhia aérea: ${companhia}\n\n`;
  }
  
  if (bagagem) {
    mensagem += `🧳 Bagagem inclusa por passageiro:\n\n${bagagem}\n\n`;
  }
  
  if (valor) {
    const totalPessoas = adultos + (criancas ? criancas.split(',').length : 0);
    const pessoasText = totalPessoas > 0 ? ` PARA ${totalPessoas < 10 ? '0' + totalPessoas : totalPessoas} PESSOA${totalPessoas > 1 ? 'S' : ''}` : '';
    mensagem += `💰 VALOR TOTAL${pessoasText}:\nR$ ${valor}\n\n`;
  }
  
  if (pagamento) {
    mensagem += `💳 Formas de pagamento:\n\n${pagamento}\n\n`;
  }
  
  if (promocao) {
    mensagem += `⚫ ${promocao} ⚫\n\n`;
  }
  
  mensagem += `📝 Isso é apenas um ORÇAMENTO! Sujeito à disponibilidade e alteração de tarifa.`;
  
  const campoMensagem = document.getElementById('mensagem-texto');
  if (campoMensagem) {
    campoMensagem.value = mensagem;
    campoMensagem.focus();
  }
  
  fecharModalGeradorPacotes();
  mostrarAlerta('✅ Mensagem de pacote inserida! Revise e envie.', 'success');
}

// ========== FUNÇÕES DO MODAL DE CONTRATO ==========

// Abrir modal de visualização de contrato
window.abrirModalContrato = function(url) {
  const modal = document.getElementById('modal-visualizar-contrato');
  const iframe = document.getElementById('iframe-contrato');
  
  if (modal && iframe) {
    iframe.src = url;
    modal.style.display = 'flex';
  }
};

// Fechar modal de contrato
window.fecharModalContrato = function() {
  const modal = document.getElementById('modal-visualizar-contrato');
  const iframe = document.getElementById('iframe-contrato');
  
  if (modal) {
    modal.style.display = 'none';
  }
  
  if (iframe) {
    iframe.src = '';
  }
};

// Imprimir contrato do iframe
window.imprimirContrato = function() {
  const iframe = document.getElementById('iframe-contrato');
  
  if (iframe && iframe.contentWindow) {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (error) {
      console.error('Erro ao imprimir contrato:', error);
      mostrarAlerta('Erro ao imprimir contrato. Tente novamente.', 'error');
    }
  }
};
