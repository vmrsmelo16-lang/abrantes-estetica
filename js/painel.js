// Agenda do dia e valores dos procedimentos.
import { abrirPortal, tratarErro } from './auth.js';
import { ler, alterar, rpcGestora } from './api.js';
import { selo, quemCancelou } from './admin-common.js';
import { diaPedido, esquecerDiaPedido, ouvirAvisos, mostrarAvisos } from './avisos.js';
import {
  $, html, pintar, HORARIOS, agoraBrasilia, jaPassou, somarDias, dataValida, dataLonga, dataCurta, hora,
  reais, lerReais, telefone, linkWhatsapp, confirmar, ocupar, recado, avisar,
} from './ui.js';

let dia = diaPedido() ?? agoraBrasilia().data;
let reservas = [];
let consulta = 0;

const ACOES = {
  concluido: { botao: 'Concluir', feito: 'Atendimento concluído.' },
  ausente: { botao: 'Marcar ausência', titulo: 'Marcar ausência?', texto: 'A cliente não compareceu. Não dá para desfazer.', feito: 'Ausência marcada.' },
  cancelado: { botao: 'Cancelar', titulo: 'Cancelar esta reserva?', texto: 'O horário volta a ficar livre no site. A cliente não é avisada automaticamente e não dá para desfazer.', feito: 'Reserva cancelada.' },
};

function cartao(r) {
  const passou = jaPassou(r.data, r.horario);
  const saudacao = `Olá, ${r.nome_reserva.split(' ')[0]}! Aqui é da Abrantes Estética. Sobre sua reserva de ${r.procedimento_nome} em ${dataCurta(r.data)}, às ${hora(r.horario)}:`;
  return html`<article class="reserva">
    <div class="reserva-topo"><h3>${r.nome_reserva}</h3>${selo(r.status)}</div>
    <p>${r.procedimento_nome}, ${r.duracao_min} min, ${r.preco == null ? 'valor sob consulta' : reais(r.preco)}</p>
    <p><a href="${linkWhatsapp(r.clientes.whatsapp, saudacao)}" target="_blank" rel="noopener">WhatsApp ${telefone(r.clientes.whatsapp)}</a></p>
    ${r.clientes.observacoes && html`<p><b>Observações:</b> ${r.clientes.observacoes}</p>`}
    <div class="acoes">
      ${r.status === 'confirmado' && passou && html`<button type="button" class="botao curto" data-mudar="concluido" data-id="${r.id}">Concluir</button>
        <button type="button" class="botao claro curto" data-mudar="ausente" data-id="${r.id}">Marcar ausência</button>`}
      ${r.status === 'confirmado' && html`<button type="button" class="elo" data-mudar="cancelado" data-id="${r.id}">Cancelar</button>`}
      ${['confirmado', 'concluido'].includes(r.status) && html`<button type="button" class="elo" data-codigo="${r.id}">Ver número e código</button>`}
    </div></article>`;
}

function mostrarAgenda() {
  const ativas = reservas.filter((r) => r.status !== 'cancelado');
  const canceladas = reservas.filter((r) => r.status === 'cancelado');
  $('#titulo-dia').textContent = dataLonga(dia);
  $('#dia').value = dia;
  const comValor = ativas.filter((r) => r.preco != null && r.status !== 'ausente');
  const soma = comValor.reduce((t, r) => t + Number(r.preco), 0);
  $('#resumo-dia').textContent = !ativas.length ? 'Nenhuma reserva neste dia.'
    : `${ativas.length} ${ativas.length === 1 ? 'reserva' : 'reservas'}${soma ? `, ${reais(soma)} no dia` : ''}`;
  pintar($('#agenda'), HORARIOS.map((h) => {
    const doHorario = ativas.filter((r) => hora(r.horario) === h);
    return html`<li class="vaga ${doHorario.length ? 'cheia' : ''}"><time datetime="${dia}T${h}">${h}</time><i aria-hidden="true"></i>
      ${doHorario.length ? html`<div>${doHorario.map(cartao)}</div>` : html`<p>${jaPassou(dia, h) ? 'Sem atendimento' : 'Livre'}</p>`}</li>`;
  }));
  $('#canceladas').hidden = !canceladas.length;
  pintar($('#canceladas'), html`<h2>Canceladas neste dia</h2><ul>${canceladas.map((r) =>
    html`<li>${hora(r.horario)}, ${r.nome_reserva}, ${r.procedimento_nome} (${quemCancelou(r)})</li>`)}</ul>`);
}

async function carregarDia(novoDia = dia) {
  const minha = ++consulta;
  dia = novoDia;
  avisar($('#erro'), '');
  try {
    const lista = await ler(`agendamentos?select=id,nome_reserva,procedimento_nome,duracao_min,preco,data,horario,status,cancelado_por,clientes(whatsapp,observacoes)&data=eq.${dia}&order=horario,criado_em`);
    if (minha !== consulta) return;
    reservas = lista;
    mostrarAgenda();
  } catch (e) { if (minha === consulta) tratarErro(e); }
}

$('#agenda').addEventListener('click', async (evento) => {
  const botao = evento.target.closest('button');
  if (!botao) return;
  const { mudar, id, codigo } = botao.dataset;
  try {
    if (mudar) {
      const a = ACOES[mudar];
      if (a.titulo && !await confirmar({ titulo: a.titulo, texto: a.texto, acao: a.botao === 'Cancelar' ? 'Cancelar reserva' : a.botao })) return;
      await ocupar(botao, 'Salvando…', () => rpcGestora('gestora_atualizar_agendamento', { p_id: id, p_status: mudar }));
      recado(a.feito);
      await carregarDia();
    }
    if (codigo) {
      const valor = await ocupar(botao, 'Buscando…', () => rpcGestora('gestora_codigo_reserva', { p_id: codigo }));
      const p = document.createElement('p');
      pintar(p, html`Número: <span class="codigo">${codigo}</span><br>Código: <span class="codigo">${valor}</span><br>Confirme quem é a cliente antes de informar.`);
      botao.closest('.reserva').append(p);
      botao.remove();
    }
  } catch (e) { tratarErro(e); $('#erro').scrollIntoView({ block: 'center' }); }
});

$('#dia-antes').addEventListener('click', () => carregarDia(somarDias(dia, -1)));
$('#dia-depois').addEventListener('click', () => carregarDia(somarDias(dia, 1)));
$('#dia-hoje').addEventListener('click', () => carregarDia(agoraBrasilia().data));
$('#dia').addEventListener('change', (e) => { if (dataValida(e.target.value)) carregarDia(e.target.value); });

/* ---------- valores ---------- */

async function carregarValores() {
  const lista = await ler('procedimentos?select=id,nome,duracao_min,preco,ativo&order=ordem,nome');
  pintar($('#valores'), lista.map((p) => html`<form class="valor" data-id="${p.id}" novalidate>
    <div><strong>${p.nome}</strong>${p.duracao_min} minutos</div>
    <div class="campo"><label class="so-leitor" for="preco-${p.id}">Valor de ${p.nome}</label>
      <input id="preco-${p.id}" name="preco" inputmode="decimal" placeholder="Sob consulta" value="${p.preco == null ? '' : reais(p.preco).replace(/^R\$\s*/, '')}"></div>
    <label class="marcar"><input type="checkbox" name="ativo" ${p.ativo ? html`checked` : ''}><span>Aceitar reservas</span></label>
    <button class="botao claro curto">Salvar</button></form>`));
}

$('#valores').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const form = evento.target;
  const preco = lerReais(form.preco.value);
  if (Number.isNaN(preco) || preco > 99999999) { recado('Digite o valor só com números, como 120 ou 120,50.'); form.preco.focus(); return; }
  try {
    await ocupar($('button', form), 'Salvando…', () => alterar('procedimentos', form.dataset.id, { preco, ativo: form.ativo.checked }));
    recado('Procedimento salvo.');
  } catch (e) { if (e.status === 401) tratarErro(e); else recado(e.message); }
});

/* ---------- avisos de reserva ---------- */

ouvirAvisos({
  abrir: (d) => carregarDia(d),
  atualizar: (d) => { if (d === dia) carregarDia(); },
});

async function iniciarAvisos() {
  try { await mostrarAvisos(); } catch (e) {
    if (e.status === 401) throw e;
    pintar($('#avisos'), html`<p>Não foi possível ver a situação dos avisos agora. Atualize a página para tentar de novo.</p>`);
  }
}

abrirPortal(() => {
  esquecerDiaPedido();
  return Promise.all([carregarDia(), carregarValores(), iniciarAvisos()]);
});
