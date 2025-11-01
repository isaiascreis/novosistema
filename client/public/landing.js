document.addEventListener('DOMContentLoaded', function() {
  // Tracking de cliques no botão VIP do WhatsApp
  const vipBtn = document.getElementById('vip-whatsapp-btn');
  if (vipBtn) {
    vipBtn.addEventListener('click', async function() {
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

  // Tracking de cliques no botão flutuante (se existir)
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
