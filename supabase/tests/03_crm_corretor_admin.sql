-- 03: visibilidade e escrita de leads por papel (039: leads_membros_select|insert|update
-- e leads_admin_delete). Corretor ve os proprios e os sem responsavel, edita, mas NAO
-- apaga; admin ve tudo e e o unico que apaga.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, aud, role, email) values
  ('a0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@teste.local'),
  ('a0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'corretor1@teste.local'),
  ('a0000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'corretor2@teste.local');
insert into public.profiles (id, full_name, role) values
  ('a0000000-0000-4000-8000-000000000001', 'Admin Teste', 'admin'),
  ('a0000000-0000-4000-8000-000000000002', 'Corretor Um', 'corretor'),
  ('a0000000-0000-4000-8000-000000000003', 'Corretor Dois', 'corretor');

-- L1 = do corretor 1; L2 = sem responsavel; L3 = do corretor 2.
insert into public.leads (id, tipo, nome, email, telefone, corretor_id) values
  ('c0000000-0000-4000-8000-000000000001', 'financiamento', 'L1', 'l1@teste.local', '1', 'a0000000-0000-4000-8000-000000000002'),
  ('c0000000-0000-4000-8000-000000000002', 'financiamento', 'L2', 'l2@teste.local', '2', null),
  ('c0000000-0000-4000-8000-000000000003', 'financiamento', 'L3', 'l3@teste.local', '3', 'a0000000-0000-4000-8000-000000000003');

-- Corretor 1 ------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;

select is((select count(*)::int from public.leads), 2, 'corretor ve so os proprios e os sem responsavel');
select is((select count(*)::int from public.leads where id = 'c0000000-0000-4000-8000-000000000003'), 0,
  'corretor nao ve lead de outro corretor');
select is((select count(*)::int from public.leads where id in
  ('c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002')), 2,
  'corretor ve L1 (proprio) e L2 (sem responsavel)');
select is(public.eh_admin(), false, 'corretor nao e admin');
select is(public.eh_membro_crm(), true, 'corretor e membro do CRM');

update public.leads set nome = 'L1 editado' where id = 'c0000000-0000-4000-8000-000000000001';
update public.leads set nome = 'L2 editado' where id = 'c0000000-0000-4000-8000-000000000002';
update public.leads set nome = 'L3 invadido' where id = 'c0000000-0000-4000-8000-000000000003';
delete from public.leads where id = 'c0000000-0000-4000-8000-000000000001';
delete from public.leads where id = 'c0000000-0000-4000-8000-000000000002';

select lives_ok(
  $$insert into public.leads (id, tipo, nome, email, telefone, corretor_id)
    values ('c0000000-0000-4000-8000-000000000004', 'financiamento', 'L4', 'l4@teste.local', '4',
            'a0000000-0000-4000-8000-000000000002')$$,
  'corretor cria lead atribuido a si');
select throws_ok(
  $$insert into public.leads (tipo, nome, email, telefone, corretor_id)
    values ('financiamento', 'x', 'x@x.x', '1', 'a0000000-0000-4000-8000-000000000003')$$,
  '42501', null, 'corretor nao cria lead atribuido a outro corretor');
select throws_ok(
  $$update public.leads set corretor_id = 'a0000000-0000-4000-8000-000000000003'
     where id = 'c0000000-0000-4000-8000-000000000001'$$,
  'P0001', 'ATRIBUICAO_NAO_PERMITIDA', 'corretor nao repassa lead para outro corretor');

reset role;

select is((select nome from public.leads where id = 'c0000000-0000-4000-8000-000000000001'),
  'L1 editado', 'corretor editou o proprio lead');
select is((select nome from public.leads where id = 'c0000000-0000-4000-8000-000000000002'),
  'L2 editado', 'corretor editou lead sem responsavel');
select is((select nome from public.leads where id = 'c0000000-0000-4000-8000-000000000003'),
  'L3', 'corretor nao alterou lead de outro corretor');
select is((select count(*)::int from public.leads where id in
  ('c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002')), 2,
  'corretor nao apagou nenhum lead (DELETE so admin)');

-- Admin -------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

select is(public.eh_admin(), true, 'admin e admin');
select is((select count(*)::int from public.leads), 4, 'admin ve todos os leads');

update public.leads set nome = 'L3 pelo admin' where id = 'c0000000-0000-4000-8000-000000000003';
update public.leads set corretor_id = 'a0000000-0000-4000-8000-000000000003'
 where id = 'c0000000-0000-4000-8000-000000000001';
delete from public.leads where id = 'c0000000-0000-4000-8000-000000000003';
delete from public.leads where id = 'c0000000-0000-4000-8000-000000000004';

reset role;

select is((select nome from public.leads where id = 'c0000000-0000-4000-8000-000000000003'), null,
  'admin apagou lead de outro corretor');
select is((select count(*)::int from public.leads where id = 'c0000000-0000-4000-8000-000000000004'), 0,
  'admin apagou outro lead');
select is((select corretor_id from public.leads where id = 'c0000000-0000-4000-8000-000000000001'),
  'a0000000-0000-4000-8000-000000000003'::uuid, 'admin reatribuiu lead');

-- DELETE em `leads` so passa pela policy leads_admin_delete (eh_admin()).
select ok(
  (select count(*) = 1 from pg_policies
    where schemaname = 'public' and tablename = 'leads' and cmd = 'DELETE'
      and policyname = 'leads_admin_delete'),
  'existe uma unica policy de DELETE em leads: leads_admin_delete');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'leads' and cmd = 'ALL'),
  0, 'nenhuma policy `for all` em leads (reabriria o DELETE)');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'leads' and roles && array['anon', 'public']::name[]),
  0, 'nenhuma policy de leads vale para anon/public');

select * from finish();
rollback;
