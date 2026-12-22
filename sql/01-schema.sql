-- =====================================================================
-- Abrantes Estética · Banco de dados (Supabase / PostgreSQL)
-- Execute este arquivo INTEIRO, uma única vez, em um projeto novo.
-- Tudo roda em uma transação: se algo falhar, nada fica pela metade.
-- =====================================================================
begin;

-- Área privada: não é exposta pela API do Supabase.
create schema private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------

create table public.gestores (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  nome      text not null check (char_length(btrim(nome)) between 2 and 100),
  ativo     boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.procedimentos (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  nome          text not null check (char_length(btrim(nome)) between 2 and 100),
  descricao     text not null default '' check (char_length(descricao) <= 400),
  duracao_min   integer not null check (duracao_min between 15 and 90),
  preco         numeric(10,2) check (preco is null or preco >= 0),  -- vazio = "valor sob consulta"
  ativo         boolean not null default true,
  ordem         integer not null default 0,
  atualizado_em timestamptz not null default now()
);

create table public.clientes (
  id            uuid primary key default gen_random_uuid(),
  whatsapp      text not null unique check (whatsapp ~ '^55[1-9][0-9]{9,10}$'),
  nome          text not null check (char_length(btrim(nome)) between 2 and 100),
  observacoes   text not null default '' check (char_length(observacoes) <= 1000),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.agendamentos (
  id                uuid primary key default gen_random_uuid(),
  cliente_id        uuid not null references public.clientes (id) on delete restrict,
  procedimento_id   uuid not null references public.procedimentos (id) on delete restrict,
  nome_reserva      text not null check (char_length(btrim(nome_reserva)) between 2 and 100),
  procedimento_nome text not null,          -- como estava no momento da reserva
  duracao_min       integer not null,
  preco             numeric(10,2),
  data              date not null,
  horario           time not null check (horario in ('09:00','10:30','13:00','15:30','17:00')),
  status            text not null default 'confirmado'
                    check (status in ('confirmado','concluido','ausente','cancelado')),
  cancelado_por     text check (cancelado_por in ('cliente','gestora')),
  codigo_privado    text not null,
  consentimento_em  timestamptz not null default now(),
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);

-- Regra principal: nunca duas reservas confirmadas na mesma vaga,
-- nem quando duas pessoas clicam ao mesmo tempo.
create unique index agendamentos_vaga_unica
  on public.agendamentos (data, horario)
  where status = 'confirmado';

create index agendamentos_historico    on public.agendamentos (data desc, horario desc);
create index agendamentos_cliente      on public.agendamentos (cliente_id, data desc);
create index agendamentos_procedimento on public.agendamentos (procedimento_id);

create table public.lista_espera (
  id               uuid primary key default gen_random_uuid(),
  procedimento_id  uuid not null references public.procedimentos (id) on delete restrict,
  nome             text not null check (char_length(btrim(nome)) between 2 and 100),
  whatsapp         text not null check (whatsapp ~ '^55[1-9][0-9]{9,10}$'),
  data_desejada    date not null,
  preferencia      text check (preferencia is null or char_length(preferencia) <= 100),
  status           text not null default 'aguardando'
                   check (status in ('aguardando','contatada','agendada','encerrada')),
  consentimento_em timestamptz not null default now(),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now()
);

create index lista_espera_status       on public.lista_espera (status, data_desejada);
create index lista_espera_whatsapp     on public.lista_espera (whatsapp);
create index lista_espera_procedimento on public.lista_espera (procedimento_id);

create table public.avaliacoes (
  id             uuid primary key default gen_random_uuid(),
  agendamento_id uuid not null unique references public.agendamentos (id) on delete cascade,
  nome_exibicao  text not null check (char_length(btrim(nome_exibicao)) between 2 and 60),
  nota           integer not null check (nota between 1 and 5),
  comentario     text not null check (char_length(btrim(comentario)) between 3 and 800),
  status         text not null default 'pendente'
                 check (status in ('pendente','aprovada','oculta')),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

create index avaliacoes_status on public.avaliacoes (status, criado_em desc);

-- ---------------------------------------------------------------------
-- 2. Funções internas (schema private)
-- ---------------------------------------------------------------------

create function private.eh_gestora()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.gestores g
    where g.user_id = (select auth.uid()) and g.ativo
  );
$$;

create function private.agora_brasilia()
returns timestamp
language sql stable set search_path = ''
as $$ select now() at time zone 'America/Sao_Paulo' $$;

create function private.normalizar_whatsapp(p_texto text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v text := regexp_replace(coalesce(p_texto, ''), '[^0-9]', '', 'g');
begin
  v := regexp_replace(v, '^0+', '');
  if char_length(v) in (10, 11) then
    v := '55' || v;
  end if;
  if v !~ '^55[1-9][1-9][0-9]{8,9}$' then
    raise exception 'Confira o WhatsApp: informe o DDD e o número.' using hint = 'WHATSAPP_INVALIDO';
  end if;
  return v;
end;
$$;

create function private.validar_nome(p_nome text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) not between 2 and 100 then
    raise exception 'Informe seu nome (de 2 a 100 letras).' using hint = 'NOME_INVALIDO';
  end if;
  return v;
end;
$$;

create function private.normalizar_codigo(p_codigo text)
returns text
language sql immutable set search_path = ''
as $$ select upper(regexp_replace(coalesce(p_codigo, ''), '[^0-9A-Fa-f]', '', 'g')) $$;

create function private.marcar_atualizacao()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger procedimentos_atualizacao before update on public.procedimentos
  for each row execute function private.marcar_atualizacao();
create trigger clientes_atualizacao before update on public.clientes
  for each row execute function private.marcar_atualizacao();
create trigger agendamentos_atualizacao before update on public.agendamentos
  for each row execute function private.marcar_atualizacao();
create trigger lista_espera_atualizacao before update on public.lista_espera
  for each row execute function private.marcar_atualizacao();
create trigger avaliacoes_atualizacao before update on public.avaliacoes
  for each row execute function private.marcar_atualizacao();

-- ---------------------------------------------------------------------
-- 3. Funções do site público
-- ---------------------------------------------------------------------

-- Devolve só os horários ocupados. Nenhum dado de cliente sai daqui.
create function public.horarios_ocupados(p_data date)
returns table (horario text)
language sql stable security definer set search_path = ''
as $$
  select to_char(a.horario, 'HH24:MI')
  from public.agendamentos a
  where a.data = p_data and a.status = 'confirmado'
  order by a.horario;
$$;

create function public.criar_agendamento(
  p_nome text, p_whatsapp text, p_procedimento_id uuid,
  p_data date, p_horario text, p_consentimento boolean
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_nome     text := private.validar_nome(p_nome);
  v_fone     text := private.normalizar_whatsapp(p_whatsapp);
  v_agora    timestamp := private.agora_brasilia();
  v_horario  time;
  v_proc     public.procedimentos%rowtype;
  v_cliente  uuid;
  v_id       uuid;
  v_codigo   text;
begin
  if p_consentimento is not true then
    raise exception 'Para reservar, autorize o uso do nome e do WhatsApp.' using hint = 'SEM_CONSENTIMENTO';
  end if;

  if p_horario is null or p_horario not in ('09:00','10:30','13:00','15:30','17:00') then
    raise exception 'Escolha um dos horários disponíveis.' using hint = 'HORARIO_INVALIDO';
  end if;
  v_horario := p_horario::time;

  if p_data is null or p_data < v_agora::date or p_data > v_agora::date + 180 then
    raise exception 'Escolha uma data entre hoje e os próximos 180 dias.' using hint = 'DATA_INVALIDA';
  end if;
  if p_data + v_horario <= v_agora then
    raise exception 'Esse horário já passou. Escolha outro.' using hint = 'HORARIO_PASSOU';
  end if;

  select * into v_proc from public.procedimentos p where p.id = p_procedimento_id and p.ativo;
  if not found then
    raise exception 'Esse procedimento não está disponível no momento.' using hint = 'PROCEDIMENTO_INDISPONIVEL';
  end if;

  -- Pedidos do mesmo telefone entram em fila, para o limite valer sempre.
  perform pg_advisory_xact_lock(hashtextextended('agendamento:' || v_fone, 0));

  insert into public.clientes (whatsapp, nome) values (v_fone, v_nome)
  on conflict (whatsapp) do nothing;
  select c.id into v_cliente from public.clientes c where c.whatsapp = v_fone;

  if (select count(*) from public.agendamentos a
      where a.cliente_id = v_cliente and a.status = 'confirmado'
        and a.data + a.horario > v_agora) >= 5 then
    raise exception 'Este WhatsApp já tem cinco reservas futuras. Cancele uma delas ou fale com a clínica.'
      using hint = 'LIMITE_RESERVAS';
  end if;

  v_codigo := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  begin
    insert into public.agendamentos
      (cliente_id, procedimento_id, nome_reserva, procedimento_nome, duracao_min, preco,
       data, horario, codigo_privado)
    values
      (v_cliente, v_proc.id, v_nome, v_proc.nome, v_proc.duracao_min, v_proc.preco,
       p_data, v_horario, v_codigo)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Esse horário acabou de ser reservado. Escolha outro.' using hint = 'HORARIO_OCUPADO';
  end;

  return jsonb_build_object(
    'id', v_id,
    'codigo', substr(v_codigo,1,4) || '-' || substr(v_codigo,5,4) || '-' || substr(v_codigo,9,4),
    'nome', v_nome,
    'procedimento', v_proc.nome,
    'duracao_min', v_proc.duracao_min,
    'preco', v_proc.preco,
    'data', p_data,
    'horario', p_horario
  );
end;
$$;

create function public.cancelar_agendamento(p_id uuid, p_codigo text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v public.agendamentos%rowtype;
begin
  select * into v from public.agendamentos a
  where a.id = p_id and a.codigo_privado = private.normalizar_codigo(p_codigo)
  for update;
  if not found then
    raise exception 'Não encontramos uma reserva com esse número e código.' using hint = 'RESERVA_NAO_ENCONTRADA';
  end if;
  if v.status <> 'confirmado' then
    raise exception 'Esta reserva já foi encerrada e não pode ser cancelada.' using hint = 'RESERVA_ENCERRADA';
  end if;
  if v.data + v.horario <= private.agora_brasilia() then
    raise exception 'O horário já começou. Fale com a clínica.' using hint = 'HORARIO_PASSOU';
  end if;

  update public.agendamentos set status = 'cancelado', cancelado_por = 'cliente' where id = v.id;

  return jsonb_build_object(
    'procedimento', v.procedimento_nome, 'data', v.data, 'horario', to_char(v.horario, 'HH24:MI'));
end;
$$;

create function public.entrar_lista_espera(
  p_nome text, p_whatsapp text, p_procedimento_id uuid,
  p_data date, p_preferencia text, p_consentimento boolean
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_nome  text := private.validar_nome(p_nome);
  v_fone  text := private.normalizar_whatsapp(p_whatsapp);
  v_hoje  date := private.agora_brasilia()::date;
  v_pref  text := nullif(btrim(coalesce(p_preferencia, '')), '');
begin
  if p_consentimento is not true then
    raise exception 'Para entrar na lista, autorize o contato pelo WhatsApp.' using hint = 'SEM_CONSENTIMENTO';
  end if;
  if p_data is null or p_data < v_hoje or p_data > v_hoje + 180 then
    raise exception 'Escolha uma data entre hoje e os próximos 180 dias.' using hint = 'DATA_INVALIDA';
  end if;
  if char_length(v_pref) > 100 then
    raise exception 'Resuma a preferência de horário em até 100 letras.' using hint = 'PREFERENCIA_LONGA';
  end if;
  if not exists (select 1 from public.procedimentos p where p.id = p_procedimento_id and p.ativo) then
    raise exception 'Esse procedimento não está disponível no momento.' using hint = 'PROCEDIMENTO_INDISPONIVEL';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('espera:' || v_fone, 0));

  if exists (select 1 from public.lista_espera l
             where l.whatsapp = v_fone and l.procedimento_id = p_procedimento_id
               and l.data_desejada = p_data and l.status in ('aguardando','contatada')) then
    raise exception 'Você já está na lista para esse procedimento e essa data.' using hint = 'JA_NA_LISTA';
  end if;
  if (select count(*) from public.lista_espera l
      where l.whatsapp = v_fone and l.status in ('aguardando','contatada')
        and l.data_desejada >= v_hoje) >= 5 then
    raise exception 'Este WhatsApp já tem cinco pedidos ativos na lista de espera.' using hint = 'LIMITE_ESPERA';
  end if;

  insert into public.lista_espera (procedimento_id, nome, whatsapp, data_desejada, preferencia)
  values (p_procedimento_id, v_nome, v_fone, p_data, v_pref);

  return jsonb_build_object('data', p_data);
end;
$$;

create function public.enviar_avaliacao(
  p_id uuid, p_codigo text, p_nota integer, p_comentario text, p_nome text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v             public.agendamentos%rowtype;
  v_nome        text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
  v_comentario  text := btrim(coalesce(p_comentario, ''));
begin
  if p_nota is null or p_nota not between 1 and 5 then
    raise exception 'Escolha uma nota de 1 a 5.' using hint = 'NOTA_INVALIDA';
  end if;
  if char_length(v_comentario) not between 3 and 800 then
    raise exception 'Escreva um comentário de 3 a 800 letras.' using hint = 'COMENTARIO_INVALIDO';
  end if;
  if char_length(v_nome) not between 2 and 60 then
    raise exception 'Informe como quer aparecer (de 2 a 60 letras).' using hint = 'NOME_INVALIDO';
  end if;

  select * into v from public.agendamentos a
  where a.id = p_id and a.codigo_privado = private.normalizar_codigo(p_codigo);
  if not found then
    raise exception 'Não encontramos uma reserva com esse número e código.' using hint = 'RESERVA_NAO_ENCONTRADA';
  end if;
  if v.status <> 'concluido' then
    raise exception 'A avaliação fica disponível depois que o atendimento é concluído.' using hint = 'NAO_CONCLUIDO';
  end if;

  begin
    insert into public.avaliacoes (agendamento_id, nome_exibicao, nota, comentario)
    values (v.id, v_nome, p_nota, v_comentario);
  exception when unique_violation then
    raise exception 'Este atendimento já foi avaliado. Obrigada!' using hint = 'JA_AVALIADO';
  end;

  return jsonb_build_object('status', 'pendente');
end;
$$;

-- Até 30 avaliações aprovadas, sem identificar a reserva.
create function public.avaliacoes_aprovadas()
returns table (nome text, nota integer, comentario text, procedimento text, mes date)
language sql stable security definer set search_path = ''
as $$
  select v.nome_exibicao, v.nota, v.comentario, a.procedimento_nome,
         date_trunc('month', a.data)::date
  from public.avaliacoes v
  join public.agendamentos a on a.id = v.agendamento_id
  where v.status = 'aprovada'
  order by v.criado_em desc
  limit 30;
$$;

-- ---------------------------------------------------------------------
-- 4. Funções do Portal do Gestor
-- ---------------------------------------------------------------------

create function public.gestora_atualizar_agendamento(p_id uuid, p_status text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v public.agendamentos%rowtype;
begin
  if not private.eh_gestora() then
    raise exception 'Acesso restrito à gestora.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('concluido','ausente','cancelado') then
    raise exception 'Situação inválida.' using hint = 'STATUS_INVALIDO';
  end if;

  select * into v from public.agendamentos a where a.id = p_id for update;
  if not found then
    raise exception 'Reserva não encontrada.' using hint = 'RESERVA_NAO_ENCONTRADA';
  end if;
  if v.status <> 'confirmado' then
    raise exception 'Esta reserva já foi encerrada.' using hint = 'RESERVA_ENCERRADA';
  end if;
  if p_status in ('concluido','ausente') and v.data + v.horario > private.agora_brasilia() then
    raise exception 'Só é possível concluir ou marcar ausência depois do início do horário.'
      using hint = 'ANTES_DO_HORARIO';
  end if;

  update public.agendamentos
  set status = p_status,
      cancelado_por = case when p_status = 'cancelado' then 'gestora' end
  where id = v.id;

  return jsonb_build_object('id', v.id, 'status', p_status);
end;
$$;

-- Recuperação assistida do código. Confirme a identidade da cliente antes de informar.
create function public.gestora_codigo_reserva(p_id uuid)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v text;
begin
  if not private.eh_gestora() then
    raise exception 'Acesso restrito à gestora.' using errcode = '42501';
  end if;
  select a.codigo_privado into v from public.agendamentos a where a.id = p_id;
  if v is null then
    raise exception 'Reserva não encontrada.' using hint = 'RESERVA_NAO_ENCONTRADA';
  end if;
  return substr(v,1,4) || '-' || substr(v,5,4) || '-' || substr(v,9,4);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Permissões: tudo fechado, depois só o necessário
-- ---------------------------------------------------------------------

revoke all on public.gestores, public.procedimentos, public.clientes,
              public.agendamentos, public.lista_espera, public.avaliacoes
  from public, anon, authenticated;

grant select on public.procedimentos to anon, authenticated;
grant select on public.gestores, public.clientes, public.lista_espera, public.avaliacoes to authenticated;

-- A coluna codigo_privado fica de fora de propósito.
grant select (id, cliente_id, procedimento_id, nome_reserva, procedimento_nome, duracao_min, preco,
              data, horario, status, cancelado_por, consentimento_em, criado_em, atualizado_em)
  on public.agendamentos to authenticated;

grant update (preco, ativo)       on public.procedimentos to authenticated;
grant update (nome, observacoes)  on public.clientes      to authenticated;
grant update (status)             on public.lista_espera  to authenticated;
grant update (status)             on public.avaliacoes    to authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.eh_gestora() to authenticated;

revoke all on function
  public.horarios_ocupados(date),
  public.criar_agendamento(text, text, uuid, date, text, boolean),
  public.cancelar_agendamento(uuid, text),
  public.entrar_lista_espera(text, text, uuid, date, text, boolean),
  public.enviar_avaliacao(uuid, text, integer, text, text),
  public.avaliacoes_aprovadas(),
  public.gestora_atualizar_agendamento(uuid, text),
  public.gestora_codigo_reserva(uuid)
from public, anon, authenticated;

grant execute on function
  public.horarios_ocupados(date),
  public.criar_agendamento(text, text, uuid, date, text, boolean),
  public.cancelar_agendamento(uuid, text),
  public.entrar_lista_espera(text, text, uuid, date, text, boolean),
  public.enviar_avaliacao(uuid, text, integer, text, text),
  public.avaliacoes_aprovadas()
to anon, authenticated;

grant execute on function
  public.gestora_atualizar_agendamento(uuid, text),
  public.gestora_codigo_reserva(uuid)
to authenticated;

-- ---------------------------------------------------------------------
-- 6. RLS: cada linha só aparece para quem pode ver
-- ---------------------------------------------------------------------

alter table public.gestores      enable row level security;
alter table public.procedimentos enable row level security;
alter table public.clientes      enable row level security;
alter table public.agendamentos  enable row level security;
alter table public.lista_espera  enable row level security;
alter table public.avaliacoes    enable row level security;

create policy "gestora ve o proprio cadastro" on public.gestores
  for select to authenticated using (user_id = (select auth.uid()));

create policy "visitante ve procedimentos ativos" on public.procedimentos
  for select to anon using (ativo);
create policy "gestora ve todos os procedimentos" on public.procedimentos
  for select to authenticated using (ativo or (select private.eh_gestora()));
create policy "gestora altera procedimentos" on public.procedimentos
  for update to authenticated
  using ((select private.eh_gestora())) with check ((select private.eh_gestora()));

create policy "gestora ve clientes" on public.clientes
  for select to authenticated using ((select private.eh_gestora()));
create policy "gestora altera clientes" on public.clientes
  for update to authenticated
  using ((select private.eh_gestora())) with check ((select private.eh_gestora()));

create policy "gestora ve agendamentos" on public.agendamentos
  for select to authenticated using ((select private.eh_gestora()));

create policy "gestora ve lista de espera" on public.lista_espera
  for select to authenticated using ((select private.eh_gestora()));
create policy "gestora altera lista de espera" on public.lista_espera
  for update to authenticated
  using ((select private.eh_gestora())) with check ((select private.eh_gestora()));

create policy "gestora ve avaliacoes" on public.avaliacoes
  for select to authenticated using ((select private.eh_gestora()));
create policy "gestora modera avaliacoes" on public.avaliacoes
  for update to authenticated
  using ((select private.eh_gestora())) with check ((select private.eh_gestora()));

-- ---------------------------------------------------------------------
-- 7. Procedimentos iniciais (preço vazio = "valor sob consulta")
-- ---------------------------------------------------------------------

insert into public.procedimentos (slug, nome, descricao, duracao_min, ordem) values
  ('avaliacao-estetica', 'Avaliação Estética',
   'Uma conversa para entender sua pele e planejar seus cuidados.', 30, 1),
  ('limpeza-de-pele', 'Limpeza de Pele',
   'Cuidado para uma pele limpa, renovada e com mais viço.', 60, 2),
  ('massagem-relaxante', 'Massagem Relaxante',
   'Uma pausa para aliviar tensões e cuidar do seu bem-estar.', 60, 3);

commit;

-- Avisa a API para reconhecer as novas tabelas e funções.
notify pgrst, 'reload schema';
