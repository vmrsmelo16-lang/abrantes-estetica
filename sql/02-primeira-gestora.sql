-- =====================================================================
-- Libera a primeira gestora.
-- Antes: Supabase > Authentication > Users > Add user (e-mail confirmado).
-- Depois copie o UID da conta e troque os dois valores abaixo.
-- =====================================================================
insert into public.gestores (user_id, nome)
values (
  'COLE-AQUI-O-UID-DA-CONTA',   -- UID em Authentication > Users
  'Nome da gestora'
)
on conflict (user_id) do update set nome = excluded.nome, ativo = true;

-- Para retirar o acesso de alguém no futuro:
-- update public.gestores set ativo = false where user_id = 'UID-DA-CONTA';
