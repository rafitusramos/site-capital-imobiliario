import { z } from "zod";
import "@/lib/validations/zod-config";
import { exigirAdmin } from "@/lib/admin/auth";
import { origemDeOutroSite } from "@/lib/admin/origem";
import { configGeminiImagem } from "@/lib/maquete/config";
import { gerarImagemGemini } from "@/lib/maquete/gemini";
import { baixarReferencia } from "@/lib/maquete/baixar";
import { desenharPontoDeVista, normalizarJpeg } from "@/lib/maquete/imagem-ia";
import { descreverPontoDeVista, validarPontoDeVista } from "@/lib/maquete/ponto-de-vista";
import { acabamentoDoComodo } from "@/lib/maquete/acabamentos";
import { dadosMaqueteSchema } from "@/lib/maquete/schema";
import { ehImagemOtimizavel } from "@/lib/imoveis/imagem-otimizada";
import {
  aberturasDoComodo,
  montarPromptFoto,
  moveisDoComodo,
  selecionarReferencias,
  type FotoRef,
} from "@/lib/maquete/fotos-ia";

/**
 * Gera a foto de um cômodo por IA a partir da planta original com o ponto de vista marcado
 * (câmera + alvo, em metros), da planta humanizada aceita (original no bucket privado) e de
 * fotos de referência. Síncrona (`maxDuration = 300`). Nunca grava no banco nem no storage: devolve um data URL e
 * quem decide salvar é o editor, pelo fluxo normal de upload (que queima o aviso "ilustrativa").
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SEM_CACHE = { "Cache-Control": "no-store" };
const erro = (mensagem: string, status: number) => Response.json({ erro: mensagem }, { status, headers: SEM_CACHE });

const corpoSchema = z.object({
  maqueteId: z.string().uuid(),
  comodoId: z.string().min(1).max(80),
  camera: z.tuple([z.number(), z.number()]),
  alvo: z.tuple([z.number(), z.number()]),
}).strict();

const BUCKET_ORIGINAIS = "imovel-images-originais";
const MENSAGEM_SEM_HUMANIZADA = "Gere e aceite a planta humanizada primeiro.";
const MIMES_IMAGEM = new Set(["image/png", "image/jpeg", "image/webp"]);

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

  const cfg = configGeminiImagem();
  if (!cfg) return erro("Configure GEMINI_API_KEY na Vercel para gerar fotos por IA.", 503);

  const { data: maquete, error: erroMaquete } = await supabase
    .from("imovel_maquetes")
    .select("id, imovel_id, dados, planta_origem_url, planta_humanizada_original")
    .eq("id", maqueteId)
    .maybeSingle();
  if (erroMaquete) {
    console.error("[maquete] não foi possível ler a maquete:", erroMaquete);
    // Coluna ausente = migration 045 ainda não aplicada: ainda não há planta humanizada aceita.
    if (erroMaquete.code === "42703" || /planta_humanizada_original/.test(erroMaquete.message ?? "")) return erro(MENSAGEM_SEM_HUMANIZADA, 409);
    return erro("Não foi possível ler a maquete.", 500);
  }
  if (!maquete) return erro("Maquete não encontrada.", 404);
  const caminhoHumanizada = (maquete as { planta_humanizada_original?: string | null }).planta_humanizada_original;
  if (!caminhoHumanizada) return erro(MENSAGEM_SEM_HUMANIZADA, 409);

  const dados = dadosMaqueteSchema.safeParse(maquete.dados);
  if (!dados.success) {
    console.error("[maquete] dados da maquete fora do schema:", dados.error.issues.slice(0, 5));
    return erro("Os dados da maquete são inválidos.", 422);
  }
  const comodo = dados.data.comodos.find((c) => c.id === comodoId);
  if (!comodo) return erro("Cômodo não encontrado nesta maquete.", 400);

  const pontoDeVista = { camera: corpo.data.camera, alvo: corpo.data.alvo };
  const invalido = validarPontoDeVista(dados.data, comodo, pontoDeVista);
  if (invalido) return erro(invalido, 400);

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

  const planta = await baixarReferencia(maquete.planta_origem_url);
  if (!planta) return erro("Não foi possível ler a planta original.", 422);

  const { data: arquivo, error: erroDownload } = await supabase.storage.from(BUCKET_ORIGINAIS).download(caminhoHumanizada);
  if (erroDownload || !arquivo) {
    console.error("[maquete] não foi possível baixar o original da planta humanizada:", erroDownload?.message ?? "sem arquivo");
    return erro(MENSAGEM_SEM_HUMANIZADA, 409);
  }
  let bytesHumanizada: Uint8Array;
  try {
    bytesHumanizada = new Uint8Array(await arquivo.arrayBuffer());
  } catch (e) {
    console.error("[maquete] não foi possível ler o original da planta humanizada:", e instanceof Error ? e.message : "erro");
    return erro(MENSAGEM_SEM_HUMANIZADA, 409);
  }
  const humanizada = {
    mime: MIMES_IMAGEM.has(arquivo.type) ? arquivo.type : "image/jpeg",
    dados: bytesHumanizada,
  };

  const mpp = dados.data.escala.metros_por_px;
  let plantaComSeta: Uint8Array;
  try {
    plantaComSeta = await desenharPontoDeVista(planta.dados, {
      camera: [pontoDeVista.camera[0] / mpp, pontoDeVista.camera[1] / mpp],
      alvo: [pontoDeVista.alvo[0] / mpp, pontoDeVista.alvo[1] / mpp],
    });
  } catch (e) {
    console.error("[maquete] não foi possível marcar o ponto de vista na planta:", e instanceof Error ? e.message : "erro");
    return erro("Não foi possível processar a planta original.", 422);
  }

  const prompt = montarPromptFoto({
    nome: comodo.nome,
    tipo: comodo.tipo,
    piso: acabamentoDoComodo(comodo),
    moveis: moveisDoComodo(dados.data, comodo),
    aberturas: aberturasDoComodo(dados.data, comodo),
    pontoDeVista: descreverPontoDeVista(dados.data, comodo, pontoDeVista),
    comReferencias: baixadas.length > 0,
  });

  const gerada = await gerarImagemGemini([{ mime: "image/png", dados: plantaComSeta }, humanizada, ...baixadas], prompt, cfg, { proporcao: "4:3" });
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
