import sharp from "sharp";
import { z } from "zod";
import "@/lib/validations/zod-config";
import { exigirAdmin } from "@/lib/admin/auth";
import { origemDeOutroSite } from "@/lib/admin/origem";
import { configGemini } from "@/lib/maquete/config";
import { reconhecerPlanta } from "@/lib/maquete/gemini";
import { converterRespostaGemini } from "@/lib/maquete/converter";
import { calibrarEscala } from "@/lib/maquete/calibrar";
import { dadosMaqueteSchema } from "@/lib/maquete/schema";
import { religarFotos } from "@/lib/maquete/religar";
import { gravarFotosMaquete } from "@/lib/maquete/fotos";
import type { Comodo } from "@/lib/maquete/tipos";

/**
 * Gera o rascunho da maquete 3D a partir da planta de uma tipologia (Gemini).
 * Síncrona: o Gemini pode levar ~1 min, por isso `maxDuration = 120`.
 * O `imovel_id` vem SEMPRE da tipologia lida no banco, nunca do corpo.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const SEM_CACHE = { "Cache-Control": "no-store" };
const erro = (mensagem: string, status: number) => Response.json({ erro: mensagem }, { status, headers: SEM_CACHE });

const MSG_PAVIMENTO = "Esta planta mostra o pavimento inteiro. Envie a planta de uma unidade.";
const MSG_ILEGIVEL = "Não foi possível reconhecer a planta.";

const corpoSchema = z.object({ tipologiaId: z.string().uuid(), substituir: z.boolean().optional() });

const MIME_POR_EXTENSAO: Record<string, string> = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

function mimeDaImagem(contentType: string | null, url: string): string {
  const ct = contentType?.split(";")[0].trim().toLowerCase();
  if (ct && ct.startsWith("image/")) return ct;
  const ext = new URL(url).pathname.split(".").pop()?.toLowerCase() ?? "";
  return MIME_POR_EXTENSAO[ext] ?? "image/jpeg";
}

export async function POST(req: Request) {
  if (origemDeOutroSite(req)) return erro("Origem não permitida.", 403);

  const { supabase, user, erro: erroAcesso } = await exigirAdmin();
  if (erroAcesso) return erro(erroAcesso, user ? 403 : 401);

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return erro("Corpo inválido.", 400);
  }
  const corpo = corpoSchema.safeParse(json);
  if (!corpo.success) return erro("Identificador da tipologia inválido.", 400);
  const { tipologiaId, substituir } = corpo.data;

  const cfg = configGemini();
  if (!cfg) return erro("Configure GEMINI_API_KEY na Vercel para gerar maquetes.", 503);

  const { data: tipologia, error: erroTip } = await supabase
    .from("imovel_tipologias")
    .select("id, imovel_id, area, planta_url")
    .eq("id", tipologiaId)
    .maybeSingle();
  if (erroTip) {
    console.error("[maquete] não foi possível ler a tipologia:", erroTip);
    return erro("Não foi possível ler a tipologia.", 500);
  }
  if (!tipologia?.planta_url) return erro("Esta tipologia não tem planta.", 404);

  if (substituir !== true) {
    const { data: existente, error: erroEx } = await supabase
      .from("imovel_maquetes")
      .select("id")
      .eq("tipologia_id", tipologiaId)
      .maybeSingle();
    if (erroEx) {
      console.error("[maquete] não foi possível checar maquete existente:", erroEx);
      return erro("Não foi possível verificar a maquete existente.", 500);
    }
    if (existente) return Response.json({ erro: "JA_EXISTE" }, { status: 409, headers: SEM_CACHE });
  }

  let imagem: Uint8Array;
  let mime: string;
  let dimensoes: { largura_px: number; altura_px: number };
  try {
    const baixada = await fetch(tipologia.planta_url);
    if (!baixada.ok) throw new Error(`download da planta: status ${baixada.status}`);
    imagem = new Uint8Array(await baixada.arrayBuffer());
    mime = mimeDaImagem(baixada.headers.get("content-type"), tipologia.planta_url);
    const meta = await sharp(imagem).metadata();
    if (!meta.width || !meta.height) throw new Error("dimensões da planta ilegíveis");
    dimensoes = { largura_px: meta.width, altura_px: meta.height };
  } catch (e) {
    console.error("[maquete] não foi possível carregar a planta:", e);
    return erro("Não foi possível carregar a imagem da planta.", 502);
  }

  const lida = await reconhecerPlanta(imagem, mime, cfg);
  if ("erro" in lida) {
    return lida.erro === "GEMINI_TEMPO"
      ? erro("O reconhecimento da planta demorou demais. Tente novamente.", 504)
      : erro("O serviço de reconhecimento falhou. Tente novamente.", 502);
  }

  const convertida = converterRespostaGemini(lida.resposta, dimensoes);
  if ("erro" in convertida) {
    return erro(convertida.erro === "PLANTA_DE_PAVIMENTO" ? MSG_PAVIMENTO : MSG_ILEGIVEL, 422);
  }

  const { dados, aviso } = calibrarEscala(convertida.dados, tipologia.area ?? null);
  const validado = dadosMaqueteSchema.safeParse(dados);
  if (!validado.success) {
    console.error("[maquete] resultado fora do schema:", validado.error.issues.slice(0, 5));
    return erro(MSG_ILEGIVEL, 422);
  }

  // Com `substituir`, lê ANTES do upsert os cômodos antigos e as fotos, para religá-las depois.
  let comodosAntigos: Comodo[] = [];
  let fotosAntigas: { id: string; comodo_id: string | null; url: string; origem: "construtora" | "ia"; ordem: number }[] = [];
  if (substituir === true) {
    const { data: antiga, error: erroAntiga } = await supabase
      .from("imovel_maquetes")
      .select("id, dados")
      .eq("tipologia_id", tipologiaId)
      .maybeSingle();
    if (erroAntiga) {
      console.error("[maquete] não foi possível ler a maquete atual:", erroAntiga);
      return erro("Não foi possível ler a maquete atual.", 500);
    }
    if (antiga) {
      const lista = (antiga.dados as { comodos?: unknown } | null)?.comodos;
      comodosAntigos = Array.isArray(lista) ? (lista as Comodo[]) : [];
      const { data: fotos, error: erroFotos } = await supabase
        .from("imovel_maquete_fotos")
        .select("id, comodo_id, url, origem, ordem")
        .eq("maquete_id", antiga.id);
      if (erroFotos) {
        console.error("[maquete] não foi possível ler as fotos da maquete atual:", erroFotos);
        return erro("Não foi possível ler as fotos da maquete atual.", 500);
      }
      fotosAntigas = fotos ?? [];
    }
  }

  const { data: gravada, error: erroGravar } = await supabase
    .from("imovel_maquetes")
    .upsert(
      {
        imovel_id: tipologia.imovel_id,
        tipologia_id: tipologiaId,
        planta_origem_url: tipologia.planta_url,
        dados: validado.data,
        rascunho_ia: validado.data,
        status: "rascunho",
        modelo_ia: cfg.modelo,
        gerado_em: new Date().toISOString(),
        revisado_em: null,
        publicado_em: null,
      },
      { onConflict: "tipologia_id" },
    )
    .select("id")
    .single();
  if (erroGravar || !gravada) {
    console.error("[maquete] não foi possível gravar o rascunho:", erroGravar);
    return erro("Não foi possível salvar o rascunho da maquete.", 500);
  }

  // O upsert por tipologia_id mantém o id da maquete, então as fotos continuam dela.
  // Falha aqui não desfaz o rascunho (já gravado): avisa, e as fotos seguem como estavam.
  let avisoFotos: string | undefined;
  if (fotosAntigas.length > 0) {
    const religadas = religarFotos(fotosAntigas, comodosAntigos, validado.data.comodos);
    const porId = new Map(religadas.map((f) => [f.id, f.comodo_id]));
    const itens = fotosAntigas.map((f) => ({ ...f, comodo_id: porId.get(f.id) ?? null }));
    const { erro: erroFotosGravar } = await gravarFotosMaquete(supabase, gravada.id, itens);
    if (erroFotosGravar) avisoFotos = "O rascunho foi gerado, mas não foi possível religar as fotos aos cômodos.";
  }

  return Response.json({ maqueteId: gravada.id, aviso, ...(avisoFotos ? { avisoFotos } : {}) }, { headers: SEM_CACHE });
}
