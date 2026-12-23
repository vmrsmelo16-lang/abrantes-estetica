-- =====================================================================
-- Avisa a gestora quando a cliente desmarca pelo site.
-- Execute uma única vez, depois do 04-avisos.sql. Cancelamento feito
-- pela própria gestora no portal não gera aviso.
-- =====================================================================
begin;

alter table private.avisos
  add column tipo text not null default 'reserva' check (tipo in ('reserva', 'cancelamento'));

create function private.avisar_cancelamento()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_aviso uuid;
begin
  if exists (select 1 from private.dispositivos_aviso) then
    insert into private.avisos (agendamento_id, tipo) values (new.id, 'cancelamento') returning id into v_aviso;
    perform private.enviar_aviso(v_aviso);
  end if;
  return new;
exception when others then
  raise warning 'Aviso do cancelamento % não foi enviado: %', new.id, sqlerrm;
  return new;  -- o aviso nunca impede o cancelamento
end;
$$;

create trigger agendamentos_avisar_cancelamento
  after update of status on public.agendamentos
  for each row when (old.status = 'confirmado' and new.status = 'cancelado' and new.cancelado_por = 'cliente')
  execute function private.avisar_cancelamento();

create or replace function public.aviso_retirar(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_aviso  private.avisos%rowtype;
  v_r      public.agendamentos%rowtype;
  v_dias   constant text[] := array['dom','seg','ter','qua','qui','sex','sáb'];
  v_quando text;
  v_texto  jsonb;
begin
  update private.avisos set retirado_em = now()
  where id = p_id and retirado_em is null
  returning * into v_aviso;
  if not found then return null; end if;

  if v_aviso.agendamento_id is null then
    v_texto := jsonb_build_object('titulo', 'Aviso de teste', 'corpo', 'Os avisos deste aparelho estão funcionando.', 'tag', 'teste');
  else
    select * into v_r from public.agendamentos a where a.id = v_aviso.agendamento_id;
    v_quando := v_dias[extract(dow from v_r.data)::int + 1] || ' ' || to_char(v_r.data, 'DD/MM')
                || ' às ' || to_char(v_r.horario, 'HH24:MI');
    -- Só o primeiro nome: o aviso aparece na tela bloqueada.
    if v_aviso.tipo = 'cancelamento' then
      v_texto := jsonb_build_object(
        'titulo', 'Reserva cancelada',
        'corpo', split_part(v_r.nome_reserva, ' ', 1) || ' desmarcou: ' || v_r.procedimento_nome || ', ' || v_quando,
        'dia', v_r.data, 'tag', 'cancelada-' || v_r.id);
    else
      v_texto := jsonb_build_object(
        'titulo', 'Nova reserva',
        'corpo', split_part(v_r.nome_reserva, ' ', 1) || ': ' || v_r.procedimento_nome || ', ' || v_quando,
        'dia', v_r.data, 'tag', v_r.id);
    end if;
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

revoke all on function private.avisar_cancelamento() from public, anon, authenticated, service_role;
revoke all on function public.aviso_retirar(uuid) from public, anon, authenticated;
grant execute on function public.aviso_retirar(uuid) to service_role;

commit;
