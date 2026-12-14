-- 03b: lead SEM responsavel (`corretor_id is null`) e exclusivo de admin desde a
-- migration 043. Ate a 039 o corretor via, editava e "assumia" esse lead; aqui o
-- corretor ve 0, o UPDATE nao casa nenhuma linha (sem erro, zero linhas) e o lead
-- segue sem dono. So o admin ve e distribui.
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

select is((select count(*)::int from public.leads), 0, 'corretor nao ve lead sem responsavel (043)');
update public.leads set nome = 'L2 editado' where id = 'c0000000-0000-4000-8000-000000000002';
select lives_ok(
  $$update public.leads set corretor_id = 'a0000000-0000-4000-8000-000000000002'
     where id = 'c0000000-0000-4000-8000-000000000005'$$,
  'UPDATE do corretor em lead sem responsavel nao erra, so nao casa linha (043)');
delete from public.leads where id = 'c0000000-0000-4000-8000-000000000002';

reset role;

select is((select nome from public.leads where id = 'c0000000-0000-4000-8000-000000000002'),
  'L2', 'corretor nao edita lead sem responsavel (043)');
select is((select count(*)::int from public.leads where id = 'c0000000-0000-4000-8000-000000000002'), 1,
  'corretor nao apaga lead sem responsavel (DELETE so admin)');
select is((select corretor_id from public.leads where id = 'c0000000-0000-4000-8000-000000000005'),
  null::uuid, 'corretor nao assume lead sem responsavel (043)');

select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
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
