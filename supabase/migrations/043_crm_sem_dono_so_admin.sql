-- =====================================================================
-- 043_crm_sem_dono_so_admin.sql
-- Lead SEM RESPONSÁVEL (`corretor_id is null`) passa a ser visível e editável
-- só por ADMIN. Corretor enxerga e mexe apenas nos leads atribuídos a ele.
--
-- Problema: a 039 manteve `or corretor_id is null` em todas as policies do CRM.
-- Todo lead novo do site nasce sem responsável, então qualquer corretor logado
-- via (e alterava) todo lead ainda não atribuído, com CPF e dados financeiros.
-- Decisão do dono: quem distribui lead é o admin; o corretor só vê o que foi
-- atribuído a ele. Hoje só existem perfis admin, então nada muda para os
-- usuários atuais; a regra vale a partir do primeiro corretor.
--
-- Policies recriadas (mesmas da 039, só sai a cláusula `corretor_id is null`;
-- continuam `to authenticated` e com `eh_membro_crm()` como primeira cláusula):
--   leads                 leads_membros_select, leads_membros_insert, leads_membros_update
--   lead_financiamento    lead_financiamento_crud
--   lead_home_equity      lead_home_equity_crud
--   lead_imovel           lead_imovel_crud
--   lead_consorcio        lead_consorcio_crud
--   lead_status_historico lead_status_historico_select
--   lead_interacoes       lead_interacoes_select, _insert,
--                         _update_autor_ou_admin, _delete_autor_ou_admin
--   crm_lembretes         crm_lembretes_crud
--   lead_tags             lead_tags_crud
-- `leads_admin_delete`, `crm_simulacoes_select` (herda a visibilidade do lead pela
-- RLS de leads), as tabelas de domínio e `profiles` não mudam. Nenhuma função
-- é recriada: `validar_atribuicao_lead` (017) segue como está; a exceção
-- "null -> ele mesmo" fica inalcançável para corretor, que não enxerga lead sem dono.
-- Efeito colateral: corretor não cria lead sem dono pelo PostgREST (o insert do
-- formulário do site usa a service role e não é afetado).
--
-- Sem BEGIN/COMMIT: a CLI já abre uma transação por arquivo. Sem comandos destrutivos
-- (só policies, recriadas na mesma transação).
-- Reverter: recriar as policies da 039.
-- =====================================================================

-- 1. leads -------------------------------------------------------------
drop policy if exists "leads_visiveis" on public.leads;
drop policy if exists "leads_membros_select" on public.leads;
drop policy if exists "leads_membros_insert" on public.leads;
drop policy if exists "leads_membros_update" on public.leads;
drop policy if exists "leads_admin_delete" on public.leads;

create policy "leads_membros_select" on public.leads for select to authenticated
  using (
    public.eh_membro_crm()
    and (public.eh_admin() or corretor_id = (select auth.uid()))
  );

create policy "leads_membros_insert" on public.leads for insert to authenticated
  with check (
    public.eh_membro_crm()
    and (public.eh_admin() or corretor_id = (select auth.uid()))
  );

create policy "leads_membros_update" on public.leads for update to authenticated
  using (
    public.eh_membro_crm()
    and (public.eh_admin() or corretor_id = (select auth.uid()))
  )
  with check (
    public.eh_membro_crm()
    and (public.eh_admin() or corretor_id = (select auth.uid()))
  );

-- Só admin apaga (excluirLead grava o registro de LGPD antes).
create policy "leads_admin_delete" on public.leads for delete to authenticated
  using (public.eh_admin());

-- 2. Tabelas filhas ----------------------------------------------------
drop policy if exists "lead_financiamento_crud" on public.lead_financiamento;
create policy "lead_financiamento_crud" on public.lead_financiamento for all to authenticated
  using (public.eh_membro_crm() and exists (
    select 1 from public.leads l
     where l.id = lead_financiamento.lead_id
       and (public.eh_admin() or l.corretor_id = (select auth.uid()))
  ));

drop policy if exists "lead_home_equity_crud" on public.lead_home_equity;
create policy "lead_home_equity_crud" on public.lead_home_equity for all to authenticated
  using (public.eh_membro_crm() and exists (
    select 1 from public.leads l
     where l.id = lead_home_equity.lead_id
       and (public.eh_admin() or l.corretor_id = (select auth.uid()))
  ));

drop policy if exists "lead_imovel_crud" on public.lead_imovel;
create policy "lead_imovel_crud" on public.lead_imovel for all to authenticated
  using (public.eh_membro_crm() and exists (
    select 1 from public.leads l
     where l.id = lead_imovel.lead_id
       and (public.eh_admin() or l.corretor_id = (select auth.uid()))
  ));

drop policy if exists "lead_consorcio_crud" on public.lead_consorcio;
create policy "lead_consorcio_crud" on public.lead_consorcio for all to authenticated
  using (public.eh_membro_crm() and exists (
    select 1 from public.leads l
     where l.id = lead_consorcio.lead_id
       and (public.eh_admin() or l.corretor_id = (select auth.uid()))
  ));

drop policy if exists "lead_status_historico_select" on public.lead_status_historico;
create policy "lead_status_historico_select" on public.lead_status_historico for select to authenticated
  using (public.eh_membro_crm() and exists (
    select 1 from public.leads l
     where l.id = lead_status_historico.lead_id
       and (public.eh_admin() or l.corretor_id = (select auth.uid()))
  ));

drop policy if exists "lead_interacoes_select" on public.lead_interacoes;
create policy "lead_interacoes_select" on public.lead_interacoes for select to authenticated
  using (public.eh_membro_crm() and exists (
    select 1 from public.leads l
     where l.id = lead_interacoes.lead_id
       and (public.eh_admin() or l.corretor_id = (select auth.uid()))
  ));

drop policy if exists "lead_interacoes_insert" on public.lead_interacoes;
create policy "lead_interacoes_insert" on public.lead_interacoes for insert to authenticated
  with check (public.eh_membro_crm() and exists (
    select 1 from public.leads l
     where l.id = lead_interacoes.lead_id
       and (public.eh_admin() or l.corretor_id = (select auth.uid()))
  ));

drop policy if exists "lead_interacoes_update_autor_ou_admin" on public.lead_interacoes;
create policy "lead_interacoes_update_autor_ou_admin" on public.lead_interacoes for update to authenticated
  using (
    public.eh_membro_crm()
    and not automatica
    and (public.eh_admin() or autor_id = (select auth.uid()))
    and exists (
      select 1 from public.leads l
       where l.id = lead_interacoes.lead_id
         and (public.eh_admin() or l.corretor_id = (select auth.uid()))
    )
  )
  with check (
    public.eh_membro_crm()
    and not automatica
    and (public.eh_admin() or autor_id = (select auth.uid()))
  );

drop policy if exists "lead_interacoes_delete_autor_ou_admin" on public.lead_interacoes;
create policy "lead_interacoes_delete_autor_ou_admin" on public.lead_interacoes for delete to authenticated
  using (
    public.eh_membro_crm()
    and not automatica
    and (public.eh_admin() or autor_id = (select auth.uid()))
    and exists (
      select 1 from public.leads l
       where l.id = lead_interacoes.lead_id
         and (public.eh_admin() or l.corretor_id = (select auth.uid()))
    )
  );

drop policy if exists "crm_lembretes_crud" on public.crm_lembretes;
create policy "crm_lembretes_crud" on public.crm_lembretes for all to authenticated
  using (public.eh_membro_crm() and exists (
    select 1 from public.leads l
     where l.id = crm_lembretes.lead_id
       and (public.eh_admin() or l.corretor_id = (select auth.uid()))
  ));

drop policy if exists "lead_tags_crud" on public.lead_tags;
create policy "lead_tags_crud" on public.lead_tags for all to authenticated
  using (public.eh_membro_crm() and exists (
    select 1 from public.leads l
     where l.id = lead_tags.lead_id
       and (public.eh_admin() or l.corretor_id = (select auth.uid()))
  ));
