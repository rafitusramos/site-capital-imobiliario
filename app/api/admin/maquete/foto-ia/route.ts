import { z } from "zod";
import "@/lib/validations/zod-config";
import { exigirAdmin } from "@/lib/admin/auth";
import { origemDeOutroSite } from "@/lib/admin/origem";
import { configGeminiImagem } from "@/lib/maquete/config";
import { gerarImagemGemini } from "@/lib/maquete/gemini";
import { normalizarJpeg } from "@/lib/maquete/imagem-ia";
import { acabamentoDoComodo } from "@/lib/maquete/acabamentos";
import { dadosMaqueteSchema } from "@/lib/maquete/schema";
import { ehImagemOtimizavel } from "@/lib/imoveis/imagem-otimizada";
import {
  lerDataUrl,
  montarPromptFoto,
  moveisDoComodo,
  selecionarReferencias,
  type FotoRef,
} from "@/lib/maquete/fotos-ia";

/**
 * Gera a foto de um cômodo por IA a partir da vista 3D enviada pelo editor (+ fotos de referência).
 * Síncrona (`maxDuration = 300`). Nunca grava no banco nem no storage: devolve um data URL e
 * quem decide salvar é o editor, pelo fluxo normal de upload (que queima o aviso "ilustrativa").
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SEM_CACHE = { "Cache-Control": "no-store" };
const erro = (mensagem: string, status: number) => Response.json({ erro: mensagem }, { status, headers: SEM_CACHE });

const REFERENCIA_TEMPO_MS = 10_000;
const REFERENCIA_MAX_BYTES = 10 * 1024 * 1024;

const corpoSchema = z.object({
  maqueteId: z.string().uuid(),
  comodoId: z.string().min(1).max(80),
  vista: z.string().max(5 * 1024 * 1024),
});

const MIME_POR_EXTENSAO: Record<string, string> = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };

const MIMES_ACEITOS = new Set(["image/png", "image/jpeg", "image/webp"]);

/** Só png/jpeg/webp seguem ao Gemini; outro tipo (svg, gif…) devolve `null` e a referência é ignorada. */
function mimeDaImagem(contentType: string | null, url: string): string | null {
  const ct = contentType?.split(";")[0].trim().toLowerCase();
  let mime: string;
  if (ct && ct.startsWith("image/")) mime = ct;
  else {
    const ext = new URL(url).pathname.split(".").pop()?.toLowerCase() ?? "";
    mime = MIME_POR_EXTENSAO[ext] ?? "image/jpeg";
  }
  return MIMES_ACEITOS.has(mime) ? mime : null;
}

/** Lê o corpo em fluxo e aborta ao passar do teto (não confia só no content-length). */
async function lerCorpoLimitado(r: Response, max: number): Promise<Uint8Array> {
  const declarado = Number(r.headers.get("content-length"));
  if (Number.isFinite(declarado) && declarado > max) {
    await r.body?.cancel().catch(() => {});
    throw new Error("tamanho fora do limite");
  }
  if (!r.body) throw new Error("sem corpo");
  const leitor = r.body.getReader();
  const pedacos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await leitor.cancel().catch(() => {});
      throw new Error("tamanho fora do limite");
    }
    pedacos.push(value);
  }
  const dados = new Uint8Array(total);
  let pos = 0;
  for (const p of pedacos) {
    dados.set(p, pos);
    pos += p.byteLength;
  }
  return dados;
}

async function baixarReferencia(url: string): Promise<{ mime: string; dados: Uint8Array } | null> {
  try {
    // `redirect: "error"`: o predicado de URL só vale para a URL inicial; redirect poderia levar a outro host.
    const r = await fetch(url, { signal: AbortSignal.timeout(REFERENCIA_TEMPO_MS), redirect: "error" });
    if (!r.ok) throw new Error(`status ${r.status}`);
    const dados = await lerCorpoLimitado(r, REFERENCIA_MAX_BYTES);
    if (dados.byteLength === 0) throw new Error("corpo vazio");
    const mime = mimeDaImagem(r.headers.get("content-type"), url);
    if (!mime) throw new Error("tipo de imagem não aceito");
    return { mime, dados };
  } catch (e) {
    console.error("[maquete] referência de foto IA ignorada:", e instanceof Error ? e.message || e.name : "erro");
    return null;
  }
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
  if (!corpo.success) return erro("Pedido inválido.", 400);
  const { maqueteId, comodoId } = corpo.data;

  const vista = lerDataUrl(corpo.data.vista);
  if (!vista) return erro("A imagem da vista é inválida ou grande demais (máx. 3 MB).", 400);

  const cfg = configGeminiImagem();
  if (!cfg) return erro("Configure GEMINI_API_KEY na Vercel para gerar fotos por IA.", 503);

  const { data: maquete, error: erroMaquete } = await supabase
    .from("imovel_maquetes")
    .select("id, imovel_id, dados")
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
  const comodo = dados.data.comodos.find((c) => c.id === comodoId);
  if (!comodo) return erro("Cômodo não encontrado nesta maquete.", 400);

  const { data: fotos, error: erroFotos } = await supabase
    .from("imovel_maquete_fotos")
    .select("comodo_id, url, origem")
    .eq("maquete_id", maqueteId);
  if (erroFotos) {
    console.error("[maquete] não foi possível ler as fotos da maquete:", erroFotos);
    return erro("Não foi possível ler as fotos da maquete.", 500);
  }
  const { data: decorado, error: erroDecorado } = await supabase
    .from("imovel_imagens")
    .select("url")
    .eq("imovel_id", maquete.imovel_id)
    .eq("grupo", "decorado")
    .order("ordem", { ascending: true });
  if (erroDecorado) {
    // Referência é só reforço de estilo: segue sem o decorado.
    console.error("[maquete] não foi possível ler o decorado do imóvel:", erroDecorado);
  }

  const urls = selecionarReferencias({
    comodoId,
    dados: dados.data,
    fotos: (fotos ?? []) as FotoRef[],
    decorado: (decorado ?? []).map((i) => i.url),
    permitida: (u) => ehImagemOtimizavel(u),
  });
  const baixadas = (await Promise.all(urls.map(baixarReferencia))).filter((r): r is { mime: string; dados: Uint8Array } => r !== null);

  const prompt = montarPromptFoto({
    nome: comodo.nome,
    tipo: comodo.tipo,
    piso: acabamentoDoComodo(comodo),
    moveis: moveisDoComodo(dados.data, comodo),
    comReferencias: baixadas.length > 0,
  });

  const gerada = await gerarImagemGemini([{ mime: vista.mime, dados: vista.bytes }, ...baixadas], prompt, cfg, { proporcao: "4:3" });
  if ("erro" in gerada) {
    if (gerada.erro === "SEM_IMAGEM") return erro("A IA não devolveu uma imagem. Tente gerar de novo.", 422);
    if (gerada.erro === "GEMINI_TEMPO") return erro("A geração da foto demorou demais. Tente novamente.", 504);
    console.error("[maquete] geração de foto por IA falhou:", gerada.erro);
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
