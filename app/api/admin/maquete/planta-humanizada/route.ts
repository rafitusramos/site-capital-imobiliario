import { z } from "zod";
import "@/lib/validations/zod-config";
import { exigirAdmin } from "@/lib/admin/auth";
import { origemDeOutroSite } from "@/lib/admin/origem";
import { baixarReferencia } from "@/lib/maquete/baixar";
import { configGeminiImagem } from "@/lib/maquete/config";
import { gerarImagemGemini } from "@/lib/maquete/gemini";
import { normalizarJpeg } from "@/lib/maquete/imagem-ia";
import { dadosMaqueteSchema } from "@/lib/maquete/schema";
import { descreverPlanta, lerDataUrl, montarPromptPlantaHumanizada, proporcaoMaisProxima } from "@/lib/maquete/fotos-ia";

/**
 * Gera a planta humanizada (maquete 3D ilustrada) de uma tipologia por IA, a partir da planta de
 * origem + descrição estruturada dos cômodos. Síncrona (`maxDuration = 300`). Nunca grava no banco
 * nem no storage: devolve um data URL e quem decide guardar é o editor (upload `ilustrativa=1` +
 * `definirPlantaHumanizada`).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SEM_CACHE = { "Cache-Control": "no-store" };
const erro = (mensagem: string, status: number) => Response.json({ erro: mensagem }, { status, headers: SEM_CACHE });

const CORRECAO_MAX = 500;

const corpoSchema = z.object({
  maqueteId: z.string().uuid(),
  // Aspas e quebras de linha viram espaço: a correção entra no meio de uma frase do prompt.
  correcao: z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(CORRECAO_MAX))
    .optional(),
  anterior: z.string().max(5 * 1024 * 1024).optional(),
});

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
  if (!corpo.success) return erro("Pedido inválido.", 400);
  const { maqueteId } = corpo.data;
  const correcao = corpo.data.correcao || undefined;

  let anterior: ReturnType<typeof lerDataUrl> = null;
  if (corpo.data.anterior !== undefined) {
    anterior = lerDataUrl(corpo.data.anterior);
    if (!anterior) return erro("A imagem anterior é inválida ou grande demais (máx. 3 MB).", 400);
  }

  const cfg = configGeminiImagem();
  if (!cfg) return erro("Configure GEMINI_API_KEY na Vercel para gerar a planta humanizada.", 503);

  const { data: maquete, error: erroMaquete } = await supabase
    .from("imovel_maquetes")
    .select("id, imovel_id, dados, planta_origem_url")
    .eq("id", maqueteId)
    .maybeSingle();
  if (erroMaquete) {
    console.error("[maquete] não foi possível ler a maquete:", erroMaquete);
    return erro("Não foi possível ler a maquete.", 500);
  }
  if (!maquete) return erro("Maquete não encontrada.", 404);

  const dados = dadosMaqueteSchema.safeParse(maquete.dados);
  if (!dados.success) {
    console.error("[maquete] dados da maquete fora do schema:", dados.error.issues.slice(0, 5));
    return erro("Os dados da maquete são inválidos.", 422);
  }

  const planta = await baixarReferencia(maquete.planta_origem_url);
  if (!planta) return erro("Não foi possível ler a planta original.", 422);

  const prompt = montarPromptPlantaHumanizada({
    descricao: descreverPlanta(dados.data),
    correcao,
    comAnterior: anterior !== null,
  });
  const entradas = [{ mime: planta.mime, dados: planta.dados }, ...(anterior ? [{ mime: anterior.mime, dados: anterior.bytes }] : [])];

  const gerada = await gerarImagemGemini(entradas, prompt, cfg, {
    proporcao: proporcaoMaisProxima(dados.data.imagem.largura_px, dados.data.imagem.altura_px),
  });
  if ("erro" in gerada) {
    if (gerada.erro === "SEM_IMAGEM") return erro("A IA não devolveu uma imagem. Tente gerar de novo.", 422);
    if (gerada.erro === "GEMINI_TEMPO") return erro("A geração da planta demorou demais. Tente novamente.", 504);
    console.error("[maquete] geração da planta humanizada falhou:", gerada.erro);
    return erro("O serviço de geração de imagem falhou. Tente novamente.", 502);
  }

  let final: { mime: string; base64: string };
  try {
    final = await normalizarJpeg(gerada.imagem.base64);
  } catch (e) {
    console.error("[maquete] não foi possível recomprimir a imagem da IA:", e instanceof Error ? e.message : "erro");
    return erro("A imagem gerada não pôde ser processada. Tente gerar de novo.", 502);
  }

  return Response.json({ imagem: `data:${final.mime};base64,${final.base64}` }, { headers: SEM_CACHE });
}
