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

  // Task 4: com `substituir`, religar as fotos aos cômodos novos (hoje as fotos ficam intactas).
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

  return Response.json({ maqueteId: gravada.id, aviso }, { headers: SEM_CACHE });
}
