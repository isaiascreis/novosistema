const axios = require('axios');

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const WABA_ID = '837596492770358'; // Seu WABA ID

async function verificarInscricao() {
  try {
    console.log('🔍 Verificando inscrição da WABA...\n');
    
    const response = await axios.get(
      `https://graph.facebook.com/v18.0/${WABA_ID}/subscribed_apps`,
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`
        }
      }
    );
    
    console.log('✅ Status atual:', JSON.stringify(response.data, null, 2));
    
    if (response.data.data && response.data.data.length > 0) {
      console.log('\n✅ WABA está inscrita no app!');
    } else {
      console.log('\n❌ WABA NÃO está inscrita. Inscrevendo agora...\n');
      await inscreverWABA();
    }
    
  } catch (error) {
    console.error('❌ Erro ao verificar:', error.response?.data || error.message);
  }
}

async function inscreverWABA() {
  try {
    const response = await axios.post(
      `https://graph.facebook.com/v18.0/${WABA_ID}/subscribed_apps`,
      {},
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`
        }
      }
    );
    
    console.log('✅ WABA inscrita com sucesso!', response.data);
    console.log('\n🎉 Agora as mensagens devem chegar!');
    
  } catch (error) {
    console.error('❌ Erro ao inscrever:', error.response?.data || error.message);
  }
}

verificarInscricao();
