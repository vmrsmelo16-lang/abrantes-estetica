// Avisos de reserva neste aparelho: ligar, testar e desligar.
import { rpcGestora } from './api.js';
import { tratarErro } from './auth.js';
import { $, html, pintar, ocupar, recado, dataValida } from './ui.js';

const GUARDA_DIA = 'abrantes.dia';

// Ao tocar no aviso, a agenda abre no dia da reserva, mesmo que seja preciso entrar antes.
export function diaPedido() {
  const doLink = location.hash.match(/^#dia-(\d{4}-\d{2}-\d{2})$/)?.[1];
  if (doLink) {
    sessionStorage.setItem(GUARDA_DIA, doLink);
    history.replaceState(null, '', location.pathname);
  }
  const dia = sessionStorage.getItem(GUARDA_DIA);
  return dataValida(dia) ? dia : null;
}
export const esquecerDiaPedido = () => sessionStorage.removeItem(GUARDA_DIA);

export function ouvirAvisos({ abrir, atualizar }) {
  navigator.serviceWorker?.addEventListener('message', ({ data }) => {
    if (!dataValida(data?.dia)) return;
    if (data.tipo === 'abrir') abrir(data.dia);
    if (data.tipo === 'reserva') atualizar(data.dia);
  });
}

const ehApple = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const aceita = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function nomeAparelho() {
  const ua = navigator.userAgent;
  const aparelho = ehApple ? (/iPhone/.test(ua) ? 'iPhone' : 'iPad') : /Android/.test(ua) ? 'Android' : 'Computador';
  const navegador = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : 'Safari';
  return `${aparelho}, ${navegador}`;
}
const paraBytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

let registro = null;
let chave = null;

async function inscricaoAtual() { return registro?.pushManager.getSubscription() ?? null; }

export async function mostrarAvisos() {
  const caixa = $('#avisos');
  const dizer = (texto, botoes = '') => pintar(caixa, html`<p>${texto}</p>${botoes && html`<div class="acoes">${botoes}</div>`}`);

  if (ehApple && !instalado) {
    pintar(caixa, html`<p>No iPhone, os avisos só funcionam com o portal na Tela de Início:</p>
      <ol><li>Abra esta página no Safari e toque em Compartilhar.</li><li>Escolha “Adicionar à Tela de Início”.</li>
      <li>Abra o portal pelo ícone novo, entre e volte aqui para ativar.</li></ol>`);
    return;
  }
  if (!aceita) { dizer('Este navegador não recebe avisos. No Android, abra o portal no Chrome.'); return; }

  registro = await navigator.serviceWorker.register('sw.js');
  const inscricao = await inscricaoAtual();
  const situacao = await rpcGestora('gestora_situacao_aviso', { p_endpoint: inscricao?.endpoint ?? null });
  chave = situacao.chave;
  if (!chave) { dizer('Os avisos ainda não foram instalados no banco. Siga o passo “Avisos no celular” do README.'); return; }
  if (Notification.permission === 'denied') {
    dizer('Os avisos estão bloqueados neste aparelho. Libere as notificações deste site nas configurações do navegador e atualize a página.');
    return;
  }
  if (inscricao && situacao.ativo && Notification.permission === 'granted') {
    dizer('Ativados neste aparelho. Você recebe um aviso quando uma cliente reserva ou desmarca pelo site, mesmo com o portal fechado.', [
      html`<button type="button" class="botao claro curto" data-aviso="testar">Enviar aviso de teste</button>`,
      html`<button type="button" class="elo" data-aviso="desativar">Desativar</button>`]);
  } else {
    dizer('Receba um aviso neste aparelho quando uma cliente reservar ou desmarcar pelo site. O primeiro nome dela aparece na tela bloqueada.',
      html`<button type="button" class="botao curto" data-aviso="ativar">Ativar avisos neste aparelho</button>`);
  }
}

const ACOES = {
  async ativar() {
    // Precisa ser a primeira coisa depois do toque, senão o celular recusa o pedido.
    if (await Notification.requestPermission() !== 'granted') return 'Os avisos não foram permitidos.';
    await navigator.serviceWorker.ready;
    let inscricao = await inscricaoAtual();
    const usada = inscricao?.options.applicationServerKey;
    if (usada && String(new Uint8Array(usada)) !== String(paraBytes(chave))) { await inscricao.unsubscribe(); inscricao = null; }
    inscricao ??= await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: paraBytes(chave) });
    const { endpoint, keys } = inscricao.toJSON();
    await rpcGestora('gestora_ativar_aviso', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_aparelho: nomeAparelho() });
    return 'Avisos ativados.';
  },
  async testar() {
    await rpcGestora('gestora_testar_aviso', { p_endpoint: (await inscricaoAtual())?.endpoint ?? '' });
    return 'Aviso de teste enviado. Ele chega em alguns segundos.';
  },
  async desativar() {
    const inscricao = await inscricaoAtual();
    if (inscricao) {
      await rpcGestora('gestora_desativar_aviso', { p_endpoint: inscricao.endpoint });
      await inscricao.unsubscribe();
    }
    return 'Avisos desativados neste aparelho.';
  },
};

$('#avisos').addEventListener('click', async (evento) => {
  const botao = evento.target.closest('[data-aviso]');
  if (!botao) return;
  const acao = botao.dataset.aviso;
  try {
    const mensagem = await ocupar(botao, 'Aguarde…', ACOES[acao]);
    if (acao !== 'testar') await mostrarAvisos();
    recado(mensagem);
  } catch (e) {
    if (e.status === 401) tratarErro(e);
    else recado(e.status || e.motivo ? e.message : 'O aparelho não conseguiu ativar os avisos. Tente de novo.');
  }
});
