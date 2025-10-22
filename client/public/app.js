// ============================================
// SISTEMA ERP - MONDIAL TURISMO
// ============================================

// API URL
const API_URL = '/api';

// Estado global
let conversaAtiva = null;
let usuarioAtual = null;
let vendaAtual = null;
let vendaAtualTarefas = null;
let reservaAtualTarefas = null;
let intervalId = null;
let notificationIntervalId = null;
let urgentTasksIntervalId = null;
let categoriasCache = []; // Cache global de categorias
let campoDestinoPlanoContas = null; // Campo que receberá a seleção

// Verificar autenticação ao carregar a página
document.addEventListener('DOMContentLoaded', async () => {
  await verificarAutenticacao();
  
  // Auto-refresh de mensagens WhatsApp (a cada 10 segundos se estiver na aba CRM)
  setInterval(() => {
    const paginaAtiva = document.querySelector('.page-content:not([style*="display: none"])');
    if (paginaAtiva && paginaAtiva.id === 'crm-page' && conversaAtiva) {
      carregarMensagens(conversaAtiva);
    }
  }, 10000);
  
  // Auto-refresh de conversas não atribuídas (a cada 30 segundos)
  setInterval(verificarConversasNaoAtribuidas, 30000);
  
  // Auto-refresh de tarefas urgentes (a cada 60 segundos)
  setInterval(carregarTarefasUrgentes, 60000);
  
  // Carregar dados iniciais
  carregarMensagensProntas();
  
  // Inicializar Chat AI
  initializeChatbot();
});

// Função para verificar autenticação
async function verificarAutenticacao() {
  try {
    const response = await fetch(`${API_URL}/auth/me`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      window.location.href = '/login.html';
      return;
    }
    
    usuarioAtual = await response.json();
    
    // Atualizar interface com informações do usuário
    atualizarInterfaceUsuario();
    
    // Carregar página inicial
    showPage('dashboard');
    
  } catch (error) {
    console.error('Erro ao verificar autenticação:', error);
    window.location.href = '/login.html';
  }
}

function atualizarInterfaceUsuario() {
  if (usuarioAtual) {
    document.getElementById('user-name').textContent = usuarioAtual.nome;
    document.getElementById('user-role').textContent = usuarioAtual.cargo.charAt(0).toUpperCase() + usuarioAtual.cargo.slice(1);
    
    // Ocultar menu de atribuição de clientes para vendedores
    if (usuarioAtual.cargo === 'vendedor') {
      const atribuicaoMenu = document.querySelector('a[onclick="showPage(\'atribuicao\')"]');
      if (atribuicaoMenu) {
        atribuicaoMenu.parentElement.style.display = 'none';
      }
    }
    
    // Mostrar configurações WhatsApp apenas para diretores
    if (usuarioAtual.cargo === 'diretor') {
      const configBtn = document.getElementById('btn-config-whatsapp');
      if (configBtn) {
        configBtn.style.display = 'inline-block';
      }
      
      const ferramenta = document.getElementById('ferramentas-admin-whatsapp');
      if (ferramenta) {
        ferramenta.style.display = 'block';
      }
    }
  }
}

// Função de logout
async function logout() {
  try {
    await fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      credentials: 'include'
    });
  } catch (error) {
    console.error('Erro ao fazer logout:', error);
  }
  window.location.href = '/login.html';
}

// Navegação entre páginas
function showPage(pageId) {
  // Limpar intervalos ativos
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  
  if (notificationIntervalId) {
    clearInterval(notificationIntervalId);
    notificationIntervalId = null;
  }
  
  if (urgentTasksIntervalId) {
    clearInterval(urgentTasksIntervalId);
    urgentTasksIntervalId = null;
  }
  
  // Ocultar todas as páginas
  const pages = document.querySelectorAll('.page-content');
  pages.forEach(page => page.style.display = 'none');
  
  // Remover classe 'active' de todos os itens do menu
  const menuItems = document.querySelectorAll('.menu-item');
  menuItems.forEach(item => item.classList.remove('active'));
  
  // Mostrar a página selecionada
  const selectedPage = document.getElementById(`${pageId}-page`);
  if (selectedPage) {
    selectedPage.style.display = 'block';
  }
  
  // Adicionar classe 'active' ao item do menu correspondente
  const activeMenuItem = document.querySelector(`a[onclick="showPage('${pageId}')"]`);
  if (activeMenuItem) {
    activeMenuItem.parentElement.classList.add('active');
  }
  
  // Carregar dados específicos da página
  switch(pageId) {
    case 'dashboard':
      carregarDashboard();
      break;
    case 'vendas':
      carregarVendas();
      break;
    case 'clientes':
      carregarClientes();
      break;
    case 'passageiros':
      carregarPassageiros();
      break;
    case 'fornecedores':
      carregarFornecedores();
      break;
    case 'financeiro':
      carregarFinanceiro();
      break;
    case 'novo-lancamento':
      abrirNovoLancamentoCompleto();
      break;
    case 'usuarios':
      carregarUsuarios();
      break;
    case 'plano-contas':
      carregarCategorias();
      break;
    case 'contas-bancarias':
      carregarContasBancarias();
      break;
    case 'relatorio-dre':
      carregarRelatorioDRE();
      break;
    case 'extrato-bancario':
      carregarExtratoBancario();
      break;
    case 'projecao-financeira':
      carregarProjecaoFinanceira();
      break;
    case 'crm':
      carregarConversas();
      verificarConversasNaoAtribuidas();
      break;
    case 'metas':
      carregarMetasPage();
      break;
    case 'comissoes':
      carregarRelatorioComissoes();
      break;
    case 'analise-despesas':
      carregarAnaliseDespesas();
      break;
    case 'atribuicao':
      carregarAtribuicaoClientes();
      break;
    case 'calendario-reservas':
      carregarCalendarioReservas();
      break;
  }
}

// ============================================
// DASHBOARD
// ============================================
async function carregarDashboard() {
  try {
    // Carregar vendas ativas com progresso
    const responsePagamentos = await fetch(`${API_URL}/vendas/ativas-com-progresso`, {
      credentials: 'include'
    });
    const vendas = await responsePagamentos.json();
    
    // Agrupar vendas por status
    const vendasPorStatus = {
      'em-negociacao': 0,
      'confirmada': 0,
      'em-operacao': 0,
      'finalizada': 0
    };
    
    let totalVendas = 0;
    let totalRecebido = 0;
    
    vendas.forEach(venda => {
      vendasPorStatus[venda.status]++;
      totalVendas += parseFloat(venda.valor_total || 0);
      totalRecebido += parseFloat(venda.total_pago || 0);
    });
    
    // Atualizar cards de resumo
    document.getElementById('total-vendas-em-negociacao').textContent = vendasPorStatus['em-negociacao'];
    document.getElementById('total-vendas-confirmadas').textContent = vendasPorStatus['confirmada'];
    document.getElementById('total-vendas-em-operacao').textContent = vendasPorStatus['em-operacao'];
    document.getElementById('total-vendas-finalizadas').textContent = vendasPorStatus['finalizada'];
    
    // Atualizar valores financeiros
    document.getElementById('valor-total-vendas').textContent = totalVendas.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    document.getElementById('valor-total-recebido').textContent = totalRecebido.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    
    const saldoAberto = totalVendas - totalRecebido;
    document.getElementById('saldo-a-receber').textContent = saldoAberto.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    
    // Renderizar lista de vendas recentes
    renderizarVendasRecentes(vendas.slice(0, 10));
    
  } catch (error) {
    console.error('Erro ao carregar dashboard:', error);
    mostrarAlerta('Erro ao carregar dados do dashboard', 'error');
  }
}

function renderizarVendasRecentes(vendas) {
  const container = document.getElementById('vendas-recentes-list');
  
  if (!vendas || vendas.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 40px;">Nenhuma venda ativa no momento</p>';
    return;
  }
  
  const html = vendas.map(venda => {
    const statusMap = {
      'em-negociacao': { cor: '#FF9800', emoji: '💭', texto: 'Em Negociação' },
      'confirmada': { cor: '#2196F3', emoji: '✅', texto: 'Confirmada' },
      'em-operacao': { cor: '#9C27B0', emoji: '⚙️', texto: 'Em Operação' },
      'finalizada': { cor: '#4CAF50', emoji: '🎉', texto: 'Finalizada' }
    };
    
    const status = statusMap[venda.status] || statusMap['em-negociacao'];
    const progresso = parseFloat(venda.progresso_pagamento || 0);
    
    return `
      <div style="padding: 16px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; transition: background 0.2s;" onmouseover="this.style.background='#f7fafc'" onmouseout="this.style.background='white'" onclick="verDetalhes(${venda.id})">
        <div style="flex: 1;">
          <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
            ${status.emoji} Venda #${venda.numero_venda} - ${venda.cliente_nome}
          </div>
          <div style="font-size: 12px; color: #718096;">
            Vendedor: ${venda.vendedor_nome} | 
            Total: ${parseFloat(venda.valor_total).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
          </div>
          <div style="margin-top: 8px; background: #e2e8f0; height: 6px; border-radius: 3px; overflow: hidden;">
            <div style="background: ${status.cor}; height: 100%; width: ${progresso}%; transition: width 0.3s;"></div>
          </div>
          <div style="font-size: 11px; color: #a0aec0; margin-top: 4px;">
            ${progresso.toFixed(1)}% pago
          </div>
        </div>
        <div style="text-align: right; margin-left: 16px;">
          <div style="display: inline-block; padding: 6px 12px; background: ${status.cor}20; color: ${status.cor}; border-radius: 6px; font-size: 11px; font-weight: 600;">
            ${status.texto}
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

// ============================================
// VENDAS
// ============================================
async function carregarVendas() {
  try {
    const response = await fetch(`${API_URL}/vendas`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao carregar vendas');
    }
    
    const vendas = await response.json();
    renderizarVendas(vendas);
    
  } catch (error) {
    console.error('Erro ao carregar vendas:', error);
    mostrarAlerta('Erro ao carregar vendas', 'error');
  }
}

function renderizarVendas(vendas) {
  const container = document.getElementById('vendas-list');
  
  if (!vendas || vendas.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 40px;">Nenhuma venda cadastrada. Clique em "+ Nova Venda" para começar.</p>';
    return;
  }
  
  const statusMap = {
    'em-negociacao': { cor: '#FF9800', emoji: '💭', texto: 'Em Negociação' },
    'confirmada': { cor: '#2196F3', emoji: '✅', texto: 'Confirmada' },
    'em-operacao': { cor: '#9C27B0', emoji: '⚙️', texto: 'Em Operação' },
    'finalizada': { cor: '#4CAF50', emoji: '🎉', texto: 'Finalizada' },
    'cancelada': { cor: '#F44336', emoji: '❌', texto: 'Cancelada' }
  };
  
  const html = vendas.map(venda => {
    const status = statusMap[venda.status] || statusMap['em-negociacao'];
    const dataVenda = new Date(venda.data_venda).toLocaleDateString('pt-BR');
    
    return `
      <div style="padding: 16px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; cursor: pointer; transition: background 0.2s;" onmouseover="this.style.background='#f7fafc'" onmouseout="this.style.background='white'" onclick="verDetalhes(${venda.id})">
        <div style="flex: 1;">
          <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
            ${status.emoji} Venda #${venda.numero_venda} - ${venda.cliente_nome}
          </div>
          <div style="font-size: 12px; color: #718096;">
            Vendedor: ${venda.vendedor_nome} | 
            Data: ${dataVenda} | 
            Total: ${parseFloat(venda.valor_total).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
          </div>
        </div>
        <div style="text-align: right; margin-left: 16px;">
          <div style="display: inline-block; padding: 6px 12px; background: ${status.cor}20; color: ${status.cor}; border-radius: 6px; font-size: 11px; font-weight: 600;">
            ${status.texto}
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

async function verDetalhes(vendaId) {
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaId}`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao carregar detalhes da venda');
    }
    
    vendaAtual = await response.json();
    
    // Redirecionar para página de detalhes da venda
    showPage('detalhes-venda');
    renderizarDetalhesVenda();
    
  } catch (error) {
    console.error('Erro ao carregar detalhes:', error);
    mostrarAlerta('Erro ao carregar detalhes da venda', 'error');
  }
}

function renderizarDetalhesVenda() {
  if (!vendaAtual) return;
  
  const statusMap = {
    'em-negociacao': { cor: '#FF9800', emoji: '💭', texto: 'Em Negociação' },
    'confirmada': { cor: '#2196F3', emoji: '✅', texto: 'Confirmada' },
    'em-operacao': { cor: '#9C27B0', emoji: '⚙️', texto: 'Em Operação' },
    'finalizada': { cor: '#4CAF50', emoji: '🎉', texto: 'Finalizada' },
    'cancelada': { cor: '#F44336', emoji: '❌', texto: 'Cancelada' }
  };
  
  const status = statusMap[vendaAtual.status] || statusMap['em-negociacao'];
  
  // Renderizar informações gerais
  document.getElementById('detalhes-numero-venda').textContent = vendaAtual.numero_venda;
  document.getElementById('detalhes-cliente').textContent = vendaAtual.cliente.nome;
  document.getElementById('detalhes-vendedor').textContent = vendaAtual.vendedor.nome;
  document.getElementById('detalhes-data').textContent = new Date(vendaAtual.data_venda).toLocaleDateString('pt-BR');
  
  const statusBadge = document.getElementById('detalhes-status');
  statusBadge.textContent = status.emoji + ' ' + status.texto;
  statusBadge.style.background = status.cor + '20';
  statusBadge.style.color = status.cor;
  
  // Renderizar itens da venda
  renderizarItensVenda();
  
  // Renderizar pagamentos
  renderizarPagamentosVenda();
  
  // Renderizar passageiros
  renderizarPassageirosVenda();
}

function renderizarItensVenda() {
  const container = document.getElementById('itens-venda-list');
  
  if (!vendaAtual.itens || vendaAtual.itens.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 20px;">Nenhum item cadastrado</p>';
    return;
  }
  
  const html = vendaAtual.itens.map((item, index) => {
    const valorTotal = parseFloat(item.valor_total || 0);
    const custoTotal = parseFloat(item.custo_total || 0);
    const lucro = valorTotal - custoTotal;
    
    return `
      <div style="background: #f7fafc; padding: 16px; border-radius: 8px; margin-bottom: 12px;">
        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
          <div style="flex: 1;">
            <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
              Item ${index + 1}: ${item.tipo_servico.toUpperCase()}
            </div>
            <div style="font-size: 12px; color: #718096;">
              Fornecedor: ${item.fornecedor_nome || 'Não especificado'}
            </div>
          </div>
          <div style="text-align: right;">
            <div style="font-weight: 600; color: #2d3748;">
              ${valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </div>
            <div style="font-size: 12px; color: ${lucro >= 0 ? '#10b981' : '#ef4444'};">
              Lucro: ${lucro.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

function renderizarPagamentosVenda() {
  const container = document.getElementById('pagamentos-venda-list');
  
  if (!vendaAtual.pagamentos || vendaAtual.pagamentos.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 20px;">Nenhum pagamento cadastrado</p>';
    return;
  }
  
  const html = vendaAtual.pagamentos.map(pagamento => {
    const valor = parseFloat(pagamento.valor);
    const dataPagamento = new Date(pagamento.data_pagamento).toLocaleDateString('pt-BR');
    
    return `
      <div style="padding: 12px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center;">
        <div style="flex: 1;">
          <div style="font-weight: 600; color: #2d3748;">
            ${valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
          </div>
          <div style="font-size: 12px; color: #718096;">
            ${dataPagamento} - ${pagamento.metodo_pagamento}
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

function renderizarPassageirosVenda() {
  const container = document.getElementById('passageiros-venda-list');
  
  if (!vendaAtual.passageiros || vendaAtual.passageiros.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 20px;">Nenhum passageiro vinculado</p>';
    return;
  }
  
  const html = vendaAtual.passageiros.map(passageiro => {
    return `
      <div style="padding: 12px; border-bottom: 1px solid #e2e8f0;">
        <div style="font-weight: 600; color: #2d3748;">
          ${passageiro.nome}
        </div>
        <div style="font-size: 12px; color: #718096;">
          ${passageiro.tipo_documento}: ${passageiro.numero_documento}
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

// ============================================
// CLIENTES
// ============================================
async function carregarClientes() {
  try {
    const response = await fetch(`${API_URL}/clientes`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao carregar clientes');
    }
    
    const clientes = await response.json();
    renderizarClientes(clientes);
    
  } catch (error) {
    console.error('Erro ao carregar clientes:', error);
    mostrarAlerta('Erro ao carregar clientes', 'error');
  }
}

function renderizarClientes(clientes) {
  const container = document.getElementById('clientes-list');
  
  if (!clientes || clientes.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 40px;">Nenhum cliente cadastrado. Clique em "+ Novo Cliente" para começar.</p>';
    return;
  }
  
  const html = clientes.map(cliente => {
    return `
      <div style="padding: 16px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; cursor: pointer; transition: background 0.2s;" onmouseover="this.style.background='#f7fafc'" onmouseout="this.style.background='white'" onclick="verPerfilCliente(${cliente.id})">
        <div style="flex: 1;">
          <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
            ${cliente.nome}
          </div>
          <div style="font-size: 12px; color: #718096;">
            ${cliente.cpf ? 'CPF: ' + cliente.cpf : ''} ${cliente.email ? '| Email: ' + cliente.email : ''} ${cliente.telefone ? '| Tel: ' + cliente.telefone : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

function verPerfilCliente(clienteId) {
  // Implementar visualização de perfil do cliente
  console.log('Ver perfil do cliente', clienteId);
}

// ============================================
// PASSAGEIROS
// ============================================
async function carregarPassageiros() {
  try {
    const response = await fetch(`${API_URL}/passageiros`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao carregar passageiros');
    }
    
    const passageiros = await response.json();
    renderizarPassageiros(passageiros);
    
  } catch (error) {
    console.error('Erro ao carregar passageiros:', error);
    mostrarAlerta('Erro ao carregar passageiros', 'error');
  }
}

function renderizarPassageiros(passageiros) {
  const container = document.getElementById('passageiros-list');
  
  if (!passageiros || passageiros.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 40px;">Nenhum passageiro cadastrado.</p>';
    return;
  }
  
  const html = passageiros.map(passageiro => {
    const dataNascimento = passageiro.data_nascimento ? new Date(passageiro.data_nascimento).toLocaleDateString('pt-BR') : 'Não informado';
    
    return `
      <div style="padding: 16px; border-bottom: 1px solid #e2e8f0;">
        <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
          ${passageiro.nome}
        </div>
        <div style="font-size: 12px; color: #718096;">
          Nascimento: ${dataNascimento} | 
          ${passageiro.tipo_documento}: ${passageiro.numero_documento}
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

// ============================================
// FORNECEDORES
// ============================================
async function carregarFornecedores() {
  try {
    const response = await fetch(`${API_URL}/fornecedores`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao carregar fornecedores');
    }
    
    const fornecedores = await response.json();
    renderizarFornecedores(fornecedores);
    
  } catch (error) {
    console.error('Erro ao carregar fornecedores:', error);
    mostrarAlerta('Erro ao carregar fornecedores', 'error');
  }
}

function renderizarFornecedores(fornecedores) {
  const container = document.getElementById('fornecedores-list');
  
  if (!fornecedores || fornecedores.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 40px;">Nenhum fornecedor cadastrado. Clique em "+ Novo Fornecedor" para começar.</p>';
    return;
  }
  
  const html = fornecedores.map(fornecedor => {
    return `
      <div style="padding: 16px; border-bottom: 1px solid #e2e8f0;">
        <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
          ${fornecedor.nome}
        </div>
        <div style="font-size: 12px; color: #718096;">
          ${fornecedor.cnpj ? 'CNPJ: ' + fornecedor.cnpj : ''} ${fornecedor.email ? '| Email: ' + fornecedor.email : ''} ${fornecedor.telefone ? '| Tel: ' + fornecedor.telefone : ''}
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

// ============================================
// FINANCEIRO
// ============================================
async function carregarFinanceiro() {
  try {
    const response = await fetch(`${API_URL}/financeiro`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao carregar lançamentos financeiros');
    }
    
    const lancamentos = await response.json();
    renderizarLancamentosFinanceiros(lancamentos);
    
  } catch (error) {
    console.error('Erro ao carregar financeiro:', error);
    mostrarAlerta('Erro ao carregar lançamentos financeiros', 'error');
  }
}

function renderizarLancamentosFinanceiros(lancamentos) {
  const container = document.getElementById('financeiro-list');
  
  if (!lancamentos || lancamentos.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 40px;">Nenhum lançamento financeiro cadastrado.</p>';
    return;
  }
  
  const html = lancamentos.map(lancamento => {
    const valor = parseFloat(lancamento.valor);
    const tipo = lancamento.tipo === 'receber' ? 'Receber' : 'Pagar';
    const cor = lancamento.tipo === 'receber' ? '#10b981' : '#ef4444';
    const dataVencimento = new Date(lancamento.data_vencimento).toLocaleDateString('pt-BR');
    
    return `
      <div style="padding: 16px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center;">
        <div style="flex: 1;">
          <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
            ${lancamento.descricao}
          </div>
          <div style="font-size: 12px; color: #718096;">
            Vencimento: ${dataVencimento} | 
            ${lancamento.categoria_nome || 'Sem categoria'}
          </div>
        </div>
        <div style="text-align: right; margin-left: 16px;">
          <div style="font-weight: 600; color: ${cor};">
            ${tipo}: ${valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

// ============================================
// NOVO LANÇAMENTO FINANCEIRO
// ============================================
async function abrirNovoLancamentoCompleto() {
  await carregarCategoriasNovoLancamento();
  await carregarContasBancariasNovoLancamento();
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
    mostrarAlerta('Erro ao carregar contas bancárias', 'error');
  }
}

// ============================================
// USUÁRIOS
// ============================================
async function carregarUsuarios() {
  try {
    const response = await fetch(`${API_URL}/usuarios`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      throw new Error('Erro ao carregar usuários');
    }
    
    const usuarios = await response.json();
    renderizarUsuarios(usuarios);
    
  } catch (error) {
    console.error('Erro ao carregar usuários:', error);
    mostrarAlerta('Erro ao carregar usuários', 'error');
  }
}

function renderizarUsuarios(usuarios) {
  const container = document.getElementById('usuarios-list');
  
  if (!usuarios || usuarios.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 40px;">Nenhum usuário cadastrado.</p>';
    return;
  }
  
  const html = usuarios.map(usuario => {
    const cargo = usuario.cargo.charAt(0).toUpperCase() + usuario.cargo.slice(1);
    const ativo = usuario.ativo ? '✅ Ativo' : '❌ Inativo';
    
    return `
      <div style="padding: 16px; border-bottom: 1px solid #e2e8f0;">
        <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
          ${usuario.nome}
        </div>
        <div style="font-size: 12px; color: #718096;">
          CPF: ${usuario.cpf} | 
          Cargo: ${cargo} | 
          ${ativo}
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

// ============================================
// PLANO DE CONTAS
// ============================================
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
              </div>
            </div>
            <div style="display: flex; gap: 8px;">
              <button onclick="editarCategoria(${cat.id})" class="btn-icon" title="Editar">✏️</button>
              <button onclick="excluirCategoria(${cat.id})" class="btn-icon" title="Excluir">🗑️</button>
            </div>
          </div>
        `;
        
        if (temFilhas) {
          html += renderizarArvore(cats, cat.id, depth + 1);
        }
      });
      
      return html;
    };
    
    let html = '<div style="background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">';
    
    // Receitas
    if (categoriasReceita.length > 0) {
      html += `
        <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 12px 16px; color: white;">
          <h3 style="margin: 0; font-size: 16px; font-weight: 700;">📈 RECEITAS</h3>
        </div>
        ${renderizarArvore(categoriasReceita)}
      `;
    }
    
    // Despesas
    if (categoriasDespesa.length > 0) {
      html += `
        <div style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); padding: 12px 16px; color: white; margin-top: 24px;">
          <h3 style="margin: 0; font-size: 16px; font-weight: 700;">📉 DESPESAS</h3>
        </div>
        ${renderizarArvore(categoriasDespesa)}
      `;
    }
    
    html += '</div>';
    listDiv.innerHTML = html;
    
  } catch (error) {
    console.error('Erro ao carregar categorias:', error);
    mostrarAlerta('Erro ao carregar categorias', 'error');
  }
}

function editarCategoria(id) {
  console.log('Editar categoria', id);
}

function excluirCategoria(id) {
  console.log('Excluir categoria', id);
}

// ============================================
// CONTAS BANCÁRIAS
// ============================================
async function carregarContasBancarias() {
  try {
    const response = await fetch(`${API_URL}/contas-bancarias`);
    
    if (!response.ok) {
      throw new Error('Erro ao carregar contas bancárias');
    }
    
    const contas = await response.json();
    renderizarContasBancarias(contas);
    
  } catch (error) {
    console.error('Erro ao carregar contas bancárias:', error);
    mostrarAlerta('Erro ao carregar contas bancárias', 'error');
  }
}

function renderizarContasBancarias(contas) {
  const container = document.getElementById('contas-bancarias-list');
  
  if (!contas || contas.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #a0aec0; padding: 40px;">Nenhuma conta bancária cadastrada.</p>';
    return;
  }
  
  const html = contas.map(conta => {
    const saldo = parseFloat(conta.saldo_inicial || 0);
    
    return `
      <div style="padding: 16px; border-bottom: 1px solid #e2e8f0;">
        <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
          ${conta.banco} - ${conta.tipo}
        </div>
        <div style="font-size: 12px; color: #718096;">
          Conta: ${conta.conta} ${conta.agencia ? '| Agência: ' + conta.agencia : ''} | 
          Saldo Inicial: ${saldo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

// ============================================
// RELATÓRIO DRE
// ============================================
async function carregarRelatorioDRE() {
  console.log('Carregar relatório DRE');
}

// ============================================
// EXTRATO BANCÁRIO
// ============================================
async function carregarExtratoBancario() {
  console.log('Carregar extrato bancário');
}

// ============================================
// PROJEÇÃO FINANCEIRA
// ============================================
async function carregarProjecaoFinanceira() {
  console.log('Carregar projeção financeira');
}

// ============================================
// CRM - WhatsApp
// ============================================
async function carregarConversas() {
  console.log('Carregar conversas WhatsApp');
}

async function verificarConversasNaoAtribuidas() {
  console.log('Verificar conversas não atribuídas');
}

async function carregarMensagens(conversaId) {
  console.log('Carregar mensagens da conversa', conversaId);
}

async function carregarMensagensProntas() {
  try {
    const response = await fetch(`${API_URL}/whatsapp/mensagens-prontas`, {
      credentials: 'include'
    });
    
    if (!response.ok) {
      console.error('Erro ao carregar mensagens prontas:', response.status);
      return;
    }
    
    const mensagens = await response.json();
    console.log('✅ Mensagens prontas carregadas:', mensagens.length);
    
  } catch (error) {
    console.error('Erro ao carregar mensagens prontas:', error);
  }
}

// ============================================
// METAS E RECOMPENSAS
// ============================================
async function carregarMetasPage() {
  console.log('Carregar página de metas');
}

// ============================================
// COMISSÕES
// ============================================
async function carregarRelatorioComissoes() {
  console.log('Carregar relatório de comissões');
}

// ============================================
// ANÁLISE DE DESPESAS
// ============================================
async function carregarAnaliseDespesas() {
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

    const dialogHtml = `
      <div id="transferir-conversa-dialog" style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 9999; backdrop-filter: blur(2px);">
        <div style="background: white; border-radius: 12px; padding: 28px; max-width: 480px; width: 90%; box-shadow: 0 20px 60px rgba(0,0,0,0.15);">
          <h3 style="margin: 0 0 8px 0; font-size: 18px; font-weight: 700; color: #2d3748;">Transferir Conversa</h3>
          <p style="margin: 0 0 24px 0; font-size: 13px; color: #718096;">Selecione o atendente para quem deseja transferir esta conversa</p>
          
          <select id="select-transferir-usuario" style="width: 100%; padding: 12px; border: 2px solid #e2e8f0; border-radius: 8px; font-size: 14px; margin-bottom: 24px;">
            <option value="">Selecione um atendente...</option>
            ${usuarios.filter(u => u.ativo).map(u => `
              <option value="${u.id}">${u.nome} (${u.cargo.charAt(0).toUpperCase() + u.cargo.slice(1)})</option>
            `).join('')}
          </select>
          
          <div style="display: flex; gap: 12px;">
            <button onclick="confirmarTransferencia()" style="flex: 1; padding: 12px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; border: none; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 13px;">
              ✅ Confirmar Transferência
            </button>
            <button onclick="fecharTransferirDialog()" style="flex: 1; padding: 12px; background: #e2e8f0; color: #4a5568; border: none; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 13px;">
              Cancelar
            </button>
          </div>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', dialogHtml);
  } catch (error) {
    console.error('Erro ao abrir dialog de transferência:', error);
    mostrarAlerta('Erro ao carregar lista de atendentes', 'error');
  }
}

async function confirmarTransferencia() {
  const usuarioId = document.getElementById('select-transferir-usuario').value;
  
  if (!usuarioId) {
    mostrarAlerta('Selecione um atendente', 'error');
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/whatsapp/conversas/${conversaAtiva}/transferir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ novo_responsavel_id: parseInt(usuarioId) })
    });
    
    if (!response.ok) throw new Error('Erro ao transferir conversa');
    
    mostrarAlerta('Conversa transferida com sucesso!', 'success');
    fecharTransferirDialog();
    carregarConversas();
  } catch (error) {
    console.error('Erro ao transferir conversa:', error);
    mostrarAlerta('Erro ao transferir conversa', 'error');
  }
}

function fecharTransferirDialog() {
  const dialog = document.getElementById('transferir-conversa-dialog');
  if (dialog) {
    dialog.remove();
  }
}

// ============================================
// ATRIBUIÇÃO DE CLIENTES
// ============================================
async function carregarAtribuicaoClientes() {
  console.log('Carregar atribuição de clientes');
}

// ============================================
// CALENDÁRIO DE RESERVAS
// ============================================
async function carregarCalendarioReservas() {
  // Carregar vendedores para filtro
  try {
    const response = await fetch(`${API_URL}/usuarios`, {
      credentials: 'include'
    });
    const usuarios = await response.json();
    
    const selectVendedor = document.getElementById('filtro-vendedor-reservas');
    if (selectVendedor) {
      selectVendedor.innerHTML = '<option value="">Todos os Vendedores</option>' +
        usuarios
          .filter(u => u.cargo === 'vendedor' && u.ativo)
          .map(u => `<option value="${u.id}">${u.nome}</option>`)
          .join('');
    }
  } catch (error) {
    console.error('Erro ao carregar vendedores:', error);
  }
  
  // Carregar reservas por aba padrão (partindo)
  await filtrarReservas('partindo');
}

async function filtrarReservas(filtro) {
  try {
    // Atualizar abas visuais
    const abas = document.querySelectorAll('[id^="aba-"]');
    abas.forEach(aba => {
      aba.style.background = '#e2e8f0';
      aba.style.color = '#718096';
    });
    
    const abaAtiva = document.getElementById(`aba-${filtro}`);
    if (abaAtiva) {
      abaAtiva.style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
      abaAtiva.style.color = 'white';
    }
    
    // Construir URL com filtros
    const vendedorId = document.getElementById('filtro-vendedor-reservas')?.value;
    const clienteId = document.getElementById('filtro-cliente-reservas')?.value;
    const destino = document.getElementById('filtro-destino-reservas')?.value;
    
    let url = `${API_URL}/reservas/calendario?filtro=${filtro}`;
    if (vendedorId) url += `&vendedor_id=${vendedorId}`;
    if (clienteId) url += `&cliente_id=${clienteId}`;
    if (destino) url += `&destino=${destino}`;
    
    const response = await fetch(url, {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar reservas');
    
    const data = await response.json();
    renderizarReservas(data.reservas, filtro);
    
  } catch (error) {
    console.error('Erro ao filtrar reservas:', error);
    mostrarAlerta('Erro ao carregar reservas', 'error');
  }
}

function renderizarReservas(reservas, filtro) {
  const container = document.getElementById('lista-reservas');
  
  if (!reservas || reservas.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 60px 20px; color: #a0aec0;">
        <div style="font-size: 48px; margin-bottom: 16px;">📅</div>
        <div style="font-size: 16px; font-weight: 600; margin-bottom: 8px;">Nenhuma reserva encontrada</div>
        <div style="font-size: 13px;">Não há reservas ${filtro === 'partindo' ? 'partindo em breve' : filtro === 'viagem' ? 'em viagem' : 'retornando em breve'}</div>
      </div>
    `;
    return;
  }
  
  const html = reservas.map(reserva => {
    const statusColors = {
      'partindo': '#FF9800',
      'viagem': '#2196F3',
      'retornando': '#9C27B0'
    };
    
    const cor = statusColors[filtro] || '#667eea';
    
    return `
      <div style="background: white; border-radius: 12px; padding: 20px; margin-bottom: 16px; border-left: 4px solid ${cor}; box-shadow: 0 2px 8px rgba(0,0,0,0.08); cursor: pointer; transition: all 0.2s;" onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 4px 16px rgba(0,0,0,0.12)'" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 2px 8px rgba(0,0,0,0.08)'" onclick="abrirModalTarefasReserva(${reserva.venda_id}, ${reserva.item_venda_id})">
        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px;">
          <div style="flex: 1;">
            <div style="font-size: 11px; color: ${cor}; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">
              Reserva #${reserva.numero_venda}
            </div>
            <div style="font-size: 16px; font-weight: 700; color: #2d3748; margin-bottom: 4px;">
              ${reserva.cliente_nome}
            </div>
            <div style="font-size: 13px; color: #718096;">
              ${reserva.tipo_servico} ${reserva.destino ? '• ' + reserva.destino : ''}
            </div>
          </div>
          <div style="text-align: right;">
            <div style="display: inline-block; padding: 6px 12px; background: ${cor}20; color: ${cor}; border-radius: 6px; font-size: 11px; font-weight: 600; margin-bottom: 8px;">
              ${reserva.periodo}
            </div>
          </div>
        </div>
        
        <div style="display: flex; gap: 12px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #718096;">
          <div style="flex: 1;">
            <span style="font-weight: 600;">👤 Vendedor:</span> ${reserva.vendedor_nome}
          </div>
          <div style="text-align: right;">
            <span style="background: #e6f7f1; color: #10b981; padding: 4px 8px; border-radius: 4px; font-weight: 600;">
              ${reserva.total_tarefas || 0} tarefas
            </span>
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

// ============================================
// MODAL DE TAREFAS DA RESERVA
// ============================================
async function abrirModalTarefasReserva(vendaId, itemVendaId) {
  vendaAtualTarefas = vendaId;
  reservaAtualTarefas = vendaId;
  
  // Carregar dados da reserva
  await carregarDadosReserva(vendaId);
  
  // Carregar tarefas existentes
  await carregarTarefasReserva(vendaId, itemVendaId);
  
  // Mostrar modal
  document.getElementById('modal-tarefas-reserva').style.display = 'block';
}

function fecharModalTarefas() {
  document.getElementById('modal-tarefas-reserva').style.display = 'none';
  vendaAtualTarefas = null;
  reservaAtualTarefas = null;
}

async function carregarDadosReserva(vendaId) {
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaId}`, {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar dados da reserva');
    
    const venda = await response.json();
    
    // Atualizar título do modal
    document.getElementById('modal-tarefas-titulo').textContent = `Tarefas - Reserva #${venda.numero_venda}`;
    document.getElementById('modal-tarefas-cliente').textContent = venda.cliente.nome;
    
  } catch (error) {
    console.error('Erro ao carregar dados da reserva:', error);
  }
}

async function carregarTarefasReserva(vendaId, itemVendaId) {
  try {
    const response = await fetch(`${API_URL}/reservas/tarefas?venda_id=${vendaId}`, {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar tarefas');
    
    const tarefas = await response.json();
    renderizarTarefasReserva(tarefas);
    
  } catch (error) {
    console.error('Erro ao carregar tarefas:', error);
    mostrarAlerta('Erro ao carregar tarefas da reserva', 'error');
  }
}

function renderizarTarefasReserva(tarefas) {
  const container = document.getElementById('lista-tarefas-reserva');
  
  if (!tarefas || tarefas.length === 0) {
    container.innerHTML = '<p style="text-align: center; padding: 20px; color: #a0aec0; font-size: 13px;">Nenhuma tarefa criada ainda. Use os botões acima para criar tarefas rápidas.</p>';
    return;
  }
  
  const statusMap = {
    'pendente': { cor: '#FF9800', emoji: '⏳', texto: 'Pendente' },
    'em-andamento': { cor: '#2196F3', emoji: '🔄', texto: 'Em Andamento' },
    'concluida': { cor: '#4CAF50', emoji: '✅', texto: 'Concluída' },
    'cancelada': { cor: '#F44336', emoji: '❌', texto: 'Cancelada' }
  };
  
  const html = tarefas.map(tarefa => {
    const status = statusMap[tarefa.status] || statusMap['pendente'];
    const dataVencimento = new Date(tarefa.data_vencimento).toLocaleDateString('pt-BR');
    const vencida = new Date(tarefa.data_vencimento) < new Date() && tarefa.status !== 'concluida';
    
    return `
      <div style="background: ${vencida ? '#fff5f5' : 'white'}; border-radius: 8px; padding: 16px; margin-bottom: 12px; border-left: 4px solid ${vencida ? '#F44336' : status.cor}; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">
        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
          <div style="flex: 1;">
            <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px; font-size: 14px;">
              ${tarefa.titulo}
            </div>
            <div style="font-size: 12px; color: #718096;">
              ${tarefa.descricao || 'Sem descrição'}
            </div>
          </div>
          <div style="text-align: right;">
            <div style="display: inline-block; padding: 4px 10px; background: ${status.cor}20; color: ${status.cor}; border-radius: 6px; font-size: 11px; font-weight: 600;">
              ${status.emoji} ${status.texto}
            </div>
          </div>
        </div>
        
        <div style="display: flex; gap: 16px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #718096;">
          <div>
            <span style="font-weight: 600;">📅 Vencimento:</span> ${dataVencimento}
            ${vencida ? '<span style="color: #F44336; font-weight: 700; margin-left: 6px;">ATRASADA</span>' : ''}
          </div>
          <div>
            <span style="font-weight: 600;">👤 Responsável:</span> ${tarefa.responsavel_nome}
          </div>
        </div>
      </div>
    `;
  }).join('');
  
  container.innerHTML = html;
}

async function criarTarefaRapida(tipo) {
  if (!vendaAtualTarefas) {
    mostrarAlerta('Nenhuma reserva selecionada', 'error');
    return;
  }
  
  const titulosMap = {
    'checkin-antecipado': '✈️ Check-in Antecipado',
    'enviar-cartinha': '💌 Enviar Cartinha de Boas Vindas',
    'enviar-vouchers': '🎫 Enviar Vouchers',
    'confirmar-transfers': '🚗 Confirmar Transfers',
    'followup-pos-viagem': '📞 Follow-up Pós Viagem',
    'tarefa-urgente': '🔥 Tarefa Urgente'
  };
  
  const descricoesMap = {
    'checkin-antecipado': 'Realizar check-in antecipado para o cliente',
    'enviar-cartinha': 'Enviar cartinha de boas vindas com instruções da viagem',
    'enviar-vouchers': 'Enviar vouchers de hotel, passeios e outros serviços',
    'confirmar-transfers': 'Confirmar horários e detalhes dos transfers',
    'followup-pos-viagem': 'Entrar em contato para feedback após a viagem',
    'tarefa-urgente': 'Tarefa que requer atenção imediata'
  };
  
  try {
    const response = await fetch(`${API_URL}/reservas/tarefas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        venda_id: vendaAtualTarefas,
        tipo: tipo,
        titulo: titulosMap[tipo],
        descricao: descricoesMap[tipo],
        auto_calcular_prazo: true
      })
    });
    
    if (!response.ok) throw new Error('Erro ao criar tarefa');
    
    mostrarAlerta('Tarefa criada com sucesso!', 'success');
    await carregarTarefasReserva(vendaAtualTarefas);
    
  } catch (error) {
    console.error('Erro ao criar tarefa:', error);
    mostrarAlerta('Erro ao criar tarefa', 'error');
  }
}

async function criarTodasTarefas() {
  if (!vendaAtualTarefas) {
    mostrarAlerta('Nenhuma reserva selecionada', 'error');
    return;
  }
  
  const tipos = [
    'checkin-antecipado',
    'enviar-cartinha',
    'enviar-vouchers',
    'confirmar-transfers',
    'followup-pos-viagem',
    'tarefa-urgente'
  ];
  
  try {
    // Criar todas as tarefas em paralelo
    const promises = tipos.map(tipo => criarTarefaRapida(tipo));
    await Promise.all(promises);
    
    mostrarAlerta('✅ Todas as 6 tarefas foram criadas com sucesso!', 'success');
    
  } catch (error) {
    console.error('Erro ao criar tarefas:', error);
    mostrarAlerta('Erro ao criar algumas tarefas', 'error');
  }
}

function toggleFormTarefaCustomizada() {
  const form = document.getElementById('form-tarefa-customizada');
  if (form.style.display === 'none') {
    form.style.display = 'block';
  } else {
    form.style.display = 'none';
  }
}

async function salvarTarefaCustomizada(event) {
  event.preventDefault();
  
  if (!vendaAtualTarefas) {
    mostrarAlerta('Nenhuma reserva selecionada', 'error');
    return;
  }
  
  const titulo = document.getElementById('tarefa-titulo').value;
  const descricao = document.getElementById('tarefa-descricao').value;
  const dataVencimento = document.getElementById('tarefa-vencimento').value;
  const responsavelId = document.getElementById('tarefa-responsavel').value;
  
  try {
    const response = await fetch(`${API_URL}/reservas/tarefas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        venda_id: vendaAtualTarefas,
        tipo: 'customizada',
        titulo: titulo,
        descricao: descricao,
        data_vencimento: dataVencimento,
        responsavel_id: responsavelId ? parseInt(responsavelId) : null
      })
    });
    
    if (!response.ok) throw new Error('Erro ao criar tarefa');
    
    mostrarAlerta('Tarefa customizada criada com sucesso!', 'success');
    await carregarTarefasReserva(vendaAtualTarefas);
    
    // Limpar formulário
    document.getElementById('form-nova-tarefa').reset();
    toggleFormTarefaCustomizada();
    
  } catch (error) {
    console.error('Erro ao criar tarefa:', error);
    mostrarAlerta('Erro ao criar tarefa customizada', 'error');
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
    
    // Função auxiliar para formatar período da reserva
    function formatarPeriodoReserva(item) {
      if (!item.campos_especificos) return 'Datas não definidas';
      
      const campos = item.campos_especificos;
      
      if (item.tipo_servico === 'hotel') {
        const checkin = campos.data_checkin;
        const checkout = campos.data_checkout;
        if (checkin && checkout) {
          return `${new Date(checkin).toLocaleDateString('pt-BR')} - ${new Date(checkout).toLocaleDateString('pt-BR')}`;
        }
      } else if (item.tipo_servico === 'aereo') {
        if (campos.voos && campos.voos.length > 0) {
          const primeiroVoo = campos.voos[0];
          const ultimoVoo = campos.voos[campos.voos.length - 1];
          return `${new Date(primeiroVoo.data).toLocaleDateString('pt-BR')} - ${new Date(ultimoVoo.data).toLocaleDateString('pt-BR')}`;
        }
      } else if (item.tipo_servico === 'transfer' || item.tipo_servico === 'ingresso') {
        const dataServico = campos.data_servico || campos.data_ingresso;
        if (dataServico) {
          return new Date(dataServico).toLocaleDateString('pt-BR');
        }
      }
      
      return 'Datas não definidas';
    }
    
    // Atualizar título do modal
    document.getElementById('modal-tarefas-titulo').textContent = `Tarefas - Reserva #${venda.numero_venda}`;
    document.getElementById('modal-tarefas-cliente').textContent = venda.cliente.nome;
    
    // Exibir serviços da reserva
    const servicosContainer = document.getElementById('modal-tarefas-servicos');
    if (servicosContainer && venda.itens && venda.itens.length > 0) {
      servicosContainer.innerHTML = venda.itens.map(item => `
        <div style="background: #f7fafc; padding: 12px; border-radius: 6px; margin-bottom: 8px; font-size: 12px;">
          <div style="font-weight: 600; color: #2d3748; margin-bottom: 4px;">
            ${item.tipo_servico.toUpperCase()} ${item.campos_especificos?.destino ? '• ' + item.campos_especificos.destino : ''}
          </div>
          <div style="color: #718096;">
            📅 ${formatarPeriodoReserva(item)}
          </div>
        </div>
      `).join('');
    }
    
  } catch (error) {
    console.error('Erro ao carregar dados da reserva:', error);
  }
}

async function carregarTarefasUrgentes() {
  try {
    const response = await fetch(`${API_URL}/reservas/tarefas/urgentes`, {
      credentials: 'include'
    });
    
    if (!response.ok) return;
    
    const tarefas = await response.json();
    
    const badge = document.getElementById('badge-tarefas-urgentes');
    if (badge) {
      if (tarefas.length > 0) {
        badge.textContent = tarefas.length;
        badge.style.display = 'inline-block';
      } else {
        badge.style.display = 'none';
      }
    }
    
  } catch (error) {
    console.error('Erro ao carregar tarefas urgentes:', error);
  }
}

// ============================================
// MODAL PLANO DE CONTAS
// ============================================
async function abrirModalPlanoContas(campoDestino) {
  campoDestinoPlanoContas = campoDestino;
  
  // Carregar categorias se ainda não estiverem em cache
  if (categoriasCache.length === 0) {
    try {
      const response = await fetch(`${API_URL}/categorias-plano-contas`);
      if (!response.ok) throw new Error('Erro ao carregar categorias');
      categoriasCache = await response.json();
    } catch (error) {
      console.error('Erro ao carregar categorias:', error);
      mostrarAlerta('Erro ao carregar categorias do plano de contas', 'error');
      return;
    }
  }
  
  // Renderizar categorias no modal
  renderizarCategoriasModal();
  
  // Mostrar modal
  document.getElementById('modal-plano-contas').style.display = 'block';
}

function fecharModalPlanoContas() {
  document.getElementById('modal-plano-contas').style.display = 'none';
  document.getElementById('busca-plano-contas').value = '';
  campoDestinoPlanoContas = null;
}

function renderizarCategoriasModal() {
  const categoriasReceita = categoriasCache.filter(c => c.tipo === 'receita' && c.ativo !== false);
  const categoriasDespesa = categoriasCache.filter(c => c.tipo === 'despesa' && c.ativo !== false);
  
  // Renderizar árvore hierárquica
  const renderizarArvore = (cats, paiId = null, depth = 0) => {
    const categoriasFilhas = cats.filter(c => c.categoria_pai_id === paiId);
    let html = '';
    
    categoriasFilhas.forEach(cat => {
      const marginLeft = depth * 20;
      const filhas = cats.filter(c => c.categoria_pai_id === cat.id);
      const temFilhas = filhas.length > 0;
      
      html += `
        <div 
          class="categoria-item" 
          data-id="${cat.id}"
          data-codigo="${cat.codigo}"
          data-descricao="${cat.descricao}"
          onclick="selecionarCategoriaPlano(${cat.id}, '${cat.codigo}', '${cat.descricao.replace(/'/g, "\\'")}')"
          style="
            padding: 12px 16px;
            margin: 4px 0;
            margin-left: ${marginLeft}px;
            border-radius: 8px;
            cursor: pointer;
            transition: all 0.2s;
            background: ${depth === 0 ? '#f7fafc' : 'white'};
            border-left: ${depth === 0 ? '3px solid #667eea' : '2px solid #e2e8f0'};
          "
          onmouseover="this.style.background='#eef2ff'; this.style.transform='translateX(4px)'"
          onmouseout="this.style.background='${depth === 0 ? '#f7fafc' : 'white'}'; this.style.transform='translateX(0)'"
        >
          <div style="font-weight: ${depth === 0 ? '600' : '500'}; color: #2d3748; font-size: ${depth === 0 ? '14px' : '13px'}; margin-bottom: 2px;">
            ${cat.codigo} - ${cat.descricao}
          </div>
          ${temFilhas ? `<div style="font-size: 11px; color: #a0aec0;">${filhas.length} subcategoria(s)</div>` : ''}
        </div>
      `;
      
      if (temFilhas) {
        html += renderizarArvore(cats, cat.id, depth + 1);
      }
    });
    
    return html;
  };
  
  // Renderizar receitas
  const containerReceitas = document.getElementById('categorias-receitas');
  if (categoriasReceita.length > 0) {
    containerReceitas.innerHTML = renderizarArvore(categoriasReceita);
  } else {
    containerReceitas.innerHTML = '<div style="text-align: center; padding: 20px; color: #a0aec0; font-size: 13px;">Nenhuma categoria de receita cadastrada</div>';
  }
  
  // Renderizar despesas
  const containerDespesas = document.getElementById('categorias-despesas');
  if (categoriasDespesa.length > 0) {
    containerDespesas.innerHTML = renderizarArvore(categoriasDespesa);
  } else {
    containerDespesas.innerHTML = '<div style="text-align: center; padding: 20px; color: #a0aec0; font-size: 13px;">Nenhuma categoria de despesa cadastrada</div>';
  }
}

function selecionarCategoriaPlano(id, codigo, descricao) {
  if (!campoDestinoPlanoContas) return;
  
  // Atualizar campo hidden com ID
  const campoHidden = document.getElementById(campoDestinoPlanoContas);
  if (campoHidden) {
    campoHidden.value = id;
  }
  
  // Atualizar campo display com texto
  const campoDisplay = document.getElementById(`${campoDestinoPlanoContas}-display`);
  if (campoDisplay) {
    campoDisplay.value = `${codigo} - ${descricao}`;
  }
  
  // Fechar modal
  fecharModalPlanoContas();
  
  mostrarAlerta('Categoria selecionada com sucesso!', 'success');
}

function filtrarPlanoContas() {
  const busca = document.getElementById('busca-plano-contas').value.toLowerCase();
  
  if (!busca) {
    renderizarCategoriasModal();
    return;
  }
  
  const categoriasFiltradas = categoriasCache.filter(cat => 
    cat.codigo.toLowerCase().includes(busca) ||
    cat.descricao.toLowerCase().includes(busca)
  );
  
  const categoriasReceita = categoriasFiltradas.filter(c => c.tipo === 'receita' && c.ativo !== false);
  const categoriasDespesa = categoriasFiltradas.filter(c => c.tipo === 'despesa' && c.ativo !== false);
  
  // Renderizar resultados filtrados (sem hierarquia)
  const renderizarSimples = (cats) => {
    if (cats.length === 0) {
      return '<div style="text-align: center; padding: 20px; color: #a0aec0; font-size: 13px;">Nenhuma categoria encontrada</div>';
    }
    
    return cats.map(cat => `
      <div 
        class="categoria-item" 
        onclick="selecionarCategoriaPlano(${cat.id}, '${cat.codigo}', '${cat.descricao.replace(/'/g, "\\'")}')"
        style="
          padding: 12px 16px;
          margin: 4px 0;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.2s;
          background: white;
          border-left: 3px solid #667eea;
        "
        onmouseover="this.style.background='#eef2ff'; this.style.transform='translateX(4px)'"
        onmouseout="this.style.background='white'; this.style.transform='translateX(0)'"
      >
        <div style="font-weight: 600; color: #2d3748; font-size: 14px;">
          ${cat.codigo} - ${cat.descricao}
        </div>
      </div>
    `).join('');
  };
  
  document.getElementById('categorias-receitas').innerHTML = renderizarSimples(categoriasReceita);
  document.getElementById('categorias-despesas').innerHTML = renderizarSimples(categoriasDespesa);
}

// ============================================
// CHATBOT AI (Landing Page)
// ============================================
function initializeChatbot() {
  // Implementação do chatbot será adicionada se necessário
}

// ============================================
// FUNÇÕES AUXILIARES
// ============================================
function mostrarAlerta(mensagem, tipo = 'info') {
  const cores = {
    'success': '#10b981',
    'error': '#ef4444',
    'warning': '#f59e0b',
    'info': '#3b82f6'
  };
  
  const emoji = {
    'success': '✅',
    'error': '❌',
    'warning': '⚠️',
    'info': 'ℹ️'
  };
  
  const alerta = document.createElement('div');
  alerta.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background: ${cores[tipo]};
    color: white;
    padding: 16px 24px;
    border-radius: 8px;
    box-shadow: 0 4px 16px rgba(0,0,0,0.2);
    z-index: 10000;
    font-weight: 600;
    font-size: 14px;
    animation: slideIn 0.3s ease;
  `;
  
  alerta.textContent = `${emoji[tipo]} ${mensagem}`;
  document.body.appendChild(alerta);
  
  setTimeout(() => {
    alerta.style.animation = 'slideOut 0.3s ease';
    setTimeout(() => alerta.remove(), 300);
  }, 3000);
}

function fecharModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.style.display = 'none';
  }
}

// Adicionar animações CSS
const style = document.createElement('style');
style.textContent = `
  @keyframes slideIn {
    from {
      transform: translateX(400px);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
  
  @keyframes slideOut {
    from {
      transform: translateX(0);
      opacity: 1;
    }
    to {
      transform: translateX(400px);
      opacity: 0;
    }
  }
  
  .btn-icon {
    background: none;
    border: none;
    cursor: pointer;
    font-size: 16px;
    padding: 4px 8px;
    border-radius: 4px;
    transition: background 0.2s;
  }
  
  .btn-icon:hover {
    background: #f7fafc;
  }
`;
document.head.appendChild(style);
