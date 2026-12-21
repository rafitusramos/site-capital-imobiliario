-- 10: maquete 3D (044). Leitura publica so de publicada + imovel ativo, escrita so de
-- admin, cascata da tipologia e a RPC de fotos.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, aud, role, email) values
  ('a0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@teste.local'),
  ('a0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'corretor1@teste.local');
insert into public.profiles (id, full_name, role) values
  ('a0000000-0000-4000-8000-000000000001', 'Admin Teste', 'admin'),
  ('a0000000-0000-4000-8000-000000000002', 'Corretor Um', 'corretor');

insert into public.imoveis (id, slug, titulo, status, tipo_id, fase_id)
select v.id::uuid, v.slug, v.titulo, v.status,
       (select id from public.imovel_tipos where slug = 'apartamento'),
       (select id from public.imovel_fases where slug = 'lancamento')
from (values
  ('d0000000-0000-4000-8000-000000000001', 'mq-ativo', 'Ativo', 'ativo'),
  ('d0000000-0000-4000-8000-000000000002', 'mq-inativo', 'Inativo', 'inativo')
) as v(id, slug, titulo, status);
insert into public.imovel_tipologias (id, imovel_id, nome) values
  ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'T1'),
  ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'T2'),
  ('e0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000002', 'T3'),
  ('e0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000001', 'T4');
insert into public.imovel_maquetes (id, imovel_id, tipologia_id, planta_origem_url, dados, status) values
  ('f0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001',
   'e0000000-0000-4000-8000-000000000001', 'https://x/p1.webp', '{}', 'publicada'),
  ('f0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001',
   'e0000000-0000-4000-8000-000000000002', 'https://x/p2.webp', '{}', 'rascunho'),
  ('f0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000002',
   'e0000000-0000-4000-8000-000000000003', 'https://x/p3.webp', '{}', 'publicada'),
  ('f0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000001',
   'e0000000-0000-4000-8000-000000000004', 'https://x/p4.webp', '{}', 'publicada');
insert into public.imovel_maquete_fotos (id, maquete_id, comodo_id, url) values
  ('b0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 'sala', 'https://x/f1.webp'),
  ('b0000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000004', 'sala', 'https://x/f4.webp'),
  ('b0000000-0000-4000-8000-000000000005', 'f0000000-0000-4000-8000-000000000001', 'cozinha', 'https://x/f5.webp');

-- anon -----------------------------------------------------------------------------
set local role anon;
select is((select count(*)::int from public.imovel_maquetes
            where id = 'f0000000-0000-4000-8000-000000000001'), 1,
  'anon le maquete publicada de imovel ativo');
select is((select count(*)::int from public.imovel_maquetes
            where id = 'f0000000-0000-4000-8000-000000000002'), 0, 'anon nao le rascunho');
select is((select count(*)::int from public.imovel_maquetes
            where id = 'f0000000-0000-4000-8000-000000000003'), 0,
  'anon nao le maquete publicada de imovel inativo');
select is((select count(*)::int from public.imovel_maquete_fotos
            where id = 'b0000000-0000-4000-8000-000000000001'), 1,
  'anon le foto de maquete publicada de imovel ativo');
reset role;

select ok(
  not (select bool_or(has_table_privilege('anon', 'public.' || t, p))
         from unnest(array['imovel_maquetes', 'imovel_maquete_fotos']) t,
              unnest(array['INSERT','UPDATE','DELETE','TRUNCATE']) p),
  'anon sem INSERT/UPDATE/DELETE/TRUNCATE nas tabelas da maquete');

-- corretor (nao admin) -------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$insert into public.imovel_maquetes (imovel_id, tipologia_id, planta_origem_url, dados)
    values ('d0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004', 'https://x', '{}')$$,
  '42501', null, 'corretor nao insere maquete');
update public.imovel_maquetes set status = 'rascunho' where id = 'f0000000-0000-4000-8000-000000000001';
reset role;
select is((select status from public.imovel_maquetes where id = 'f0000000-0000-4000-8000-000000000001'),
  'publicada', 'corretor nao altera maquete (UPDATE nao casa linha)');

-- admin ----------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$update public.imovel_maquetes set modelo_ia = 'teste' where id = 'f0000000-0000-4000-8000-000000000002'$$,
  'admin atualiza maquete');
reset role;
select is((select modelo_ia from public.imovel_maquetes where id = 'f0000000-0000-4000-8000-000000000002'),
  'teste', 'a atualizacao do admin gravou');

-- RPC de fotos: item de outra maquete -----------------------------------------------
set local role authenticated;
select throws_ok(
  $$select public.salvar_maquete_fotos('f0000000-0000-4000-8000-000000000001',
      '[{"id":"b0000000-0000-4000-8000-000000000004","comodo_id":"sala","url":"https://x/f4.webp"}]'::jsonb)$$,
  'ITEM_NAO_ENCONTRADO', 'item de outra maquete levanta ITEM_NAO_ENCONTRADO');
select throws_ok(
  $$select public.salvar_maquete_fotos('f0000000-0000-4000-8000-0000000000ff', '[]'::jsonb)$$,
  'MAQUETE_NAO_ENCONTRADA', 'maquete inexistente levanta MAQUETE_NAO_ENCONTRADA');
select lives_ok(
  $$select public.salvar_maquete_fotos('f0000000-0000-4000-8000-000000000001',
      '[{"id":"b0000000-0000-4000-8000-000000000001","comodo_id":"quarto","url":"https://x/f1.webp","ordem":5},
        {"url":"https://x/nova.webp","origem":"ia"}]'::jsonb)$$,
  'RPC grava a lista: atualiza, apaga o que saiu e insere o novo');
reset role;
select is((select count(*)::int from public.imovel_maquete_fotos
            where id = 'b0000000-0000-4000-8000-000000000005'), 0,
  'RPC apagou a foto que saiu da lista');
select is((select count(*)::int from public.imovel_maquete_fotos
            where maquete_id = 'f0000000-0000-4000-8000-000000000001'
              and url = 'https://x/nova.webp' and origem = 'ia'), 1,
  'RPC inseriu a foto nova com origem ia');
select is((select comodo_id || ':' || ordem from public.imovel_maquete_fotos
            where id = 'b0000000-0000-4000-8000-000000000001'), 'quarto:5',
  'RPC atualizou comodo_id e ordem do item com id');

-- cascata ---------------------------------------------------------------------------
delete from public.imovel_tipologias where id = 'e0000000-0000-4000-8000-000000000004';
select is(
  (select count(*)::int from public.imovel_maquetes where id = 'f0000000-0000-4000-8000-000000000004')
  + (select count(*)::int from public.imovel_maquete_fotos where maquete_id = 'f0000000-0000-4000-8000-000000000004'),
  0, 'apagar a tipologia apaga a maquete e as fotos');

select * from finish();
rollback;
