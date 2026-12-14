-- 09: endurecimento da 042 (e grants da 020/021/033/039) conferido no catalogo do
-- banco que as migrations realmente construiram.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

-- 1. anon so le as tabelas de conteudo ---------------------------------------------
select ok(has_table_privilege('anon', 'public.' || t, 'SELECT'), 'anon le public.' || t)
from unnest(array[
  'categories', 'imoveis', 'imovel_diferenciais', 'imovel_faqs', 'imovel_fases',
  'imovel_imagens', 'imovel_tipologias', 'imovel_tipos', 'lead_tipos',
  'parametros_simulador', 'posts'
]) t;

select ok(
  not (select bool_or(has_table_privilege('anon', 'public.' || t, p))
         from unnest(array['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p)
  and not has_any_column_privilege('anon', 'public.' || t, 'INSERT,UPDATE,REFERENCES'),
  'anon so tem SELECT em public.' || t
)
from unnest(array[
  'categories', 'imoveis', 'imovel_diferenciais', 'imovel_faqs', 'imovel_fases',
  'imovel_imagens', 'imovel_tipologias', 'imovel_tipos', 'lead_tipos',
  'parametros_simulador', 'posts', 'profiles'
]) t;

select ok(
  not (select bool_or(has_table_privilege(r, 'public.lead_rate_limit', p))
         from unnest(array['anon', 'authenticated']) r,
              unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p),
  'lead_rate_limit: nem anon nem authenticated tocam na tabela (so a service role)');

select is(
  (select count(*)::int
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
    cross join unnest(array['anon', 'authenticated']) r
    cross join unnest(array['TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and has_table_privilege(r, c.oid, p)),
  0, 'anon/authenticated sem TRUNCATE, REFERENCES e TRIGGER em qualquer tabela do schema public');

-- 2. EXECUTE de funcoes -------------------------------------------------------------
-- Formulario publico e limitador: so a service role (033, 041, 042).
select cmp_ok(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'criar\_lead\_%' or p.proname = 'registrar_tentativa_lead')),
  '>=', 5, 'existem os 4 criar_lead_* e registrar_tentativa_lead');
select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'criar\_lead\_%' or p.proname = 'registrar_tentativa_lead')
      and (has_function_privilege('anon', p.oid, 'EXECUTE')
           or has_function_privilege('authenticated', p.oid, 'EXECUTE'))),
  '{}'::text[], 'criar_lead_* e registrar_tentativa_lead nao sao executaveis por anon nem authenticated');
select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'criar\_lead\_%' or p.proname = 'registrar_tentativa_lead')
      and not has_function_privilege('service_role', p.oid, 'EXECUTE')),
  '{}'::text[], 'a service role executa todas elas');

-- Funcoes de trigger: ninguem precisa de EXECUTE.
select ok(
  not has_function_privilege('anon', to_regprocedure(f), 'EXECUTE')
  and not has_function_privilege('authenticated', to_regprocedure(f), 'EXECUTE'),
  f || ' nao e executavel por anon/authenticated')
from unnest(array['public.set_updated_at()', 'public.ig_set_atualizado_em()']) f;

-- eh_admin() e eh_membro_crm(): authenticated sim (as policies chamam), anon nao.
select ok(has_function_privilege('authenticated', to_regprocedure(f), 'EXECUTE'),
  'authenticated executa ' || f)
from unnest(array['public.eh_admin()', 'public.eh_membro_crm()']) f;
select ok(not has_function_privilege('anon', to_regprocedure(f), 'EXECUTE'),
  'anon nao executa ' || f)
from unnest(array['public.eh_admin()', 'public.eh_membro_crm()']) f;

-- RPCs do admin: authenticated mantem EXECUTE (grant explicito da 021/022).
select ok(has_function_privilege('authenticated', to_regprocedure(f), 'EXECUTE'),
  'authenticated executa ' || f)
from unnest(array[
  'public.salvar_imovel_imagens(uuid,jsonb)',
  'public.salvar_imovel_tipologias(uuid,jsonb)',
  'public.salvar_imovel_diferenciais(uuid,jsonb)',
  'public.salvar_imovel_faqs(uuid,jsonb)',
  'public.definir_tags_lead(uuid,text[])',
  'public.contar_leads_crm(text)',
  'public.mover_lead_crm(uuid,text,text,text,timestamptz)',
  'public.registrar_interacao_crm(uuid,text,text,timestamptz,text)'
]) f;

-- Internas (cron/trigger): ninguem de fora executa.
select ok(
  not has_function_privilege('authenticated', to_regprocedure(f), 'EXECUTE')
  and not has_function_privilege('anon', to_regprocedure(f), 'EXECUTE'),
  f || ' nao e executavel por authenticated/anon')
from unnest(array[
  'public.somar_dias_uteis(timestamptz,integer)',
  'public.agendar_lembrete_sla()',
  'public.arquivar_leads_finais_antigos()'
]) f;

-- 3. search_path fixo em toda funcao do schema public (exceto as de extensoes) -----------
select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind in ('f', 'p')
      and not exists (select 1 from pg_depend d
                       where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  '{}'::text[], 'toda funcao de public tem search_path fixo');

-- 4. Storage: sem listagem publica dos buckets publicos ------------------------------------
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname in ('blog_images_public_read', 'imovel_images_public_read')),
  0, 'as policies de SELECT publico dos buckets blog-images e imovel-images sairam');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and cmd = 'SELECT'
      and policyname in ('blog_images_admin_select', 'imovel_images_admin_select')),
  2, 'sobraram os SELECTs so de admin nesses buckets');

-- 5. pg_cron e indices ---------------------------------------------------------------------
select is((select schedule from cron.job where jobname = 'leads-limpar-rate-limit'), '30 6 * * *',
  'job diario que limpa lead_rate_limit existe');
select is((select schedule from cron.job where jobname = 'crm-arquivar-finais-antigos'), '0 6 * * *',
  'job diario de arquivamento de leads existe (03:00 BRT)');
select is((select count(*)::int from pg_indexes
            where schemaname = 'public' and indexname in ('idx_leads_imovel_id', 'idx_crm_lembretes_interacao_id')),
  2, 'indices das FKs usadas em join existem');

select * from finish();
rollback;
