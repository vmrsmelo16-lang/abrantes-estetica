// Gestão dos pedidos de vaga.
import { abrirPortal, tratarErro } from './auth.js';
import { lerPagina, alterar } from './api.js';
import { SITUACOES, mostrarPaginas } from './admin-common.js';
import { $, html, pintar, avisar, recado, telefone, linkWhatsapp, dataLonga, quando } from './ui.js';

const POR_PAGINA = 50;
let consulta = 0;
let paginaAtual = 1;

async function carregar(pagina = 1) {
  const minha = ++consulta;
  paginaAtual = pagina;
  avisar($('#erro'), '');
  const s = $('#situacao').value;
  const filtro = s === 'ativas' ? '&status=in.(aguardando,contatada)' : s ? `&status=eq.${s}` : '';
  try {
    const { itens, total } = await lerPagina(
      `lista_espera?select=id,nome,whatsapp,data_desejada,preferencia,status,criado_em,procedimentos(nome)${filtro}&order=data_desejada${s === 'ativas' ? '' : '.desc'},criado_em,id`,
      (pagina - 1) * POR_PAGINA, POR_PAGINA);
    if (minha !== consulta) return;
    if (!itens.length && pagina > 1) { carregar(pagina - 1); return; }
    $('#total').textContent = total === 1 ? '1 pedido' : `${total} pedidos`;
    pintar($('#lista'), itens.length ? itens.map((p) => {
      const texto = `Olá, ${p.nome.split(' ')[0]}! Aqui é da Abrantes Estética. Surgiu uma vaga para ${p.procedimentos.nome} em ${dataLonga(p.data_desejada)}. Você ainda tem interesse?`;
      return html`<li class="pedido">
        <div><h2>${p.nome}</h2>
          <p><b>${p.procedimentos.nome}</b>, ${dataLonga(p.data_desejada)}${p.preferencia ? `, ${p.preferencia}` : ''}</p>
          <p>${telefone(p.whatsapp)}, pediu em ${quando(p.criado_em)}</p></div>
        <div class="campo"><label class="so-leitor" for="s-${p.id}">Situação de ${p.nome}</label>
          <select id="s-${p.id}" data-id="${p.id}" data-antes="${p.status}">${['aguardando', 'contatada', 'agendada', 'encerrada'].map((x) =>
            html`<option value="${x}" ${x === p.status ? html`selected` : ''}>${SITUACOES[x]}</option>`)}</select></div>
        <a class="botao claro curto" href="${linkWhatsapp(p.whatsapp, texto)}" target="_blank" rel="noopener">Chamar no WhatsApp</a></li>`;
    }) : html`<li class="vazio">Nenhum pedido aqui.</li>`);
    mostrarPaginas(pagina, POR_PAGINA, total, carregar);
  } catch (e) { if (minha === consulta) tratarErro(e); }
}

$('#situacao').addEventListener('change', () => carregar());
$('#filtros').addEventListener('submit', (e) => e.preventDefault());
$('#lista').addEventListener('change', async (evento) => {
  const campo = evento.target.closest('select');
  if (!campo) return;
  campo.disabled = true;
  try {
    await alterar('lista_espera', campo.dataset.id, { status: campo.value });
    recado(`Pedido marcado como ${SITUACOES[campo.value].toLowerCase()}.`);
    await carregar(paginaAtual);
  } catch (e) {
    campo.value = campo.dataset.antes;
    campo.disabled = false;
    tratarErro(e);
  }
});

abrirPortal(() => carregar());
