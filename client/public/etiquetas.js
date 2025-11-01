// ================================
// GERENCIAMENTO DE ETIQUETAS
// ================================

let etiquetaEditandoId = null;
let todasEtiquetas = [];

// Abrir modal de gerenciador de etiquetas
function abrirGerenciadorEtiquetas() {
  const modal = document.getElementById('modal-gerenciador-etiquetas');
  modal.style.display = 'flex';
  
  // Resetar formulário
  etiquetaEditandoId = null;
  document.getElementById('etiqueta-nome').value = '';
  document.getElementById('etiqueta-icone').value = '';
  document.getElementById('etiqueta-cor').value = '#3b82f6';
  document.getElementById('btn-salvar-etiqueta-text').textContent = '➕ Adicionar';
  
  // Selecionar primeira cor por padrão
  document.querySelectorAll('.cor-opcao').forEach(el => el.style.borderColor = 'transparent');
  document.querySelector('.cor-opcao[data-cor="#3b82f6"]').style.borderColor = '#1e40af';
  
  // Configurar seletores de cor
  configurarPaletaCores();
  
  // Configurar listeners de preview
  configurarPreviewEtiqueta();
  
  // Carregar etiquetas
  carregarEtiquetas();
}

// Fechar modal
function fecharGerenciadorEtiquetas() {
  document.getElementById('modal-gerenciador-etiquetas').style.display = 'none';
}

// Configurar paleta de cores
function configurarPaletaCores() {
  document.querySelectorAll('.cor-opcao').forEach(opcao => {
    opcao.onclick = function() {
      // Remover seleção anterior
      document.querySelectorAll('.cor-opcao').forEach(el => el.style.borderColor = 'transparent');
      
      // Selecionar nova cor
      this.style.borderColor = '#1e40af';
      document.getElementById('etiqueta-cor').value = this.dataset.cor;
      
      // Atualizar preview
      atualizarPreviewEtiqueta();
    };
  });
}

// Configurar preview em tempo real
function configurarPreviewEtiqueta() {
  document.getElementById('etiqueta-nome').addEventListener('input', atualizarPreviewEtiqueta);
  document.getElementById('etiqueta-icone').addEventListener('input', atualizarPreviewEtiqueta);
}

// Atualizar preview da etiqueta
function atualizarPreviewEtiqueta() {
  const nome = document.getElementById('etiqueta-nome').value || 'Nova Etiqueta';
  const icone = document.getElementById('etiqueta-icone').value || '🏷️';
  const cor = document.getElementById('etiqueta-cor').value;
  
  const preview = document.getElementById('preview-etiqueta');
  const previewNome = document.getElementById('preview-nome');
  const previewIcone = document.getElementById('preview-icone');
  
  // Converter cor hex para RGB para transparência
  const r = parseInt(cor.substring(1, 3), 16);
  const g = parseInt(cor.substring(3, 5), 16);
  const b = parseInt(cor.substring(5, 7), 16);
  
  preview.style.background = `rgba(${r}, ${g}, ${b}, 0.1)`;
  preview.style.color = cor;
  preview.style.borderColor = cor;
  
  previewNome.textContent = nome;
  previewIcone.textContent = icone;
}

// Carregar lista de etiquetas
async function carregarEtiquetas() {
  try {
    const response = await fetch('/api/etiquetas', {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar etiquetas');
    
    todasEtiquetas = await response.json();
    renderizarListaEtiquetas();
    
  } catch (error) {
    console.error('Erro ao carregar etiquetas:', error);
    mostrarToast('error', 'Erro', 'Não foi possível carregar as etiquetas');
  }
}

// Renderizar lista de etiquetas
function renderizarListaEtiquetas() {
  const container = document.getElementById('lista-etiquetas-gerenciador');
  
  if (todasEtiquetas.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 40px 20px; color: #a0aec0;">
        <div style="font-size: 48px; margin-bottom: 12px;">🏷️</div>
        <div style="font-size: 14px;">Nenhuma etiqueta cadastrada ainda</div>
      </div>
    `;
    return;
  }
  
  container.innerHTML = todasEtiquetas.map(etiqueta => {
    const r = parseInt(etiqueta.cor.substring(1, 3), 16);
    const g = parseInt(etiqueta.cor.substring(3, 5), 16);
    const b = parseInt(etiqueta.cor.substring(5, 7), 16);
    
    return `
      <div style="display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; background: white; border: 2px solid #e2e8f0; border-radius: 10px; transition: all 0.2s;" onmouseover="this.style.borderColor='#cbd5e0'" onmouseout="this.style.borderColor='#e2e8f0'">
        <div style="display: flex; align-items: center; gap: 12px; flex: 1;">
          <div style="display: inline-block; padding: 6px 12px; border-radius: 16px; font-size: 12px; font-weight: 600; background: rgba(${r}, ${g}, ${b}, 0.1); color: ${etiqueta.cor}; border: 1px solid ${etiqueta.cor};">
            <span>${etiqueta.icone || '🏷️'}</span> <span>${etiqueta.nome}</span>
          </div>
        </div>
        
        <div style="display: flex; gap: 8px;">
          <button onclick="editarEtiqueta(${etiqueta.id})" class="btn btn-secondary" style="padding: 6px 12px; font-size: 12px;">
            ✏️ Editar
          </button>
          <button onclick="excluirEtiqueta(${etiqueta.id})" class="btn btn-danger" style="padding: 6px 12px; font-size: 12px; background: #fee; color: #c53030; border: 1px solid #feb2b2;">
            🗑️ Excluir
          </button>
        </div>
      </div>
    `;
  }).join('');
}

// Salvar etiqueta (criar ou atualizar)
async function salvarEtiqueta() {
  const nome = document.getElementById('etiqueta-nome').value.trim();
  const icone = document.getElementById('etiqueta-icone').value.trim();
  const cor = document.getElementById('etiqueta-cor').value;
  
  if (!nome) {
    mostrarToast('warning', 'Atenção', 'Digite o nome da etiqueta');
    return;
  }
  
  try {
    const url = etiquetaEditandoId ? `/api/etiquetas/${etiquetaEditandoId}` : '/api/etiquetas';
    const method = etiquetaEditandoId ? 'PUT' : 'POST';
    
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ nome, cor, icone })
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao salvar etiqueta');
    }
    
    mostrarToast('success', 'Sucesso', etiquetaEditandoId ? 'Etiqueta atualizada!' : 'Etiqueta criada!');
    
    // Resetar formulário
    etiquetaEditandoId = null;
    document.getElementById('etiqueta-nome').value = '';
    document.getElementById('etiqueta-icone').value = '';
    document.getElementById('etiqueta-cor').value = '#3b82f6';
    document.getElementById('btn-salvar-etiqueta-text').textContent = '➕ Adicionar';
    
    // Recarregar lista
    await carregarEtiquetas();
    
    // Se estiver no CRM, recarregar conversas para mostrar as novas etiquetas
    if (typeof carregarConversas === 'function') {
      carregarConversas();
    }
    
  } catch (error) {
    console.error('Erro ao salvar etiqueta:', error);
    mostrarToast('error', 'Erro', error.message);
  }
}

// Editar etiqueta
function editarEtiqueta(id) {
  const etiqueta = todasEtiquetas.find(e => e.id === id);
  if (!etiqueta) return;
  
  etiquetaEditandoId = id;
  
  document.getElementById('etiqueta-nome').value = etiqueta.nome;
  document.getElementById('etiqueta-icone').value = etiqueta.icone || '';
  document.getElementById('etiqueta-cor').value = etiqueta.cor;
  document.getElementById('btn-salvar-etiqueta-text').textContent = '💾 Salvar Alterações';
  
  // Selecionar cor
  document.querySelectorAll('.cor-opcao').forEach(el => el.style.borderColor = 'transparent');
  const corOpcao = document.querySelector(`.cor-opcao[data-cor="${etiqueta.cor}"]`);
  if (corOpcao) {
    corOpcao.style.borderColor = '#1e40af';
  }
  
  // Atualizar preview
  atualizarPreviewEtiqueta();
  
  // Scroll para o topo
  document.querySelector('#modal-gerenciador-etiquetas > div').scrollTop = 0;
}

// Excluir etiqueta
async function excluirEtiqueta(id) {
  const etiqueta = todasEtiquetas.find(e => e.id === id);
  if (!etiqueta) return;
  
  if (!confirm(`Tem certeza que deseja excluir a etiqueta "${etiqueta.nome}"?\n\nEla será removida de todas as conversas.`)) {
    return;
  }
  
  try {
    const response = await fetch(`/api/etiquetas/${id}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Erro ao excluir etiqueta');
    }
    
    mostrarToast('success', 'Sucesso', 'Etiqueta excluída!');
    await carregarEtiquetas();
    
    // Recarregar conversas
    if (typeof carregarConversas === 'function') {
      carregarConversas();
    }
    
  } catch (error) {
    console.error('Erro ao excluir etiqueta:', error);
    mostrarToast('error', 'Erro', error.message);
  }
}

// Carregar estatísticas de etiquetas
async function carregarEstatisticasEtiquetas() {
  try {
    const response = await fetch('/api/etiquetas/estatisticas', {
      credentials: 'include'
    });
    
    if (!response.ok) throw new Error('Erro ao carregar estatísticas');
    
    const estatisticas = await response.json();
    mostrarEstatisticasEtiquetas(estatisticas);
    
  } catch (error) {
    console.error('Erro ao carregar estatísticas:', error);
    mostrarToast('error', 'Erro', 'Não foi possível carregar as estatísticas');
  }
}

// Mostrar modal de estatísticas
function mostrarEstatisticasEtiquetas(estatisticas) {
  const html = `
    <div style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 10001; display: flex; align-items: center; justify-content: center;" onclick="this.remove()">
      <div style="background: white; border-radius: 12px; max-width: 600px; width: 90%; max-height: 80vh; overflow-y: auto; box-shadow: 0 20px 60px rgba(0,0,0,0.3);" onclick="event.stopPropagation()">
        <div style="padding: 24px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center;">
          <h2 style="margin: 0; font-size: 18px; color: #2d3748;">📊 Estatísticas de Etiquetas</h2>
          <button onclick="this.closest('div[style*=fixed]').remove()" style="background: none; border: none; font-size: 24px; cursor: pointer; color: #718096;">&times;</button>
        </div>
        
        <div style="padding: 24px;">
          ${estatisticas.length === 0 ? `
            <div style="text-align: center; padding: 40px 20px; color: #a0aec0;">
              Nenhuma estatística disponível
            </div>
          ` : estatisticas.map(stat => {
            const r = parseInt(stat.cor.substring(1, 3), 16);
            const g = parseInt(stat.cor.substring(3, 5), 16);
            const b = parseInt(stat.cor.substring(5, 7), 16);
            
            return `
              <div style="margin-bottom: 16px; padding: 16px; background: #f7fafc; border-radius: 10px; border: 1px solid #e2e8f0;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                  <div style="display: inline-block; padding: 6px 12px; border-radius: 16px; font-size: 12px; font-weight: 600; background: rgba(${r}, ${g}, ${b}, 0.1); color: ${stat.cor}; border: 1px solid ${stat.cor};">
                    ${stat.icone || '🏷️'} ${stat.nome}
                  </div>
                  <div style="font-size: 20px; font-weight: 700; color: #2d3748;">${stat.total_conversas}</div>
                </div>
                
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px;">
                  <div style="display: flex; align-items: center; gap: 6px; color: #48bb78;">
                    <span>✅</span>
                    <span>${stat.conversas_ativas} ativas</span>
                  </div>
                  <div style="display: flex; align-items: center; gap: 6px; color: #718096;">
                    <span>☑️</span>
                    <span>${stat.conversas_resolvidas} resolvidas</span>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
  
  document.body.insertAdjacentHTML('beforeend', html);
}

// Exportar funções globais
window.abrirGerenciadorEtiquetas = abrirGerenciadorEtiquetas;
window.fecharGerenciadorEtiquetas = fecharGerenciadorEtiquetas;
window.carregarEtiquetas = carregarEtiquetas;
window.salvarEtiqueta = salvarEtiqueta;
window.editarEtiqueta = editarEtiqueta;
window.excluirEtiqueta = excluirEtiqueta;
window.carregarEstatisticasEtiquetas = carregarEstatisticasEtiquetas;
