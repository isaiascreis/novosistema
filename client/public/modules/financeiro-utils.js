/**
 * 💰 MÓDULO: Utilitários Financeiros
 * Funções reutilizáveis para operações financeiras
 */

const FinanceiroUtils = {
  
  /**
   * Formata valor para moeda brasileira
   */
  formatarMoeda(valor) {
    if (valor === null || valor === undefined) return 'R$ 0,00';
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(valor);
  },

  /**
   * Converte string de moeda para número
   */
  parseMoeda(valorStr) {
    if (!valorStr) return 0;
    return parseFloat(
      valorStr.toString()
        .replace(/[R$\s]/g, '')
        .replace(/\./g, '')
        .replace(',', '.')
    );
  },

  /**
   * Valida se valor é positivo
   */
  validarValorPositivo(valor) {
    const valorNum = typeof valor === 'string' ? this.parseMoeda(valor) : parseFloat(valor);
    return valorNum > 0;
  },

  /**
   * Formata data para formato brasileiro
   */
  formatarData(data) {
    if (!data) return '';
    const d = new Date(data);
    return d.toLocaleDateString('pt-BR');
  },

  /**
   * Converte data para formato ISO (YYYY-MM-DD)
   */
  dataParaISO(data) {
    if (!data) return '';
    const d = new Date(data);
    return d.toISOString().split('T')[0];
  },

  /**
   * Calcula valor de parcela
   */
  calcularParcela(valorTotal, numeroParcelas) {
    if (!numeroParcelas || numeroParcelas <= 0) return valorTotal;
    return (parseFloat(valorTotal) / numeroParcelas).toFixed(2);
  },

  /**
   * Gera descrição formatada para lançamento
   */
  gerarDescricao(tipo, complemento) {
    const timestamp = new Date().toLocaleString('pt-BR');
    return `${tipo} - ${complemento} (${timestamp})`;
  },

  /**
   * Valida campos obrigatórios
   */
  validarCamposObrigatorios(campos) {
    const erros = [];
    
    Object.keys(campos).forEach(campo => {
      if (!campos[campo] || campos[campo] === '' || campos[campo] === null) {
        erros.push(campo);
      }
    });

    return {
      valido: erros.length === 0,
      camposFaltando: erros
    };
  },

  /**
   * Mostra mensagem de erro formatada
   */
  mostrarErro(mensagem) {
    alert(`❌ Erro: ${mensagem}`);
  },

  /**
   * Mostra mensagem de sucesso formatada
   */
  mostrarSucesso(mensagem) {
    alert(`✅ ${mensagem}`);
  }
};

window.FinanceiroUtils = FinanceiroUtils;
