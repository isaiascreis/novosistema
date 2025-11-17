/**
 * 💰 MÓDULO: Recebimento Fornecedor x Agência
 * Registra valores a receber de fornecedores (comissões, reembolsos, etc)
 */

console.log('💰 [RECEBIMENTO FORNECEDOR] Módulo carregando...');

const RecebimentoFornecedor = {
  
  vendaAtual: null,
  fornecedoresVenda: [],

  /**
   * Inicializa modal de recebimento fornecedor
   */
  async abrirModal(vendaId) {
    try {
      this.vendaAtual = vendaId;
      
      await this.carregarFornecedoresVenda(vendaId);
      
      this.criarModal();
      
    } catch (error) {
      console.error('Erro ao abrir modal:', error);
      FinanceiroUtils.mostrarErro('Erro ao carregar dados da venda');
    }
  },

  /**
   * Carrega fornecedores vinculados à venda
   */
  async carregarFornecedoresVenda(vendaId) {
    try {
      const response = await fetch(`/api/vendas/${vendaId}`);
      
      if (!response.ok) throw new Error('Erro ao carregar venda');
      
      const venda = await response.json();
      
      const fornecedoresUnicos = new Map();
      
      if (venda.itens && venda.itens.length > 0) {
        venda.itens.forEach(item => {
          if (item.fornecedor_id && item.fornecedor_nome) {
            fornecedoresUnicos.set(item.fornecedor_id, {
              id: item.fornecedor_id,
              nome: item.fornecedor_nome
            });
          }
        });
      }
      
      this.fornecedoresVenda = Array.from(fornecedoresUnicos.values());
      
      if (this.fornecedoresVenda.length === 0) {
        throw new Error('Nenhum fornecedor encontrado nesta venda');
      }
      
    } catch (error) {
      throw error;
    }
  },

  /**
   * Cria o modal de recebimento
   */
  criarModal() {
    const existingModal = document.getElementById('modal-recebimento-fornecedor');
    if (existingModal) {
      existingModal.remove();
    }

    const modal = document.createElement('div');
    modal.id = 'modal-recebimento-fornecedor';
    modal.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.5);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
    `;

    modal.innerHTML = `
      <div style="background: white; border-radius: 12px; padding: 24px; width: 90%; max-width: 600px; max-height: 90vh; overflow-y: auto;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px;">
          <h2 style="margin: 0; color: #1e40af; font-size: 20px;">
            💰 Recebimento: Fornecedor x Agência
          </h2>
          <button onclick="RecebimentoFornecedor.fecharModal()" style="background: none; border: none; font-size: 24px; cursor: pointer; color: #64748b;">×</button>
        </div>

        <form id="form-recebimento-fornecedor" style="display: flex; flex-direction: column; gap: 16px;">
          
          <div>
            <label style="display: block; margin-bottom: 8px; font-weight: 600; color: #334155;">Fornecedor *</label>
            <select id="rec-forn-fornecedor" required style="width: 100%; padding: 12px; border: 2px solid #e2e8f0; border-radius: 8px; font-size: 15px;">
              <option value="">Selecione o fornecedor</option>
              ${this.fornecedoresVenda.map(f => `
                <option value="${f.id}">${f.nome}</option>
              `).join('')}
            </select>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
            <div>
              <label style="display: block; margin-bottom: 8px; font-weight: 600; color: #334155;">Valor a Receber *</label>
              <input type="number" id="rec-forn-valor" required step="0.01" min="0.01" placeholder="0.00" style="width: 100%; padding: 12px; border: 2px solid #e2e8f0; border-radius: 8px; font-size: 15px;">
            </div>

            <div>
              <label style="display: block; margin-bottom: 8px; font-weight: 600; color: #334155;">Data Vencimento *</label>
              <input type="date" id="rec-forn-data-vencimento" required style="width: 100%; padding: 12px; border: 2px solid #e2e8f0; border-radius: 8px; font-size: 15px;">
            </div>
          </div>

          <div>
            <label style="display: block; margin-bottom: 8px; font-weight: 600; color: #334155;">Categoria *</label>
            <select id="rec-forn-categoria" required style="width: 100%; padding: 12px; border: 2px solid #e2e8f0; border-radius: 8px; font-size: 15px;">
              <option value="">Carregando categorias...</option>
            </select>
          </div>

          <div>
            <label style="display: block; margin-bottom: 8px; font-weight: 600; color: #334155;">Descrição *</label>
            <input type="text" id="rec-forn-descricao" required placeholder="Ex: Comissão sobre venda, Reembolso..." style="width: 100%; padding: 12px; border: 2px solid #e2e8f0; border-radius: 8px; font-size: 15px;">
          </div>

          <div>
            <label style="display: block; margin-bottom: 8px; font-weight: 600; color: #334155;">Observações</label>
            <textarea id="rec-forn-observacao" rows="3" placeholder="Informações adicionais..." style="width: 100%; padding: 12px; border: 2px solid #e2e8f0; border-radius: 8px; font-size: 15px; resize: vertical;"></textarea>
          </div>

          <div style="display: flex; gap: 12px; margin-top: 8px;">
            <button type="button" onclick="RecebimentoFornecedor.fecharModal()" style="flex: 1; padding: 12px; border: 2px solid #e2e8f0; border-radius: 8px; font-size: 15px; font-weight: 600; cursor: pointer; background: white; color: #64748b;">
              Cancelar
            </button>
            <button type="submit" style="flex: 1; padding: 12px; border: none; border-radius: 8px; font-size: 15px; font-weight: 600; cursor: pointer; background: linear-gradient(135deg, #2563eb 0%, #1e40af 100%); color: white;">
              💾 Registrar Recebimento
            </button>
          </div>

        </form>
      </div>
    `;

    document.body.appendChild(modal);

    this.carregarCategorias();

    const hoje = new Date().toISOString().split('T')[0];
    document.getElementById('rec-forn-data-vencimento').value = hoje;

    document.getElementById('form-recebimento-fornecedor').addEventListener('submit', (e) => {
      e.preventDefault();
      this.salvarRecebimento();
    });
  },

  /**
   * Carrega categorias de receita
   */
  async carregarCategorias() {
    try {
      const response = await fetch('/api/categorias-plano-contas');
      
      if (!response.ok) throw new Error('Erro ao carregar categorias');
      
      const categorias = await response.json();
      
      const categoriasReceita = categorias.filter(c => c.tipo === 'receita' && c.ativo);
      
      const select = document.getElementById('rec-forn-categoria');
      select.innerHTML = '<option value="">Selecione a categoria</option>';
      
      categoriasReceita.forEach(cat => {
        const option = document.createElement('option');
        option.value = cat.id;
        option.textContent = `${cat.codigo} - ${cat.nome}`;
        select.appendChild(option);
      });
      
    } catch (error) {
      console.error('Erro ao carregar categorias:', error);
      FinanceiroUtils.mostrarErro('Erro ao carregar categorias de receita');
    }
  },

  /**
   * Valida e salva o recebimento
   */
  async salvarRecebimento() {
    try {
      const fornecedorId = document.getElementById('rec-forn-fornecedor').value;
      const valorInput = document.getElementById('rec-forn-valor');
      const valorRaw = valorInput.value;
      const dataVencimento = document.getElementById('rec-forn-data-vencimento').value;
      const categoriaId = document.getElementById('rec-forn-categoria').value;
      const descricao = document.getElementById('rec-forn-descricao').value;
      const observacao = document.getElementById('rec-forn-observacao').value;

      console.log('🔍 [DEBUG VALOR] Raw:', valorRaw, 'Type:', typeof valorRaw);

      const valor = parseFloat(valorRaw.toString().replace(/[^\d.,]/g, '').replace(',', '.'));
      console.log('🔍 [DEBUG VALOR] Parsed:', valor);

      const validacao = FinanceiroUtils.validarCamposObrigatorios({
        fornecedor: fornecedorId,
        valor: valor,
        dataVencimento: dataVencimento,
        categoria: categoriaId,
        descricao: descricao
      });

      if (!validacao.valido) {
        FinanceiroUtils.mostrarErro('Preencha todos os campos obrigatórios');
        return;
      }

      if (isNaN(valor) || valor <= 0) {
        FinanceiroUtils.mostrarErro('Valor deve ser maior que zero');
        return;
      }

      const dados = {
        venda_id: this.vendaAtual,
        fornecedor_id: parseInt(fornecedorId),
        categoria_id: parseInt(categoriaId),
        valor: valor,
        data_vencimento: dataVencimento,
        descricao: descricao,
        observacao: observacao || null
      };

      const response = await fetch('/api/recebimento-fornecedor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(dados)
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Erro ao registrar recebimento');
      }

      const resultado = await response.json();

      FinanceiroUtils.mostrarSucesso('Recebimento registrado com sucesso!');
      
      this.fecharModal();

      if (typeof carregarContasReceber === 'function') {
        carregarContasReceber();
      }

      if (typeof carregarVenda === 'function') {
        carregarVenda(this.vendaAtual);
      }

    } catch (error) {
      console.error('Erro ao salvar recebimento:', error);
      FinanceiroUtils.mostrarErro(error.message);
    }
  },

  /**
   * Fecha o modal
   */
  fecharModal() {
    const modal = document.getElementById('modal-recebimento-fornecedor');
    if (modal) {
      modal.remove();
    }
    this.vendaAtual = null;
    this.fornecedoresVenda = [];
  }
};

window.RecebimentoFornecedor = RecebimentoFornecedor;

/**
 * Função wrapper global para ser chamada pelo botão
 */
window.abrirRecebimentoFornecedor = function() {
  console.log('🔍 abrirRecebimentoFornecedor chamada. vendaAtualId:', window.vendaAtualId);
  
  if (!window.vendaAtualId) {
    alert('Selecione uma venda primeiro');
    return;
  }
  
  RecebimentoFornecedor.abrirModal(window.vendaAtualId);
};

console.log('✅ [RECEBIMENTO FORNECEDOR] Módulo carregado! Função global:', typeof window.abrirRecebimentoFornecedor);
