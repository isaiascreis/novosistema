const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '..', 'client', 'public', 'app.js');

console.log('🔧 Reorganizando layout de conversas...');

// Backup
const backup = filePath + '.backup-' + Date.now();
fs.copyFileSync(filePath, backup);
console.log(`✅ Backup criado: ${backup}`);

let content = fs.readFileSync(filePath, 'utf8');

// Template ANTIGO (desorganizado)
const oldTemplate = `      return \`

        <div class="conversa-item \${isActive} \${isFixada}" data-conversa-id="\${c.id}" onclick="window.abrirConversaNovo ? window.abrirConversaNovo(\${c.id}) : abrirConversa(\${c.id})">

          \${avatar}

          <div class="conversa-content">
            <!-- Header: Nome + Badges/Hora à direita -->
            <div class="conversa-header">
              <div class="conversa-nome-wrapper">
                <span class="conversa-nome">\${nomeExibicaoSafe}</span>
                \${etiquetasHtml}
              </div>
              <div class="conversa-meta-info">
                \${linhaBadge}
                \${slaBadge}
                \${horaBadge}
              </div>
            </div>

            <!-- Mensagem: Destaque visual -->
            <p class="conversa-mensagem">\${ultimaMensagemSafe}</p>

            <!-- Footer: Atendente + Alertas -->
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

          <div class="conversa-meta">
            <div class="conversa-actions">
              <button class="conversa-action-btn" onclick="event.stopPropagation(); toggleMarcarNaoLida(\${c.id})" title="\${c.marcada_nao_lida ? 'Desmarcar como não lida' : 'Marcar como não lida'}" aria-label="\${c.marcada_nao_lida ? 'Desmarcar como não lida' : 'Marcar como não lida'}" aria-pressed="\${c.marcada_nao_lida}">
                \${c.marcada_nao_lida ? '✅' : '📧'}
              </button>
              <button class="conversa-action-btn" onclick="event.stopPropagation(); toggleFixarConversa(\${c.id}, \${!c.fixada_por_mim})" title="\${c.fixada_por_mim ? 'Desfixar conversa' : 'Fixar conversa'}" aria-label="\${c.fixada_por_mim ? 'Desfixar conversa' : 'Fixar conversa'}" aria-pressed="\${c.fixada_por_mim}">
                \${c.fixada_por_mim ? '📌' : '📍'}
              </button>
            </div>
            \${c.mensagens_nao_lidas > 0 || c.marcada_nao_lida ? \`<span class="conversa-badge \${c.marcada_nao_lida ? 'manual' : ''}">\${c.marcada_nao_lida ? '🔴' : c.mensagens_nao_lidas}</span>\` : ''}
            \${menuAcoes}
          </div>


        </div>

      \`;`;

// Template NOVO (layout flexbox organizado)
const newTemplate = `      return \`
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

if (!content.includes(oldTemplate)) {
  console.error('❌ Template antigo não encontrado! Verifique se já foi modificado.');
  process.exit(1);
}

content = content.replace(oldTemplate, newTemplate);
fs.writeFileSync(filePath, content, 'utf8');

console.log('✅ Layout reorganizado com sucesso!');
console.log('📋 Nova estrutura: avatar | conteúdo | sidebar (badges + ações)');
