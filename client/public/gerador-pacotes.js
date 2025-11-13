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

window.calcularValorPorPessoaCotacao = function() {
  const valorInput = document.getElementById('chat-pacote-valor').value.trim();
  const adultos = parseInt(document.getElementById('chat-pacote-adultos').value) || 0;
  const criancasTexto = document.getElementById('chat-pacote-criancas').value.trim();
  
  const valorPorPessoaField = document.getElementById('chat-pacote-valor-pessoa');
  
  if (!valorInput || valorInput === '') {
    valorPorPessoaField.value = '';
    return;
  }
  
  const valorNumerico = parseFloat(valorInput.replace(/\./g, '').replace(',', '.')) || 0;
  
  const numeroCriancas = criancasTexto ? (criancasTexto.match(/\d+/g) || []).reduce((sum, num) => sum + parseInt(num), 0) : 0;
  const totalPessoas = adultos + numeroCriancas;
  
  if (totalPessoas === 0 || valorNumerico === 0) {
    valorPorPessoaField.value = '';
    return;
  }
  
  const valorPorPessoa = valorNumerico / totalPessoas;
  valorPorPessoaField.value = `R$ ${valorPorPessoa.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
}

window.inserirMensagemPacote = function() {
  const destino = document.getElementById('chat-pacote-destino').value.trim().toUpperCase();
  const dataInicio = document.getElementById('chat-pacote-data-inicio').value;
  const dataFim = document.getElementById('chat-pacote-data-fim').value;
  const adultos = parseInt(document.getElementById('chat-pacote-adultos').value) || 0;
  const criancas = document.getElementById('chat-pacote-criancas').value.trim();
  const hospedagem = document.getElementById('chat-pacote-hospedagem').value.trim().toUpperCase();
  const trecho = document.getElementById('chat-pacote-trecho').value.trim();
  const tipoVoo = document.getElementById('chat-pacote-tipo-voo').value;
  const companhia = document.getElementById('chat-pacote-companhia').value.trim().toUpperCase();
  const bagagem = document.getElementById('chat-pacote-bagagem').value.trim();
  const regime = document.getElementById('chat-pacote-regime').value;
  const valor = document.getElementById('chat-pacote-valor').value.trim();
  const valorPorPessoa = document.getElementById('chat-pacote-valor-pessoa').value.trim();
  const pagamento = document.getElementById('chat-pacote-pagamento').value.trim();
  const promocao = document.getElementById('chat-pacote-promocao').value.trim().toUpperCase();
  
  if (!destino) {
    if (typeof mostrarAlerta === 'function') {
      mostrarAlerta('⚠️ Preencha pelo menos o destino do pacote', 'error');
    } else {
      alert('⚠️ Preencha pelo menos o destino do pacote');
    }
    return;
  }
  
  let mensagem = '';
  
  if (destino) {
    mensagem += `PACOTE AÉREO + HOTEL\n`;
    
    let periodo = '';
    if (dataInicio && dataFim) {
      const inicio = new Date(dataInicio + 'T00:00:00');
      const fim = new Date(dataFim + 'T00:00:00');
      const diaInicio = inicio.getDate();
      const diaFim = fim.getDate();
      const mesInicio = inicio.toLocaleDateString('pt-BR', { month: '2-digit' });
      const mesFim = fim.toLocaleDateString('pt-BR', { month: '2-digit' });
      const anoFim = fim.getFullYear();
      
      if (mesInicio === mesFim) {
        periodo = `${diaInicio} À ${diaFim}/${mesFim}/${anoFim}`;
      } else {
        periodo = `${diaInicio}/${mesInicio} À ${diaFim}/${mesFim}/${anoFim}`;
      }
    }
    
    mensagem += `${destino} 🌴 ${periodo}\n\n`;
  }
  
  if (adultos > 0 || criancas) {
    let passageiros = '👥 Passageiros: ';
    const partes = [];
    
    if (adultos > 0) {
      partes.push(`${adultos < 10 ? '0' + adultos : adultos} adulto${adultos > 1 ? 's' : ''}`);
    }
    
    if (criancas) {
      partes.push(criancas);
    }
    
    passageiros += partes.join(' e ');
    mensagem += passageiros + '\n\n';
  }
  
  if (hospedagem) {
    mensagem += `🏨 Hospedagem ${hospedagem}\n\n`;
  }
  
  if (trecho) {
    const vooTipo = tipoVoo === 'direto' ? 'Voo direto.' : 'Voo com conexão.';
    mensagem += `✈️ Trecho: ${trecho}. ${vooTipo}\n\n`;
  }
  
  if (companhia) {
    mensagem += `Companhia aérea: ${companhia}\n\n`;
  }
  
  if (bagagem) {
    mensagem += `🧳 Bagagem inclusa por passageiro:\n\n${bagagem}\n\n`;
  }
  
  if (regime) {
    mensagem += `🍽️ Regime de alimentação: ${regime}\n\n`;
  }
  
  if (valor) {
    const numeroCriancas = criancas ? (criancas.match(/\d+/g) || []).reduce((sum, num) => sum + parseInt(num), 0) : 0;
    const totalPessoas = adultos + numeroCriancas;
    const pessoasText = totalPessoas > 0 ? ` (${totalPessoas < 10 ? '0' + totalPessoas : totalPessoas} pessoa${totalPessoas > 1 ? 's' : ''})` : '';
    mensagem += `💰 VALOR TOTAL${pessoasText}:\nR$ ${valor}\n`;
    
    if (valorPorPessoa && totalPessoas > 0) {
      mensagem += `👤 Valor por pessoa: ${valorPorPessoa}\n`;
    }
    
    mensagem += '\n';
  }
  
  if (pagamento) {
    mensagem += `💳 Formas de pagamento:\n\n${pagamento}\n\n`;
  }
  
  if (promocao) {
    mensagem += `⚫ ${promocao} ⚫\n\n`;
  }
  
  mensagem += `📝 Isso é apenas um ORÇAMENTO! Sujeito à disponibilidade e alteração de tarifa.`;
  
  const campoMensagem = document.getElementById('mensagem-texto');
  if (campoMensagem) {
    campoMensagem.value = mensagem;
    campoMensagem.focus();
  }
  
  fecharModalGeradorPacotes();
  
  if (typeof mostrarAlerta === 'function') {
    mostrarAlerta('✅ Mensagem de pacote inserida! Revise e envie.', 'success');
  }
}

console.log('✅ Funções do gerador de pacotes carregadas (calcularValorPorPessoaCotacao + inserirMensagemPacote)');
