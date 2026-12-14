-- 05: mover_lead_crm (017) e o caminho que troca a etapa: motivo obrigatorio em
-- perdido/nao-qualificado, concorrencia otimista (p_updated_at), historico e RLS.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, aud, role, email) values
  ('a0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'corretor1@teste.local'),
  ('a0000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'corretor2@teste.local');
insert into public.profiles (id, full_name, role) values
  ('a0000000-0000-4000-8000-000000000002', 'Corretor Um', 'corretor'),
  ('a0000000-0000-4000-8000-000000000003', 'Corretor Dois', 'corretor');

-- F = financiamento do corretor 1; I = imoveis do corretor 1; O = lead do corretor 2.
insert into public.leads (id, tipo, nome, email, telefone, corretor_id) values
  ('c0000000-0000-4000-8000-0000000000f1', 'financiamento', 'F', 'f@teste.local', '1', 'a0000000-0000-4000-8000-000000000002'),
  ('c0000000-0000-4000-8000-0000000000e1', 'imoveis',       'I', 'i@teste.local', '2', 'a0000000-0000-4000-8000-000000000002'),
  ('c0000000-0000-4000-8000-0000000000a1', 'financiamento', 'O', 'o@teste.local', '3', 'a0000000-0000-4000-8000-000000000003');

select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;

-- Motivo obrigatorio -------------------------------------------------------------
select throws_ok(
  $$select public.mover_lead_crm('c0000000-0000-4000-8000-0000000000f1'::uuid, 'perdido')$$,
  'P0001', 'MOTIVO_OBRIGATORIO', 'perdido sem motivo e recusado');
select throws_ok(
  $$select public.mover_lead_crm('c0000000-0000-4000-8000-0000000000e1'::uuid, 'nao-qualificado')$$,
  'P0001', 'MOTIVO_OBRIGATORIO', 'nao-qualificado sem motivo e recusado');
select throws_ok(
  $$select public.mover_lead_crm('c0000000-0000-4000-8000-0000000000f1'::uuid, 'perdido', 'outro', 'abc')$$,
  'P0001', 'MOTIVO_OBS_OBRIGATORIA', 'motivo "outro" exige observacao de pelo menos 5 caracteres');
select throws_ok(
  $$select public.mover_lead_crm('c0000000-0000-4000-8000-0000000000f1'::uuid, 'nao-qualificado', 'preco')$$,
  'P0001', 'ETAPA_INVALIDA', 'nao-qualificado so existe no pipeline de imoveis');
select throws_ok(
  $$select public.mover_lead_crm('c0000000-0000-4000-8000-0000000000f1'::uuid, 'etapa-que-nao-existe')$$,
  'P0001', 'ETAPA_INVALIDA', 'etapa inexistente e recusada');

-- Concorrencia otimista ------------------------------------------------------------
select throws_ok(
  $$select public.mover_lead_crm('c0000000-0000-4000-8000-0000000000f1'::uuid, 'simulacao', null, null,
                                  now() - interval '1 hour')$$,
  'P0001', 'LEAD_DESATUALIZADO', 'updated_at velho: concorrencia otimista recusa o movimento');

-- RLS: lead de outro corretor e invisivel, entao "nao encontrado".
select throws_ok(
  $$select public.mover_lead_crm('c0000000-0000-4000-8000-0000000000a1'::uuid, 'simulacao')$$,
  'P0001', 'LEAD_NAO_ENCONTRADO', 'nao move lead de outro corretor');

-- Movimento valido, com o updated_at certo ---------------------------------------
select is(
  (select (public.mover_lead_crm('c0000000-0000-4000-8000-0000000000f1'::uuid, 'simulacao', null, null,
            (select updated_at from public.leads where id = 'c0000000-0000-4000-8000-0000000000f1'))).status),
  'simulacao', 'movimento valido devolve o lead na nova etapa');

-- Perdido com motivo valido.
select is(
  (select (public.mover_lead_crm('c0000000-0000-4000-8000-0000000000f1'::uuid, 'perdido', 'preco', 'achou caro')).motivo_perda),
  'preco', 'perdido com motivo grava o motivo');

-- Mover para a mesma etapa e no-op (sem historico novo).
select lives_ok(
  $$select public.mover_lead_crm('c0000000-0000-4000-8000-0000000000f1'::uuid, 'perdido')$$,
  'mover para a etapa atual nao falha');

-- Voltar a uma etapa que nao exige motivo limpa o motivo.
select is(
  (select (public.mover_lead_crm('c0000000-0000-4000-8000-0000000000f1'::uuid, 'criado')).motivo_perda),
  null, 'sair de perdido limpa o motivo');

-- Nao-qualificado com motivo, em imoveis.
select is(
  (select (public.mover_lead_crm('c0000000-0000-4000-8000-0000000000e1'::uuid, 'nao-qualificado', 'lead-invalido')).status),
  'nao-qualificado', 'imoveis aceita nao-qualificado com motivo');

reset role;

-- Efeitos gravados ------------------------------------------------------------------
select is((select status from public.leads where id = 'c0000000-0000-4000-8000-0000000000f1'),
  'criado', 'o status do lead F ficou na ultima etapa movida');
select is((select status from public.leads where id = 'c0000000-0000-4000-8000-0000000000a1'),
  'criado', 'o lead de outro corretor nao se moveu');
select is((select count(*)::int from public.lead_status_historico
            where lead_id = 'c0000000-0000-4000-8000-0000000000f1'), 4,
  'historico: criado (insert) + simulacao + perdido + criado; o no-op nao gerou linha');
select is((select motivo_perda from public.lead_status_historico
            where lead_id = 'c0000000-0000-4000-8000-0000000000f1' and status_novo = 'perdido'),
  'preco', 'o historico guarda o motivo da perda');
select is((select motivo_obs from public.lead_status_historico
            where lead_id = 'c0000000-0000-4000-8000-0000000000f1' and status_novo = 'perdido'),
  'achou caro', 'o historico guarda a observacao do motivo');
select is((select alterado_por from public.lead_status_historico
            where lead_id = 'c0000000-0000-4000-8000-0000000000f1' and status_novo = 'simulacao'),
  'a0000000-0000-4000-8000-000000000002'::uuid, 'o historico registra quem moveu (auth.uid())');
select ok((select status_alterado_em from public.leads where id = 'c0000000-0000-4000-8000-0000000000e1') is not null,
  'status_alterado_em preenchido');
select is((select count(*)::int from public.lead_status_historico
            where lead_id = 'c0000000-0000-4000-8000-0000000000e1'), 2,
  'imoveis: historico com criado + nao-qualificado');

select * from finish();
rollback;
