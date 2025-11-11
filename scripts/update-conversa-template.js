const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '..', 'client', 'public', 'app.js');
const backupPath = filePath + '.backup';

console.log('📝 Atualizando template de conversas para design moderno...');

// Ler arquivo
let content = fs.readFileSync(filePath, 'utf8');

// Criar backup
fs.writeFileSync(backupPath, content, 'utf8');
console.log('💾 Backup criado em:', backupPath);

// Template antigo (bagunçado com estilos inline)
const oldTemplate = `          <div class="conversa-content">

            <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
              <p class="conversa-nome" style="margin: 0; flex: 0 1 auto;">\${nomeExibicaoSafe}</p>
              <div style="display: flex; gap: 4px; align-items: center; flex-wrap: wrap;">
                \${linhaBadge} \${slaBadge} \${horaBadge} \${statusBadge} \${alertaBadge}
              </div>
            </div>

            \${etiquetasHtml}

            <p class="conversa-ultima-mensagem">\${ultimaMensagemSafe}</p>

            <div class="conversa-atendente \${atendenteClass}">
              <span>\${indicadorOnline}👤</span>
              <span>\${atendenteTexto}</span>
            </div>
          </div>`;

// Template novo (design moderno em 3 camadas)
const newTemplate = `          <div class="conversa-content">
            <!-- Header: Nome + Badges/Hora à direita -->
            <div class="conversa-header">
              <div class="conversa-nome-wrapper">
                <span class="conversa-nome">\${nomeExibicaoSafe}</span>
                \${etiquetasHtml}
              </div>
              <div class="conversa-meta-info">
                \${linhaBadge}
                <span class="conversa-tempo">\${slaBadge}</span>
                <span class="conversa-hora">\${horaBadge}</span>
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
          </div>`;

// Verificar se o template antigo existe
if (!content.includes(oldTemplate)) {
  console.error('❌ Template antigo não encontrado!');
  console.error('O arquivo pode ter sido modificado.');
  process.exit(1);
}

// Fazer substituição
content = content.replace(oldTemplate, newTemplate);

// Salvar arquivo modificado
fs.writeFileSync(filePath, content, 'utf8');

console.log('✅ Template atualizado com sucesso!');
console.log('📋 Estrutura moderna aplicada:');
console.log('   - Camada 1: Header (nome + badges à direita)');
console.log('   - Camada 2: Mensagem (destaque)');
console.log('   - Camada 3: Footer (atendente + alertas)');
console.log('');
console.log('🎨 Próximo passo: Atualizar CSS para o novo design!');
