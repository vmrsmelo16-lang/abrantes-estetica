// Formatação e utilitários de interface.

export const HORARIOS = ['09:00', '10:30', '13:00', '15:30', '17:00'];
export const DIAS_NO_FUTURO = 180;
const FUSO = 'America/Sao_Paulo';

export const $ = (seletor, raiz = document) => raiz.querySelector(seletor);
export const $$ = (seletor, raiz = document) => [...raiz.querySelectorAll(seletor)];

/* ---------- HTML seguro: tudo que entra por ${} é escapado ---------- */

class Seguro { constructor(t) { this.texto = t; } toString() { return this.texto; } }
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const parte = (v) => {
  if (v instanceof Seguro) return v.texto;
  if (Array.isArray(v)) return v.map(parte).join('');
  return v === false || v == null ? '' : esc(v);
};
export const html = (textos, ...valores) =>
  new Seguro(textos.reduce((s, t, i) => s + parte(valores[i - 1]) + t));
export function pintar(elemento, conteudo) { elemento.innerHTML = parte(conteudo); }

/* ---------- datas (sempre no horário de Brasília) ---------- */

export function agoraBrasilia() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}
export const jaPassou = (data, horario) => {
  const a = agoraBrasilia();
  return `${data} ${horario.slice(0, 5)}` <= `${a.data} ${a.hora}`;
};
export function somarDias(data, dias) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
const comFormato = (data, opcoes) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...opcoes }).format(new Date(`${data}T12:00:00Z`));
export const dataCurta = (d) => comFormato(d, { day: '2-digit', month: '2-digit', year: 'numeric' });
export const dataLonga = (d) => comFormato(d, { weekday: 'long', day: 'numeric', month: 'long' });
export const mesAno = (d) => comFormato(d, { month: 'long', year: 'numeric' });
export const diaSemana = (d) => comFormato(d, { weekday: 'short' }).replace('.', '');
export const diaMes = (d) => comFormato(d, { day: 'numeric' });
export const mesCurto = (d) => comFormato(d, { month: 'short' }).replace('.', '');
export const quando = (iso) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
}).format(new Date(iso));
export const hora = (h) => h.slice(0, 5);
export const dataValida = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '');

/* ---------- valores e telefone ---------- */

export const reais = (v) => v == null ? 'Valor sob consulta'
  : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// "120", "120,50" ou "1.200,00" vira número; vazio vira null; inválido vira NaN.
export function lerReais(texto) {
  const t = texto.replace(/R\$|\s/g, '');
  if (!t) return null;
  if (!/^\d{1,3}(\.\d{3})+(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(t)) return NaN;
  return Number(/^\d{1,3}(\.\d{3})+/.test(t) ? t.replaceAll('.', '').replace(',', '.') : t.replace(',', '.'));
}
export function telefone(numero) {
  const n = String(numero ?? '').replace(/^55/, '');
  return n.length < 10 ? n : `(${n.slice(0, 2)}) ${n.slice(2, -4)}-${n.slice(-4)}`;
}
export function mascaraTelefone(campo) {
  campo.addEventListener('input', () => {
    if (campo.selectionStart !== campo.value.length) return; // não atrapalha correções no meio
    let n = campo.value.replace(/\D/g, '');
    if (n.length > 11 && n.startsWith('55')) n = n.slice(2);
    n = n.slice(0, 11);
    campo.value = n.length <= 2 ? n
      : n.length <= 6 ? `(${n.slice(0, 2)}) ${n.slice(2)}`
      : `(${n.slice(0, 2)}) ${n.slice(2, n.length === 11 ? 7 : 6)}-${n.slice(n.length === 11 ? 7 : 6)}`;
  });
}
export const linkWhatsapp = (numero, texto = '') =>
  `https://wa.me/${String(numero).replace(/\D/g, '')}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
export const estrelas = (nota) => html`<span class="estrelas" role="img" aria-label="Nota ${nota} de 5">${'★'.repeat(nota)}<span class="apagada">${'★'.repeat(5 - nota)}</span></span>`;

/* ---------- mensagens, botões e janelas ---------- */

export function avisar(elemento, texto, tipo = 'erro') {
  elemento.className = `aviso ${tipo}`;
  elemento.textContent = texto;
  elemento.hidden = !texto;
}

// Desliga o botão enquanto a ação acontece, para não enviar duas vezes.
export async function ocupar(botao, texto, acao) {
  const antes = botao.textContent;
  botao.disabled = true;
  botao.textContent = texto;
  try { return await acao(); } finally {
    botao.disabled = false;
    botao.textContent = antes;
  }
}

let relogio;
export function recado(texto) {
  let el = $('#recado');
  if (!el) {
    el = document.createElement('div');
    el.id = 'recado';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = texto;
  el.classList.add('visivel');
  clearTimeout(relogio);
  relogio = setTimeout(() => el.classList.remove('visivel'), 4000);
}

export function prepararJanelas() {
  for (const janela of $$('dialog')) {
    janela.addEventListener('click', (e) => {
      if (e.target === janela || e.target.closest('[data-fechar]')) janela.close();
    });
  }
}

export function confirmar({ titulo, texto, acao, voltar = 'Voltar' }) {
  return new Promise((resolver) => {
    const janela = document.createElement('dialog');
    janela.className = 'janela pequena';
    pintar(janela, html`<form method="dialog"><h2>${titulo}</h2><p>${texto}</p>
      <div class="acoes"><button class="botao" value="sim">${acao}</button>
      <button class="botao claro" value="nao" autofocus>${voltar}</button></div></form>`);
    janela.addEventListener('close', () => { resolver(janela.returnValue === 'sim'); janela.remove(); });
    document.body.append(janela);
    janela.showModal();
  });
}

export async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch { return false; }
}
