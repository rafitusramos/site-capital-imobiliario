-- 06: SLA em dias uteis (029): somar_dias_uteis e o trigger agendar_lembrete_sla.
-- Mesma regua de lib/crm/dias-uteis.ts (seg-sex, sem feriados, fuso America/Sao_Paulo).
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- 1. somar_dias_uteis ----------------------------------------------------------
-- 2026-07-13 e segunda-feira. SP e UTC-3 o ano todo.
select is(public.somar_dias_uteis('2026-07-17 10:00-03', 1), '2026-07-20 18:00-03'::timestamptz,
  'sexta + 1 dia util = segunda 18:00');
select is(public.somar_dias_uteis('2026-07-18 10:00-03', 1), '2026-07-20 18:00-03'::timestamptz,
  'sabado + 1 = segunda 18:00');
select is(public.somar_dias_uteis('2026-07-19 10:00-03', 1), '2026-07-20 18:00-03'::timestamptz,
  'domingo + 1 = segunda 18:00');
select is(public.somar_dias_uteis('2026-07-13 10:00-03', 1), '2026-07-14 18:00-03'::timestamptz,
  'segunda + 1 = terca 18:00');
select is(public.somar_dias_uteis('2026-07-16 10:00-03', 2), '2026-07-20 18:00-03'::timestamptz,
  'quinta + 2 = segunda (pula o fim de semana)');
select is(public.somar_dias_uteis('2026-07-13 10:00-03', 5), '2026-07-20 18:00-03'::timestamptz,
  'segunda + 5 = segunda seguinte');
select is(public.somar_dias_uteis('2026-07-13 10:00-03', 10), '2026-07-27 18:00-03'::timestamptz,
  'duas semanas cheias = 10 dias uteis');
select is(public.somar_dias_uteis('2026-07-13 10:00-03', 0), '2026-07-13 18:00-03'::timestamptz,
  '0 dias = 18:00 do mesmo dia');
select is(public.somar_dias_uteis('2026-07-13 10:00-03', null), '2026-07-13 18:00-03'::timestamptz,
  'dias nulos = 0');
select is(public.somar_dias_uteis('2026-07-13 10:00-03', -3), '2026-07-13 18:00-03'::timestamptz,
  'dias negativos = 0 (greatest(.., 0))');
-- Borda de fuso: 23:00 de segunda em SP ja e terca em UTC; vale o dia de SP.
select is(public.somar_dias_uteis('2026-07-14 02:00+00', 1), '2026-07-14 18:00-03'::timestamptz,
  'segunda 23:00 SP (terca 02:00 UTC) + 1 = terca 18:00 SP');
select is(public.somar_dias_uteis('2026-07-13 23:00+00', 1), '2026-07-14 18:00-03'::timestamptz,
  'segunda 20:00 SP (23:00 UTC) + 1 = terca 18:00 SP');
select is(public.somar_dias_uteis('2026-07-18 02:00+00', 1), '2026-07-20 18:00-03'::timestamptz,
  'sexta 23:00 SP (sabado 02:00 UTC) + 1 = segunda 18:00 SP');

-- 2. Trigger agendar_lembrete_sla ------------------------------------------------
-- Entrada no pipeline: financiamento "criado" tem SLA de 1 dia util.
insert into public.leads (id, tipo, nome, email, telefone)
values ('c0000000-0000-4000-8000-000000000001', 'financiamento', 'L1', 'l1@teste.local', '1');

select is((select count(*)::int from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico and not concluido), 1,
  'lead novo ganha 1 lembrete automatico pendente');
select is((select agendado_para from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico),
  public.somar_dias_uteis(now(), 1), 'o lembrete vence no fim do prazo da etapa (SLA 1 dia util)');
select ok((select descricao from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico)
          like 'Prazo da etapa Criado (1 dia%', 'a descricao cita a etapa e o prazo');

-- Lembrete manual: nunca e tocado pelo trigger.
insert into public.crm_lembretes (id, lead_id, agendado_para, descricao)
values ('d0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
        now() + interval '3 days', 'ligar para o cliente');
create temp table auto_antigo as
  select id from public.crm_lembretes
   where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico;

-- Troca de etapa (simulacao, SLA 2): substitui o automatico pendente.
update public.leads set status = 'simulacao' where id = 'c0000000-0000-4000-8000-000000000001';

select is((select count(*)::int from public.crm_lembretes where id in (select id from auto_antigo)), 0,
  'troca de etapa apaga o automatico pendente da etapa anterior');
select is((select count(*)::int from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico and not concluido), 1,
  'e cria 1 novo automatico para a nova etapa');
select ok((select descricao from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico and not concluido)
          like 'Prazo da etapa %(2 dias%', 'o novo lembrete traz o SLA de 2 dias uteis da simulacao');
select is((select agendado_para from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico and not concluido),
  public.somar_dias_uteis(now(), 2), 'o novo lembrete vence em 2 dias uteis');
select is((select count(*)::int from public.crm_lembretes
            where id = 'd0000000-0000-4000-8000-000000000001' and not automatico), 1,
  'o lembrete manual continua la');

-- Automatico ja concluido sobrevive a troca de etapa; so os pendentes sao substituidos.
update public.crm_lembretes set concluido = true, concluido_em = now()
 where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico;
update public.leads set status = 'pre-aprovacao' where id = 'c0000000-0000-4000-8000-000000000001';

select is((select count(*)::int from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico), 2,
  'automatico concluido fica no historico; ha mais um novo');
select is((select count(*)::int from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico and not concluido), 1,
  'so 1 automatico pendente (o da pre-aprovacao)');
select ok((select descricao from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico and not concluido)
          like 'Prazo da etapa %(5 dias%', 'pre-aprovacao: SLA de 5 dias uteis');

-- Salvar a mesma etapa nao e troca de etapa.
update public.leads set status = status where id = 'c0000000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico), 2,
  'mesma etapa: nada e apagado nem criado');

-- Etapa final (sem SLA): apaga os pendentes e nao cria nenhum.
update public.leads set status = 'ganho' where id = 'c0000000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico and not concluido), 0,
  'etapa final: nenhum automatico pendente');
select is((select count(*)::int from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000001' and automatico and concluido), 1,
  'etapa final: o automatico concluido segue no historico');
select is((select count(*)::int from public.crm_lembretes
            where id = 'd0000000-0000-4000-8000-000000000001'), 1,
  'etapa final: o lembrete manual segue intacto');

-- Outros pipelines: imoveis "criado" tem SLA; lead ja criado numa etapa final nao.
insert into public.leads (id, tipo, nome, email, telefone) values
  ('c0000000-0000-4000-8000-000000000002', 'imoveis', 'L2', 'l2@teste.local', '2');
insert into public.leads (id, tipo, nome, email, telefone, status) values
  ('c0000000-0000-4000-8000-000000000003', 'financiamento', 'L3', 'l3@teste.local', '3', 'perdido');
select is((select count(*)::int from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000002' and automatico), 1,
  'imoveis: lead novo ganha lembrete automatico');
select is((select count(*)::int from public.crm_lembretes
            where lead_id = 'c0000000-0000-4000-8000-000000000003'), 0,
  'lead que ja nasce em etapa sem SLA nao ganha lembrete');

select * from finish();
rollback;
