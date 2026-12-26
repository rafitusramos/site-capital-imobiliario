/**
 * Vista do cômodo para a foto por IA (fase 2 da maquete): de onde a câmera do editor olha e
 * regras puras do fluxo "Gerar imagem por IA". Sem three, sem React: travado em
 * tests/unidade/maquete-vista.test.ts.
 *
 * Coordenadas: planta (x, y) em metros, Y para baixo = cena (x, z); a altura (y da cena) é
 * relativa ao piso do pavimento (quem renderiza soma `alturaBasePavimento`).
 */
import { ehArquivoIlustrativo } from "@/lib/imoveis/ilustrativa";
import { centroDoComodo } from "./geometria";
import type { PontoDeVista } from "./ponto-de-vista";
import type { Comodo, Ponto } from "./tipos";

/** Altura dos olhos de quem está de pé no cômodo. */
export const ALTURA_OLHOS = 1.6;
/** Altura do ponto para onde a câmera olha (centro do cômodo). */
export const ALTURA_ALVO = 1.2;
/** Fração do caminho do centro até o vértice mais distante. */
const FRACAO = 0.7;
/** Recuo em direção ao centro quando o ponto cai fora do polígono (cômodo em L). */
const PASSO_RECUO = 0.1;

export type Vetor3 = [number, number, number];

export function pontoNoPoligono(p: Ponto, poligono: Ponto[]): boolean {
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [xi, yi] = poligono[i];
    const [xj, yj] = poligono[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/**
 * Câmera da vista: alvo no centro do cômodo a 1,2 m; posição a 70% do caminho do centro até o
 * vértice mais distante, na altura dos olhos. Fora do polígono, recua em passos até o centro;
 * se nem assim (centroide fora, em L fino), tenta os outros vértices, do mais distante ao mais
 * próximo. Sem saída, fica no centro deslocado um pouco para trás (nunca sobre o alvo).
 */
export function cameraDaVista(comodo: Comodo): { posicao: Vetor3; alvo: Vetor3 } {
  const poligono = comodo.poligono;
  const [cx, cy] = centroDoComodo(poligono);
  const alvo: Vetor3 = [cx, ALTURA_ALVO, cy];
  const vertices = poligono
    .map((v, i) => ({ v, i, d: Math.hypot(v[0] - cx, v[1] - cy) }))
    // Empate: o vértice que vem primeiro no polígono (ordem estável).
    .sort((a, b) => b.d - a.d || a.i - b.i);

  for (const { v } of vertices) {
    for (let f = FRACAO; f > 1e-6; f -= PASSO_RECUO) {
      const p: Ponto = [cx + (v[0] - cx) * f, cy + (v[1] - cy) * f];
      if (pontoNoPoligono(p, poligono)) return { posicao: [p[0], ALTURA_OLHOS, p[1]], alvo };
    }
  }
  const v = vertices[0]?.v ?? [cx + 1, cy];
  return { posicao: [cx + (v[0] - cx) * FRACAO, ALTURA_OLHOS, cy + (v[1] - cy) * FRACAO], alvo };
}

export const MOTIVO_SALVAR_ANTES = "Salve a maquete antes de gerar.";
export const MOTIVO_SEM_PLANTA_HUMANIZADA = "Gere e aceite a planta humanizada primeiro.";

/** Ponto de vista inicial do cômodo (planta, metros): a mesma câmera da `cameraDaVista`, sem as alturas. */
export function pontoDeVistaPadrao(comodo: Comodo): PontoDeVista {
  const { posicao, alvo } = cameraDaVista(comodo);
  return { camera: [posicao[0], posicao[2]], alvo: [alvo[0], alvo[2]] };
}

/**
 * Por que o botão "Gerar imagem por IA" está travado (`null` = liberado). Sem planta humanizada
 * aceita não há referência para a foto; a geometria não salva também bloqueia: o servidor monta o
 * prompt a partir de `dados` do banco, que tem de bater com o que se vê. Fotos pendentes não
 * bloqueiam (dá para aceitar várias e salvar uma vez).
 */
export function motivoSemIa(estado: { dadosMudaram: boolean; temPlantaHumanizada: boolean }): string | null {
  if (!estado.temPlantaHumanizada) return MOTIVO_SEM_PLANTA_HUMANIZADA;
  if (estado.dadosMudaram) return MOTIVO_SALVAR_ANTES;
  return null;
}

/** Por que "Gerar planta humanizada" está travado (`null` = liberado): o servidor lê `dados` do banco. */
export function motivoSemPlantaHumanizada(estado: { dadosMudaram: boolean }): string | null {
  return estado.dadosMudaram ? MOTIVO_SALVAR_ANTES : null;
}

/** Foto aceita pelo fluxo de IA (aviso queimado, arquivo `ia-`): a origem não pode virar "construtora". */
export function fotoIaTravada(foto: { origem: string; url: string }): boolean {
  return foto.origem === "ia" && ehArquivoIlustrativo(foto.url);
}

const EXTENSAO: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** Data URL de imagem (png/jpeg/webp, base64) → `File`; `null` se não for uma. */
export function arquivoDaDataUrl(dataUrl: string, nomeBase: string): File | null {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  try {
    const binario = atob(m[2]);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return new File([bytes], `${nomeBase}.${EXTENSAO[m[1]]}`, { type: m[1] });
  } catch {
    return null;
  }
}
