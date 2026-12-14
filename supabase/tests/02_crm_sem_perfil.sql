-- 02: conta autenticada SEM linha em `profiles` nao ve nem altera nada do CRM
-- (039, eh_membro_crm()). Regressao do P0 antigo: `leads_visiveis` liberava
-- `corretor_id is null` a QUALQUER conta logada.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

-- Membro (admin) e conta sem perfil.
insert into auth.users (id, aud, role, email) values
  ('a0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'admin@teste.local'),
  ('a0000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'semperfil@teste.local');
insert into public.profiles (id, full_name, role)
values ('a0000000-0000-4000-8000-000000000002', 'Admin Teste', 'admin');

-- Lead sem responsavel com detalhe, interacao e lembrete (o trigger 029 cria um).
insert into public.leads (id, tipo, nome, email, telefone)
values ('c0000000-0000-4000-8000-000000000001', 'financiamento', 'Lead Teste', 'lead@teste.local', '19999999999');
insert into public.lead_financiamento (lead_id) values ('c0000000-0000-4000-8000-000000000001');
insert into public.lead_interacoes (lead_id, tipo, conteudo)
values ('c0000000-0000-4000-8000-000000000001', 'nota', 'nota de teste');

-- Controles (como dono do banco): os dados existem, entao os zeros abaixo
-- vem da policy e nao de tabela vazia.
select is((select count(*)::int from public.leads), 1, 'controle: o lead existe');
select ok((select count(*) from public.lead_status_historico) > 0, 'controle: ha historico');
select ok((select count(*) from public.crm_lembretes) > 0, 'controle: ha lembrete automatico');
select ok((select count(*) from public.crm_etapas) > 0, 'controle: ha etapas');
select ok((select count(*) from public.crm_motivos_perda) > 0, 'controle: ha motivos de perda');

-- Conta sem perfil -----------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
set local role authenticated;

select is((select count(*)::int from public.leads), 0, 'sem perfil: nao ve leads');
select is((select count(*)::int from public.lead_financiamento), 0, 'sem perfil: nao ve detalhe de lead');
select is((select count(*)::int from public.lead_interacoes), 0, 'sem perfil: nao ve interacoes');
select is((select count(*)::int from public.lead_status_historico), 0, 'sem perfil: nao ve historico');
select is((select count(*)::int from public.crm_lembretes), 0, 'sem perfil: nao ve lembretes');
select is((select count(*)::int from public.vw_leads_crm), 0, 'sem perfil: view do quadro vazia');
select is((select count(*)::int from public.vw_crm_timeline), 0, 'sem perfil: timeline vazia');
select is((select count(*)::int from public.crm_etapas), 0, 'sem perfil: nao le etapas');
select is((select count(*)::int from public.crm_motivos_perda), 0, 'sem perfil: nao le motivos de perda');
select is((select count(*)::int from public.crm_interacao_tipos), 0, 'sem perfil: nao le tipos de interacao');
select is((select count(*)::int from public.profiles), 0, 'sem perfil: nao le profiles');
select is((select count(*)::int from public.contar_leads_crm()), 0, 'sem perfil: contar_leads_crm vazio');
select is(public.eh_membro_crm(), false, 'sem perfil: eh_membro_crm() e falso');
select is(public.eh_admin(), false, 'sem perfil: eh_admin() e falso');

select throws_ok(
  $$insert into public.leads (tipo, nome, email, telefone) values ('financiamento', 'x', 'x@x.x', '1')$$,
  '42501', null, 'sem perfil: nao insere lead');
select throws_ok(
  $$insert into public.lead_interacoes (lead_id, tipo, conteudo)
    values ('c0000000-0000-4000-8000-000000000001', 'nota', 'invasao')$$,
  '42501', null, 'sem perfil: nao registra interacao');
select throws_ok(
  $$select public.mover_lead_crm('c0000000-0000-4000-8000-000000000001'::uuid, 'ganho')$$,
  'P0001', 'LEAD_NAO_ENCONTRADO', 'sem perfil: nao move lead (RLS esconde o lead)');

-- UPDATE/DELETE em linha invisivel nao falha: afeta zero linhas. Confere depois.
update public.leads set nome = 'invadido' where id = 'c0000000-0000-4000-8000-000000000001';
delete from public.leads where id = 'c0000000-0000-4000-8000-000000000001';

reset role;
select is((select nome from public.leads where id = 'c0000000-0000-4000-8000-000000000001'),
  'Lead Teste', 'sem perfil: update nao alterou o lead e delete nao o apagou');

-- Controle positivo: o membro (admin; desde a 043 lead sem dono e so de admin) enxerga o mesmo lead
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;

select is((select count(*)::int from public.leads), 1, 'membro admin: ve o lead sem responsavel');
select is(public.eh_membro_crm(), true, 'membro: eh_membro_crm() e verdadeiro');

reset role;
select * from finish();
rollback;
