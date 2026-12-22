// Entrada do portal.
import { configurado, entrar, lerSessao, apagarSessao } from './api.js';
import { buscarGestora } from './auth.js';
import { $, avisar, ocupar } from './ui.js';

const erro = $('#erro');
const MOTIVOS = { '#sessao': 'Sua sessão terminou. Entre de novo.', '#sem-acesso': 'Esta conta não está liberada como gestora.' };

if (!configurado) {
  avisar(erro, 'O portal ainda não está conectado ao banco. Preencha js/config.js.', 'neutro');
  $('#form-entrar .botao').disabled = true;
} else if (lerSessao() && !location.hash) {
  location.replace('painel.html');
} else if (MOTIVOS[location.hash]) {
  avisar(erro, MOTIVOS[location.hash]);
  history.replaceState(null, '', 'gestor.html');
}

$('#form-entrar').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const email = $('#email').value.trim();
  const senha = $('#senha').value;
  if (!email || !senha) { avisar(erro, 'Preencha o e-mail e a senha.'); return; }
  avisar(erro, '');
  await ocupar($('#form-entrar .botao'), 'Entrando…', async () => {
    try {
      await entrar(email, senha);
      if (!await buscarGestora()) {
        apagarSessao();
        avisar(erro, MOTIVOS['#sem-acesso']);
        return;
      }
      location.replace('painel.html');
    } catch (e) { avisar(erro, e.message); }
  });
});
