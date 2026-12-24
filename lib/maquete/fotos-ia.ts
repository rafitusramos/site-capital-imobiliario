/**
 * Foto do cômodo por IA: funções puras (sem `server-only`, sem Supabase), usadas pela rota
 * `POST /api/admin/maquete/foto-ia/` e travadas em tests/unidade/maquete-fotos-ia.test.ts.
 */
import { ROTULOS_ACABAMENTO, acabamentoDoComodo, type Acabamento } from "./acabamentos";
import { TIPOS_MOVEL } from "./catalogo-moveis";
import type { Comodo, DadosMaquete, Ponto, TipoAbertura, TipoComodo } from "./tipos";
import { pontoNoPoligono } from "./vista";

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

export const ROTULO_TIPO: Record<TipoComodo, string> = {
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

/**
 * Instrução para o modelo de imagem. A imagem 1 é a planta original com a câmera e a direção do
 * olhar marcadas; a 2, a planta humanizada (estilo e 3D); as demais, só estilo.
 */
export function montarPromptFoto(c: {
  nome: string;
  tipo: TipoComodo;
  piso: Acabamento;
  moveis: string[];
  /** Aberturas do cômodo (`aberturasDoComodo`); vazio omite a linha. */
  aberturas?: { tipo: TipoAbertura; levaA: string | null }[];
  pontoDeVista: string;
  comReferencias: boolean;
}): string {
  const tipo = ROTULO_TIPO[c.tipo] ?? "ambiente";
  const moveis = [...new Set(c.moveis)].map((m) => (m in TIPOS_MOVEL ? m.replace(/_/g, " ") : m));
  const linhas = [
    `Gere uma fotografia realista de arquitetura de interiores de um(a) ${tipo} chamado(a) "${c.nome}" de um apartamento.`,
    "A imagem 1 é a planta baixa original com a posição da câmera (círculo) e a direção do olhar (seta) marcadas em rosa; a marcação não deve aparecer na foto.",
    "A imagem 2 é a planta humanizada em 3D do mesmo imóvel: use-a para os materiais, as cores, os móveis e o acabamento.",
    c.pontoDeVista,
    "Mantenha exatamente o layout, as proporções, a posição das paredes, portas, janelas e dos móveis da planta.",
    `Piso: ${ROTULOS_ACABAMENTO[c.piso].toLowerCase()}.`,
  ];
  if (moveis.length) linhas.push(`Móveis presentes: ${moveis.join(", ")}.`);
  if (c.aberturas?.length) {
    const lista = c.aberturas.map((a) => `${ROTULO_ABERTURA[a.tipo]} para ${a.levaA === null ? "o exterior" : `"${a.levaA}"`}`);
    linhas.push(`Aberturas: ${lista.join(", ")}.`);
  }
  if (c.comReferencias) {
    linhas.push("As demais imagens são referência de estilo (materiais, cores, iluminação e acabamento); copie o estilo, não o layout delas.");
  }
  linhas.push(
    "Luz natural suave, ambiente limpo e organizado, acabamento de empreendimento imobiliário, em enquadramento horizontal.",
    "Não invente janelas nem portas que não existem na planta.",
    "Imagem sem pessoas, sem texto, sem logotipos e sem marca d'água.",
  );
  return linhas.join("\n");
}

type BlocoImagem = { type?: string; data?: unknown; mime_type?: unknown; mimeType?: unknown };

function ultimaImagem(blocos: unknown): { mime: string; base64: string } | null {
  if (!Array.isArray(blocos)) return null;
  let achada: { mime: string; base64: string } | null = null;
  for (const b of blocos as (BlocoImagem | null)[]) {
    if (!b || b.type !== "image" || typeof b.data !== "string" || b.data === "") continue;
    const mime = typeof b.mime_type === "string" ? b.mime_type : typeof b.mimeType === "string" ? b.mimeType : "image/jpeg";
    achada = { mime, base64: b.data };
  }
  return achada;
}

/**
 * Imagem final da resposta da Interactions API: a última imagem de um passo `model_output`
 * (passos `thought` nunca contam), ou, na falta de `steps`, de `outputs[]`.
 */
export function lerImagemDaInteracao(json: unknown): { mime: string; base64: string } | null {
  if (!json || typeof json !== "object") return null;
  const { steps, outputs } = json as { steps?: unknown; outputs?: unknown };
  if (Array.isArray(steps)) {
    let achada: { mime: string; base64: string } | null = null;
    for (const passo of steps as ({ type?: string; content?: unknown } | null)[]) {
      if (!passo || passo.type !== "model_output") continue;
      achada = ultimaImagem(passo.content) ?? achada;
    }
    if (achada) return achada;
  }
  return ultimaImagem(outputs);
}

const PROPORCOES = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];

/** Proporção suportada pelo modelo mais próxima de largura×altura (distância em log). */
export function proporcaoMaisProxima(largura: number, altura: number): string {
  const alvo = Math.log(largura / altura);
  let melhor = PROPORCOES[0];
  let menor = Infinity;
  for (const p of PROPORCOES) {
    const [w, h] = p.split(":").map(Number);
    const d = Math.abs(Math.log(w / h) - alvo);
    if (d < menor) {
      menor = d;
      melhor = p;
    }
  }
  return melhor;
}

export const ROTULO_ABERTURA: Record<TipoAbertura, string> = {
  porta: "porta",
  porta_correr: "porta de correr",
  janela: "janela",
  porta_janela: "porta-janela",
};

const TOLERANCIA_ARESTA_M = 0.3;
const DESLOCAMENTO_LADO_M = 0.25;

function distanciaAoSegmento(p: Ponto, a: Ponto, b: Ponto): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const q = dx * dx + dy * dy;
  const t = q === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / q));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * Aberturas do cômodo (mesmo pavimento, ponto médio a até 0,30 m de uma aresta) e para onde levam:
 * `levaA` é o nome do cômodo vizinho do outro lado, ou `null` para o exterior.
 */
export function aberturasDoComodo(dados: DadosMaquete, comodo: Comodo): { tipo: TipoAbertura; levaA: string | null }[] {
  const saida: { tipo: TipoAbertura; levaA: string | null }[] = [];
  const n = comodo.poligono.length;
  for (const ab of dados.aberturas) {
    if (ab.pavimento_id !== comodo.pavimento_id) continue;
    const meio: Ponto = [(ab.a[0] + ab.b[0]) / 2, (ab.a[1] + ab.b[1]) / 2];
    let perto = false;
    for (let i = 0; i < n && !perto; i++) {
      perto = distanciaAoSegmento(meio, comodo.poligono[i], comodo.poligono[(i + 1) % n]) <= TOLERANCIA_ARESTA_M;
    }
    if (!perto) continue;
    const dx = ab.b[0] - ab.a[0];
    const dy = ab.b[1] - ab.a[1];
    const len = Math.hypot(dx, dy) || 1;
    const normal: Ponto = [-dy / len, dx / len];
    const lados: Ponto[] = [
      [meio[0] + normal[0] * DESLOCAMENTO_LADO_M, meio[1] + normal[1] * DESLOCAMENTO_LADO_M],
      [meio[0] - normal[0] * DESLOCAMENTO_LADO_M, meio[1] - normal[1] * DESLOCAMENTO_LADO_M],
    ];
    const fora = lados.find((p) => !pontoNoPoligono(p, comodo.poligono));
    const vizinho = fora
      ? dados.comodos.find((c) => c.id !== comodo.id && c.pavimento_id === comodo.pavimento_id && pontoNoPoligono(fora, c.poligono))
      : undefined;
    saida.push({ tipo: ab.tipo, levaA: vizinho?.nome ?? null });
  }
  return saida;
}

/** Texto com cada cômodo (tipo, piso, móveis, aberturas) para o prompt da planta humanizada. */
export function descreverPlanta(dados: DadosMaquete): string {
  const linhas = dados.comodos.map((c) => {
    const piso = ROTULOS_ACABAMENTO[acabamentoDoComodo(c)].toLowerCase();
    const moveis = [...new Set(moveisDoComodo(dados, c))].map((m) => m.replace(/_/g, " "));
    const aberturas = aberturasDoComodo(dados, c).map(
      (a) => `${ROTULO_ABERTURA[a.tipo]} para ${a.levaA === null ? "o exterior" : `"${a.levaA}"`}`,
    );
    return `- "${c.nome}" (${ROTULO_TIPO[c.tipo] ?? "ambiente"}): piso ${piso}; móveis: ${moveis.length ? moveis.join(", ") : "nenhum"}; aberturas: ${aberturas.length ? aberturas.join(", ") : "nenhuma"}`;
  });
  return ["Cômodos da planta:", ...linhas].join("\n");
}

/** Instrução da planta humanizada. A imagem 1 é a planta original; a 2, a tentativa anterior (se houver). */
export function montarPromptPlantaHumanizada(a: { descricao: string; correcao?: string; comAnterior: boolean }): string {
  const linhas = [
    "A imagem 1 é a planta baixa original da construtora.",
    "Gere uma maquete 3D humanizada dessa planta, em perspectiva axonométrica vista de cima, com a câmera entre 45° e 55° de inclinação e as paredes em corte na altura de cerca de 1 m.",
    "Seja fiel à planta: paredes, portas, janelas, móveis, pisos e área externa nos mesmos lugares e com as mesmas proporções.",
    "Luz natural suave e fundo neutro claro.",
    a.descricao,
  ];
  if (a.comAnterior) {
    linhas.push(`A imagem 2 é a tentativa anterior: mantenha o que está certo e corrija: ${a.correcao ?? ""}`.trimEnd());
  }
  linhas.push("Sem textos, cotas, logotipos, selos ou pessoas.");
  return linhas.join("\n");
}

/** Tipos dos móveis do mesmo pavimento cujo centro está dentro do polígono do cômodo. */
export function moveisDoComodo(dados: DadosMaquete, comodo: Comodo): string[] {
  return dados.moveis.filter((m) => m.pavimento_id === comodo.pavimento_id && pontoNoPoligono(m.centro, comodo.poligono)).map((m) => m.tipo);
}
