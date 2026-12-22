-- =====================================================================
-- Avisos no celular da gestora quando uma cliente reserva pelo site.
-- Execute uma única vez, depois do 01-schema.sql e de publicar a função
-- supabase/functions/avisar-gestora.
--
-- Caminho do aviso: reserva gravada > fila > função avisar-gestora >
-- serviço de notificações do celular (Google ou Apple) > celular.
-- Se o aviso falhar, a reserva continua valendo.
-- =====================================================================
begin;

create extension if not exists pg_net with schema extensions;

-- Tudo fica no schema private: nada disto é lido pela API.
create table private.aviso_ajustes (
  unico         boolean primary key default true check (unico),
  url_funcao    text not null check (url_funcao ~ '^https?://' and url_funcao !~ 'SEU-PROJETO'),
  chave_publica text,
  chave_privada text
);

create table private.dispositivos_aviso (
  id         uuid primary key default gen_random_uuid(),
  gestora_id uuid not null references public.gestores (user_id) on delete cascade,
  endpoint   text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 2000),
  p256dh     text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth       text not null check (auth ~ '^[A-Za-z0-9_-]{20,30}$'),
  aparelho   text not null default '' check (char_length(aparelho) <= 80),
  criado_em  timestamptz not null default now()
);
create index dispositivos_aviso_gestora on private.dispositivos_aviso (gestora_id);

-- Fila: cada aviso tem um número secreto e só pode ser retirado uma vez.
create table private.avisos (
  id             uuid primary key default gen_random_uuid(),
  agendamento_id uuid references public.agendamentos (id) on delete cascade,
  endpoint_teste text,
  criado_em      timestamptz not null default now(),
  retirado_em    timestamptz,
  check ((agendamento_id is null) <> (endpoint_teste is null))
);
create index avisos_agendamento on private.avisos (agendamento_id);

create function private.enviar_aviso(p_aviso uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_url text;
begin
  select a.url_funcao into v_url from private.aviso_ajustes a;
  if v_url is not null then
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object('aviso', p_aviso),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  end if;
end;
$$;

create function private.avisar_nova_reserva()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_aviso uuid;
begin
  if exists (select 1 from private.dispositivos_aviso) then
    delete from private.avisos where criado_em < now() - interval '30 days';
    insert into private.avisos (agendamento_id) values (new.id) returning id into v_aviso;
    perform private.enviar_aviso(v_aviso);
  end if;
  return new;
exception when others then
  raise warning 'Aviso da reserva % não foi enviado: %', new.id, sqlerrm;
  return new;  -- o aviso nunca impede a reserva
end;
$$;

create trigger agendamentos_avisar_gestora
  after insert on public.agendamentos
  for each row when (new.status = 'confirmado')
  execute function private.avisar_nova_reserva();

-- ---------------------------------------------------------------------
-- Usadas pelo portal (só gestora ativa)
-- ---------------------------------------------------------------------

create function private.exigir_gestora()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.eh_gestora() then
    raise exception 'Acesso restrito à gestora.' using errcode = '42501';
  end if;
end;
$$;

-- Diz se os avisos estão instalados e se este aparelho já está ligado.
create function public.gestora_situacao_aviso(p_endpoint text default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.exigir_gestora();
  return jsonb_build_object(
    'chave', (select a.chave_publica from private.aviso_ajustes a),
    'ativo', exists (select 1 from private.dispositivos_aviso d
                     where d.endpoint = p_endpoint and d.gestora_id = (select auth.uid())));
end;
$$;

create function public.gestora_ativar_aviso(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.exigir_gestora();
  if (select count(*) from private.dispositivos_aviso d
      where d.gestora_id = (select auth.uid()) and d.endpoint <> p_endpoint) >= 10 then
    raise exception 'Já há dez aparelhos com avisos. Desative um deles antes.' using hint = 'LIMITE_APARELHOS';
  end if;
  insert into private.dispositivos_aviso (gestora_id, endpoint, p256dh, auth, aparelho)
  values ((select auth.uid()), p_endpoint, p_p256dh, p_auth, left(coalesce(p_aparelho, ''), 80))
  on conflict (endpoint) do update
    set gestora_id = excluded.gestora_id, p256dh = excluded.p256dh,
        auth = excluded.auth, aparelho = excluded.aparelho;
end;
$$;

create function public.gestora_desativar_aviso(p_endpoint text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.exigir_gestora();
  delete from private.dispositivos_aviso d
  where d.endpoint = p_endpoint and d.gestora_id = (select auth.uid());
end;
$$;

-- O aviso de teste percorre o mesmo caminho do aviso de verdade.
create function public.gestora_testar_aviso(p_endpoint text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_aviso uuid;
begin
  perform private.exigir_gestora();
  if not exists (select 1 from private.dispositivos_aviso d
                 where d.endpoint = p_endpoint and d.gestora_id = (select auth.uid())) then
    raise exception 'Ative os avisos neste aparelho antes de testar.' using hint = 'APARELHO_INATIVO';
  end if;
  if exists (select 1 from private.avisos a
             where a.endpoint_teste = p_endpoint and a.criado_em > now() - interval '10 seconds') then
    raise exception 'Espere alguns segundos para testar de novo.' using hint = 'TESTE_REPETIDO';
  end if;
  insert into private.avisos (endpoint_teste) values (p_endpoint) returning id into v_aviso;
  perform private.enviar_aviso(v_aviso);
end;
$$;

-- ---------------------------------------------------------------------
-- Usadas pela função avisar-gestora (só com a chave de servidor)
-- ---------------------------------------------------------------------

-- Retira um aviso da fila. A segunda tentativa com o mesmo número não devolve nada.
create function public.aviso_retirar(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_aviso private.avisos%rowtype;
  v_r     public.agendamentos%rowtype;
  v_dias  constant text[] := array['dom','seg','ter','qua','qui','sex','sáb'];
  v_texto jsonb;
begin
  update private.avisos set retirado_em = now()
  where id = p_id and retirado_em is null
  returning * into v_aviso;
  if not found then return null; end if;

  if v_aviso.agendamento_id is null then
    v_texto := jsonb_build_object('titulo', 'Aviso de teste', 'corpo', 'Os avisos deste aparelho estão funcionando.', 'tag', 'teste');
  else
    select * into v_r from public.agendamentos a where a.id = v_aviso.agendamento_id;
    -- Só o primeiro nome: o aviso aparece na tela bloqueada.
    v_texto := jsonb_build_object(
      'titulo', 'Nova reserva',
      'corpo', split_part(v_r.nome_reserva, ' ', 1) || ': ' || v_r.procedimento_nome || ', '
               || v_dias[extract(dow from v_r.data)::int + 1] || ' ' || to_char(v_r.data, 'DD/MM')
               || ' às ' || to_char(v_r.horario, 'HH24:MI'),
      'dia', v_r.data, 'tag', v_r.id);
  end if;

  return (
    select jsonb_build_object(
      'aviso', v_texto, 'chave_publica', a.chave_publica, 'chave_privada', a.chave_privada,
      'dispositivos', coalesce((
        select jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth))
        from private.dispositivos_aviso d
        join public.gestores g on g.user_id = d.gestora_id and g.ativo
        where v_aviso.endpoint_teste is null or d.endpoint = v_aviso.endpoint_teste), '[]'::jsonb))
    from private.aviso_ajustes a);
end;
$$;

-- Guarda as chaves na primeira vez; depois disso não troca.
create function public.aviso_guardar_chaves(p_publica text, p_privada text)
returns void
language sql security definer set search_path = ''
as $$
  update private.aviso_ajustes set chave_publica = p_publica, chave_privada = p_privada
  where chave_publica is null;
$$;

-- Aparelho que desinstalou o portal ou bloqueou os avisos.
create function public.aviso_remover_dispositivo(p_endpoint text)
returns void
language sql security definer set search_path = ''
as $$ delete from private.dispositivos_aviso where endpoint = p_endpoint $$;

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------

revoke all on private.aviso_ajustes, private.dispositivos_aviso, private.avisos
  from public, anon, authenticated, service_role;
revoke all on function
  private.enviar_aviso(uuid), private.avisar_nova_reserva(), private.exigir_gestora(),
  public.gestora_situacao_aviso(text), public.gestora_ativar_aviso(text, text, text, text),
  public.gestora_desativar_aviso(text), public.gestora_testar_aviso(text),
  public.aviso_retirar(uuid), public.aviso_guardar_chaves(text, text), public.aviso_remover_dispositivo(text)
from public, anon, authenticated, service_role;

grant execute on function
  public.gestora_situacao_aviso(text), public.gestora_ativar_aviso(text, text, text, text),
  public.gestora_desativar_aviso(text), public.gestora_testar_aviso(text)
to authenticated;
grant execute on function
  public.aviso_retirar(uuid), public.aviso_guardar_chaves(text, text), public.aviso_remover_dispositivo(text)
to service_role;

-- ---------------------------------------------------------------------
-- Endereço da função: troque SEU-PROJETO pelo código do projeto
-- (o mesmo da URL em js/config.js).
-- ---------------------------------------------------------------------
insert into private.aviso_ajustes (url_funcao)
values ('https://SEU-PROJETO.supabase.co/functions/v1/avisar-gestora');

-- Pede para a função criar as chaves de envio. Elas ficam só no banco.
select net.http_post(
  url := a.url_funcao, body := '{"preparar": true}'::jsonb,
  headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 10000)
from private.aviso_ajustes a;

commit;
notify pgrst, 'reload schema';

-- Alguns segundos depois, confira. As três linhas devem mostrar "true":
-- select 'chaves criadas' as item, chave_publica is not null as ok from private.aviso_ajustes
-- union all select 'visitante não ativa avisos', not has_function_privilege('anon', 'public.gestora_ativar_aviso(text,text,text,text)', 'execute')
-- union all select 'gestora não lê as chaves', not has_function_privilege('authenticated', 'public.aviso_retirar(uuid)', 'execute');
