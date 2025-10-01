const API_URL = '/api';

let clientes = [];
let fornecedores = [];
let passageiros = [];
let formasPagamento = [];
let vendedores = [];
let canais = [];
let moedas = [];
let itemCount = 0;
let itensVenda = [];
let itemEditandoIndex = null;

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
    itensVenda = [];
    renderizarItensResumo();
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

window.abrirModalItem = function(tipo) {
  const modal = document.getElementById('modal-item');
  const title = document.getElementById('modal-item-title');
  const body = document.getElementById('modal-item-body');
  
  const icones = {
    aereo: '✈️',
    hotel: '🏨',
    transfer: '🚐',
    pacote: '📦',
    ingresso: '🎫',
    seguro: '🛡️',
    taxa: '💰'
  };

  const titulos = {
    aereo: 'Serviço Aéreo',
    hotel: 'Hotel/Hospedagem',
    transfer: 'Transfer/Locação',
    pacote: 'Pacote',
    ingresso: 'Ingresso/Experiência',
    seguro: 'Seguro Viagem',
    taxa: 'Taxa'
  };

  title.innerHTML = `<span>${icones[tipo]}</span> ${titulos[tipo]}`;
  body.innerHTML = gerarFormularioItem(tipo);
  modal.style.display = 'flex';
  
  modal.dataset.tipo = tipo;
};

window.fecharModalItem = function() {
  const modal = document.getElementById('modal-item');
  modal.style.display = 'none';
  itemEditandoIndex = null;
};

function gerarFormularioItem(tipo) {
  const camposComuns = `
    <div class="modal-section">
      <div class="modal-section-title">📝 Dados do Serviço</div>
      <div class="grid-2">
        <div class="form-group">
          <label>Fornecedor *</label>
          <select id="item-fornecedor" required>
            <option value="">Selecione o fornecedor</option>
            ${fornecedores.map(f => `<option value="${f.id}">${f.nome}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Quantidade</label>
          <input type="number" id="item-quantidade" value="1" min="1" onchange="calcularTotaisModal()">
        </div>
      </div>
      <div class="form-group">
        <label>Descrição do Serviço *</label>
        <input type="text" id="item-descricao" placeholder="Ex: Voo GRU-MAD" required>
      </div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">👥 Passageiros</div>
      <div class="form-group">
        <label>Vincular Passageiros *</label>
        <select id="item-passageiros" multiple style="min-height: 100px;" required>
          ${passageiros.map(p => `<option value="${p.id}">${p.nome}</option>`).join('')}
        </select>
        <small style="color: #a0aec0;">Segure Ctrl (ou Cmd) para selecionar múltiplos</small>
      </div>
    </div>
  `;

  const camposFinanceiros = `
    <div class="modal-section">
      <div class="modal-section-title">💰 Fornecedor & Custos</div>
      <div class="grid-3">
        <div class="form-group">
          <label>Moeda</label>
          <select id="item-moeda">
            ${moedas.map(m => `<option value="${m.id}" ${m.is_base ? 'selected' : ''}>${m.simbolo} ${m.codigo}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Custo Unitário *</label>
          <input type="number" id="item-custo" step="0.01" min="0" required onchange="calcularTotaisModal()">
        </div>
        <div class="form-group">
          <label>Comissão Fornecedor</label>
          <input type="number" id="item-comissao-fornecedor" step="0.01" min="0" value="0" onchange="calcularTotaisModal()">
        </div>
      </div>
    </div>

    <div class="modal-section">
      <div class="modal-section-title">💵 Preço & Comissão</div>
      <div class="grid-2">
        <div class="form-group">
          <label>Preço de Venda Unitário *</label>
          <input type="number" id="item-preco" step="0.01" min="0" required onchange="calcularTotaisModal()">
        </div>
        <div class="form-group">
          <label>Total do Item</label>
          <input type="text" id="item-total" readonly style="background: #f7fafc; font-weight: 600;">
        </div>
      </div>
      <div id="alerta-margem"></div>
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
          <div class="modal-section-title">✈️ Detalhes Aéreo</div>
          <div class="grid-2">
            <div class="form-group">
              <label>PNR/Localizador</label>
              <input type="text" id="item-pnr" placeholder="Ex: ABC123">
            </div>
            <div class="form-group">
              <label>Cia(s) Aérea(s)</label>
              <input type="text" id="item-cia" placeholder="Ex: LATAM, GOL">
            </div>
          </div>
          <div class="form-group">
            <label>Trechos/Voos</label>
            <textarea id="item-voos" rows="2" placeholder="Ex: GRU-MAD (TAM 1234), MAD-GRU (TAM 5678)"></textarea>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Franquia Bagagem</label>
              <input type="text" id="item-franquia" placeholder="Ex: 2x23kg">
            </div>
            <div class="form-group">
              <label>Classe/Tarifa</label>
              <input type="text" id="item-classe" placeholder="Ex: Econômica Premium">
            </div>
          </div>
          <div class="form-group">
            <label>Regras/Penalidades</label>
            <textarea id="item-regras" rows="2" placeholder="Regras de remarcação, reembolso, no-show"></textarea>
          </div>
        </div>
      `;
      break;
    
    case 'hotel':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">🏨 Detalhes Hotel</div>
          <div class="form-group">
            <label>Nome do Hotel/Estabelecimento</label>
            <input type="text" id="item-hotel-nome" placeholder="Ex: Hotel Paraíso">
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Check-in</label>
              <input type="date" id="item-checkin">
            </div>
            <div class="form-group">
              <label>Check-out</label>
              <input type="date" id="item-checkout">
            </div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Regime de Hospedagem</label>
              <select id="item-regime">
                <option value="">Selecione</option>
                <option value="cafe">Café da Manhã</option>
                <option value="meia_pensao">Meia Pensão</option>
                <option value="pensao_completa">Pensão Completa</option>
                <option value="all_inclusive">All Inclusive</option>
              </select>
            </div>
            <div class="form-group">
              <label>Tipo de Apartamento</label>
              <input type="text" id="item-tipo-apto" placeholder="Ex: Standard Duplo">
            </div>
          </div>
          <div class="form-group">
            <label>Rooming List</label>
            <textarea id="item-rooming" rows="2" placeholder="Distribuição de hóspedes por quarto"></textarea>
          </div>
        </div>
      `;
      break;

    case 'transfer':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">🚐 Detalhes Transfer</div>
          <div class="form-group">
            <label>Tipo de Transfer</label>
            <select id="item-tipo-transfer">
              <option value="privativo">Privativo</option>
              <option value="compartilhado">Compartilhado</option>
              <option value="locacao">Locação</option>
            </select>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Origem</label>
              <input type="text" id="item-origem" placeholder="Ex: Aeroporto GRU">
            </div>
            <div class="form-group">
              <label>Destino</label>
              <input type="text" id="item-destino" placeholder="Ex: Hotel Centro">
            </div>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Data do Serviço</label>
              <input type="date" id="item-data-servico">
            </div>
            <div class="form-group">
              <label>Hora</label>
              <input type="time" id="item-hora-servico">
            </div>
          </div>
        </div>
      `;
      break;

    case 'pacote':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">📦 Detalhes Pacote</div>
          <div class="form-group">
            <label>Composição do Pacote</label>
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
            </div>
          </div>
          <div class="form-group">
            <label>Inclusões</label>
            <textarea id="item-inclusoes" rows="3" placeholder="O que está incluído no pacote"></textarea>
          </div>
          <div class="form-group">
            <label>Exclusões</label>
            <textarea id="item-exclusoes" rows="2" placeholder="O que NÃO está incluído"></textarea>
          </div>
        </div>
      `;
      break;

    case 'ingresso':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">🎫 Detalhes Ingresso</div>
          <div class="form-group">
            <label>Tipo de Ingresso</label>
            <input type="text" id="item-tipo-ingresso" placeholder="Ex: Ingresso Parque Temático">
          </div>
          <div class="form-group">
            <label>Local/Experiência</label>
            <input type="text" id="item-local-experiencia" placeholder="Ex: Disney Magic Kingdom">
          </div>
          <div class="form-group">
            <label>Data do Ingresso</label>
            <input type="date" id="item-data-ingresso">
          </div>
        </div>
      `;
      break;

    case 'seguro':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">🛡️ Detalhes Seguro</div>
          <div class="form-group">
            <label>Seguradora/Plano</label>
            <input type="text" id="item-seguradora" placeholder="Ex: Assist Card - Plano Premium">
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label>Início Vigência</label>
              <input type="date" id="item-vigencia-inicio">
            </div>
            <div class="form-group">
              <label>Fim Vigência</label>
              <input type="date" id="item-vigencia-fim">
            </div>
          </div>
          <div class="form-group">
            <label>Coberturas Principais</label>
            <textarea id="item-coberturas" rows="3" placeholder="Ex: Assistência médica USD 100k, bagagem USD 1k"></textarea>
          </div>
        </div>
      `;
      break;

    case 'taxa':
      camposEspecificos = `
        <div class="modal-section">
          <div class="modal-section-title">💰 Detalhes Taxa</div>
          <div class="form-group">
            <label>Tipo de Taxa</label>
            <select id="item-tipo-taxa">
              <option value="du">DU (Despesa Única)</option>
              <option value="servico">Taxa de Serviço</option>
              <option value="embarque">Taxa de Embarque</option>
              <option value="local">Taxa Local</option>
            </select>
          </div>
        </div>
      `;
      break;
  }

  return camposComuns + camposEspecificos + camposFinanceiros;
}

window.calcularTotaisModal = function() {
  const quantidade = parseFloat(document.getElementById('item-quantidade')?.value) || 1;
  const custo = parseFloat(document.getElementById('item-custo')?.value) || 0;
  const preco = parseFloat(document.getElementById('item-preco')?.value) || 0;
  const comissao = parseFloat(document.getElementById('item-comissao-fornecedor')?.value) || 0;

  const totalCusto = custo * quantidade;
  const totalVenda = preco * quantidade;
  const totalComissao = comissao * quantidade;
  const lucro = totalVenda - totalCusto - totalComissao;

  const totalEl = document.getElementById('item-total');
  if (totalEl) {
    totalEl.value = `R$ ${totalVenda.toFixed(2)}`;
  }

  const alertaEl = document.getElementById('alerta-margem');
  if (alertaEl) {
    if (preco < custo) {
      alertaEl.innerHTML = `
        <div class="alerta-margem">
          ⚠️ Atenção: O preço de venda é menor que o custo! Margem negativa.
        </div>
      `;
    } else if (lucro < 0) {
      alertaEl.innerHTML = `
        <div class="alerta-margem">
          ⚠️ Atenção: A comissão está deixando o lucro do item negativo!
        </div>
      `;
    } else {
      alertaEl.innerHTML = '';
    }
  }
};

window.salvarItem = function() {
  const modal = document.getElementById('modal-item');
  const tipo = modal.dataset.tipo;

  const fornecedorId = document.getElementById('item-fornecedor').value;
  const descricao = document.getElementById('item-descricao').value;
  const passageirosSelecionados = Array.from(document.getElementById('item-passageiros').selectedOptions).map(opt => parseInt(opt.value));

  if (!fornecedorId || !descricao || passageirosSelecionados.length === 0) {
    alert('Por favor, preencha todos os campos obrigatórios!');
    return;
  }

  const item = {
    tipo_servico: tipo,
    descricao: descricao,
    fornecedor_id: parseInt(fornecedorId),
    fornecedor_nome: fornecedores.find(f => f.id == fornecedorId)?.nome,
    quantidade: parseInt(document.getElementById('item-quantidade').value),
    moeda_id: parseInt(document.getElementById('item-moeda').value),
    custo_unitario: parseFloat(document.getElementById('item-custo').value),
    preco_venda_unitario: parseFloat(document.getElementById('item-preco').value),
    comissao: parseFloat(document.getElementById('item-comissao-fornecedor').value) || 0,
    passageiros: passageirosSelecionados,
    observacoes: document.getElementById('item-observacoes').value
  };

  switch(tipo) {
    case 'aereo':
      item.localizador_pnr = document.getElementById('item-pnr')?.value;
      item.cia_aerea = document.getElementById('item-cia')?.value;
      item.voos = document.getElementById('item-voos')?.value;
      item.franquia_bagagem = document.getElementById('item-franquia')?.value;
      item.classe_tarifa = document.getElementById('item-classe')?.value;
      item.regras_penalidades = document.getElementById('item-regras')?.value;
      break;
    case 'hotel':
      item.nome_hotel = document.getElementById('item-hotel-nome')?.value;
      item.data_checkin = document.getElementById('item-checkin')?.value;
      item.data_checkout = document.getElementById('item-checkout')?.value;
      item.regime_hospedagem = document.getElementById('item-regime')?.value;
      item.tipo_apto = document.getElementById('item-tipo-apto')?.value;
      item.rooming_list = document.getElementById('item-rooming')?.value;
      break;
    case 'transfer':
      item.tipo_terrestre = document.getElementById('item-tipo-transfer')?.value;
      item.origem = document.getElementById('item-origem')?.value;
      item.destino = document.getElementById('item-destino')?.value;
      item.data_servico = document.getElementById('item-data-servico')?.value;
      item.hora_servico = document.getElementById('item-hora-servico')?.value;
      break;
    case 'ingresso':
      item.tipo_ingresso = document.getElementById('item-tipo-ingresso')?.value;
      item.local_experiencia = document.getElementById('item-local-experiencia')?.value;
      item.data_ingresso = document.getElementById('item-data-ingresso')?.value;
      break;
    case 'taxa':
      item.tipo_taxa = document.getElementById('item-tipo-taxa')?.value;
      break;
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
    document.getElementById('item-quantidade').value = item.quantidade;
    document.getElementById('item-descricao').value = item.descricao;
    document.getElementById('item-moeda').value = item.moeda_id;
    document.getElementById('item-custo').value = item.custo_unitario;
    document.getElementById('item-preco').value = item.preco_venda_unitario;
    document.getElementById('item-comissao-fornecedor').value = item.comissao || 0;
    document.getElementById('item-observacoes').value = item.observacoes || '';
    
    const passageirosSelect = document.getElementById('item-passageiros');
    Array.from(passageirosSelect.options).forEach(opt => {
      opt.selected = item.passageiros.includes(parseInt(opt.value));
    });

    calcularTotaisModal();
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
    itens: itensVenda,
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
      itensVenda = [];
      renderizarItensResumo();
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
            <th>Vendedor</th>
            <th>Canal</th>
            <th>Tipo</th>
            <th>Data</th>
            <th>Valor Total</th>
            <th>Status</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${vendas.map(v => `
            <tr>
              <td style="font-weight: 500;">${v.numero_venda}</td>
              <td>${v.cliente_nome || 'N/A'}</td>
              <td>${v.vendedor_nome || '-'}</td>
              <td>${v.canal_nome || '-'}</td>
              <td style="text-transform: capitalize;">${v.tipo}</td>
              <td>${v.data_viagem ? new Date(v.data_viagem).toLocaleDateString('pt-BR') : 'N/A'}</td>
              <td style="font-weight: 600; color: #4fd1c5;">R$ ${parseFloat(v.total_venda || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2})}</td>
              <td><span class="status-badge status-${v.status}">${v.status}</span></td>
              <td>
                <button class="btn btn-primary btn-sm" onclick="verDetalhes(${v.id})">Ver Detalhes</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (error) {
    console.error('Erro ao carregar vendas:', error);
  }
}

async function carregarClientes() {
  try {
    const response = await fetch(`${API_URL}/clientes`);
    const clientes = await response.json();
    
    const container = document.getElementById('clientes-list');
    
    if (clientes.length === 0) {
      container.innerHTML = '<p style="color: #a0aec0;">Nenhum cliente cadastrado ainda.</p>';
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
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${clientes.map(c => `
            <tr>
              <td style="font-weight: 500;">${c.nome}</td>
              <td>${c.email || '-'}</td>
              <td>${c.telefone || '-'}</td>
              <td>${c.cpf_cnpj || '-'}</td>
              <td>
                <button class="btn btn-secondary btn-sm">Editar</button>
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

async function carregarFornecedores() {
  try {
    const response = await fetch(`${API_URL}/fornecedores`);
    const fornecedores = await response.json();
    
    const container = document.getElementById('fornecedores-list');
    
    if (fornecedores.length === 0) {
      container.innerHTML = '<p style="color: #a0aec0;">Nenhum fornecedor cadastrado ainda.</p>';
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
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${fornecedores.map(f => `
            <tr>
              <td style="font-weight: 500;">${f.nome}</td>
              <td style="text-transform: capitalize;">${f.tipo || '-'}</td>
              <td>${f.contato || '-'}</td>
              <td>${f.comissao_padrao || 0}%</td>
              <td>
                <button class="btn btn-secondary btn-sm">Editar</button>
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

function mostrarFormCliente() {
  fecharModal('modal-cliente');
  document.getElementById('modal-cliente').style.display = 'flex';
}

function mostrarFormFornecedor() {
  fecharModal('modal-fornecedor');
  document.getElementById('modal-fornecedor').style.display = 'flex';
}

function mostrarFormPassageiro() {
  fecharModal('modal-passageiro');
  document.getElementById('modal-passageiro').style.display = 'flex';
}

function fecharModal(modalId) {
  document.getElementById(modalId).style.display = 'none';
}

window.verDetalhes = function(vendaId) {
  alert(`Ver detalhes da venda ${vendaId} - Em desenvolvimento`);
};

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
    comissao_padrao: parseFloat(document.getElementById('fornecedor-comissao').value)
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
