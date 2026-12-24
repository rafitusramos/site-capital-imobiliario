-- =====================================================================
-- 045_maquete_planta_humanizada.sql
-- Planta humanizada por IA: a imagem aceita pelo admin fica guardada na
-- própria maquete (URL publicada em `imovel-images`, caminho do original sem
-- selo no bucket privado e quando foi aceita). Colunas nulas = ainda não há.
--
-- Sem policy nem grant novo: herda a RLS e os grants da 044 (leitura pública
-- só de maquete publicada de imóvel ativo; escrita só `eh_admin()`). Pelo
-- PostgREST o `anon` também lê estas colunas de maquete publicada (aceito:
-- a imagem já é pública). Sem begin/commit: a CLI abre a transação do arquivo.
-- =====================================================================
alter table public.imovel_maquetes
  add column if not exists planta_humanizada_url text,
  add column if not exists planta_humanizada_original text,
  add column if not exists planta_humanizada_em timestamptz;
