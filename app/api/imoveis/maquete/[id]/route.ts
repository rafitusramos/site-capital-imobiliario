import { NextResponse } from "next/server";
import { createStaticClient } from "@/lib/supabase/static";
import type { DadosMaquete } from "@/lib/maquete/tipos";

/**
 * Maquete pública. Cliente anon: a RLS (migration 044) só devolve maquete
 * `publicada` de imóvel `ativo`. Colunas listadas uma a uma: `rascunho_ia` e
 * `planta_origem_url` nunca saem daqui.
 */
export const revalidate = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SELECT =
  "id, dados, " +
  "tipologia:imovel_tipologias(nome), " +
  "imovel:imoveis(titulo, cidade, bairro, tipo:imovel_tipos(nome)), " +
  "fotos:imovel_maquete_fotos(comodo_id, url, origem, ordem)";

type Linha = {
  dados: DadosMaquete;
  tipologia: { nome: string } | null;
  imovel: { titulo: string; cidade: string | null; bairro: string | null; tipo: { nome: string } | null } | null;
  fotos: { comodo_id: string | null; url: string; origem: "construtora" | "ia"; ordem: number }[] | null;
};

function naoEncontrada() {
  return NextResponse.json({ erro: "Maquete não encontrada." }, { status: 404 });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return naoEncontrada();

  try {
    const supabase = createStaticClient();
    const { data, error } = await supabase
      .from("imovel_maquetes")
      .select(SELECT)
      .eq("id", id)
      .eq("status", "publicada")
      .maybeSingle();
    if (error) {
      console.error("[maquete publica]", error);
      return naoEncontrada();
    }
    const linha = data as unknown as Linha | null;
    if (!linha || !linha.imovel || !linha.dados) return naoEncontrada();

    const comodos = new Set((linha.dados.comodos ?? []).map((c) => c.id));
    const fotos = (linha.fotos ?? [])
      .filter((f) => f.comodo_id !== null && comodos.has(f.comodo_id))
      .sort((a, b) => a.ordem - b.ordem)
      .map((f) => ({ comodo_id: f.comodo_id as string, url: f.url, origem: f.origem, ordem: f.ordem }));

    return NextResponse.json({
      dados: linha.dados,
      fotos,
      tipologia: { nome: linha.tipologia?.nome ?? "" },
      imovel: {
        titulo: linha.imovel.titulo,
        cidade: linha.imovel.cidade,
        bairro: linha.imovel.bairro,
        tipo: linha.imovel.tipo?.nome ?? null,
      },
    });
  } catch (e) {
    console.error("[maquete publica]", e);
    return naoEncontrada();
  }
}
