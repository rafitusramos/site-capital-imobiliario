-- 01: o papel `anon` (a chave publica do site) nao ve nem altera nada do CRM.
-- Regressao da 031 (hot-fix: anon lia, alterava e apagava leads sem responsavel)
-- e da 042. Roda no banco LOCAL descartavel do CI; nunca em producao.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

-- Lead sem responsavel: exatamente o que o anon conseguia ler antes da 031.
insert into public.leads (id, tipo, nome, email, telefone)
values ('c0000000-0000-4000-8000-000000000001', 'financiamento', 'Lead Teste', 'lead@teste.local', '19999999999');

-- 1. Sem privilegio algum (tabela ou coluna) em tabelas e views do CRM ------
select ok(
  not (select bool_or(has_table_privilege('anon', 'public.' || t, p))
         from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p)
  and not has_any_column_privilege('anon', 'public.' || t, 'SELECT,INSERT,UPDATE,REFERENCES'),
  'anon sem nenhum privilegio em public.' || t
)
from unnest(array[
  'leads', 'lead_financiamento', 'lead_home_equity', 'lead_imovel', 'lead_consorcio',
  'lead_status_historico', 'lead_interacoes', 'lead_tags', 'crm_lembretes',
  'crm_simulacoes', 'crm_emails', 'crm_exclusoes', 'crm_etapas',
  'crm_interacao_tipos', 'crm_motivos_perda', 'crm_tags',
  'vw_leads_crm', 'vw_crm_timeline', 'lead_rate_limit'
]) t;

-- 2. Nenhuma RPC do CRM/admin executavel pelo anon ---------------------------
select ok(
  not has_function_privilege('anon', to_regprocedure(f), 'EXECUTE'),
  'anon nao executa ' || f
)
from unnest(array[
  'public.mover_lead_crm(uuid,text,text,text,timestamptz)',
  'public.registrar_interacao_crm(uuid,text,text,timestamptz,text)',
  'public.definir_tags_lead(uuid,text[])',
  'public.contar_leads_crm(text)',
  'public.eh_admin()',
  'public.eh_membro_crm()',
  'public.somar_dias_uteis(timestamptz,integer)',
  'public.agendar_lembrete_sla()',
  'public.arquivar_leads_finais_antigos()',
  'public.salvar_imovel_imagens(uuid,jsonb)',
  'public.salvar_imovel_tipologias(uuid,jsonb)',
  'public.salvar_imovel_diferenciais(uuid,jsonb)'
]) f;

-- 3. Comportamento real como anon --------------------------------------------
set local role anon;

select throws_ok($$select count(*) from public.leads$$, '42501', null, 'anon nao le leads');
select throws_ok(
  $$insert into public.leads (tipo, nome, email, telefone) values ('financiamento', 'x', 'x@x.x', '1')$$,
  '42501', null, 'anon nao insere lead');
select throws_ok($$update public.leads set nome = 'invadido'$$, '42501', null, 'anon nao altera lead');
select throws_ok($$delete from public.leads$$, '42501', null, 'anon nao apaga lead');
select throws_ok($$truncate public.leads$$, '42501', null, 'anon nao da truncate em leads');
select throws_ok($$select count(*) from public.lead_financiamento$$, '42501', null, 'anon nao le detalhe de lead');
select throws_ok($$select count(*) from public.vw_leads_crm$$, '42501', null, 'anon nao le a view do quadro');
select throws_ok(
  $$select public.mover_lead_crm('c0000000-0000-4000-8000-000000000001'::uuid, 'ganho')$$,
  '42501', null, 'anon nao move lead');
select throws_ok($$select public.eh_membro_crm()$$, '42501', null, 'anon nao chama eh_membro_crm');
select throws_ok($$select * from public.contar_leads_crm()$$, '42501', null, 'anon nao conta leads');

-- Conteudo publico segue legivel (o site le com a chave anon).
select lives_ok($$select count(*) from public.posts$$, 'anon ainda le posts (conteudo publico)');

reset role;
select * from finish();
rollback;
