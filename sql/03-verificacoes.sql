-- =====================================================================
-- Conferência da instalação. Só lê; não altera nada.
-- Todas as linhas devem mostrar "ok" na coluna resultado.
-- =====================================================================
with tabelas(nome) as (
  values ('gestores'),('procedimentos'),('clientes'),('agendamentos'),('lista_espera'),('avaliacoes')
),
privadas(nome) as (
  values ('gestores'),('clientes'),('agendamentos'),('lista_espera'),('avaliacoes')
),
publicas(assinatura) as (
  values ('public.horarios_ocupados(date)'),
         ('public.criar_agendamento(text,text,uuid,date,text,boolean)'),
         ('public.cancelar_agendamento(uuid,text)'),
         ('public.entrar_lista_espera(text,text,uuid,date,text,boolean)'),
         ('public.enviar_avaliacao(uuid,text,integer,text,text)'),
         ('public.avaliacoes_aprovadas()')
),
da_gestora(assinatura) as (
  values ('public.gestora_atualizar_agendamento(uuid,text)'),
         ('public.gestora_codigo_reserva(uuid)')
)
select 1 as ordem, 'RLS ligada em ' || t.nome as verificacao,
       case when c.relrowsecurity then 'ok' else 'FALHOU' end as resultado
from tabelas t left join pg_class c on c.oid = to_regclass('public.' || t.nome)
union all
select 2, 'Visitante não lê ' || p.nome,
       case when has_any_column_privilege('anon', 'public.' || p.nome, 'select') then 'FALHOU' else 'ok' end
from privadas p
union all
select 3, 'Visitante não altera ' || t.nome,
       case when has_any_column_privilege('anon', 'public.' || t.nome, 'insert, update')
              or has_table_privilege('anon', 'public.' || t.nome, 'delete, truncate') then 'FALHOU' else 'ok' end
from tabelas t
union all
select 4, 'Código privado não é lido pela API',
       case when has_column_privilege('authenticated', 'public.agendamentos', 'codigo_privado', 'select')
         then 'FALHOU' else 'ok' end
union all
select 5, 'Ninguém altera gestores pelo navegador',
       case when has_any_column_privilege('authenticated', 'public.gestores', 'insert, update')
              or has_table_privilege('authenticated', 'public.gestores', 'delete, truncate') then 'FALHOU' else 'ok' end
union all
select 6, 'Visitante usa ' || split_part(f.assinatura, '(', 1),
       case when has_function_privilege('anon', f.assinatura, 'execute') then 'ok' else 'FALHOU' end
from publicas f
union all
select 7, 'Visitante não usa ' || split_part(f.assinatura, '(', 1),
       case when has_function_privilege('anon', f.assinatura, 'execute') then 'FALHOU' else 'ok' end
from da_gestora f
union all
select 8, 'Vaga única por data e horário',
       case when to_regclass('public.agendamentos_vaga_unica') is not null then 'ok' else 'FALHOU' end
union all
select 9, 'Há gestora ativa cadastrada',
       case when exists (select 1 from public.gestores where ativo) then 'ok'
            else 'PENDENTE: execute 02-primeira-gestora.sql' end
union all
select 10, 'Há procedimento ativo',
       case when exists (select 1 from public.procedimentos where ativo) then 'ok' else 'PENDENTE' end
order by 1, 2;
