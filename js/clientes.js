// Contatos, observações e atendimentos de cada cliente.
import { abrirPortal, tratarErro } from './auth.js';
import { ler, lerPagina, alterar } from './api.js';
import { tabelaAgendamentos, mostrarPaginas } from './admin-common.js';
import { $, $$, html, pintar, avisar, ocupar, recado, telefone, linkWhatsapp, quando } from './ui.js';

const POR_PAGINA = 50;
let consulta = 0;
let clientes = [];
let aberta = null;

function filtroBusca() {
  // Tira os sinais que a API usa na sintaxe dos filtros.
  const termo = $('#termo').value.trim().replace(/[,()*"\\%:]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!termo) return '';
  const numeros = $('#termo').value.replace(/\D/g, '');
  const partes = [`nome.ilike."*${termo}*"`];
  if (numeros.length >= 3) partes.push(`whatsapp.like.*${numeros}*`);
  return `&or=${encodeURIComponent(`(${partes.join(',')})`)}`;
}

async function carregar(pagina = 1) {
  const minha = ++consulta;
  avisar($('#erro'), '');
  try {
    const { itens, total } = await lerPagina(`clientes?select=id,nome,whatsapp,observacoes,criado_em${filtroBusca()}&order=nome,id`,
      (pagina - 1) * POR_PAGINA, POR_PAGINA);
    if (minha !== consulta) return;
    clientes = itens;
    $('#total').textContent = total === 1 ? '1 cliente' : `${total} clientes`;
    pintar($('#lista'), itens.map((c) => html`<li><button type="button" data-id="${c.id}" ${c.id === aberta ? html`aria-current="true"` : ''}>
      <strong>${c.nome}</strong>${telefone(c.whatsapp)}</button></li>`));
    mostrarPaginas(pagina, POR_PAGINA, total, carregar);
  } catch (e) { if (minha === consulta) tratarErro(e); }
}

async function abrirFicha(id) {
  const c = clientes.find((x) => x.id === id);
  if (!c) return;
  aberta = id;
  $$('#lista button').forEach((b) => (b.dataset.id === id ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
  const ficha = $('#ficha');
  pintar(ficha, html`<h2>${c.nome}</h2>
    <p class="contato-cliente"><a href="${linkWhatsapp(c.whatsapp)}" target="_blank" rel="noopener">WhatsApp ${telefone(c.whatsapp)}</a><span>Cadastro em ${quando(c.criado_em)}</span></p>
    <form novalidate>
      <div class="campo"><label for="f-nome">Nome</label><input id="f-nome" maxlength="100" value="${c.nome}"></div>
      <div class="campo"><label for="f-obs">Observações</label><textarea id="f-obs" maxlength="1000">${c.observacoes}</textarea>
        <small>Use só para combinados do atendimento. Não anote dados de saúde nem prontuário.</small></div>
      <p class="aviso erro" role="alert" hidden></p>
      <div><button class="botao curto">Salvar ficha</button></div>
    </form>
    <h3>Atendimentos</h3><div id="f-atendimentos"><p class="vazio">Carregando…</p></div>`);
  if (matchMedia('(max-width: 820px)').matches) { ficha.focus({ preventScroll: true }); ficha.scrollIntoView(); }

  $('form', ficha).addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const erro = $('.aviso', ficha);
    const campos = { nome: $('#f-nome').value.trim().replace(/\s+/g, ' '), observacoes: $('#f-obs').value.trim() };
    if (campos.nome.length < 2) { avisar(erro, 'Informe o nome da cliente.'); return; }
    avisar(erro, '');
    try {
      await ocupar($('.botao', ficha), 'Salvando…', () => alterar('clientes', id, campos));
      Object.assign(c, campos);
      $('h2', ficha).textContent = c.nome;
      const naLista = $(`#lista button[data-id="${id}"] strong`);
      if (naLista) naLista.textContent = c.nome;
      recado('Ficha salva.');
    } catch (e) { tratarErro(e, erro); }
  });

  try {
    const itens = await ler(`agendamentos?select=id,procedimento_nome,preco,data,horario,status,cancelado_por&cliente_id=eq.${id}&order=data.desc,horario.desc&limit=50`);
    if (aberta === id) pintar($('#f-atendimentos'), tabelaAgendamentos(itens, { comCliente: false }));
  } catch (e) { if (aberta === id) { pintar($('#f-atendimentos'), ''); tratarErro(e); } }
}

$('#busca').addEventListener('submit', (e) => { e.preventDefault(); carregar(); });
$('#lista').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) abrirFicha(b.dataset.id); });

abrirPortal(() => carregar());
