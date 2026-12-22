// Conversa com o Supabase (REST e Auth) usando apenas fetch.
import { CONFIG } from './config.js';

const URL_BASE = CONFIG.SUPABASE_URL.trim().replace(/\/+$/, '');
const CHAVE = CONFIG.SUPABASE_PUBLISHABLE_KEY.trim();
const GUARDA = 'abrantes.sessao';

export const configurado = /^https?:\/\/[^/]+/.test(URL_BASE) && CHAVE.length > 10;

export class ErroApi extends Error {
  constructor(mensagem, { status = 0, motivo = '' } = {}) {
    super(mensagem);
    this.status = status;
    this.motivo = motivo;
  }
}

/* ---------- sessão da gestora: vale só para esta aba ---------- */

export function lerSessao() {
  try { return JSON.parse(sessionStorage.getItem(GUARDA)); } catch { return null; }
}
function guardarSessao(r) {
  const sessao = {
    token: r.access_token,
    renovacao: r.refresh_token,
    expira: Date.now() + (r.expires_in ?? 3600) * 1000,
    usuario: r.user?.id ?? lerSessao()?.usuario,
  };
  sessionStorage.setItem(GUARDA, JSON.stringify(sessao));
  return sessao;
}
export function apagarSessao() { sessionStorage.removeItem(GUARDA); }

/* ---------- requisições ---------- */

async function requisitar(caminho, { metodo = 'GET', corpo, token, cabecalhos = {} } = {}) {
  if (!configurado) throw new ErroApi('O agendamento on-line ainda não está disponível.', { motivo: 'SEM_CONFIGURACAO' });
  let resposta;
  try {
    resposta = await fetch(URL_BASE + caminho, {
      method: metodo,
      cache: 'no-store',
      headers: {
        apikey: CHAVE,
        ...(corpo !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...cabecalhos,
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroApi('Sem conexão. Confira a internet e tente de novo.', { motivo: 'SEM_CONEXAO' });
  }
  const texto = await resposta.text();
  let dados = null;
  try { dados = texto ? JSON.parse(texto) : null; } catch { /* resposta sem JSON */ }
  if (!resposta.ok) throw traduzirErro(resposta.status, dados);
  return { dados, resposta };
}

function traduzirErro(status, d) {
  // P0001 = mensagem escrita por nós no banco, já em português.
  if (d?.code === 'P0001') return new ErroApi(d.message, { status, motivo: d.hint ?? '' });
  const motivo = d?.error_code ?? d?.code ?? '';
  if (motivo === 'invalid_credentials') return new ErroApi('E-mail ou senha incorretos.', { status, motivo });
  if (motivo === 'email_not_confirmed') return new ErroApi('Confirme o e-mail desta conta no Supabase antes de entrar.', { status, motivo });
  if (status === 429) return new ErroApi('Muitas tentativas seguidas. Espere um minuto e tente de novo.', { status, motivo });
  if (status === 401) return new ErroApi('Sua sessão terminou. Entre de novo.', { status, motivo });
  if (status === 403) return new ErroApi('Esta conta não tem acesso a essa informação.', { status, motivo });
  if (motivo === '23514') return new ErroApi('Algum campo está fora do tamanho permitido. Confira e tente de novo.', { status, motivo });
  return new ErroApi('Não foi possível concluir agora. Tente de novo em instantes.', { status, motivo });
}

/* ---------- uso público ---------- */

export async function rpcPublica(nome, parametros = {}) {
  return (await requisitar(`/rest/v1/rpc/${nome}`, { metodo: 'POST', corpo: parametros })).dados;
}
export async function lerPublico(caminho) {
  return (await requisitar(`/rest/v1/${caminho}`)).dados;
}

/* ---------- uso da gestora ---------- */

export async function entrar(email, senha) {
  const { dados } = await requisitar('/auth/v1/token?grant_type=password', {
    metodo: 'POST', corpo: { email, password: senha },
  });
  return guardarSessao(dados);
}

let renovando = null; // evita duas renovações ao mesmo tempo
function renovar() {
  renovando ??= (async () => {
    const sessao = lerSessao();
    if (!sessao?.renovacao) throw new ErroApi('Sua sessão terminou. Entre de novo.', { status: 401 });
    try {
      const { dados } = await requisitar('/auth/v1/token?grant_type=refresh_token', {
        metodo: 'POST', corpo: { refresh_token: sessao.renovacao },
      });
      return guardarSessao(dados);
    } catch (e) {
      if (e.motivo === 'SEM_CONEXAO' || e.status === 429 || e.status >= 500) throw e;
      apagarSessao();
      throw new ErroApi('Sua sessão terminou. Entre de novo.', { status: 401 });
    }
  })().finally(() => { renovando = null; });
  return renovando;
}

async function comSessao(caminho, opcoes = {}) {
  let sessao = lerSessao();
  if (!sessao) throw new ErroApi('Sua sessão terminou. Entre de novo.', { status: 401 });
  if (sessao.expira - Date.now() < 60_000) sessao = await renovar();
  try {
    return await requisitar(caminho, { ...opcoes, token: sessao.token });
  } catch (e) {
    if (e.status !== 401) throw e;
    sessao = await renovar();
    return requisitar(caminho, { ...opcoes, token: sessao.token });
  }
}

export async function sair() {
  const sessao = lerSessao();
  try {
    if (sessao) await requisitar('/auth/v1/logout?scope=local', { metodo: 'POST', token: sessao.token });
  } catch { /* mesmo sem internet, a sessão desta aba é apagada */ }
  apagarSessao();
}

export async function ler(caminho) {
  return (await comSessao(`/rest/v1/${caminho}`)).dados;
}

// Lista com total, para paginação.
export async function lerPagina(caminho, inicio, quantidade) {
  const { dados, resposta } = await comSessao(`/rest/v1/${caminho}`, {
    cabecalhos: { Prefer: 'count=exact', 'Range-Unit': 'items', Range: `${inicio}-${inicio + quantidade - 1}` },
  });
  const total = Number(resposta.headers.get('Content-Range')?.split('/')[1]);
  return { itens: dados, total: Number.isFinite(total) ? total : dados.length };
}

export async function alterar(tabela, id, campos) {
  const { dados } = await comSessao(`/rest/v1/${tabela}?id=eq.${encodeURIComponent(id)}&select=id`, {
    metodo: 'PATCH', corpo: campos, cabecalhos: { Prefer: 'return=representation' },
  });
  if (!dados?.length) throw new ErroApi('Nada foi alterado. Atualize a página e tente de novo.');
}

export async function rpcGestora(nome, parametros = {}) {
  return (await comSessao(`/rest/v1/rpc/${nome}`, { metodo: 'POST', corpo: parametros })).dados;
}
