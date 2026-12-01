-- =====================================================================
-- 041_lead_consorcio_rpc.sql
-- RPC de criação de lead de consórcio (landing /consorcio/, origem
-- lp-consorcio). Até aqui o tipo existia só no CRM (criação manual); agora
-- o formulário público grava em public.leads + public.lead_consorcio, como
-- criar_lead_financiamento / criar_lead_imovel (012, 033).
--
-- A tabela lead_consorcio (002 + 016) já tem valor_carta, prazo_meses,
-- objetivo, ja_possui_consorcio e segmento: nenhuma coluna nova. O tipo
-- 'consorcio' em lead_tipos já está ativo desde a 014.
--
-- Função nova (não há versão anterior): sem drop, sem risco de sobrecarga.
-- Todo parâmetro além dos dados de contato é `default null`, para o servidor
-- poder evoluir sem quebrar a assinatura. Sem security definer, como as RPCs de
-- lead da 033: só a service_role executa (revoke de public/anon/authenticated),
-- então elevar privilégio não acrescentaria nada. search_path fixo. Sem
-- begin/commit: a CLI já abre uma transação.
-- =====================================================================

create or replace function public.criar_lead_consorcio(
  p_nome text,
  p_email text,
  p_telefone text,
  p_cpf text default null,
  p_origem text default 'lp-consorcio',
  p_pagina_url text default null,
  p_utm jsonb default null,
  p_valor_carta numeric default null,
  p_prazo_meses int default null,
  p_objetivo text default null,
  p_ja_possui_consorcio boolean default null,
  p_segmento text default null,
  p_consentimento_lgpd boolean default false
)
returns public.leads
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_lead public.leads;
begin
  insert into public.leads (
    tipo, nome, email, telefone, cpf, origem, pagina_url, utm,
    consentimento_lgpd, consentimento_em
  )
  values (
    'consorcio', p_nome, p_email, p_telefone, p_cpf, p_origem, p_pagina_url, coalesce(p_utm, '{}'::jsonb),
    p_consentimento_lgpd, case when p_consentimento_lgpd then now() else null end
  )
  returning * into v_lead;

  insert into public.lead_consorcio (
    lead_id, valor_carta, prazo_meses, objetivo, ja_possui_consorcio, segmento
  ) values (
    v_lead.id, p_valor_carta, p_prazo_meses, p_objetivo, p_ja_possui_consorcio, p_segmento
  );

  return v_lead;
end;
$$;

-- Só a service_role chama este RPC: nada de execute para a chave pública.
revoke execute on function public.criar_lead_consorcio(
  text, text, text, text, text, text, jsonb,
  numeric, int, text, boolean, text, boolean
) from public, anon, authenticated;

grant execute on function public.criar_lead_consorcio(
  text, text, text, text, text, text, jsonb,
  numeric, int, text, boolean, text, boolean
) to service_role;
