-- 08: registrar_tentativa_lead (003): janela fixa de 1 hora, no maximo 5 tentativas por IP.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

select is(public.registrar_tentativa_lead('203.0.113.10'), true, 'tentativa 1 de 5 passa');
select is(public.registrar_tentativa_lead('203.0.113.10'), true, 'tentativa 2 de 5 passa');
select is(public.registrar_tentativa_lead('203.0.113.10'), true, 'tentativa 3 de 5 passa');
select is(public.registrar_tentativa_lead('203.0.113.10'), true, 'tentativa 4 de 5 passa');
select is(public.registrar_tentativa_lead('203.0.113.10'), true, 'tentativa 5 de 5 passa');
select is(public.registrar_tentativa_lead('203.0.113.10'), false, 'a 6a tentativa na mesma hora e recusada');
select is(public.registrar_tentativa_lead('203.0.113.10'), false, 'e as seguintes tambem');

select is(public.registrar_tentativa_lead('203.0.113.11'), true, 'outro IP tem a propria contagem');

select is((select tentativas from public.lead_rate_limit
            where ip = '203.0.113.10' and janela_inicio = date_trunc('hour', now())),
  7, 'a contagem da janela corrente guarda todas as tentativas');

select * from finish();
rollback;
