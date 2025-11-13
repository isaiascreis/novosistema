// Funções do Gerador de Pacotes
// Movidas para arquivo separado para garantir disponibilidade imediata

window.abrirGeradorPacotes = function() {
  const modal = document.getElementById('modal-gerador-pacotes');
  if (modal) {
    modal.style.display = 'flex';
  }
}

window.fecharModalGeradorPacotes = function() {
  const modal = document.getElementById('modal-gerador-pacotes');
  if (modal) {
    modal.style.display = 'none';
  }
}

window.limparFormPacote = function() {
  const form = document.getElementById('form-gerador-pacote');
  if (form) {
    form.reset();
  }
  if (typeof atualizarPreviewPacote === 'function') {
    atualizarPreviewPacote();
  }
}

console.log('✅ Funções do gerador de pacotes carregadas');
