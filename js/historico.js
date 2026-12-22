// Histórico com filtros por data e situação, 50 registros por página.
import { abrirPortal, tratarErro } from './auth.js';
import { lerPagina } from './api.js';
import { tabelaAgendamentos, mostrarPaginas } from './admin-common.js';
import { $, pintar, avisar, dataValida } from './ui.js';

const POR_PAGINA = 50;
let consulta = 0;

async function carregar(pagina = 1) {
  const minha = ++consulta;
  const de = $('#de').value, ate = $('#ate').value, situacao = $('#situacao').value;
  if (de && ate && de > ate) { avisar($('#erro'), 'A data inicial precisa ser antes da final.'); return; }
  avisar($('#erro'), '');
  const filtros = [dataValida(de) && `data=gte.${de}`, dataValida(ate) && `data=lte.${ate}`, situacao && `status=eq.${situacao}`]
    .filter(Boolean).map((f) => `&${f}`).join('');
  try {
    const { itens, total } = await lerPagina(
      `agendamentos?select=id,nome_reserva,procedimento_nome,preco,data,horario,status,cancelado_por,clientes(whatsapp)${filtros}&order=data.desc,horario.desc,id`,
      (pagina - 1) * POR_PAGINA, POR_PAGINA);
    if (minha !== consulta) return;
    $('#total').textContent = total === 1 ? '1 registro' : `${total} registros`;
    pintar($('#lista'), tabelaAgendamentos(itens));
    mostrarPaginas(pagina, POR_PAGINA, total, (p) => { carregar(p); scrollTo(0, 0); });
  } catch (e) { if (minha === consulta) tratarErro(e); }
}

$('#filtros').addEventListener('submit', (e) => { e.preventDefault(); carregar(); });
$('#filtros').addEventListener('reset', () => setTimeout(carregar));

abrirPortal(() => carregar());
