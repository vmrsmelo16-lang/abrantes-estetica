-- =====================================================================
-- Dias e horários de atendimento, folgas e férias.
-- Execute uma única vez, depois do 01-schema.sql.
--
-- Um horário está aberto se houver exceção "aberto" para a data; se não
-- houver exceção, vale a semana normal (tabela expediente).
-- =====================================================================
begin;

-- Semana normal. dia_semana: 0 = domingo ... 6 = sábado.
create table private.expediente (
  dia_semana smallint not null check (dia_semana between 0 and 6),
  horario    time not null check (horario in ('09:00','10:30','13:00','15:30','17:00')),
  primary key (dia_semana, horario)
);

-- Folgas, férias, feriados e dias extras.
create table private.excecoes_agenda (
  data      date not null,
  horario   time not null check (horario in ('09:00','10:30','13:00','15:30','17:00')),
  aberto    boolean not null,
  criado_em timestamptz not null default now(),
  primary key (data, horario)
);

revoke all on private.expediente, private.excecoes_agenda from public, anon, authenticated, service_role;

create function private.horario_aberto(p_data date, p_horario time)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select x.aberto from private.excecoes_agenda x where x.data = p_data and x.horario = p_horario),
    exists (select 1 from private.expediente e
            where e.dia_semana = extract(dow from p_data) and e.horario = p_horario));
$$;

create function private.grade()
returns table (horario time)
language sql immutable set search_path = ''
as $$ values ('09:00'::time), ('10:30'), ('13:00'), ('15:30'), ('17:00') $$;

-- ---------------------------------------------------------------------
-- Site público
-- ---------------------------------------------------------------------

-- Situação de cada horário do dia: livre, reservado ou fechado.
create function public.horarios_do_dia(p_data date)
returns table (horario text, situacao text)
language sql stable security definer set search_path = ''
as $$
  select to_char(g.horario, 'HH24:MI'),
         case when exists (select 1 from public.agendamentos a
                           where a.data = p_data and a.horario = g.horario and a.status = 'confirmado') then 'reservado'
              when private.horario_aberto(p_data, g.horario) then 'livre'
              else 'fechado' end
  from private.grade() g
  order by g.horario;
$$;

-- Dias sem nenhum atendimento, para o calendário (até 31 dias por vez).
create function public.dias_sem_atendimento(p_de date, p_ate date)
returns table (data date)
language sql stable security definer set search_path = ''
as $$
  select d::date
  from generate_series(p_de, least(p_ate, p_de + 30), interval '1 day') d
  where not exists (select 1 from private.grade() g where private.horario_aberto(d::date, g.horario))
  order by 1;
$$;

-- Primeiro dia com horário livre, para o site já abrir nele.
create function public.proximo_dia_livre()
returns date
language sql stable security definer set search_path = ''
as $$
  select d::date
  from generate_series(private.agora_brasilia()::date, private.agora_brasilia()::date + 180, interval '1 day') d,
       private.grade() g
  where d::date + g.horario > private.agora_brasilia()
    and private.horario_aberto(d::date, g.horario)
    and not exists (select 1 from public.agendamentos a
                    where a.data = d::date and a.horario = g.horario and a.status = 'confirmado')
  order by 1
  limit 1;
$$;

-- Versões antigas do site, ainda abertas em algum celular, tratam fechado como ocupado.
create or replace function public.horarios_ocupados(p_data date)
returns table (horario text)
language sql stable security definer set search_path = ''
as $$
  select h.horario from public.horarios_do_dia(p_data) h where h.situacao <> 'livre';
$$;

-- A reserva confere o expediente antes de gravar.
create function private.conferir_expediente()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.horario_aberto(new.data, new.horario) then
    raise exception 'A clínica não atende nesse dia e horário. Escolha outro.' using hint = 'HORARIO_FECHADO';
  end if;
  return new;
end;
$$;

create trigger agendamentos_expediente
  before insert on public.agendamentos
  for each row when (new.status = 'confirmado')
  execute function private.conferir_expediente();

create function private.conferir_dia_espera()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from private.grade() g where private.horario_aberto(new.data_desejada, g.horario)) then
    raise exception 'A clínica não atende nesse dia. Escolha outra data.' using hint = 'DIA_FECHADO';
  end if;
  return new;
end;
$$;

create trigger lista_espera_expediente
  before insert on public.lista_espera
  for each row execute function private.conferir_dia_espera();

-- ---------------------------------------------------------------------
-- Portal do Gestor
-- ---------------------------------------------------------------------

-- p_acao: 'fechar', 'abrir' ou 'normal' (volta à semana normal).
-- p_horarios vazio vale para o dia todo. Reservas já feitas continuam valendo.
create function public.gestora_definir_agenda(p_de date, p_ate date, p_horarios text[], p_acao text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_hoje date := private.agora_brasilia()::date;
begin
  if not private.eh_gestora() then
    raise exception 'Acesso restrito à gestora.' using errcode = '42501';
  end if;
  if p_acao is null or p_acao not in ('fechar', 'abrir', 'normal') then
    raise exception 'Ação inválida.' using hint = 'ACAO_INVALIDA';
  end if;
  if p_de is null or p_ate is null or p_ate < p_de then
    raise exception 'A data final precisa ser igual ou depois da inicial.' using hint = 'PERIODO_INVALIDO';
  end if;
  if p_de < v_hoje or p_ate > v_hoje + 366 then
    raise exception 'Escolha datas entre hoje e um ano à frente.' using hint = 'PERIODO_INVALIDO';
  end if;
  if p_horarios is not null
     and exists (select 1 from unnest(p_horarios) h where h is null or h not in ('09:00','10:30','13:00','15:30','17:00')) then
    raise exception 'Horário inválido.' using hint = 'HORARIO_INVALIDO';
  end if;

  delete from private.excecoes_agenda x
  where x.data between p_de and p_ate
    and (p_horarios is null or to_char(x.horario, 'HH24:MI') = any (p_horarios));

  if p_acao <> 'normal' then
    -- Guarda só o que muda em relação à semana normal.
    insert into private.excecoes_agenda (data, horario, aberto)
    select d::date, g.horario, p_acao = 'abrir'
    from generate_series(p_de, p_ate, interval '1 day') d, private.grade() g
    where (p_horarios is null or to_char(g.horario, 'HH24:MI') = any (p_horarios))
      and private.horario_aberto(d::date, g.horario) <> (p_acao = 'abrir');
  end if;

  return jsonb_build_object('reservas', (
    select count(*) from public.agendamentos a
    where a.data between p_de and p_ate and a.status = 'confirmado'
      and (p_horarios is null or to_char(a.horario, 'HH24:MI') = any (p_horarios))
      and a.data + a.horario > private.agora_brasilia()));
end;
$$;

-- Tudo que foge da semana normal, de hoje em diante.
create function public.gestora_excecoes()
returns table (data date, fechados text[], abertos text[], dia_fechado boolean, emenda boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.eh_gestora() then
    raise exception 'Acesso restrito à gestora.' using errcode = '42501';
  end if;
  return query
    with dias as (
      select x.data as dia,
             coalesce(array_agg(to_char(x.horario, 'HH24:MI') order by x.horario) filter (where not x.aberto), '{}') as f,
             coalesce(array_agg(to_char(x.horario, 'HH24:MI') order by x.horario) filter (where x.aberto), '{}') as a,
             lag(x.data) over (order by x.data) as anterior
      from private.excecoes_agenda x
      where x.data >= private.agora_brasilia()::date
      group by x.data
    )
    select d.dia, d.f, d.a,
           not exists (select 1 from private.grade() g where private.horario_aberto(d.dia, g.horario)),
           -- emenda: não há dia aberto entre a mudança anterior e esta (por exemplo, só um domingo).
           d.anterior is not null and not exists (
             select 1 from generate_series(d.anterior + 1, d.dia - 1, interval '1 day') m, private.grade() g
             where private.horario_aberto(m::date, g.horario))
    from dias d
    order by d.dia;
end;
$$;

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------

revoke all on function
  private.horario_aberto(date, time), private.grade(), private.conferir_expediente(), private.conferir_dia_espera(),
  public.horarios_do_dia(date), public.dias_sem_atendimento(date, date), public.proximo_dia_livre(),
  public.gestora_definir_agenda(date, date, text[], text), public.gestora_excecoes()
from public, anon, authenticated, service_role;

grant execute on function
  public.horarios_do_dia(date), public.dias_sem_atendimento(date, date), public.proximo_dia_livre()
to anon, authenticated;
grant execute on function
  public.gestora_definir_agenda(date, date, text[], text), public.gestora_excecoes()
to authenticated;

-- ---------------------------------------------------------------------
-- Semana da Abrantes Estética: segunda a sexta com a grade inteira,
-- sábado até as 13h (últimas entradas às 09:00 e 10:30), domingo fechado.
-- ---------------------------------------------------------------------
insert into private.expediente (dia_semana, horario)
select d, g.horario from generate_series(1, 5) d, private.grade() g
union all
select 6, h::time from unnest(array['09:00', '10:30']) h;

-- Feriados já fechados. A gestora pode abrir pelo portal.
insert into private.excecoes_agenda (data, horario, aberto)
select f::date, g.horario, false
from unnest(array['2026-12-25', '2027-01-01']) f, private.grade() g;

commit;
notify pgrst, 'reload schema';
