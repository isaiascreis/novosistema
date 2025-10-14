const axios = require('axios');

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = '837596492770358';

async function descobrirWABAId() {
  try {
    console.log('🔍 Descobrindo WABA ID a partir do Phone Number ID...\n');
    
    const response = await axios.get(
      `https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}?fields=whatsapp_business_account_id`,
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`
        }
      }
    );
    
    console.log('✅ Resposta:', JSON.stringify(response.data, null, 2));
    
    if (response.data.whatsapp_business_account_id) {
      const wabaId = response.data.whatsapp_business_account_id;
      console.log(`\n✅ WABA ID encontrado: ${wabaId}`);
      console.log('\nAgora vou verificar a inscrição...\n');
      await verificarInscricaoWABA(wabaId);
    }
    
  } catch (error) {
    console.error('❌ Erro:', error.response?.data || error.message);
  }
}

async function verificarInscricaoWABA(wabaId) {
  try {
    const response = await axios.get(
      `https://graph.facebook.com/v18.0/${wabaId}/subscribed_apps`,
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`
        }
      }
    );
    
    console.log('📋 Apps inscritos:', JSON.stringify(response.data, null, 2));
    
    if (response.data.data && response.data.data.length > 0) {
      console.log('\n✅ WABA já está inscrita!');
    } else {
      console.log('\n❌ WABA NÃO está inscrita. Inscrevendo agora...\n');
      await inscreverWABA(wabaId);
    }
    
  } catch (error) {
    console.error('❌ Erro ao verificar inscrição:', error.response?.data || error.message);
  }
}

async function inscreverWABA(wabaId) {
  try {
    const response = await axios.post(
      `https://graph.facebook.com/v18.0/${wabaId}/subscribed_apps`,
      {},
      {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`
        }
      }
    );
    
    console.log('✅ WABA inscrita com sucesso!', response.data);
    console.log('\n🎉 Agora as mensagens devem chegar! Teste enviando uma mensagem do seu WhatsApp.');
    
  } catch (error) {
    console.error('❌ Erro ao inscrever:', error.response?.data || error.message);
  }
}

descobrirWABAId();
