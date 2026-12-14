-- 07: arquivar_leads_finais_antigos (023): ganho/perdido ha mais de 30 dias saem do
-- quadro; nao-qualificado nao; lead restaurado nao e re-arquivado ate mudar de etapa.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- Colunas: id, tipo, status, status_alterado_em, restaurado_em.
insert into public.leads (id, tipo, nome, email, telefone, status, status_alterado_em, restaurado_em) values
  -- a: ganho ha 40 dias                       -> arquiva
  ('c0000000-0000-4000-8000-0000000000a1', 'financiamento', 'a', 'a@t.local', '1', 'ganho',   now() - interval '40 days', null),
  -- b: perdido ha 40 dias                     -> arquiva
  ('c0000000-0000-4000-8000-0000000000b1', 'financiamento', 'b', 'b@t.local', '2', 'perdido', now() - interval '40 days', null),
  -- c: nao-qualificado ha 40 dias             -> NAO arquiva
  ('c0000000-0000-4000-8000-0000000000c1', 'imoveis',       'c', 'c@t.local', '3', 'nao-qualificado', now() - interval '40 days', null),
  -- d: ganho ha 10 dias                       -> NAO arquiva
  ('c0000000-0000-4000-8000-0000000000d1', 'financiamento', 'd', 'd@t.local', '4', 'ganho',   now() - interval '10 days', null),
  -- e: ganho ha 40 dias, restaurado ha 1 dia  -> NAO arquiva (restaurado depois de entrar na etapa)
  ('c0000000-0000-4000-8000-0000000000e1', 'financiamento', 'e', 'e@t.local', '5', 'ganho',   now() - interval '40 days', now() - interval '1 day'),
  -- f: ganho ha 40 dias, restaurado ha 60 dias (antes de entrar na etapa) -> arquiva
  ('c0000000-0000-4000-8000-0000000000f1', 'financiamento', 'f', 'f@t.local', '6', 'ganho',   now() - interval '40 days', now() - interval '60 days'),
  -- g: etapa ativa parada ha 40 dias          -> NAO arquiva
  ('c0000000-0000-4000-8000-000000000091', 'financiamento', 'g', 'g@t.local', '7', 'simulacao', now() - interval '40 days', null),
  -- h: ganho ha 31 dias de outro pipeline     -> arquiva
  ('c0000000-0000-4000-8000-0000000000a2', 'home-equity',   'h', 'h@t.local', '8', 'ganho',   now() - interval '31 days', null);

-- Ja arquivado (por uma pessoa) nao e tocado.
insert into public.leads (id, tipo, nome, email, telefone, status, status_alterado_em, arquivado_em)
values ('c0000000-0000-4000-8000-0000000000a3', 'financiamento', 'i', 'i@t.local', '9', 'ganho',
        now() - interval '50 days', now() - interval '5 days');

select is(public.arquivar_leads_finais_antigos(), 4, 'a funcao devolve quantos leads arquivou (a, b, f, h)');

select isnt((select arquivado_em from public.leads where id = 'c0000000-0000-4000-8000-0000000000a1'), null,
  'ganho antigo foi arquivado');
select is((select arquivado_por from public.leads where id = 'c0000000-0000-4000-8000-0000000000a1'), null,
  'arquivado_por nulo = sistema');
select isnt((select arquivado_em from public.leads where id = 'c0000000-0000-4000-8000-0000000000b1'), null,
  'perdido antigo foi arquivado');
select is((select arquivado_em from public.leads where id = 'c0000000-0000-4000-8000-0000000000c1'), null,
  'nao-qualificado nao e arquivado');
select is((select arquivado_em from public.leads where id = 'c0000000-0000-4000-8000-0000000000d1'), null,
  'ganho recente (10 dias) nao e arquivado');
select is((select arquivado_em from public.leads where id = 'c0000000-0000-4000-8000-0000000000e1'), null,
  'lead restaurado depois de entrar na etapa nao e re-arquivado');
select isnt((select arquivado_em from public.leads where id = 'c0000000-0000-4000-8000-0000000000f1'), null,
  'restauracao anterior a entrada na etapa nao protege o lead');
select is((select arquivado_em from public.leads where id = 'c0000000-0000-4000-8000-000000000091'), null,
  'etapa ativa nao e arquivada, por mais parada que esteja');
select isnt((select arquivado_em from public.leads where id = 'c0000000-0000-4000-8000-0000000000a2'), null,
  'vale para os outros pipelines (home-equity)');
select is((select arquivado_em::date from public.leads where id = 'c0000000-0000-4000-8000-0000000000a3'),
  (now() - interval '5 days')::date, 'lead ja arquivado por pessoa nao e tocado');

-- Segunda execucao nao encontra nada novo.
select is(public.arquivar_leads_finais_antigos(), 0, 'rodar de novo nao arquiva mais nada');

select * from finish();
rollback;
