import { createClient } from "@/lib/supabase/server";
import { createStaticClient } from "@/lib/supabase/static";
import type { ImovelMaqueteFotoRow, ImovelMaqueteRow } from "@/types/database";

/**
 * Consultas de maquete. O preview pode rodar antes da migration 044 (tabela
 * ausente): todas devolvem `[]`/`null` com `console.error` e nunca lançam,
 * para a página do imóvel e o editor seguirem sem os botões de maquete.
 */

export type MaqueteAdminResumo = { id: string; tipologia_id: string; status: string };

export type MaqueteAdminCompleta = ImovelMaqueteRow & {
  fotos: ImovelMaqueteFotoRow[];
  tipologia: { nome: string; area: number | null } | null;
  imovel: { id: string; slug: string; titulo: string; cidade: string | null } | null;
};

/**
 * `disponivel = false` quando a leitura falha (em geral, migration 044 ainda não aplicada): a UI de
 * maquete do editor de imóvel fica oculta, em vez de levar a uma tela que também falharia.
 */
export async function getMaquetesDoImovelAdmin(
  imovelId: string,
): Promise<{ itens: MaqueteAdminResumo[]; disponivel: boolean }> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("imovel_maquetes")
      .select("id, tipologia_id, status")
      .eq("imovel_id", imovelId);
    if (error) {
      console.error("[getMaquetesDoImovelAdmin]", error);
      return { itens: [], disponivel: false };
    }
    return { itens: (data ?? []) as MaqueteAdminResumo[], disponivel: true };
  } catch (e) {
    console.error("[getMaquetesDoImovelAdmin]", e);
    return { itens: [], disponivel: false };
  }
}

const SELECT_COMPLETA =
  "*, fotos:imovel_maquete_fotos(*), tipologia:imovel_tipologias(nome, area), imovel:imoveis(id, slug, titulo, cidade)";

async function lerMaqueteCompleta(rotulo: string, coluna: "id" | "tipologia_id", valor: string) {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("imovel_maquetes")
      .select(SELECT_COMPLETA)
      .eq(coluna, valor)
      .maybeSingle();
    if (error) {
      console.error(rotulo, error);
      return null;
    }
    if (!data) return null;
    const linha = data as unknown as MaqueteAdminCompleta;
    return { ...linha, fotos: [...(linha.fotos ?? [])].sort((a, b) => a.ordem - b.ordem) };
  } catch (e) {
    console.error(rotulo, e);
    return null;
  }
}

export async function getMaqueteAdmin(maqueteId: string): Promise<MaqueteAdminCompleta | null> {
  return lerMaqueteCompleta("[getMaqueteAdmin]", "id", maqueteId);
}

/** A rota do editor é por tipologia (no máximo uma maquete por tipologia). */
export async function getMaqueteAdminPorTipologia(tipologiaId: string): Promise<MaqueteAdminCompleta | null> {
  return lerMaqueteCompleta("[getMaqueteAdminPorTipologia]", "tipologia_id", tipologiaId);
}

/** Leitura pública (RLS: só publicada de imóvel ativo). Sem cookies, segura em ISR. */
export async function getMaquetesPublicadas(imovelId: string): Promise<{ id: string; tipologia_id: string }[]> {
  try {
    const supabase = createStaticClient();
    const { data, error } = await supabase
      .from("imovel_maquetes")
      .select("id, tipologia_id")
      .eq("imovel_id", imovelId)
      .eq("status", "publicada");
    if (error) {
      console.error("[getMaquetesPublicadas]", error);
      return [];
    }
    return (data ?? []) as { id: string; tipologia_id: string }[];
  } catch (e) {
    console.error("[getMaquetesPublicadas]", e);
    return [];
  }
}
