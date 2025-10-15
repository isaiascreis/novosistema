// ... (conteúdo anterior do arquivo mantido)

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
  document.getElementById('modal-dashboard-atendimento').style.display = 'flex';
  
  // Resetar filtros
  dashboardPeriodoAtual = 'hoje';
  ativarFiltroDashboard('hoje');
  
  await carregarDadosDashboard();
}

function ativarFiltroDashboard(periodo) {
  // Remover active de todos
  document.querySelectorAll('.btn-filtro-dashboard').forEach(btn => {
    btn.style.background = 'white';
    btn.style.color = '#2d3748';
  });
  
  // Ativar o selecionado
  const btnAtivo = document.getElementById(`filtro-${periodo}`);
  if (btnAtivo) {
    btnAtivo.style.background = '#4a90e2';
    btnAtivo.style.color = 'white';
  }
  
  // Mostrar/esconder filtro customizado
  const filtroCustomizado = document.getElementById('filtro-data-customizado');
  if (periodo === 'customizado') {
    filtroCustomizado.style.display = 'flex';
    // Definir datas padrão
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
    // Preparar parâmetros
    let url = `/api/whatsapp/dashboard/metricas?periodo=${dashboardPeriodoAtual}`;
    
    if (dashboardPeriodoAtual === 'customizado' && dashboardDataInicio && dashboardDataFim) {
      url += `&dataInicio=${dashboardDataInicio}&dataFim=${dashboardDataFim}`;
    }
    
    const response = await fetch(url, { credentials: 'include' });
    if (!response.ok) throw new Error('Erro ao carregar métricas');
    
    const data = await response.json();
    
    // Atualizar cards
    document.getElementById('dashboard-total-conversas').textContent = data.totalConversas || 0;
    document.getElementById('dashboard-total-variacao').textContent = `${data.variacao >= 0 ? '+' : ''}${data.variacao}% vs período anterior`;
    document.getElementById('dashboard-em-andamento').textContent = data.emAndamento || 0;
    document.getElementById('dashboard-aguardando').textContent = data.aguardando || 0;
    document.getElementById('dashboard-resolvidas').textContent = data.resolvidas || 0;
    document.getElementById('dashboard-atrasadas').textContent = data.atrasadas || 0;
    
    const taxaResolucao = data.totalConversas > 0 ? ((data.resolvidas / data.totalConversas) * 100).toFixed(1) : 0;
    document.getElementById('dashboard-taxa-resolucao').textContent = `${taxaResolucao}% taxa de resolução`;
    
    // Renderizar gráfico
    renderizarGraficoVolume(data.volumePorDia || []);
    
    // Carregar desempenho por atendente
    await carregarDesempenhoAtendentes();
    
  } catch (error) {
    console.error('Erro ao carregar dashboard:', error);
    alert('Erro ao carregar dados do dashboard');
  }
}

function renderizarGraficoVolume(dados) {
  const ctx = document.getElementById('chart-volume-conversas').getContext('2d');
  
  // Destruir gráfico anterior se existir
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
