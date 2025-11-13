console.log('📋 [TEMPLATES-WABA] Módulo carregado');

const TemplatesWABA = {
  templates: {},
  categoriaAtiva: null,
  templateSelecionado: null,
  
  abrir() {
    console.log('📋 [TEMPLATES-WABA] Abrindo modal...');
    
    if (!window.conversaAtiva) {
      alert('⚠️ Selecione uma conversa primeiro');
      return;
    }
    
    const modal = document.getElementById('modal-templates-waba');
    if (modal) {
      modal.style.display = 'flex';
      this.carregar();
    } else {
      console.error('❌ Modal não encontrado no DOM');
    }
  },
  
  fechar() {
    const modal = document.getElementById('modal-templates-waba');
    if (modal) {
      modal.style.display = 'none';
    }
    this.templates = {};
    this.categoriaAtiva = null;
    this.templateSelecionado = null;
    this.fecharPainelDetalhes();
  },
  
  async carregar() {
    try {
      console.log('📡 [TEMPLATES-WABA] Carregando templates da API...');
      
      const response = await fetch('/api/whatsapp/templates');
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      
      const data = await response.json();
      this.templates = data;
      
      console.log('✅ [TEMPLATES-WABA] Templates carregados:', Object.keys(data));
      
      const totalTemplates = Object.values(data).reduce((sum, arr) => sum + arr.length, 0);
      console.log(`📊 [TEMPLATES-WABA] Total: ${totalTemplates} templates em ${Object.keys(data).length} categorias`);
      
      this.renderizarCategorias();
      
      const primeiraCat = Object.keys(data)[0];
      if (primeiraCat) {
        this.selecionarCategoria(primeiraCat);
      }
      
    } catch (error) {
      console.error('❌ [TEMPLATES-WABA] Erro ao carregar:', error);
      alert('Erro ao carregar templates. Verifique sua conexão.');
    }
  },
  
  renderizarCategorias() {
    const nav = document.getElementById('templates-categoria-nav');
    if (!nav) return;
    
    const categorias = Object.keys(this.templates);
    
    nav.innerHTML = categorias.map(cat => {
      const count = this.templates[cat].length;
      const icone = this.getCategoriaIcone(cat);
      const cor = this.getCategoriaCor(cat);
      
      return `
        <div 
          class="template-cat-btn" 
          data-categoria="${cat}"
          onclick="TemplatesWABA.selecionarCategoria('${cat}')"
          style="
            padding: 12px 16px;
            margin-bottom: 8px;
            border-radius: 8px;
            cursor: pointer;
            transition: all 0.2s;
            border: 1px solid transparent;
            background: white;
          "
          onmouseover="this.style.background='${cor}15'; this.style.borderColor='${cor}'"
          onmouseout="if(!this.classList.contains('active')) { this.style.background='white'; this.style.borderColor='transparent'; }"
        >
          <div style="display: flex; align-items: center; justify-content: space-between;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-size: 16px;">${icone}</span>
              <span style="font-size: 13px; font-weight: 600; color: #2d3748;">${cat}</span>
            </div>
            <span style="
              background: ${cor}20;
              color: ${cor};
              padding: 2px 8px;
              border-radius: 12px;
              font-size: 11px;
              font-weight: 700;
            ">${count}</span>
          </div>
        </div>
      `;
    }).join('');
  },
  
  selecionarCategoria(categoria) {
    this.categoriaAtiva = categoria;
    
    document.querySelectorAll('.template-cat-btn').forEach(btn => {
      const isActive = btn.dataset.categoria === categoria;
      const cor = this.getCategoriaCor(categoria);
      
      if (isActive) {
        btn.classList.add('active');
        btn.style.background = cor + '15';
        btn.style.borderColor = cor;
      } else {
        btn.classList.remove('active');
        btn.style.background = 'white';
        btn.style.borderColor = 'transparent';
      }
    });
    
    this.renderizarTemplates();
  },
  
  renderizarTemplates() {
    const grid = document.getElementById('templates-grid');
    const emptyState = document.getElementById('templates-empty-state');
    
    if (!grid || !this.categoriaAtiva) return;
    
    const templates = this.templates[this.categoriaAtiva] || [];
    
    if (templates.length === 0) {
      grid.innerHTML = '';
      emptyState.style.display = 'block';
      return;
    }
    
    emptyState.style.display = 'none';
    
    grid.innerHTML = templates.map(template => {
      const icone = this.getCategoriaIcone(this.categoriaAtiva);
      const cor = this.getCategoriaCor(this.categoriaAtiva);
      const temVariaveis = template.num_variaveis > 0;
      
      return `
        <div 
          class="template-card"
          onclick="TemplatesWABA.selecionarTemplate(${template.id})"
          style="
            background: white;
            border: 2px solid #e2e8f0;
            border-radius: 12px;
            padding: 16px;
            cursor: pointer;
            transition: all 0.2s;
            position: relative;
          "
          onmouseover="this.style.borderColor='${cor}'; this.style.transform='translateY(-2px)'; this.style.boxShadow='0 4px 12px rgba(0,0,0,0.1)'"
          onmouseout="this.style.borderColor='#e2e8f0'; this.style.transform='translateY(0)'; this.style.boxShadow='none'"
        >
          ${temVariaveis ? `
            <div style="
              position: absolute;
              top: 12px;
              right: 12px;
              background: ${cor};
              color: white;
              padding: 4px 8px;
              border-radius: 6px;
              font-size: 10px;
              font-weight: 700;
            ">
              ${template.num_variaveis} VAR
            </div>
          ` : ''}
          
          <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 12px;">
            <div style="
              background: ${cor}20;
              color: ${cor};
              width: 40px;
              height: 40px;
              border-radius: 10px;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 20px;
            ">${icone}</div>
            
            <div style="flex: 1; min-width: 0;">
              <div style="
                font-size: 13px;
                font-weight: 700;
                color: #2d3748;
                margin-bottom: 2px;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
              ">${template.template_name}</div>
              <div style="font-size: 11px; color: #718096;">
                ${template.idioma.toUpperCase()}
              </div>
            </div>
          </div>
          
          <div style="
            font-size: 12px;
            color: #4a5568;
            line-height: 1.5;
            max-height: 60px;
            overflow: hidden;
            text-overflow: ellipsis;
            display: -webkit-box;
            -webkit-line-clamp: 3;
            -webkit-box-orient: vertical;
            margin-bottom: 12px;
            background: #f7fafc;
            padding: 10px;
            border-radius: 6px;
          ">${template.corpo_mensagem}</div>
          
          <div style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding-top: 12px;
            border-top: 1px solid #e2e8f0;
          ">
            <div style="font-size: 11px; color: #a0aec0; font-weight: 600;">
              ${temVariaveis ? '📝 Requer preenchimento' : '✅ Pronto para enviar'}
            </div>
            <div style="font-size: 11px; color: ${cor}; font-weight: 700;">
              SELECIONAR →
            </div>
          </div>
        </div>
      `;
    }).join('');
  },
  
  selecionarTemplate(templateId) {
    const template = Object.values(this.templates)
      .flat()
      .find(t => t.id === templateId);
    
    if (!template) {
      console.error('❌ Template não encontrado:', templateId);
      return;
    }
    
    this.templateSelecionado = template;
    console.log('✅ Template selecionado:', template.template_name);
    
    if (template.num_variaveis > 0) {
      this.mostrarFormularioVariaveis(template);
    } else {
      this.confirmarEnvio(template);
    }
  },
  
  mostrarFormularioVariaveis(template) {
    const panel = document.getElementById('templates-detail-panel');
    if (!panel) return;
    
    const cor = this.getCategoriaCor(template.categoria);
    
    let variaveis = [];
    try {
      variaveis = template.variaveis_descricao ? JSON.parse(template.variaveis_descricao) : [];
    } catch (error) {
      console.warn('⚠️ [TEMPLATES-WABA] JSON malformado em variaveis_descricao:', error);
      variaveis = [];
    }
    
    panel.style.width = '400px';
    panel.innerHTML = `
      <div style="padding: 24px; flex: 1; overflow-y: auto;">
        <div style="margin-bottom: 20px;">
          <div style="font-size: 13px; font-weight: 700; color: #2d3748; margin-bottom: 8px;">
            📝 Preencher Variáveis
          </div>
          <div style="font-size: 12px; color: #718096; line-height: 1.5;">
            Template: <strong>${template.template_name}</strong>
          </div>
        </div>
        
        <div style="
          background: white;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 16px;
          margin-bottom: 20px;
        ">
          <div style="font-size: 11px; font-weight: 700; color: #718096; margin-bottom: 10px;">
            MENSAGEM ORIGINAL
          </div>
          <div style="font-size: 12px; color: #4a5568; line-height: 1.6; white-space: pre-wrap;">
            ${template.corpo_mensagem}
          </div>
        </div>
        
        <form id="form-variaveis-template" onsubmit="event.preventDefault(); TemplatesWABA.enviarTemplate();">
          ${Array.from({length: template.num_variaveis}, (_, i) => {
            const descricao = variaveis[i] || `Variável ${i + 1}`;
            return `
              <div style="margin-bottom: 16px;">
                <label style="
                  display: block;
                  font-size: 12px;
                  font-weight: 600;
                  color: #2d3748;
                  margin-bottom: 6px;
                ">
                  {{${i + 1}}} ${descricao}
                </label>
                <input 
                  type="text"
                  id="var-${i}"
                  required
                  placeholder="Digite o valor..."
                  style="
                    width: 100%;
                    padding: 10px 12px;
                    border: 1px solid #cbd5e0;
                    border-radius: 6px;
                    font-size: 13px;
                    transition: border-color 0.2s;
                  "
                  onfocus="this.style.borderColor='${cor}'"
                  onblur="this.style.borderColor='#cbd5e0'"
                >
              </div>
            `;
          }).join('')}
          
          <div style="display: flex; gap: 12px; margin-top: 24px;">
            <button 
              type="button"
              onclick="TemplatesWABA.fecharPainelDetalhes()"
              style="
                flex: 1;
                padding: 12px;
                border: 1px solid #e2e8f0;
                background: white;
                border-radius: 8px;
                font-size: 13px;
                font-weight: 600;
                color: #4a5568;
                cursor: pointer;
              "
            >
              Cancelar
            </button>
            <button 
              type="submit"
              style="
                flex: 1;
                padding: 12px;
                border: none;
                background: ${cor};
                color: white;
                border-radius: 8px;
                font-size: 13px;
                font-weight: 600;
                cursor: pointer;
              "
            >
              📤 Enviar
            </button>
          </div>
        </form>
      </div>
    `;
  },
  
  fecharPainelDetalhes() {
    const panel = document.getElementById('templates-detail-panel');
    if (panel) {
      panel.style.width = '0';
      panel.innerHTML = '';
    }
  },
  
  confirmarEnvio(template) {
    if (confirm(`Enviar template "${template.template_name}"?`)) {
      this.enviarTemplate();
    }
  },
  
  async enviarTemplate() {
    if (!this.templateSelecionado) {
      alert('❌ Nenhum template selecionado');
      return;
    }
    
    if (!window.conversaAtiva) {
      alert('❌ Nenhuma conversa ativa');
      return;
    }
    
    const template = this.templateSelecionado;
    const variaveis = [];
    
    for (let i = 0; i < template.num_variaveis; i++) {
      const input = document.getElementById(`var-${i}`);
      if (input) {
        variaveis.push(input.value.trim());
      }
    }
    
    console.log('📤 [TEMPLATES-WABA] Enviando template:', {
      templateId: template.id,
      templateName: template.template_name,
      variaveis,
      para: window.conversaAtiva.numeroWhatsapp
    });
    
    try {
      const response = await fetch('/api/whatsapp/enviar-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversa_id: window.conversaAtiva.id,
          template_name: template.template_name,
          variaveis
        })
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Erro ao enviar template');
      }
      
      const result = await response.json();
      console.log('✅ [TEMPLATES-WABA] Template enviado com sucesso:', result);
      
      alert('✅ Template enviado com sucesso!');
      this.fechar();
      
      if (typeof atualizarListaMensagens === 'function') {
        await atualizarListaMensagens();
      }
      
    } catch (error) {
      console.error('❌ [TEMPLATES-WABA] Erro ao enviar:', error);
      alert(`Erro ao enviar template: ${error.message}`);
    }
  },
  
  getCategoriaIcone(categoria) {
    const icones = {
      'MARKETING': '📢',
      'UTILITY': '🔧',
      'TRANSACTIONAL': '💳',
      'AUTHENTICATION': '🔐',
      'OUTROS': '📋'
    };
    return icones[categoria] || '📋';
  },
  
  getCategoriaCor(categoria) {
    const cores = {
      'MARKETING': '#f97316',
      'UTILITY': '#2563eb',
      'TRANSACTIONAL': '#10b981',
      'AUTHENTICATION': '#8b5cf6',
      'OUTROS': '#6b7280'
    };
    return cores[categoria] || '#6b7280';
  }
};

window.TemplatesWABA = TemplatesWABA;

window.abrirSeletorTemplates = function() {
  TemplatesWABA.abrir();
};

window.fecharModalTemplates = function() {
  TemplatesWABA.fechar();
};

window.filtrarTemplates = function() {
  const searchInput = document.getElementById('templates-search-input');
  if (!searchInput) return;
  
  const termo = searchInput.value.toLowerCase();
  const cards = document.querySelectorAll('.template-card');
  let visiveis = 0;
  
  cards.forEach(card => {
    const texto = card.textContent.toLowerCase();
    if (texto.includes(termo)) {
      card.style.display = 'block';
      visiveis++;
    } else {
      card.style.display = 'none';
    }
  });
  
  const emptyState = document.getElementById('templates-empty-state');
  if (emptyState) {
    emptyState.style.display = visiveis === 0 ? 'block' : 'none';
  }
};

console.log('✅ [TEMPLATES-WABA] Módulo inicializado');
