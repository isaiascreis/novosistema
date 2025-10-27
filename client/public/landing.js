document.addEventListener('DOMContentLoaded', function() {
  const form = document.getElementById('lead-form');
  const successMessage = document.getElementById('success-message');
  const errorMessage = document.getElementById('error-message');
  const whatsappInput = document.getElementById('whatsapp');

  // Contador Regressivo
  function initCountdown() {
    const endDate = new Date('2025-11-28T23:59:59').getTime();

    function updateCountdown() {
      const now = new Date().getTime();
      const distance = endDate - now;

      if (distance < 0) {
        document.getElementById('days').textContent = '00';
        document.getElementById('hours').textContent = '00';
        document.getElementById('minutes').textContent = '00';
        document.getElementById('seconds').textContent = '00';
        return;
      }

      const days = Math.floor(distance / (1000 * 60 * 60 * 24));
      const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((distance % (1000 * 60)) / 1000);

      document.getElementById('days').textContent = String(days).padStart(2, '0');
      document.getElementById('hours').textContent = String(hours).padStart(2, '0');
      document.getElementById('minutes').textContent = String(minutes).padStart(2, '0');
      document.getElementById('seconds').textContent = String(seconds).padStart(2, '0');
    }

    updateCountdown();
    setInterval(updateCountdown, 1000);
  }

  initCountdown();

  // Formatar WhatsApp enquanto digita
  whatsappInput.addEventListener('input', function(e) {
    let value = e.target.value.replace(/\D/g, '');
    
    if (value.length <= 11) {
      value = value.replace(/^(\d{2})(\d{5})(\d{4}).*/, '($1) $2-$3');
      value = value.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, '($1) $2-$3');
      value = value.replace(/^(\d{2})(\d{0,5})/, '($1) $2');
      value = value.replace(/^(\d*)/, '($1');
    }
    
    e.target.value = value;
  });

  form.addEventListener('submit', async function(e) {
    e.preventDefault();

    const formData = {
      nome: document.getElementById('nome').value.trim(),
      email: document.getElementById('email').value.trim(),
      whatsapp: whatsappInput.value.replace(/\D/g, '')
    };

    // Validação simples
    if (!formData.nome || !formData.email || !formData.whatsapp) {
      showError('Por favor, preencha todos os campos.');
      return;
    }

    if (formData.whatsapp.length < 10) {
      showError('Por favor, digite um WhatsApp válido.');
      return;
    }

    // Desabilitar botão de envio
    const submitBtn = form.querySelector('.submit-btn');
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="btn-icon">⏳</span> Enviando...';

    try {
      const response = await fetch('/api/leads/blackfriday', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(formData)
      });

      const data = await response.json();

      if (response.ok && data.success) {
        // Ocultar formulário
        form.style.display = 'none';
        errorMessage.style.display = 'none';
        
        // Mostrar mensagem de sucesso
        successMessage.style.display = 'block';

        // Redirecionar para grupo do WhatsApp após 2 segundos
        setTimeout(() => {
          window.location.href = 'https://chat.whatsapp.com/JCayBs28mn3AKJeZEn6dWq';
        }, 2000);
      } else {
        showError(data.error || 'Erro ao processar cadastro. Tente novamente.');
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<span class="btn-icon">🎁</span> Quero Receber as Ofertas!';
      }
    } catch (error) {
      console.error('Erro ao enviar formulário:', error);
      showError('Erro de conexão. Verifique sua internet e tente novamente.');
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span class="btn-icon">🎁</span> Quero Receber as Ofertas!';
    }
  });

  function showError(message) {
    errorMessage.textContent = '❌ ' + message;
    errorMessage.style.display = 'block';
    setTimeout(() => {
      errorMessage.style.display = 'none';
    }, 5000);
  }

  // Tracking de cliques no botão flutuante
  const floatingBtn = document.getElementById('floating-cta');
  if (floatingBtn) {
    floatingBtn.addEventListener('click', async function() {
      try {
        await fetch('/api/leads/blackfriday/click', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          }
        });
      } catch (error) {
        console.log('Erro ao registrar clique (não crítico):', error);
      }
    });
  }
});
