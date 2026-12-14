-- 03b: REGRA QUE MUDA. Hoje (039) um corretor ve e altera lead SEM responsavel
-- (`corretor_id is null`) e pode "assumi-lo". A migration 043 (branch
-- feature/testes-e2e-trava) torna esse lead exclusivo de admin: quando ela entrar,
-- inverta as asserções marcadas "VIGENTE ATE A 043" abaixo (corretor passa a ver 0,
-- nao edita e nao assume).
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, aud, role, email) values
  ('a0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@teste.local'),
  ('a0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'corretor1@teste.local');
insert into public.profiles (id, full_name, role) values
  ('a0000000-0000-4000-8000-000000000001', 'Admin Teste', 'admin'),
  ('a0000000-0000-4000-8000-000000000002', 'Corretor Um', 'corretor');
insert into public.leads (id, tipo, nome, email, telefone, corretor_id) values
  ('c0000000-0000-4000-8000-000000000002', 'financiamento', 'L2', 'l2@teste.local', '2', null),
  ('c0000000-0000-4000-8000-000000000005', 'financiamento', 'L5', 'l5@teste.local', '5', null);

select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;

-- VIGENTE ATE A 043
select is((select count(*)::int from public.leads), 2, 'VIGENTE ATE A 043: corretor ve lead sem responsavel');
update public.leads set nome = 'L2 editado' where id = 'c0000000-0000-4000-8000-000000000002';
-- VIGENTE ATE A 043
select lives_ok(
  $$update public.leads set corretor_id = 'a0000000-0000-4000-8000-000000000002'
     where id = 'c0000000-0000-4000-8000-000000000005'$$,
  'VIGENTE ATE A 043: corretor assume lead sem responsavel');
delete from public.leads where id = 'c0000000-0000-4000-8000-000000000002';

reset role;

-- VIGENTE ATE A 043
select is((select nome from public.leads where id = 'c0000000-0000-4000-8000-000000000002'),
  'L2 editado', 'VIGENTE ATE A 043: corretor editou lead sem responsavel');
-- Estas valem antes e depois da 043:
select is((select count(*)::int from public.leads where id = 'c0000000-0000-4000-8000-000000000002'), 1,
  'corretor nao apaga lead sem responsavel (DELETE so admin)');
select is((select corretor_id from public.leads where id = 'c0000000-0000-4000-8000-000000000005'),
  'a0000000-0000-4000-8000-000000000002'::uuid, 'VIGENTE ATE A 043: lead assumido ficou com o corretor');

select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
-- Valem antes e depois da 043:
select is((select count(*)::int from public.leads), 2, 'admin ve os leads sem responsavel');
select lives_ok(
  $$update public.leads set corretor_id = 'a0000000-0000-4000-8000-000000000002'
     where id = 'c0000000-0000-4000-8000-000000000002'$$,
  'admin distribui lead sem responsavel');
reset role;
select is((select corretor_id from public.leads where id = 'c0000000-0000-4000-8000-000000000002'),
  'a0000000-0000-4000-8000-000000000002'::uuid, 'a distribuicao pelo admin foi gravada');

select * from finish();
rollback;
