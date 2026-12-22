// Verificação da gestora em cada página do portal.
// A proteção real está no banco (RLS); aqui só cuidamos da navegação.
import { configurado, lerSessao, apagarSessao, ler, sair } from './api.js';
import { $ } from './ui.js';

export const voltarParaEntrada = (motivo = '') =>
  location.replace(`gestor.html${motivo ? `#${motivo}` : ''}`);

// "Voltar" do navegador depois de sair: não reaproveita a tela guardada com dados.
addEventListener('pageshow', (e) => {
  if (e.persisted && !lerSessao() && !location.pathname.endsWith('gestor.html')) {
    document.body.hidden = true;
    voltarParaEntrada();
  }
});

// Devolve o cadastro da gestora, ou null se a conta não tiver acesso.
export async function buscarGestora() {
  const usuario = lerSessao()?.usuario;
  if (!usuario) return null;
  const linhas = await ler(`gestores?select=nome,ativo&user_id=eq.${encodeURIComponent(usuario)}`);
  return linhas[0]?.ativo ? linhas[0] : null;
}

export async function abrirPortal(iniciar) {
  if (!configurado || !lerSessao()) return voltarParaEntrada();
  $('#sair').addEventListener('click', async () => { await sair(); voltarParaEntrada(); });
  try {
    const gestora = await buscarGestora();
    if (!gestora) { apagarSessao(); return voltarParaEntrada('sem-acesso'); }
    $('#gestora').textContent = gestora.nome;
    $('#conteudo').hidden = false;
    await iniciar();
  } catch (e) { tratarErro(e); }
}

// Sessão vencida volta para a entrada; o resto aparece na página.
export function tratarErro(e, onde = $('#erro')) {
  if (e.status === 401) return voltarParaEntrada('sessao');
  $('#conteudo').hidden = false;
  if (!e.status && !e.motivo) console.error(e);
  onde.textContent = e.message;
  onde.hidden = false;
}
