/**
 * Foto do cômodo por IA: funções puras (sem `server-only`, sem Supabase), usadas pela rota
 * `POST /api/admin/maquete/foto-ia/` e travadas em tests/unidade/maquete-fotos-ia.test.ts.
 */
import { ROTULOS_ACABAMENTO, type Acabamento } from "./acabamentos";
import { TIPOS_MOVEL } from "./catalogo-moveis";
import type { Comodo, DadosMaquete, Ponto, TipoComodo } from "./tipos";

/** Tamanho máximo da vista (captura do canvas 3D) enviada pelo editor. */
export const VISTA_MAX_BYTES = 3 * 1024 * 1024;
/** Quantas fotos de referência de estilo acompanham a vista. */
export const LIMITE_REFERENCIAS = 3;

const MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

/** Lê um data URL `data:image/(png|jpeg|webp);base64,...`; `null` se for outra coisa, vazio ou grande. */
export function lerDataUrl(s: string): { mime: "image/png" | "image/jpeg" | "image/webp"; bytes: Uint8Array } | null {
  const m = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]*={0,2})$/i.exec(s);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  if (!MIMES.has(mime)) return null;
  const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
  if (bytes.byteLength === 0 || bytes.byteLength > VISTA_MAX_BYTES) return null;
  return { mime: mime as "image/png" | "image/jpeg" | "image/webp", bytes };
}

export interface FotoRef {
  comodo_id: string | null;
  url: string;
  origem: "construtora" | "ia";
}

/**
 * Fotos de referência de estilo, em ordem de relevância: construtora do próprio cômodo;
 * construtora de outro cômodo do mesmo tipo; construtora de qualquer outro; decorado.
 * Sem repetir, só URL `permitida`; foto de IA nunca entra (a IA não se realimenta).
 */
export function selecionarReferencias(a: {
  comodoId: string;
  dados: DadosMaquete;
  fotos: FotoRef[];
  decorado: string[];
  permitida: (url: string) => boolean;
  limite?: number;
}): string[] {
  const limite = a.limite ?? LIMITE_REFERENCIAS;
  const tipo = a.dados.comodos.find((c) => c.id === a.comodoId)?.tipo;
  const tipoDe = (id: string | null) => a.dados.comodos.find((c) => c.id === id)?.tipo;
  const construtora = a.fotos.filter((f) => f.origem === "construtora");
  const ordenadas = [
    ...construtora.filter((f) => f.comodo_id === a.comodoId).map((f) => f.url),
    ...construtora.filter((f) => f.comodo_id !== a.comodoId && tipo !== undefined && tipoDe(f.comodo_id) === tipo).map((f) => f.url),
    ...construtora.filter((f) => f.comodo_id !== a.comodoId).map((f) => f.url),
    ...a.decorado,
  ];
  const saida: string[] = [];
  for (const url of ordenadas) {
    if (saida.length >= limite) break;
    if (!saida.includes(url) && a.permitida(url)) saida.push(url);
  }
  return saida;
}

const ROTULO_TIPO: Record<TipoComodo, string> = {
  sala: "sala de estar",
  dormitorio: "dormitório",
  suite: "suíte",
  banheiro: "banheiro",
  cozinha: "cozinha",
  servico: "área de serviço",
  varanda: "varanda",
  circulacao: "corredor",
  closet: "closet",
  garagem: "garagem",
  externo: "área externa",
  outro: "ambiente",
};

/** Instrução para o modelo de imagem. A imagem 1 é a vista 3D (layout); as demais, só estilo. */
export function montarPromptFoto(c: {
  nome: string;
  tipo: TipoComodo;
  piso: Acabamento;
  moveis: string[];
  comReferencias: boolean;
}): string {
  const tipo = ROTULO_TIPO[c.tipo] ?? "ambiente";
  const moveis = [...new Set(c.moveis)].map((m) => (m in TIPOS_MOVEL ? m.replace(/_/g, " ") : m));
  const linhas = [
    `Gere uma fotografia realista de arquitetura de interiores de um(a) ${tipo} chamado(a) "${c.nome}" de um apartamento.`,
    "A imagem 1 é uma vista 3D simplificada do cômodo: mantenha exatamente o layout, as proporções, a posição das paredes, portas, janelas e dos móveis dela.",
    `Piso: ${ROTULOS_ACABAMENTO[c.piso].toLowerCase()}.`,
  ];
  if (moveis.length) linhas.push(`Móveis presentes: ${moveis.join(", ")}.`);
  if (c.comReferencias) {
    linhas.push("As demais imagens são referência de estilo (materiais, cores, iluminação e acabamento); copie o estilo, não o layout delas.");
  }
  linhas.push(
    "Luz natural suave, ambiente limpo e organizado, acabamento de empreendimento imobiliário, ponto de vista de câmera semelhante ao da imagem 1, em enquadramento horizontal.",
    "Não invente janelas nem portas que não existem na imagem 1.",
    "Imagem sem pessoas, sem texto, sem logotipos e sem marca d'água.",
  );
  return linhas.join("\n");
}

type ParteImagem = {
  thought?: boolean;
  inlineData?: { mimeType?: string; data?: string };
  inline_data?: { mime_type?: string; data?: string };
};

/** Primeira imagem da resposta do Gemini, ignorando partes de pensamento. */
export function lerImagemDaResposta(json: unknown): { mime: string; base64: string } | null {
  const partes = (json as { candidates?: { content?: { parts?: ParteImagem[] } }[] } | null)?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(partes)) return null;
  for (const p of partes) {
    if (!p || p.thought) continue;
    const d = p.inlineData ?? p.inline_data;
    const mime = p.inlineData?.mimeType ?? p.inline_data?.mime_type;
    if (d?.data && mime) return { mime, base64: d.data };
  }
  return null;
}

function pontoNoPoligono(p: Ponto, poligono: Ponto[]): boolean {
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [xi, yi] = poligono[i];
    const [xj, yj] = poligono[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/** Tipos dos móveis do mesmo pavimento cujo centro está dentro do polígono do cômodo. */
export function moveisDoComodo(dados: DadosMaquete, comodo: Comodo): string[] {
  return dados.moveis.filter((m) => m.pavimento_id === comodo.pavimento_id && pontoNoPoligono(m.centro, comodo.poligono)).map((m) => m.tipo);
}
