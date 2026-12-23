# Testes antes de abrir ao público

Use dados fictícios e apague-os no final. Faça os testes no celular e no computador.

## Banco

- [ ] `sql/03-verificacoes.sql` mostra `ok` em todas as linhas.

## Site

- [ ] Os três procedimentos aparecem com duração e valor.
- [ ] Reservar um horário mostra "Reserva confirmada", com número e código.
- [ ] O comprovante baixado abre e traz os mesmos dados.
- [ ] O horário reservado aparece como "reservado" em outro celular.
- [ ] Reservar o mesmo horário em dois aparelhos ao mesmo tempo: só um consegue.
- [ ] Cancelar com código errado não funciona; com o certo, o horário volta a ficar livre.
- [ ] Entrar na lista de espera mostra a confirmação.
- [ ] Avaliar antes de o atendimento ser concluído é recusado.

## Portal

- [ ] Abrir `painel.html` sem entrar leva para `gestor.html`.
- [ ] Senha errada é recusada.
- [ ] Uma conta do Auth que não está em `gestores` é recusada.
- [ ] A reserva de teste aparece na agenda do dia certo.
- [ ] Concluir e marcar ausência só aparecem depois do início do horário.
- [ ] Mudar um valor aparece no site depois de atualizar a página.
- [ ] A avaliação de teste só aparece no site depois de aprovada, e some ao ocultar.
- [ ] O histórico filtra por data e situação.
- [ ] Sair leva para a entrada; voltar no navegador não mostra a agenda.

## Expediente e folgas

- [ ] O domingo aparece riscado no site e não aceita reserva.
- [ ] O sábado mostra só 09:00 e 10:30.
- [ ] Fechar um horário na agenda faz ele sumir do site; abrir devolve.
- [ ] Fechar um período aparece em "Folgas e férias", com a opção de voltar ao normal.

## Avisos no celular

- [ ] Ativar no celular da gestora e receber o aviso de teste com o portal fechado.
- [ ] Reservar pelo site em outro aparelho: o aviso chega com nome, procedimento, dia e hora certos.
- [ ] Cancelar pelo site com o número e o código: chega "Reserva cancelada".
- [ ] Cancelar pelo portal: nenhum aviso chega.
- [ ] Tocar no aviso abre a agenda no dia da reserva.
- [ ] Com a agenda aberta no dia, a reserva nova aparece sem atualizar a página.
- [ ] Desativar e reservar de novo: nenhum aviso chega.

## Conteúdo

- [ ] WhatsApp, endereço e Instagram conferidos (toque nos links).
- [ ] Autorização de uso de imagem confirmada.
- [ ] Texto de privacidade revisado pela responsável.

## Limpeza

No SQL Editor, com o site ainda não divulgado, isto apaga **todas** as reservas, clientes, pedidos e avaliações:

```sql
truncate public.avaliacoes, public.agendamentos, public.lista_espera, public.clientes;
```
