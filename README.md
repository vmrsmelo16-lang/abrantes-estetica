# Abrantes Estética

Site com agendamento on-line e Portal do Gestor, em **HTML, CSS e JavaScript puro**, com Supabase (Auth e PostgreSQL). Não usa npm, framework nem compilação.

Esta versão foi reconstruída a partir da especificação recuperada, porque os arquivos originais do sistema não foram encontrados.

## Como colocar no ar

1. Crie um projeto no [Supabase](https://supabase.com/), de preferência na região de São Paulo.
2. No **SQL Editor**, cole e execute **sql/01-schema.sql inteiro**, uma única vez, em um projeto novo. Se algo falhar, nada fica pela metade.
3. Em **Authentication → Users**, crie a conta da gestora com e-mail confirmado e senha forte. Nas configurações de Auth, desative novos cadastros.
4. Copie o UID da conta, cole em **sql/02-primeira-gestora.sql** e execute.
5. Execute **sql/03-verificacoes.sql**. Todas as linhas devem mostrar `ok`.
   Execute também **sql/05-expediente.sql**, que define os dias e horários de atendimento.
6. Abra **js/config.js** e preencha a URL do projeto e a chave **publishable** (`sb_publishable_...`). **Nunca use secret, service_role, senha do banco ou token administrativo.**
7. No mesmo arquivo, preencha WhatsApp (país + DDD + número, por exemplo `5531999999999`), endereço e, se quiser, Instagram. Enquanto estiverem vazios, o site diz que o endereço virá em breve e não mostra contato inventado.
8. Publique `*.html`, `css/`, `js/`, `assets/`, `sw.js`, `site.webmanifest` e `portal.webmanifest` em uma hospedagem estática com HTTPS (GitHub Pages, Netlify, Cloudflare Pages). As pastas `sql/` e `supabase/` e os guias não precisam ir junto.
9. Instale os avisos no celular da gestora (próxima seção).
10. Siga o **TESTES.md** antes de divulgar o link.

Para ver no computador antes de publicar: dentro da pasta, rode `python -m http.server 8000` e abra `http://localhost:8000`. Abrir por duplo clique não funciona, porque os módulos JavaScript precisam de HTTP.

Sem as chaves, o site mostra o visual e os procedimentos iniciais e avisa que o agendamento ainda não está disponível. Nada é salvo de mentira.

## Aplicativos na tela do celular

O site e o portal podem ser instalados sem loja de aplicativos, cada um com seu ícone:

- **Abrantes** (cliente): flor de lótus do logo sobre cetim rosa. O botão "Colocar no meu celular" fica no site.
- **Gestora** (portal): flor de lótus sobre fundo vinho.

Os ícones são `assets/icone-cliente-*.png` e `assets/icone-gestora-*.png`. No iPhone, um ícone já instalado não muda sozinho: é preciso remover e adicionar de novo. No portal, isso exige ativar os avisos outra vez.

## Avisos no celular

A cada reserva feita no site, e quando a cliente desmarca, a gestora recebe uma notificação com o primeiro nome da cliente, o procedimento, o dia e a hora. Chega com o portal fechado. Tocar nela abre a agenda no dia da reserva; se a sessão tiver terminado, ela entra e cai no mesmo dia.

**Instalar, uma vez:**

1. No Supabase, em **Edge Functions**, crie a função `avisar-gestora` com o conteúdo de `supabase/functions/avisar-gestora/index.ts` e **desative "Verify JWT"**. A função confere um número secreto que só o banco conhece e que vale uma vez.
2. Em **sql/04-avisos.sql**, troque `SEU-PROJETO` pelo código do projeto e execute o arquivo inteiro.
3. Execute a conferência que está no final do mesmo arquivo.
4. Execute **sql/06-aviso-cancelamento.sql**, que acrescenta o aviso de cancelamento.

**Ativar em cada aparelho:** entre no portal, vá até "Avisos no celular", toque em **Ativar avisos neste aparelho**, permita e envie um aviso de teste.

- **Android:** use o Chrome.
- **iPhone:** precisa do iOS 16.4 ou mais novo e do portal na Tela de Início (Compartilhar → Adicionar à Tela de Início). Ative abrindo por esse ícone.

Se o aviso falhar, a reserva continua valendo: a agenda é sempre a referência. O modo silencioso, o Não Perturbe e a economia de bateria do celular podem atrasar ou calar o aviso. O texto vai cifrado até o aparelho; as chaves de envio são criadas pela função e ficam só no banco.

## Arquivos

```text
abrantes-estetica/
├── index.html             Site público e formulários
├── gestor.html            Entrada do portal
├── painel.html            Agenda do dia e valores dos procedimentos
├── historico.html         Histórico com filtros e paginação
├── clientes.html          Contatos, observações e atendimentos
├── lista-espera.html      Pedidos de vaga
├── avaliacoes.html        Aprovação e ocultação de avaliações
├── sw.js                  Recebe os avisos com o portal fechado
├── site.webmanifest       Instala o site da cliente na tela do celular
├── portal.webmanifest     Instala o portal da gestora na tela do celular
├── css/                   base.css, admin.css e um arquivo por página
├── js/
│   ├── config.js          Único lugar das configurações públicas
│   ├── api.js             REST, autenticação e renovação da sessão
│   ├── auth.js            Verificação da gestora em cada página
│   ├── ui.js              Formatação, grade de horários e utilitários
│   ├── avisos.js          Ativar, testar e desativar avisos
│   ├── instalar.js        Botão que coloca o site na tela do celular
│   ├── admin-common.js    Tabela de atendimentos e paginação
│   └── ...                Um arquivo por página
├── assets/                Ícone, fontes (licença OFL) e fotos otimizadas
├── sql/01-schema.sql      Tabelas, índices, permissões, RLS e funções
├── sql/02-primeira-gestora.sql
├── sql/03-verificacoes.sql
├── sql/04-avisos.sql      Fila e permissões dos avisos
├── sql/06-aviso-cancelamento.sql  Aviso quando a cliente desmarca
├── sql/05-expediente.sql  Dias e horários de atendimento, folgas e férias
├── supabase/functions/avisar-gestora/index.ts   Envia o aviso ao celular
└── TESTES.md
```

## Como funciona

- **Agendamento:** nome, WhatsApp, procedimento, data e horário, de hoje até 180 dias, no horário de Brasília. Grade fixa: 09:00, 10:30, 13:00, 15:30 e 17:00.
- **Expediente:** segunda a sexta com a grade inteira, sábado com entradas às 09:00 e 10:30 (até as 13h) e domingo fechado. A semana normal fica na tabela `private.expediente`.
- **Folgas, férias e feriados:** a gestora fecha ou abre horários, dias e períodos em Agenda. Reservas já feitas continuam valendo. O dia 25/12/2026 e o 01/01/2027 já saem fechados.
- **Confirmação:** imediata, com número da reserva e código privado. O comprovante pode ser baixado ou copiado. A gestora recebe um aviso no celular. Não há pagamento nem envio automático de WhatsApp, e-mail ou SMS para a cliente.
- **Conflito:** o banco impede duas reservas confirmadas na mesma vaga, mesmo com cliques simultâneos.
- **Cancelamento:** a cliente usa número e código, até o início do horário. A gestora cancela pelo painel. A vaga é liberada e o registro continua no histórico. Reserva encerrada não é reativada.
- **Atendimento:** a gestora conclui ou marca ausência depois do início do horário.
- **Clientes:** cadastro automático pelo WhatsApp. Uma reserva nova não troca o nome já cadastrado; o nome digitado fica na reserva. O site não confirma se o telefone é da pessoa.
- **Lista de espera:** a gestora chama no WhatsApp e atualiza a situação à mão. Marcar como agendada não cria a reserva.
- **Avaliações:** uma por atendimento concluído, com número e código. Entram para revisão; o site mostra até 30 aprovadas, sem identificar a reserva.
- **Procedimentos:** a gestora altera o valor e abre ou fecha para reservas. Valor vazio aparece como "sob consulta". Para criar um procedimento novo, use o Table Editor do Supabase; se quiser foto, salve `assets/img/SLUG-1100.webp` e `SLUG-640.webp` e inclua o slug na lista `FOTOS` de `js/index.js`.
- **Mudar a grade de horários:** altere `HORARIOS` em `js/ui.js`, a regra da coluna `horario` e a lista em `criar_agendamento`, no banco.

## Proteção dos dados

As seis tabelas têm RLS ligada. Visitantes só leem procedimentos ativos e usam funções específicas; não consultam clientes, agenda, espera nem códigos. Uma conta criada no Auth sem cadastro ativo em `gestores` também não vê nada, e ninguém altera `gestores` pelo navegador.

O código privado funciona como senha da reserva: quem tem o número e o código pode cancelar ou avaliar. Ele não vai na URL, não fica salvo no navegador e não sai nas consultas do portal. A gestora vê um código por vez em "Ver número e código"; confirme quem é a cliente antes de informar.

A sessão da gestora vale só para a aba aberta e se renova sozinha.

Há limite de cinco reservas futuras e cinco pedidos de espera ativos por telefone. Isso reduz repetição, mas **não substitui proteção contra robôs**: os telefones não são verificados e não há CAPTCHA.

## Antes de divulgar

- Confirme a autorização da profissional para usar a imagem dela. As fotos de atendimento foram criadas por IA a partir de fotos reais; o rodapé informa que são ilustrativas.
- Confirme com a responsável os procedimentos, as durações e os valores.
- Revise o texto "Como usamos seus dados" (em `index.html`) e defina por quanto tempo os dados ficam guardados. Não há exclusão automática.
- Não use as observações para dados de saúde ou prontuário.

As páginas já trazem uma política de segurança de conteúdo (CSP). Se a hospedagem permitir cabeçalhos, acrescente:

```text
Content-Security-Policy: frame-ancestors 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
```

## Referências

- [RLS no Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Funções](https://supabase.com/docs/guides/database/functions)
- [Chaves de API](https://supabase.com/docs/guides/api/api-keys)
