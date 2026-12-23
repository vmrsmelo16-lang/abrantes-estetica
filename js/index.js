// Site público: procedimentos, reserva, lista de espera, cancelamento e avaliações.
import { CONFIG } from './config.js';
import { configurado, lerPublico, rpcPublica } from './api.js';
import {
  $, $$, html, pintar, HORARIOS, DIAS_NO_FUTURO, agoraBrasilia, jaPassou, somarDias, dataValida,
  dataLonga, dataCurta, mesAno, diaSemana, diaMes, mesCurto, reais, telefone, mascaraTelefone,
  linkWhatsapp, estrelas, avisar, ocupar, recado, prepararJanelas, copiar,
} from './ui.js';
import { prepararInstalacao, instalado } from './instalar.js';

// Mostrados enquanto o banco não estiver configurado.
const INICIAIS = [
  { slug: 'avaliacao-estetica', nome: 'Avaliação Estética', descricao: 'Uma conversa para entender sua pele e planejar seus cuidados.', duracao_min: 30, preco: null },
  { slug: 'limpeza-de-pele', nome: 'Limpeza de Pele', descricao: 'Cuidado para uma pele limpa, renovada e com mais viço.', duracao_min: 60, preco: null },
  { slug: 'massagem-relaxante', nome: 'Massagem Relaxante', descricao: 'Uma pausa para aliviar tensões e cuidar do seu bem-estar.', duracao_min: 60, preco: null },
];
const FOTOS = {}; // as fotos entram depois da autorização da profissional

const hoje = agoraBrasilia().data;
const limite = somarDias(hoje, DIAS_NO_FUTURO);
const escolha = { procedimento: null, data: hoje, horario: null };
let procedimentos = INICIAIS;
let inicioSemana = hoje;
let tocouNoDia = false;
let consulta = 0; // descarta respostas de uma data que já não está na tela
const semAtendimento = new Map(); // data -> true quando a clínica não atende

/* ---------- procedimentos ---------- */

function mostrarProcedimentos() {
  pintar($('#lista-procedimentos'), procedimentos.length ? procedimentos.map((p, i) => html`
    <article class="procedimento ${FOTOS[p.slug] ? '' : 'sem-foto'}">
      ${FOTOS[p.slug] && html`<img src="assets/img/${p.slug}-1100.webp" srcset="assets/img/${p.slug}-640.webp 640w, assets/img/${p.slug}-1100.webp 1100w"
        sizes="(max-width: 820px) 100vw, 40vw" width="1100" height="825" loading="lazy" alt="${FOTOS[p.slug]}">`}
      <div class="procedimento-texto">
        <h3>${p.nome}</h3>
        <p>${p.descricao}</p>
        <dl><div><dt>Duração</dt><dd>${p.duracao_min} minutos</dd></div><div><dt>Valor</dt><dd>${reais(p.preco).replace('Valor sob', 'Sob')}</dd></div></dl>
        <a class="botao claro" href="#agendar" data-escolher="${i}" aria-label="Agendar ${p.nome}">Agendar</a>
      </div>
    </article>`) : html`<p class="vazio">Nenhum procedimento aberto para reserva no momento.</p>`);

  pintar($('#escolha-procedimento'), procedimentos.map((p, i) => html`
    <label class="escolha"><input type="radio" name="procedimento" value="${i}">
      <span><strong>${p.nome}</strong><small>${p.duracao_min} min, ${reais(p.preco).replace('Valor', 'valor')}</small></span></label>`));
  pintar($('#e-procedimento'), [html`<option value="">Escolha</option>`,
    ...procedimentos.map((p, i) => html`<option value="${i}">${p.nome}</option>`)]);
}

function escolherProcedimento(i) {
  escolha.procedimento = procedimentos[i] ?? null;
  const radio = $(`#escolha-procedimento input[value="${i}"]`);
  if (radio) radio.checked = true;
  mostrarResumo();
}

/* ---------- dias e horários ---------- */

function mostrarSemana() {
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(inicioSemana, i)).filter((d) => d <= limite);
  pintar($('#dias'), dias.map((d) => html`<button type="button" class="dia ${semAtendimento.get(d) ? 'sem-atendimento' : ''}" data-dia="${d}" aria-pressed="${d === escolha.data}"
    aria-label="${dataLonga(d)}${semAtendimento.get(d) ? ', sem atendimento' : ''}">
    <span>${d === hoje ? 'hoje' : diaSemana(d)}</span><b>${diaMes(d)}</b><span>${mesCurto(d)}</span></button>`));
  $('#semana-antes').disabled = inicioSemana <= hoje;
  $('#semana-depois').disabled = somarDias(inicioSemana, 7) > limite;
  $('#data').value = escolha.data;
  if (configurado && dias.some((d) => !semAtendimento.has(d))) marcarFechados(dias);
}

async function marcarFechados(dias) {
  try {
    const fechados = new Set((await rpcPublica('dias_sem_atendimento', { p_de: dias[0], p_ate: dias.at(-1) })).map((x) => x.data));
    dias.forEach((d) => semAtendimento.set(d, fechados.has(d)));
    for (const b of $$('.dia')) {
      if (!semAtendimento.get(b.dataset.dia)) continue;
      b.classList.add('sem-atendimento');
      b.setAttribute('aria-label', `${dataLonga(b.dataset.dia)}, sem atendimento`);
    }
  } catch { /* o calendário continua; o horário é conferido ao escolher o dia */ }
}

function escolherData(data) {
  if (!dataValida(data) || data < hoje || data > limite) {
    avisar($('#erro-agendar'), 'Escolha uma data entre hoje e os próximos 180 dias.');
    $('#data').value = escolha.data;
    return;
  }
  avisar($('#erro-agendar'), '');
  escolha.data = data;
  escolha.horario = null;
  if (data < inicioSemana || data > somarDias(inicioSemana, 6)) inicioSemana = data;
  mostrarSemana();
  mostrarHorarios();
  mostrarResumo();
}

async function mostrarHorarios() {
  const fio = $('#horarios');
  const minha = ++consulta;
  $('#data-escolhida').textContent = dataLonga(escolha.data);
  let situacoes = Object.fromEntries(HORARIOS.map((h) => [h, 'livre']));
  if (configurado) {
    fio.setAttribute('aria-busy', 'true');
    try {
      situacoes = Object.fromEntries((await rpcPublica('horarios_do_dia', { p_data: escolha.data })).map((x) => [x.horario, x.situacao]));
    } catch (e) {
      if (minha !== consulta) return;
      fio.className = 'fio mensagem';
      pintar(fio, html`<p class="aviso erro">${e.message} <button type="button" class="elo" data-recarregar>Tentar de novo</button></p>`);
      return;
    } finally {
      if (minha === consulta) fio.removeAttribute('aria-busy');
    }
    if (minha !== consulta) return;
  }
  const doDia = HORARIOS.filter((h) => situacoes[h] !== 'fechado'); // fora do expediente nem aparece
  const estado = (h) => situacoes[h] === 'reservado' ? 'reservado' : jaPassou(escolha.data, h) ? 'já passou' : '';
  if (escolha.horario && (!doDia.includes(escolha.horario) || estado(escolha.horario))) escolha.horario = null;
  if (!doDia.length) {
    fio.className = 'fio mensagem';
    pintar(fio, html`<p class="aviso neutro">A clínica não atende neste dia. Escolha outra data.</p>`);
  } else if (doDia.every((h) => estado(h))) {
    fio.className = 'fio mensagem';
    pintar(fio, html`<p class="aviso neutro">Não há mais horários neste dia. Escolha outra data ou entre na lista de espera.</p>`);
  } else {
    fio.className = 'fio';
    fio.style.setProperty('--n', doDia.length);
    pintar(fio, doDia.map((h) => html`<button type="button" class="conta" data-horario="${h}" aria-pressed="${h === escolha.horario}" ${estado(h) || !configurado ? html`disabled` : ''}>
      <i aria-hidden="true"></i>${h}<small>${estado(h) || (configurado ? 'livre' : '')}</small></button>`));
  }
  mostrarResumo();
}

function mostrarResumo() {
  const { procedimento: p, data, horario } = escolha;
  $('#resumo').textContent = p && horario ? `${p.nome}, ${dataLonga(data)}, às ${horario}` : '';
}

/* ---------- reserva ---------- */

const soNumeros = (t) => t.replace(/\D/g, '');
const telefoneCompleto = (t) => /^(55)?[1-9]{2}\d{8,9}$/.test(soNumeros(t));

function faltaNaReserva() {
  if (!escolha.procedimento) return ['Escolha o procedimento.', $('#escolha-procedimento input')];
  if (!escolha.horario) return ['Escolha um horário livre.', $('.conta:not(:disabled)')];
  if ($('#nome').value.trim().length < 2) return ['Informe seu nome.', $('#nome')];
  if (!telefoneCompleto($('#whatsapp').value)) return ['Confira o WhatsApp: informe o DDD e o número.', $('#whatsapp')];
  if (!$('#consentimento').checked) return ['Para reservar, autorize o uso do nome e do WhatsApp.', $('#consentimento')];
  return null;
}

async function reservar(evento) {
  evento.preventDefault();
  const erro = $('#erro-agendar');
  const falta = faltaNaReserva();
  if (falta) { avisar(erro, falta[0]); falta[1]?.focus(); return; }
  avisar(erro, '');
  await ocupar($('#confirmar'), 'Confirmando…', async () => {
    try {
      const r = await rpcPublica('criar_agendamento', {
        p_nome: $('#nome').value, p_whatsapp: $('#whatsapp').value, p_procedimento_id: escolha.procedimento.id,
        p_data: escolha.data, p_horario: escolha.horario, p_consentimento: true,
      });
      mostrarComprovante(r);
    } catch (e) {
      avisar(erro, e.message);
      if (['HORARIO_OCUPADO', 'HORARIO_PASSOU', 'HORARIO_FECHADO'].includes(e.motivo)) { escolha.horario = null; mostrarHorarios(); }
    }
  });
}

function textoComprovante(r) {
  return [
    'ABRANTES ESTÉTICA', 'Comprovante de reserva', '',
    `Nome: ${r.nome}`, `Procedimento: ${r.procedimento} (${r.duracao_min} minutos)`, `Valor: ${r.preco == null ? 'sob consulta' : reais(r.preco)}`,
    `Data: ${dataLonga(r.data)} (${dataCurta(r.data)})`, `Horário: ${r.horario} (horário de Brasília)`,
    CONFIG.ENDERECO ? `Endereço: ${CONFIG.ENDERECO}` : null, '',
    `Número da reserva: ${r.id}`, `Código privado: ${r.codigo}`, '',
    'Guarde este comprovante. Quem tem o número e o código pode cancelar ou avaliar a reserva.',
  ].filter((l) => l !== null).join('\r\n');
}

function mostrarComprovante(r) {
  const caixa = $('#comprovante');
  pintar(caixa, html`
    <h3>Reserva confirmada</h3>
    <dl>
      <div><dt>Procedimento</dt><dd>${r.procedimento}, ${r.duracao_min} minutos</dd></div>
      <div><dt>Quando</dt><dd>${dataLonga(r.data)}, às ${r.horario}</dd></div>
      <div><dt>Nome</dt><dd>${r.nome}</dd></div>
      <div><dt>Valor</dt><dd>${r.preco == null ? 'Sob consulta' : reais(r.preco)}</dd></div>
      <div class="guardar">
        <div><dt>Código privado</dt><dd class="codigo">${r.codigo}</dd></div>
        <div><dt>Número da reserva</dt><dd>${r.id}</dd></div>
        <p>Guarde estes dados agora. Eles não ficam salvos no site e são necessários para cancelar ou avaliar.</p>
        <div class="acoes"><button type="button" class="botao" data-baixar>Baixar comprovante</button><button type="button" class="botao claro" data-copiar>Copiar</button></div>
      </div>
    </dl>
    <div><button type="button" class="elo" data-nova>Fazer outra reserva</button></div>`);
  $('#form-agendar').hidden = true;
  caixa.hidden = false;
  caixa.focus({ preventScroll: true });
  $('#agendar').scrollIntoView();

  $('[data-baixar]', caixa).onclick = async () => {
    // No aplicativo instalado não há pasta de downloads: abre "Compartilhar" para salvar ou enviar.
    const arquivo = new File([textoComprovante(r)], `reserva-abrantes-estetica-${r.data}.txt`, { type: 'text/plain' });
    if (instalado && navigator.canShare?.({ files: [arquivo] })) {
      try { await navigator.share({ files: [arquivo] }); } catch (e) { if (e.name !== 'AbortError') recado('Não foi possível compartilhar. Use Copiar.'); }
      return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + textoComprovante(r)], { type: 'text/plain;charset=utf-8' }));
    link.download = `reserva-abrantes-estetica-${r.data}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };
  $('[data-copiar]', caixa).onclick = async () => recado(await copiar(textoComprovante(r))
    ? 'Comprovante copiado.' : 'Não foi possível copiar. Use o botão Baixar comprovante.');
  $('[data-nova]', caixa).onclick = () => {
    caixa.hidden = true;
    pintar(caixa, '');
    $('#form-agendar').hidden = false;
    $('#consentimento').checked = false;
    escolha.horario = null;
    mostrarHorarios();
  };
}

/* ---------- janelas: espera, cancelamento e avaliação ---------- */

function enviarJanela(form, validar, enviar) {
  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const erro = $('.aviso', form);
    const falta = validar();
    if (falta) { avisar(erro, falta[0]); falta[1]?.focus(); return; }
    avisar(erro, '');
    await ocupar($('.botao:not(.claro)', form), 'Enviando…', async () => {
      try {
        const mensagem = await enviar();
        form.reset();
        form.closest('dialog').close();
        recado(mensagem);
      } catch (e) { avisar(erro, e.message); }
    });
  });
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function faltaIdentificacao(id, codigo) {
  if (!UUID.test($(id).value.trim())) return ['Confira o número da reserva: copie como está no comprovante.', $(id)];
  if ($(codigo).value.replace(/[^0-9a-f]/gi, '').length !== 12) return ['Confira o código privado: são 12 caracteres.', $(codigo)];
  return null;
}

enviarJanela($('#form-espera'), () => {
  const d = $('#e-data').value;
  if (!procedimentos[$('#e-procedimento').value]) return ['Escolha o procedimento.', $('#e-procedimento')];
  if (!dataValida(d) || d < hoje || d > limite) return ['Escolha uma data entre hoje e os próximos 180 dias.', $('#e-data')];
  if ($('#e-nome').value.trim().length < 2) return ['Informe seu nome.', $('#e-nome')];
  if (!telefoneCompleto($('#e-whatsapp').value)) return ['Confira o WhatsApp: informe o DDD e o número.', $('#e-whatsapp')];
  if (!$('#e-consentimento').checked) return ['Para entrar na lista, autorize o contato pelo WhatsApp.', $('#e-consentimento')];
}, async () => {
  await rpcPublica('entrar_lista_espera', {
    p_nome: $('#e-nome').value, p_whatsapp: $('#e-whatsapp').value,
    p_procedimento_id: procedimentos[$('#e-procedimento').value].id,
    p_data: $('#e-data').value, p_preferencia: $('#e-preferencia').value, p_consentimento: true,
  });
  return 'Você entrou na lista de espera.';
});

enviarJanela($('#form-cancelar'), () => faltaIdentificacao('#c-id', '#c-codigo'), async () => {
  await rpcPublica('cancelar_agendamento', { p_id: $('#c-id').value.trim(), p_codigo: $('#c-codigo').value });
  mostrarHorarios();
  return 'Reserva cancelada.';
});

enviarJanela($('#form-avaliar'), () => {
  if (!$('[name=nota]:checked')) return ['Escolha uma nota de 1 a 5.', $('#n5')];
  if ($('#a-comentario').value.trim().length < 3) return ['Conte em poucas palavras como foi.', $('#a-comentario')];
  if ($('#a-nome').value.trim().length < 2) return ['Informe como quer aparecer.', $('#a-nome')];
  return faltaIdentificacao('#a-id', '#a-codigo');
}, async () => {
  await rpcPublica('enviar_avaliacao', {
    p_id: $('#a-id').value.trim(), p_codigo: $('#a-codigo').value, p_nota: Number($('[name=nota]:checked').value),
    p_comentario: $('#a-comentario').value, p_nome: $('#a-nome').value,
  });
  return 'Avaliação enviada. Ela aparece no site depois da aprovação.';
});

function abrirJanela(id) {
  const janela = document.getElementById(id);
  const erro = $('form .aviso', janela);
  if (erro) avisar(erro, configurado ? '' : 'Este serviço on-line ainda não está disponível.');
  const enviar = $('form .botao:not(.claro)', janela);
  if (enviar) enviar.disabled = !configurado;
  if (id === 'janela-espera') {
    $('#e-data').value = escolha.data;
    if (escolha.procedimento) $('#e-procedimento').value = procedimentos.indexOf(escolha.procedimento);
    $('#e-nome').value ||= $('#nome').value;
    $('#e-whatsapp').value ||= $('#whatsapp').value;
  }
  janela.showModal();
}

/* ---------- avaliações e contato ---------- */

async function mostrarAvaliacoes() {
  try {
    const lista = await rpcPublica('avaliacoes_aprovadas');
    if (lista.length) pintar($('#lista-avaliacoes'), html`<div class="depoimentos">${lista.map((a) => html`
      <figure class="depoimento">${estrelas(a.nota)}<blockquote>${a.comentario}</blockquote>
      <figcaption><b>${a.nome}</b>, ${a.procedimento}, ${mesAno(a.mes)}</figcaption></figure>`)}</div>`);
  } catch { /* a seção continua com o texto padrão */ }
}

function mostrarContato() {
  const zap = CONFIG.WHATSAPP.replace(/\D/g, '');
  const insta = CONFIG.INSTAGRAM.replace(/^@/, '').trim();
  pintar($('#contato-dados'), [
    CONFIG.ENDERECO ? html`<p>${CONFIG.ENDERECO}</p>` : html`<p>O endereço da clínica será publicado aqui em breve.</p>`,
    html`<p>${CONFIG.HORARIO || 'Atendimento presencial, com hora marcada.'}</p>`,
    zap && html`<a class="botao" href="${linkWhatsapp(zap, 'Olá! Vim pelo site da Abrantes Estética.')}" target="_blank" rel="noopener">WhatsApp ${telefone(zap)}</a>`,
    insta && html`<a href="https://www.instagram.com/${insta}/" target="_blank" rel="noopener">Instagram @${insta}</a>`,
  ]);
  if (zap) $('#privacidade-contato').textContent = `Para corrigir ou apagar seus dados, fale com a clínica pelo WhatsApp ${telefone(zap)}.`;
}

/* ---------- início ---------- */

document.addEventListener('click', (e) => {
  const alvo = e.target.closest('[data-escolher], [data-dia], [data-horario], [data-abrir], [data-recarregar]');
  if (!alvo) return;
  const d = alvo.dataset;
  if ('escolher' in d) escolherProcedimento(d.escolher);
  if (d.dia) { tocouNoDia = true; escolherData(d.dia); $(`[data-dia="${d.dia}"]`)?.focus(); }
  if (d.horario) {
    escolha.horario = d.horario;
    $$('.conta').forEach((c) => c.setAttribute('aria-pressed', c === alvo));
    mostrarResumo();
  }
  if (d.abrir) abrirJanela(d.abrir);
  if ('recarregar' in d) mostrarHorarios();
});
$('#escolha-procedimento').addEventListener('change', (e) => escolherProcedimento(e.target.value));
$('#data').addEventListener('change', (e) => { if (e.target.value) { tocouNoDia = true; escolherData(e.target.value); } });
$('#semana-antes').addEventListener('click', () => { const a = somarDias(inicioSemana, -7); inicioSemana = a < hoje ? hoje : a; mostrarSemana(); });
$('#semana-depois').addEventListener('click', () => { inicioSemana = somarDias(inicioSemana, 7); mostrarSemana(); });
$('#form-agendar').addEventListener('submit', reservar);
$('.menu').addEventListener('click', (e) => {
  const aberta = $('#navegacao').classList.toggle('aberta');
  e.currentTarget.setAttribute('aria-expanded', aberta);
});
$('#navegacao').addEventListener('click', () => {
  $('#navegacao').classList.remove('aberta');
  $('.menu').setAttribute('aria-expanded', 'false');
});

for (const campo of ['#data', '#e-data']) { $(campo).min = hoje; $(campo).max = limite; }
mascaraTelefone($('#whatsapp'));
mascaraTelefone($('#e-whatsapp'));
prepararJanelas();
prepararInstalacao();
$('#ano').textContent = hoje.slice(0, 4);
mostrarContato();
mostrarProcedimentos();
mostrarSemana();

if (configurado) {
  // Abre no primeiro dia com horário livre, a não ser que a pessoa já tenha escolhido outro.
  rpcPublica('proximo_dia_livre').catch(() => null).then((d) => {
    if (escolha.data === hoje && !tocouNoDia && dataValida(d)) escolherData(d); else mostrarHorarios();
  });
  mostrarAvaliacoes();
  try {
    procedimentos = await lerPublico('procedimentos?select=id,slug,nome,descricao,duracao_min,preco&ativo=is.true&order=ordem,nome');
    mostrarProcedimentos();
    if (escolha.procedimento) { // escolhido antes de a lista chegar
      escolherProcedimento(procedimentos.findIndex((p) => p.slug === escolha.procedimento.slug));
    }
  } catch (e) {
    procedimentos = [];
    pintar($('#escolha-procedimento'), '');
    $('#confirmar').disabled = true;
    avisar($('#aviso-agenda'), `${e.message} Se continuar, atualize a página.`);
  }
} else {
  mostrarHorarios();
  $('#confirmar').disabled = true;
  avisar($('#aviso-agenda'), 'O agendamento on-line ainda não está disponível.', 'neutro');
}
