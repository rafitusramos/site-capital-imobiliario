import type { DadosMaquete, Parede, Ponto } from "./tipos";

/** Alvenaria da mureta, em metros. */
export const ALTURA_MURETA = 0.9;
/** Topo do guarda-corpo de vidro (mínimo de norma). */
export const ALTURA_GUARDA_CORPO = 1.1;
/** Distância além da face da parede onde se testa em que cômodo cai cada lado. */
export const FOLGA_LADO_MURETA = 0.2;

export interface SegmentoMureta {
  a: Ponto;
  b: Ponto;
  espessura: number;
  /** Vetor unitário (x, z) que aponta para o lado sem cômodo. */
  externo: [number, number];
}

const MIN_COMPRIMENTO = 0.01;

function dentro(p: Ponto, poligono: Ponto[]): boolean {
  let achou = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [xi, yi] = poligono[i];
    const [xj, yj] = poligono[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) achou = !achou;
  }
  return achou;
}

type Lado = "varanda" | "outro" | "nenhum";

function ladoEm(p: Ponto, dados: DadosMaquete, pavimentoId: string): Lado {
  let lado: Lado = "nenhum";
  for (const c of dados.comodos) {
    if (c.pavimento_id !== pavimentoId || !dentro(p, c.poligono)) continue;
    if (c.tipo !== "varanda") return "outro";
    lado = "varanda";
  }
  return lado;
}

/** Lados da parede: `normal` = (-uz, ux) e o oposto. Null se a parede não tem comprimento. */
function ladosDaParede(parede: Parede, dados: DadosMaquete) {
  const dx = parede.b[0] - parede.a[0];
  const dy = parede.b[1] - parede.a[1];
  const L = Math.hypot(dx, dy);
  if (L < MIN_COMPRIMENTO) return null;
  const nx = -dy / L;
  const ny = dx / L;
  const d = parede.espessura / 2 + FOLGA_LADO_MURETA;
  const mx = (parede.a[0] + parede.b[0]) / 2;
  const my = (parede.a[1] + parede.b[1]) / 2;
  return {
    normal: [nx, ny] as [number, number],
    positivo: ladoEm([mx + nx * d, my + ny * d], dados, parede.pavimento_id),
    negativo: ladoEm([mx - nx * d, my - ny * d], dados, parede.pavimento_id),
  };
}

/**
 * A escolha do editor (`mureta`) vence; sem ela vale a regra automática: um lado em cômodo `varanda` do
 * mesmo pavimento e o outro em cômodo nenhum. A parede entre sala e varanda continua parede.
 */
export function ehMureta(parede: Parede, dados: DadosMaquete): boolean {
  if (parede.mureta !== undefined) return parede.mureta;
  const lados = ladosDaParede(parede, dados);
  if (!lados) return false;
  const { positivo, negativo } = lados;
  return (positivo === "varanda" && negativo === "nenhum") || (negativo === "varanda" && positivo === "nenhum");
}

export function muretasDoPavimento(dados: DadosMaquete, pavimentoId: string): SegmentoMureta[] {
  const saida: SegmentoMureta[] = [];
  for (const w of dados.paredes) {
    if (w.pavimento_id !== pavimentoId || !ehMureta(w, dados)) continue;
    const lados = ladosDaParede(w, dados);
    if (!lados) continue;
    const [nx, ny] = lados.normal;
    const { positivo, negativo } = lados;
    // O lado de fora é o que não tem cômodo; se ambos têm ou nenhum tem, o que não é varanda.
    let sinal = 1;
    if (positivo === "nenhum" && negativo !== "nenhum") sinal = 1;
    else if (negativo === "nenhum" && positivo !== "nenhum") sinal = -1;
    else if (positivo === "varanda" && negativo !== "varanda") sinal = -1;
    else if (negativo === "varanda" && positivo !== "varanda") sinal = 1;
    saida.push({ a: w.a, b: w.b, espessura: w.espessura, externo: [nx * sinal, ny * sinal] });
  }
  return saida;
}
