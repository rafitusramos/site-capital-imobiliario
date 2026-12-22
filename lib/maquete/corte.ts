import type { Bloco } from "./geometria";

/** Altura (m) em que a parede é cortada quando está entre a câmera e o ambiente. */
export const ALTURA_CORTE = 1.0;
/** Distância (m) da linha da parede dentro da qual o estado anterior é mantido. */
export const HISTERESE_CORTE = 0.15;
/** Duração (ms) da animação entre parede inteira e parede em corte. */
export const DURACAO_CORTE_MS = 250;

const EPSILON = 1e-6;

/**
 * A parede está em corte quando a câmera e o alvo ficam em lados opostos da sua linha.
 * Pontos em (x, z) do plano. Perto da linha (histerese) ou com o alvo sobre ela,
 * mantém o estado anterior para a parede não piscar.
 */
export function paredeEmCorte(
  bloco: Bloco,
  camera: [number, number],
  alvo: [number, number],
  anterior: boolean,
  margem: number = HISTERESE_CORTE,
): boolean {
  const ux = Math.cos(bloco.rotacaoY);
  const uz = -Math.sin(bloco.rotacaoY);
  const nx = -uz;
  const nz = ux;
  const cx = bloco.centro[0];
  const cz = bloco.centro[2];
  const sc = (camera[0] - cx) * nx + (camera[1] - cz) * nz;
  const sa = (alvo[0] - cx) * nx + (alvo[1] - cz) * nz;
  if (Math.abs(sa) < EPSILON || Math.abs(sc) < margem) return anterior;
  return sc * sa < 0;
}

/** Altura do corte nunca passa do pé-direito (pavimento baixo não "cresce" ao cortar). */
export function alturaDeCorte(peDireito: number): number {
  return Math.min(ALTURA_CORTE, peDireito);
}

/** Recorta o bloco em y ≤ limite. `null` se nada sobra. */
export function faixaVisivel(bloco: Bloco, limite: number): { y0: number; y1: number } | null {
  const meia = bloco.tamanho[1] / 2;
  const y0 = bloco.centro[1] - meia;
  const y1 = Math.min(bloco.centro[1] + meia, limite);
  return y1 - y0 > EPSILON ? { y0, y1 } : null;
}
