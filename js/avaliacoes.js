// Aprovação e ocultação de avaliações.
import { abrirPortal, tratarErro } from './auth.js';
import { lerPagina, alterar } from './api.js';
import { mostrarPaginas } from './admin-common.js';
import { $, $$, html, pintar, avisar, ocupar, recado, estrelas, dataCurta, quando } from './ui.js';

const POR_PAGINA = 50;
let aba = 'pendente';
let paginaAtual = 1;
let consulta = 0;

const BOTOES = {
  aprovada: { texto: 'Aprovar', feito: 'Avaliação publicada no site.' },
  oculta: { texto: 'Ocultar', feito: 'Avaliação ocultada.' },
  pendente: { texto: 'Devolver para revisão', feito: 'Avaliação voltou para revisão.' },
};
const VAZIO = { pendente: 'Nenhuma avaliação para revisar.', aprovada: 'Nenhuma avaliação publicada ainda.', oculta: 'Nenhuma avaliação oculta.' };

async function carregar(pagina = 1) {
  const minha = ++consulta;
  paginaAtual = pagina;
  avisar($('#erro'), '');
  $$('.abas button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.aba === aba));
  try {
    const { itens, total } = await lerPagina(
      `avaliacoes?select=id,nome_exibicao,nota,comentario,status,criado_em,agendamentos(nome_reserva,procedimento_nome,data)&status=eq.${aba}&order=criado_em.desc,id`,
      (pagina - 1) * POR_PAGINA, POR_PAGINA);
    if (minha !== consulta) return;
    if (!itens.length && pagina > 1) { carregar(pagina - 1); return; }
    $('#total').textContent = total ? (total === 1 ? '1 avaliação' : `${total} avaliações`) : '';
    pintar($('#lista'), itens.length ? itens.map((a) => html`<li class="avaliacao">${estrelas(a.nota)}
      <blockquote>${a.comentario}</blockquote>
      <p>Aparece como <b>${a.nome_exibicao}</b>. Reserva de ${a.agendamentos.nome_reserva}, ${a.agendamentos.procedimento_nome}, ${dataCurta(a.agendamentos.data)}. Enviada em ${quando(a.criado_em)}.</p>
      <div class="acoes">${Object.entries(BOTOES).filter(([s]) => s !== a.status).map(([s, b]) =>
        html`<button type="button" class="${s === 'aprovada' ? 'botao curto' : 'elo'}" data-id="${a.id}" data-status="${s}">${b.texto}</button>`)}</div></li>`)
      : html`<li class="vazio">${VAZIO[aba]}</li>`);
    mostrarPaginas(pagina, POR_PAGINA, total, carregar);
  } catch (e) { if (minha === consulta) tratarErro(e); }
}

$('.abas').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { aba = b.dataset.aba; carregar(); } });
$('#lista').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  try {
    await ocupar(b, 'Salvando…', () => alterar('avaliacoes', b.dataset.id, { status: b.dataset.status }));
    recado(BOTOES[b.dataset.status].feito);
    await carregar(paginaAtual);
  } catch (erro) { tratarErro(erro); }
});

abrirPortal(() => carregar());
