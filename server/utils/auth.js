const argon2 = require('argon2');

function normalizarCPF(cpf) {
  if (!cpf) return null;
  return cpf.replace(/\D/g, '');
}

async function hashSenha(senha) {
  return await argon2.hash(senha, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 2
  });
}

async function verificarSenha(senha, hash) {
  try {
    return await argon2.verify(hash, senha);
  } catch (error) {
    return false;
  }
}

function validarForcaSenha(senha) {
  if (!senha || senha.length < 6) {
    return { valida: false, mensagem: 'A senha deve ter no mínimo 6 caracteres' };
  }
  
  const temNumero = /\d/.test(senha);
  const temLetra = /[a-zA-Z]/.test(senha);
  
  if (!temNumero || !temLetra) {
    return { valida: false, mensagem: 'A senha deve conter letras e números' };
  }
  
  return { valida: true };
}

module.exports = {
  normalizarCPF,
  hashSenha,
  verificarSenha,
  validarForcaSenha
};
