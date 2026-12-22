import { z } from "zod";
import "@/lib/validations/zod-config";
import type { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export const ERRO_MAQUETE_NAO_ENCONTRADA = "Maquete não encontrada.";

export const fotoMaqueteSchema = z.object({
  id: z.string().uuid().optional(),
  comodo_id: z.string().max(100).nullable(),
  url: z.string().min(1, "Informe a URL da foto.").max(2000),
  origem: z.enum(["construtora", "ia"]),
  ordem: z.number().int().min(0).max(10000),
});
export const fotosMaqueteSchema = z.array(fotoMaqueteSchema).max(200);
export type FotoMaqueteInput = z.infer<typeof fotoMaqueteSchema>;

/**
 * Único ponto que chama o RPC `salvar_maquete_fotos` (uma transação por coleção).
 * Usado pela action do editor e pela rota de geração (religação das fotos).
 */
export async function gravarFotosMaquete(
  supabase: SupabaseServerClient,
  maqueteId: string,
  itens: FotoMaqueteInput[],
): Promise<{ erro?: string }> {
  const { error } = await supabase.rpc("salvar_maquete_fotos", { p_maquete_id: maqueteId, p_itens: itens });
  if (!error) return {};
  console.error("[gravarFotosMaquete]", error);
  if (error.message?.includes("MAQUETE_NAO_ENCONTRADA")) return { erro: ERRO_MAQUETE_NAO_ENCONTRADA };
  return { erro: "Não foi possível salvar as fotos da maquete." };
}
