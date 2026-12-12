-- 04: `profiles.role` nunca e atualizavel pelo proprio usuario (020: UPDATE por coluna
-- so em full_name, phone, avatar_url, creci). Sem isso qualquer logado fazia
-- `update profiles set role = 'admin'` e passava em eh_admin() e em toda policy.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, aud, role, email) values
  ('a0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@teste.local'),
  ('a0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'corretor@teste.local'),
  ('a0000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'semperfil@teste.local');
insert into public.profiles (id, full_name, role) values
  ('a0000000-0000-4000-8000-000000000001', 'Admin Teste', 'admin'),
  ('a0000000-0000-4000-8000-000000000002', 'Corretor Teste', 'corretor');

-- Privilegios de coluna ----------------------------------------------------------
select ok(has_column_privilege('authenticated', 'public.profiles', c, 'UPDATE'),
  'authenticated pode atualizar profiles.' || c)
from unnest(array['full_name', 'phone', 'avatar_url', 'creci']) c;

select ok(not has_column_privilege('authenticated', 'public.profiles', c, 'UPDATE'),
  'authenticated NAO atualiza profiles.' || c)
from unnest(array['id', 'role', 'oculto_no_crm', 'created_at', 'updated_at']) c;

select ok(not has_table_privilege('anon', 'public.profiles', 'UPDATE')
  and not has_any_column_privilege('anon', 'public.profiles', 'UPDATE'),
  'anon nao atualiza profiles');

select is((select column_default from information_schema.columns
            where table_schema = 'public' and table_name = 'profiles' and column_name = 'role'),
  '''corretor''::text', 'o papel padrao de um perfil novo e corretor');

-- Comportamento como corretor -----------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;

select throws_ok(
  $$update public.profiles set role = 'admin' where id = 'a0000000-0000-4000-8000-000000000002'$$,
  '42501', null, 'corretor nao se promove a admin');
select throws_ok(
  $$update public.profiles set role = 'corretor' where id = 'a0000000-0000-4000-8000-000000000002'$$,
  '42501', null, 'nem regrava o proprio role (mesmo com o mesmo valor)');
select lives_ok(
  $$update public.profiles set full_name = 'Nome Novo' where id = 'a0000000-0000-4000-8000-000000000002'$$,
  'corretor edita o proprio nome');
select lives_ok(
  $$update public.profiles set full_name = 'Invadido' where id = 'a0000000-0000-4000-8000-000000000001'$$,
  'update no perfil de outro nao da erro (RLS filtra a linha)');
select is(public.eh_admin(), false, 'corretor continua sem eh_admin()');

reset role;
select is((select role from public.profiles where id = 'a0000000-0000-4000-8000-000000000002'),
  'corretor', 'o role do corretor segue corretor');
select is((select full_name from public.profiles where id = 'a0000000-0000-4000-8000-000000000002'),
  'Nome Novo', 'o nome proprio foi alterado');
select is((select full_name from public.profiles where id = 'a0000000-0000-4000-8000-000000000001'),
  'Admin Teste', 'o perfil do admin nao foi alterado pelo corretor');

-- Conta sem perfil nao cria o proprio perfil como admin ---------------------------
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
set local role authenticated;

select throws_ok(
  $$insert into public.profiles (id, full_name, role)
    values ('a0000000-0000-4000-8000-000000000004', 'Auto Admin', 'admin')$$,
  '42501', null, 'conta sem perfil nao se cria como admin');

reset role;
select * from finish();
rollback;
