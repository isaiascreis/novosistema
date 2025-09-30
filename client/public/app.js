const API_URL = '/api';

let clientes = [];
let fornecedores = [];
let passageiros = [];
let formasPagamento = [];
let vendedores = [];
let canais = [];
let moedas = [];
let itemCount = 0;

window.showPage = function(pageName) {
  document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
  const pages = ['dashboard', 'vendas', 'nova-venda', 'clientes', 'fornecedores', 'passageiros'];
  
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
  } else if (pageName === 'clientes') {
    carregarClientes();
  } else if (pageName === 'fornecedores') {
    carregarFornecedores();
  } else if (pageName === 'passageiros') {
    carregarPassageiros();
  } else if (pageName === 'nova-venda') {
    carregarDadosFormulario();
    if (itemCount === 0) adicionarItem();
  }
}

async function carregarDashboard() {
  try {
    const [vendasRes, clientesRes, fornecedoresRes] = await Promise.all([
      fetch(`${API_URL}/vendas`),
      fetch(`${API_URL}/clientes`),
      fetch(`${API_URL}/fornecedores`)
    ]);

    const vendas = await vendasRes.json();
    const clientesData = await clientesRes.json();
    const fornecedoresData = await fornecedoresRes.json();

    document.getElementById('total-vendas').textContent = vendas.length;
    
    const valorTotal = vendas.reduce((sum, v) => sum + parseFloat(v.total_venda || 0), 0);
    document.getElementById('valor-total').textContent = `R$ ${valorTotal.toLocaleString('pt-BR', {minimumFractionDigits: 2})}`;
    
    document.getElementById('total-clientes').textContent = clientesData.length;
    document.getElementById('total-fornecedores').textContent = fornecedoresData.length;

    const container = document.getElementById('vendas-recentes-list');
    
    if (vendas.length === 0) {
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
              <td style="font-weight: 500;">${v.numero_venda}</td>
              <td>${v.cliente_nome || 'N/A'}</td>
              <td style="text-transform: capitalize;">${v.tipo}</td>
              <td>${v.data_viagem ? new Date(v.data_viagem).toLocaleDateString('pt-BR') : 'N/A'}</td>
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

async function carregarDadosFormulario() {
  try {
    const [clientesRes, fornecedoresRes, passageirosRes, formasRes, vendedoresRes, canaisRes, moedasRes] = await Promise.all([
      fetch(`${API_URL}/clientes`),
      fetch(`${API_URL}/fornecedores`),
      fetch(`${API_URL}/passageiros`),
      fetch(`${API_URL}/pagamentos/formas`),
      fetch(`${API_URL}/vendedores`),
      fetch(`${API_URL}/canais`),
      fetch(`${API_URL}/moedas`)
    ]);

    clientes = await clientesRes.json();
    fornecedores = await fornecedoresRes.json();
    passageiros = await passageirosRes.json();
    formasPagamento = await formasRes.json();
    vendedores = await vendedoresRes.json();
    canais = await canaisRes.json();
    moedas = await moedasRes.json();

    const clienteSelect = document.getElementById('cliente-select');
    clienteSelect.innerHTML = '<option value="">Selecione um cliente</option>' +
      clientes.map(c => `<option value="${c.id}">${c.nome}</option>`).join('');

    const vendedorSelect = document.getElementById('vendedor-select');
    vendedorSelect.innerHTML = '<option value="">Selecione um vendedor</option>' +
      vendedores.map(v => `<option value="${v.id}">${v.nome}</option>`).join('');

    const canalSelect = document.getElementById('canal-select');
    canalSelect.innerHTML = '<option value="">Selecione o canal</option>' +
      canais.map(c => `<option value="${c.id}">${c.nome}</option>`).join('');

    const moedaSelect = document.getElementById('moeda-select');
    moedaSelect.innerHTML = '<option value="">Selecione a moeda</option>' +
      moedas.map(m => `<option value="${m.id}">${m.simbolo} ${m.nome}</option>`).join('');

    const passageirosSelect = document.getElementById('passageiros-select');
    passageirosSelect.innerHTML = passageiros.map(p => 
      `<option value="${p.id}">${p.nome}</option>`
    ).join('');
  } catch (error) {
    console.error('Erro ao carregar dados:', error);
  }
}

window.adicionarItem = function() {
  itemCount++;
  const container = document.getElementById('itens-container');
  const itemHtml = `
    <div class="item-list" id="item-${itemCount}">
      <h4 style="font-size: 14px; font-weight: 600; margin-bottom: 16px;">Item ${itemCount}</h4>
      <div class="item-row">
        <div>
          <label>Tipo de Serviço *</label>
          <select class="item-tipo" required>
            <option value="aereo">Aéreo</option>
            <option value="hotel">Hotel</option>
            <option value="transfer">Transfer</option>
            <option value="pacote">Pacote</option>
            <option value="ingresso">Ingresso</option>
            <option value="seguro">Seguro Viagem</option>
            <option value="taxa">Taxa</option>
          </select>
        </div>
        <div>
          <label>Fornecedor</label>
          <select class="item-fornecedor">
            <option value="">Selecione</option>
            ${fornecedores.map(f => `<option value="${f.id}">${f.nome}</option>`).join('')}
          </select>
        </div>
        <div>
          <label>Quantidade</label>
          <input type="number" class="item-quantidade" value="1" min="1" required>
        </div>
      </div>
      <div class="item-row">
        <div>
          <label>Descrição</label>
          <input type="text" class="item-descricao" placeholder="Ex: Voo GRU-MAD">
        </div>
        <div>
          <label>Custo Unit. (R$)</label>
          <input type="number" class="item-custo" step="0.01" min="0" required onchange="calcularPrecoSugerido(${itemCount})">
        </div>
        <div>
          <label>Preço Venda Unit. (R$)</label>
          <input type="number" class="item-preco" step="0.01" min="0" required>
        </div>
        <div>
          <label>Comissão (R$)</label>
          <input type="number" class="item-comissao" step="0.01" min="0" value="0">
        </div>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" onclick="removerItem(${itemCount})" style="background: #fed7d7; color: #742a2a;">Remover Item</button>
    </div>
  `;
  container.insertAdjacentHTML('beforeend', itemHtml);
}

window.calcularPrecoSugerido = function(itemId) {
  const item = document.querySelector(`#item-${itemId}`);
  const custo = parseFloat(item.querySelector('.item-custo').value) || 0;
  const precoInput = item.querySelector('.item-preco');
  
  if (!precoInput.value || parseFloat(precoInput.value) === 0) {
    const precoSugerido = custo * 1.2;
    precoInput.value = precoSugerido.toFixed(2);
  }
}

window.removerItem = function(itemId) {
  document.getElementById(`item-${itemId}`).remove();
}

document.getElementById('venda-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const itens = [];
  document.querySelectorAll('.item-list').forEach(item => {
    itens.push({
      tipo_servico: item.querySelector('.item-tipo').value,
      descricao: item.querySelector('.item-descricao').value,
      fornecedor_id: item.querySelector('.item-fornecedor').value || null,
      quantidade: parseInt(item.querySelector('.item-quantidade').value),
      custo_unitario: parseFloat(item.querySelector('.item-custo').value),
      preco_venda_unitario: parseFloat(item.querySelector('.item-preco').value),
      comissao: parseFloat(item.querySelector('.item-comissao').value) || 0
    });
  });

  const passageirosSelecionados = Array.from(document.getElementById('passageiros-select').selectedOptions)
    .map(opt => ({ passageiro_id: parseInt(opt.value) }));

  const vendedorId = document.getElementById('vendedor-select').value;
  const canalId = document.getElementById('canal-select').value;
  const moedaId = document.getElementById('moeda-select').value;
  const validadeProposta = document.getElementById('validade-proposta').value;

  const vendaData = {
    cliente_id: parseInt(document.getElementById('cliente-select').value),
    vendedor_id: vendedorId ? parseInt(vendedorId) : null,
    canal_venda_id: canalId ? parseInt(canalId) : null,
    moeda_base_id: moedaId ? parseInt(moedaId) : null,
    tipo: document.getElementById('tipo-viagem').value,
    data_viagem: document.getElementById('data-viagem').value || null,
    validade_proposta: validadeProposta || null,
    itens: itens,
    passageiros: passageirosSelecionados,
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
      document.getElementById('venda-form').reset();
      document.getElementById('itens-container').innerHTML = '';
      itemCount = 0;
      adicionarItem();
      setTimeout(() => showPage('vendas'), 2000);
    } else {
      mostrarAlerta('Erro ao criar venda', 'error');
    }
  } catch (error) {
    mostrarAlerta('Erro ao criar venda: ' + error.message, 'error');
  }
});

async function carregarVendas() {
  try {
    const response = await fetch(`${API_URL}/vendas`);
    const vendas = await response.json();
    
    const container = document.getElementById('vendas-list');
    
    if (vendas.length === 0) {
      container.innerHTML = '<p style="color: #a0aec0;">Nenhuma venda registrada ainda.</p>';
      return;
    }

    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Número</th>
            <th>Cliente</th>
            <th>Tipo</th>
            <th>Data Viagem</th>
            <th>Total Venda</th>
            <th>Status</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${vendas.map(v => `
            <tr>
              <td style="font-weight: 500;">${v.numero_venda}</td>
              <td>${v.cliente_nome || 'N/A'}</td>
              <td style="text-transform: capitalize;">${v.tipo}</td>
              <td>${v.data_viagem ? new Date(v.data_viagem).toLocaleDateString('pt-BR') : 'N/A'}</td>
              <td style="font-weight: 600;">R$ ${parseFloat(v.total_venda || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
              <td><span class="status-badge status-${v.status}">${v.status}</span></td>
              <td>
                <button class="btn btn-primary btn-sm" onclick="verDetalhes(${v.id})">Ver</button>
                <button class="btn btn-success btn-sm" onclick="gerarDocumento(${v.id}, 'proposta')">Proposta</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    document.getElementById('vendas-list').innerHTML = `<p style="color: #f56565;">Erro ao carregar vendas: ${error.message}</p>`;
  }
}

window.verDetalhes = async function(vendaId) {
  try {
    const response = await fetch(`${API_URL}/vendas/${vendaId}`);
    const venda = await response.json();
    
    alert(`Detalhes da Venda ${venda.numero_venda}\n\nCliente: ${venda.cliente_nome}\nTotal: R$ ${parseFloat(venda.total_venda).toFixed(2)}\nStatus: ${venda.status}`);
  } catch (error) {
    alert('Erro ao carregar detalhes: ' + error.message);
  }
}

window.gerarDocumento = async function(vendaId, tipo) {
  try {
    const response = await fetch(`${API_URL}/documentos/gerar/${tipo}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ venda_id: vendaId })
    });

    if (response.ok) {
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tipo}-${vendaId}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      alert('Documento gerado com sucesso!');
    } else {
      alert('Erro ao gerar documento');
    }
  } catch (error) {
    alert('Erro ao gerar documento: ' + error.message);
  }
}

async function carregarClientes() {
  try {
    const response = await fetch(`${API_URL}/clientes`);
    const clientes = await response.json();
    
    const container = document.getElementById('clientes-list');
    
    if (clientes.length === 0) {
      container.innerHTML = '<p style="color: #a0aec0;">Nenhum cliente cadastrado.</p>';
      return;
    }

    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Email</th>
            <th>Telefone</th>
            <th>CPF/CNPJ</th>
          </tr>
        </thead>
        <tbody>
          ${clientes.map(c => `
            <tr>
              <td style="font-weight: 500;">${c.nome}</td>
              <td>${c.email || 'N/A'}</td>
              <td>${c.telefone || 'N/A'}</td>
              <td>${c.cpf_cnpj || 'N/A'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    document.getElementById('clientes-list').innerHTML = `<p style="color: #f56565;">Erro ao carregar clientes</p>`;
  }
}

async function carregarFornecedores() {
  try {
    const response = await fetch(`${API_URL}/fornecedores`);
    const fornecedores = await response.json();
    
    const container = document.getElementById('fornecedores-list');
    
    if (fornecedores.length === 0) {
      container.innerHTML = '<p style="color: #a0aec0;">Nenhum fornecedor cadastrado.</p>';
      return;
    }

    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Tipo</th>
            <th>Contato</th>
            <th>Comissão Padrão</th>
          </tr>
        </thead>
        <tbody>
          ${fornecedores.map(f => `
            <tr>
              <td style="font-weight: 500;">${f.nome}</td>
              <td style="text-transform: capitalize;">${f.tipo || 'N/A'}</td>
              <td>${f.contato || 'N/A'}</td>
              <td>${f.comissao_padrao ? f.comissao_padrao + '%' : 'N/A'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    document.getElementById('fornecedores-list').innerHTML = `<p style="color: #f56565;">Erro ao carregar fornecedores</p>`;
  }
}

async function carregarPassageiros() {
  try {
    const response = await fetch(`${API_URL}/passageiros`);
    const passageiros = await response.json();
    
    const container = document.getElementById('passageiros-list');
    
    if (passageiros.length === 0) {
      container.innerHTML = '<p style="color: #a0aec0;">Nenhum passageiro cadastrado.</p>';
      return;
    }

    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>CPF</th>
            <th>RG</th>
            <th>Data Nascimento</th>
            <th>Passaporte</th>
          </tr>
        </thead>
        <tbody>
          ${passageiros.map(p => `
            <tr>
              <td style="font-weight: 500;">${p.nome}</td>
              <td>${p.cpf || 'N/A'}</td>
              <td>${p.rg || 'N/A'}</td>
              <td>${p.data_nascimento ? new Date(p.data_nascimento).toLocaleDateString('pt-BR') : 'N/A'}</td>
              <td>${p.passaporte || 'N/A'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    document.getElementById('passageiros-list').innerHTML = `<p style="color: #f56565;">Erro ao carregar passageiros</p>`;
  }
}

window.mostrarFormCliente = function() {
  document.getElementById('modal-cliente').classList.add('active');
}

window.mostrarFormFornecedor = function() {
  document.getElementById('modal-fornecedor').classList.add('active');
}

window.mostrarFormPassageiro = function() {
  document.getElementById('modal-passageiro').classList.add('active');
}

window.fecharModal = function(modalId) {
  document.getElementById(modalId).classList.remove('active');
}

document.getElementById('cliente-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const clienteData = {
    nome: document.getElementById('cliente-nome').value,
    email: document.getElementById('cliente-email').value,
    telefone: document.getElementById('cliente-telefone').value,
    cpf_cnpj: document.getElementById('cliente-cpf').value,
    endereco: document.getElementById('cliente-endereco').value
  };

  try {
    const response = await fetch(`${API_URL}/clientes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(clienteData)
    });

    if (response.ok) {
      alert('Cliente cadastrado com sucesso!');
      document.getElementById('cliente-form').reset();
      fecharModal('modal-cliente');
      carregarClientes();
      carregarDadosFormulario();
    }
  } catch (error) {
    alert('Erro ao cadastrar cliente: ' + error.message);
  }
});

document.getElementById('fornecedor-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const fornecedorData = {
    nome: document.getElementById('fornecedor-nome').value,
    tipo: document.getElementById('fornecedor-tipo').value,
    contato: document.getElementById('fornecedor-contato').value,
    comissao_padrao: parseFloat(document.getElementById('fornecedor-comissao').value) || 0
  };

  try {
    const response = await fetch(`${API_URL}/fornecedores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fornecedorData)
    });

    if (response.ok) {
      alert('Fornecedor cadastrado com sucesso!');
      document.getElementById('fornecedor-form').reset();
      fecharModal('modal-fornecedor');
      carregarFornecedores();
      carregarDadosFormulario();
    }
  } catch (error) {
    alert('Erro ao cadastrar fornecedor: ' + error.message);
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
      document.getElementById('passageiro-form').reset();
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

carregarDashboard();
carregarDadosFormulario();
