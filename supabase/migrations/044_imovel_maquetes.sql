-- =====================================================================
-- 044_imovel_maquetes.sql
-- Maquete 3D das plantas de lançamento: uma maquete por tipologia
-- (`imovel_maquetes`, documento JSON em metros) e as fotos ligadas aos
-- cômodos (`imovel_maquete_fotos`).
--
-- Leitura pública só de maquete `publicada` de imóvel `ativo` (mesmo padrão
-- de `imovel_tipologias_public_read`, 007). Escrita só de admin, nas duas
-- camadas: policy com `public.eh_admin()` e `to authenticated` (020).
-- `anon` só tem SELECT. Sem begin/commit: a CLI abre a transação do arquivo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- MAQUETES (uma por tipologia)
-- ---------------------------------------------------------------------
create table public.imovel_maquetes (
  id uuid primary key default gen_random_uuid(),
  imovel_id uuid not null references public.imoveis(id) on delete cascade,
  tipologia_id uuid not null unique references public.imovel_tipologias(id) on delete cascade,
  planta_origem_url text not null,
  dados jsonb not null,
  rascunho_ia jsonb,
  status text not null default 'rascunho' check (status in ('rascunho', 'publicada')),
  modelo_ia text,
  gerado_em timestamptz,
  revisado_em timestamptz,
  publicado_em timestamptz,
  updated_at timestamptz not null default now()
);

create index idx_imovel_maquetes_imovel on public.imovel_maquetes (imovel_id);

create trigger trg_imovel_maquetes_updated_at
  before update on public.imovel_maquetes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- FOTOS DA MAQUETE (comodo_id nulo = bandeja "fotos sem cômodo")
-- ---------------------------------------------------------------------
create table public.imovel_maquete_fotos (
  id uuid primary key default gen_random_uuid(),
  maquete_id uuid not null references public.imovel_maquetes(id) on delete cascade,
  comodo_id text,
  url text not null,
  origem text not null default 'construtora' check (origem in ('construtora', 'ia')),
  ordem int not null default 0
);

create index idx_imovel_maquete_fotos_maquete on public.imovel_maquete_fotos (maquete_id, ordem);

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.imovel_maquetes enable row level security;
alter table public.imovel_maquete_fotos enable row level security;

create policy "imovel_maquetes_public_read" on public.imovel_maquetes
  for select to anon, authenticated using (
    status = 'publicada'
    and exists (
      select 1 from public.imoveis
      where imoveis.id = imovel_maquetes.imovel_id
        and imoveis.status = 'ativo'
    )
  );

create policy "imovel_maquetes_admin_write" on public.imovel_maquetes
  for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy "imovel_maquete_fotos_public_read" on public.imovel_maquete_fotos
  for select to anon, authenticated using (
    exists (
      select 1 from public.imovel_maquetes m
      join public.imoveis i on i.id = m.imovel_id
      where m.id = imovel_maquete_fotos.maquete_id
        and m.status = 'publicada'
        and i.status = 'ativo'
    )
  );

create policy "imovel_maquete_fotos_admin_write" on public.imovel_maquete_fotos
  for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- ---------------------------------------------------------------------
-- GRANTS: anon só SELECT; authenticated escreve (a RLS restringe a admin)
-- ---------------------------------------------------------------------
revoke all on public.imovel_maquetes from anon;
grant select on public.imovel_maquetes to anon;
revoke all on public.imovel_maquete_fotos from anon;
grant select on public.imovel_maquete_fotos to anon;

grant select, insert, update, delete on public.imovel_maquetes to authenticated;
grant select, insert, update, delete on public.imovel_maquete_fotos to authenticated;

-- ---------------------------------------------------------------------
-- RPC: grava a coleção de fotos de uma maquete numa transação
-- (mesmo formato de salvar_imovel_tipologias, 021). SECURITY INVOKER: a RLS
-- continua valendo. Id que não é da maquete informada = ITEM_NAO_ENCONTRADO.
-- ---------------------------------------------------------------------
-- destrutivo: aprovado
-- (a marca acima é para o guarda de CI: o `delete from` abaixo apaga só as
-- fotos que saíram da lista enviada pelo editor, dentro da própria maquete.)
create or replace function public.salvar_maquete_fotos(p_maquete_id uuid, p_itens jsonb)
returns void
language plpgsql security invoker
set search_path = public, pg_temp
as $$
declare v_item record; v_linhas int;
begin
  perform 1 from public.imovel_maquetes where id = p_maquete_id;
  if not found then raise exception 'MAQUETE_NAO_ENCONTRADA'; end if;

  delete from public.imovel_maquete_fotos
   where maquete_id = p_maquete_id
     and id not in (
       select (x->>'id')::uuid from jsonb_array_elements(p_itens) x where x->>'id' is not null
     );

  for v_item in
    select * from jsonb_to_recordset(p_itens)
      as t(id uuid, comodo_id text, url text, origem text, ordem int)
  loop
    if v_item.id is not null then
      update public.imovel_maquete_fotos
         set comodo_id = v_item.comodo_id, url = v_item.url,
             origem = coalesce(v_item.origem, 'construtora'),
             ordem = coalesce(v_item.ordem, 0)
       where id = v_item.id and maquete_id = p_maquete_id;
      get diagnostics v_linhas = row_count;
      if v_linhas = 0 then raise exception 'ITEM_NAO_ENCONTRADO'; end if;
    else
      insert into public.imovel_maquete_fotos (maquete_id, comodo_id, url, origem, ordem)
      values (p_maquete_id, v_item.comodo_id, v_item.url,
              coalesce(v_item.origem, 'construtora'), coalesce(v_item.ordem, 0));
    end if;
  end loop;
end;
$$;

revoke execute on function public.salvar_maquete_fotos(uuid, jsonb) from public, anon;
grant execute on function public.salvar_maquete_fotos(uuid, jsonb) to authenticated;
