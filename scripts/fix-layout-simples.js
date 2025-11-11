const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '..', 'client', 'public', 'app.js');

console.log('🔧 Aplicando layout SIMPLES de 3 linhas...');

// Backup
const backup = filePath + '.backup-layout-simples';
fs.copyFileSync(filePath, backup);
console.log(`✅ Backup: ${backup}`);

let content = fs.readFileSync(filePath, 'utf8');

// Template ANTIGO (complicado com sidebar)
const oldTemplate = `      return \`
        <div class="conversa-item \${isActive} \${isFixada}" data-conversa-id="\${c.id}" onclick="window.abrirConversaNovo ? window.abrirConversaNovo(\${c.id}) : abrirConversa(\${c.id})">
          
          \${avatar}

          <div class="conversa-content">
            <div class="conversa-header">
              <div class="conversa-nome-wrapper">
                <span class="conversa-nome">\${nomeExibicaoSafe}</span>
                \${etiquetasHtml}
              </div>
            </div>

            <p class="conversa-mensagem">\${ultimaMensagemSafe}</p>

            <div class="conversa-footer">
              <div class="conversa-atendente \${atendenteClass}">
                <span>\${indicadorOnline}👤</span>
                <span>\${atendenteTexto}</span>
              </div>
              <div class="conversa-alerts">
                \${statusBadge}
                \${alertaBadge}
              </div>
            </div>
          </div>

          <div class="conversa-sidebar">
            <div class="conversa-sidebar-top">
              <div class="conversa-info-badges">
                \${linhaBadge}
                \${slaBadge}
                <span class="conversa-hora">\${horaBadge}</span>
              </div>
              <div class="conversa-actions">
                <button class="conversa-action-btn" onclick="event.stopPropagation(); toggleMarcarNaoLida(\${c.id})" title="\${c.marcada_nao_lida ? 'Desmarcar como não lida' : 'Marcar como não lida'}" aria-label="\${c.marcada_nao_lida ? 'Desmarcar como não lida' : 'Marcar como não lida'}">
                  \${c.marcada_nao_lida ? '✅' : '📧'}
                </button>
                <button class="conversa-action-btn" onclick="event.stopPropagation(); toggleFixarConversa(\${c.id}, \${!c.fixada_por_mim})" title="\${c.fixada_por_mim ? 'Desfixar conversa' : 'Fixar conversa'}" aria-label="\${c.fixada_por_mim ? 'Desfixar conversa' : 'Fixar conversa'}">
                  \${c.fixada_por_mim ? '📌' : '📍'}
                </button>
              </div>
            </div>
            <div class="conversa-sidebar-bottom">
              \${c.mensagens_nao_lidas > 0 || c.marcada_nao_lida ? \`<span class="conversa-badge \${c.marcada_nao_lida ? 'manual' : ''}">\${c.marcada_nao_lida ? '🔴' : c.mensagens_nao_lidas}</span>\` : ''}
              \${menuAcoes}
            </div>
          </div>

        </div>
      \`;`;

// Template NOVO (simples, 3 linhas)
const newTemplate = `      return \`
        <div class="conversa-item \${isActive} \${isFixada}" data-conversa-id="\${c.id}" onclick="window.abrirConversaNovo ? window.abrirConversaNovo(\${c.id}) : abrirConversa(\${c.id})">
          
          \${avatar}

          <div class="conversa-main">
            <div class="conversa-linha1">
              <span class="conversa-nome">\${nomeExibicaoSafe}</span>
              \${etiquetasHtml}
              <span class="conversa-hora">\${horaBadge}</span>
            </div>

            <div class="conversa-linha2">
              <span class="conversa-mensagem">\${ultimaMensagemSafe}</span>
              \${c.mensagens_nao_lidas > 0 || c.marcada_nao_lida ? \`<span class="conversa-badge \${c.marcada_nao_lida ? 'manual' : ''}">\${c.marcada_nao_lida ? '🔴' : c.mensagens_nao_lidas}</span>\` : ''}
              \${linhaBadge}
            </div>

            <div class="conversa-linha3">
              <span class="conversa-atendente \${atendenteClass}">
                \${indicadorOnline}👤 \${atendenteTexto}
              </span>
              \${slaBadge}
              \${statusBadge}
              \${alertaBadge}
              <button class="conversa-action-btn" onclick="event.stopPropagation(); toggleMarcarNaoLida(\${c.id})" title="\${c.marcada_nao_lida ? 'Desmarcar' : 'Marcar não lida'}">
                \${c.marcada_nao_lida ? '✅' : '📧'}
              </button>
              <button class="conversa-action-btn" onclick="event.stopPropagation(); toggleFixarConversa(\${c.id}, \${!c.fixada_por_mim})" title="\${c.fixada_por_mim ? 'Desfixar' : 'Fixar'}">
                \${c.fixada_por_mim ? '📌' : '📍'}
              </button>
              \${menuAcoes}
            </div>
          </div>

        </div>
      \`;`;

if (!content.includes(oldTemplate)) {
  console.error('❌ Template antigo não encontrado!');
  console.log('Procurando por partes do template...');
  
  if (content.includes('conversa-sidebar')) {
    console.log('✅ Encontrei "conversa-sidebar"');
  }
  
  process.exit(1);
}

content = content.replace(oldTemplate, newTemplate);
fs.writeFileSync(filePath, content, 'utf8');

console.log('✅ Template atualizado!');
console.log('📋 Layout: 3 linhas simples (nome+hora | mensagem+badges | atendente+ações)');
