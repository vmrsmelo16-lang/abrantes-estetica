// Peças usadas em mais de uma página do portal.
import { html, pintar, $, dataCurta, hora, reais, telefone, linkWhatsapp } from './ui.js';

export const SITUACOES = {
  confirmado: 'Confirmada', concluido: 'Concluída', ausente: 'Ausência', cancelado: 'Cancelada',
  aguardando: 'Aguardando', contatada: 'Contatada', agendada: 'Agendada', encerrada: 'Encerrada',
};
export const selo = (s) => html`<span class="situacao ${s}">${SITUACOES[s] ?? s}</span>`;
export const quemCancelou = (a) => a.status === 'cancelado' && a.cancelado_por
  ? (a.cancelado_por === 'cliente' ? 'pela cliente' : 'pela clínica') : '';

export function tabelaAgendamentos(itens, { comCliente = true } = {}) {
  if (!itens.length) return html`<p class="vazio">Nenhum atendimento encontrado.</p>`;
  return html`<table class="tabela"><thead><tr><th scope="col">Data</th>${comCliente && html`<th scope="col">Cliente</th>`}<th scope="col">Procedimento</th><th scope="col">Valor</th><th scope="col">Situação</th></tr></thead>
  <tbody>${itens.map((a) => html`<tr>
    <td data-nome="Data"><span>${dataCurta(a.data)}, ${hora(a.horario)}</span></td>
    ${comCliente && html`<td data-nome="Cliente"><span><strong>${a.nome_reserva}</strong><br><a href="${linkWhatsapp(a.clientes?.whatsapp)}" target="_blank" rel="noopener">${telefone(a.clientes?.whatsapp)}</a></span></td>`}
    <td data-nome="Procedimento"><span>${a.procedimento_nome}</span></td>
    <td data-nome="Valor"><span>${a.preco == null ? 'Sob consulta' : reais(a.preco)}</span></td>
    <td data-nome="Situação"><span>${selo(a.status)} ${quemCancelou(a)}</span></td></tr>`)}</tbody></table>`;
}

export function mostrarPaginas(pagina, porPagina, total, mudar) {
  const ultima = Math.max(1, Math.ceil(total / porPagina));
  const caixa = $('#paginas');
  if (ultima === 1) { pintar(caixa, ''); return; }
  pintar(caixa, html`<button type="button" class="botao claro curto" data-ir="${pagina - 1}" ${pagina <= 1 ? html`disabled` : ''}>Anterior</button>
    <span>Página ${pagina} de ${ultima}</span>
    <button type="button" class="botao claro curto" data-ir="${pagina + 1}" ${pagina >= ultima ? html`disabled` : ''}>Próxima</button>`);
  caixa.onclick = (e) => { const ir = e.target.closest('[data-ir]')?.dataset.ir; if (ir) mudar(Number(ir)); };
}
