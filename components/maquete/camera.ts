import type { DadosMaquete, Ponto } from "@/lib/maquete/tipos";
import { alturaBasePavimento, centroDoComodo } from "@/lib/maquete/geometria";
import type { EstadoNavegacao } from "@/lib/maquete/navegacao";

export const DURACAO_TRANSICAO_MS = 600;

export type Vetor3 = [number, number, number];

export interface Enquadramento {
  posicao: Vetor3;
  alvo: Vetor3;
}

export interface Limites {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVetor(a: Vetor3, b: Vetor3, t: number): Vetor3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/** Suaviza o início e o fim da transição. */
export function suavizar(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

function pontos(dados: DadosMaquete): Ponto[] {
  const p: Ponto[] = [];
  dados.comodos.forEach((c) => p.push(...c.poligono));
  dados.paredes.forEach((w) => p.push(w.a, w.b));
  return p;
}

export function limitesDaPlanta(dados: DadosMaquete): Limites {
  const p = pontos(dados);
  if (p.length === 0) return { minX: 0, maxX: 10, minZ: 0, maxZ: 10 };
  return {
    minX: Math.min(...p.map((q) => q[0])),
    maxX: Math.max(...p.map((q) => q[0])),
    minZ: Math.min(...p.map((q) => q[1])),
    maxZ: Math.max(...p.map((q) => q[1])),
  };
}

export function tamanhoDaPlanta(l: Limites): number {
  return Math.max(l.maxX - l.minX, l.maxZ - l.minZ, 1);
}

/** Distâncias do orbitar, derivadas do tamanho da planta. */
export function limitesDeDistancia(l: Limites): { min: number; max: number } {
  const t = tamanhoDaPlanta(l);
  return { min: Math.max(1.5, t * 0.35), max: t * 3 };
}

export function enquadrar(estado: EstadoNavegacao, dados: DadosMaquete): Enquadramento {
  const l = limitesDaPlanta(dados);
  const t = tamanhoDaPlanta(l);

  if (estado.modo === "comodo") {
    const comodo = dados.comodos.find((c) => c.id === estado.comodoId);
    if (comodo && comodo.poligono.length > 0) {
      const [cx, cz] = centroDoComodo(comodo.poligono);
      const base = alturaBasePavimento(dados, comodo.pavimento_id);
      const xs = comodo.poligono.map((q) => q[0]);
      const zs = comodo.poligono.map((q) => q[1]);
      const extensao = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 2);
      return {
        alvo: [cx, base + 0.6, cz],
        posicao: [cx, base + 1.5 + extensao * 0.95, cz + extensao * 0.6],
      };
    }
  }

  const base =
    estado.modo === "visao_geral" ? alturaBasePavimento(dados, estado.pavimentoId) : 0;
  const cx = (l.minX + l.maxX) / 2;
  const cz = (l.minZ + l.maxZ) / 2;
  return {
    alvo: [cx, base, cz],
    posicao: [cx + t * 0.75, base + t * 0.95, cz + t * 1.05],
  };
}

export function prefereMovimentoReduzido(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const arredondar = (n: number) => Math.round(n * 100) / 100;

/**
 * Identifica o enquadramento. Na visão geral vale só o pavimento (arrastar um
 * polígono no editor não reenquadra); no cômodo, o id e o centroide.
 */
export function chaveDeEnquadramento(dados: DadosMaquete, estado: EstadoNavegacao): string {
  if (estado.modo === "visao_geral") return `p:${estado.pavimentoId}`;
  const c = dados.comodos.find((x) => x.id === estado.comodoId);
  if (!c || c.poligono.length === 0) return `c:${estado.comodoId}`;
  const [cx, cz] = centroDoComodo(c.poligono);
  return `c:${estado.comodoId}|${arredondar(cx)}|${arredondar(cz)}`;
}
