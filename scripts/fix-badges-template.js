const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '..', 'client', 'public', 'app.js');

console.log('🔧 Corrigindo badges no template...');

let content = fs.readFileSync(filePath, 'utf8');

// Template com wrappers duplicados
const oldTemplate = `              <div class="conversa-meta-info">
                \${linhaBadge}
                <span class="conversa-tempo">\${slaBadge}</span>
                <span class="conversa-hora">\${horaBadge}</span>
              </div>`;

// Template limpo (badges diretos)
const newTemplate = `              <div class="conversa-meta-info">
                \${linhaBadge}
                \${slaBadge}
                \${horaBadge}
              </div>`;

if (!content.includes(oldTemplate)) {
  console.error('❌ Template antigo não encontrado!');
  process.exit(1);
}

content = content.replace(oldTemplate, newTemplate);
fs.writeFileSync(filePath, content, 'utf8');

console.log('✅ Badges corrigidos! Wrappers duplicados removidos.');
console.log('📋 Agora os badges são inseridos diretamente no container flex.');
