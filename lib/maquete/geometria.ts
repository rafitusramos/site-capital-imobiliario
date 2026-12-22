import { ehMureta } from "./mureta";
import type { Abertura, DadosMaquete, Ponto } from "./tipos";

/** Bloco em metros, em coordenadas locais do pavimento (y = 0 no piso). */
export interface Bloco {
  centro: [number, number, number];
  tamanho: [number, number, number];
  rotacaoY: number;
}

const DISTANCIA_MAXIMA = 0.3;
const ANGULO_MAXIMO = (10 * Math.PI) / 180;
const VERGA_PORTA = 2.1;
const JANELA_DE = 1.1;
const JANELA_ATE = 2.1;
const MIN_TRECHO = 0.01;

interface Vao {
  de: number;
  ate: number;
  janela: boolean;
}

function vaoNaParede(
  ab: Abertura,
  a: Ponto,
  b: Ponto,
  comprimento: number,
): { vao: Vao; distancia: number } | null {
  const ux = (b[0] - a[0]) / comprimento;
  const uy = (b[1] - a[1]) / comprimento;
  const dx = ab.b[0] - ab.a[0];
  const dy = ab.b[1] - ab.a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return null;
  const cos = Math.abs((dx * ux + dy * uy) / len);
  if (Math.acos(Math.min(1, cos)) > ANGULO_MAXIMO) return null;
  const mx = (ab.a[0] + ab.b[0]) / 2 - a[0];
  const my = (ab.a[1] + ab.b[1]) / 2 - a[1];
  const distancia = Math.abs(mx * uy - my * ux);
  if (distancia > DISTANCIA_MAXIMA) return null;
  const t1 = (ab.a[0] - a[0]) * ux + (ab.a[1] - a[1]) * uy;
  const t2 = (ab.b[0] - a[0]) * ux + (ab.b[1] - a[1]) * uy;
  const de = Math.max(0, Math.min(t1, t2));
  const ate = Math.min(comprimento, Math.max(t1, t2));
  if (ate - de < MIN_TRECHO) return null;
  return { vao: { de, ate, janela: ab.tipo === "janela" }, distancia };
}

export function blocosDeParede(dados: DadosMaquete, pavimentoId: string): Bloco[] {
  const pav = dados.pavimentos.find((p) => p.id === pavimentoId);
  if (!pav) return [];
  const altura = pav.pe_direito;
  const paredes = dados.paredes.filter((w) => w.pavimento_id === pavimentoId);
  const comprimentos = paredes.map((w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]));
  const vaos: Vao[][] = paredes.map(() => []);
  const muretas = paredes.map((w) => ehMureta(w, dados));

  for (const ab of dados.aberturas) {
    if (ab.pavimento_id !== pavimentoId) continue;
    let melhor: { i: number; vao: Vao; distancia: number } | null = null;
    paredes.forEach((w, i) => {
      if (comprimentos[i] < MIN_TRECHO) return;
      const r = vaoNaParede(ab, w.a, w.b, comprimentos[i]);
      if (r && (!melhor || r.distancia < melhor.distancia)) melhor = { i, ...r };
    });
    // Abertura cuja parede mais próxima é mureta é descartada (não vai para outra parede).
    if (melhor) {
      const m = melhor as { i: number; vao: Vao };
      if (!muretas[m.i]) vaos[m.i].push(m.vao);
    }
  }

  const blocos: Bloco[] = [];
  paredes.forEach((w, i) => {
    const L = comprimentos[i];
    if (L < MIN_TRECHO || muretas[i]) return;
    const ux = (w.b[0] - w.a[0]) / L;
    const uz = (w.b[1] - w.a[1]) / L;
    const rotacaoY = Math.atan2(-uz, ux);
    const peca = (de: number, ate: number, y0: number, y1: number) => {
      if (ate - de < MIN_TRECHO || y1 - y0 < MIN_TRECHO) return;
      const t = (de + ate) / 2;
      blocos.push({
        centro: [w.a[0] + ux * t, (y0 + y1) / 2, w.a[1] + uz * t],
        tamanho: [ate - de, y1 - y0, w.espessura],
        rotacaoY,
      });
    };

    // Funde vãos sobrepostos antes de recortar.
    const ordenados = [...vaos[i]].sort((p, q) => p.de - q.de);
    const fundidos: Vao[] = [];
    for (const v of ordenados) {
      const ult = fundidos[fundidos.length - 1];
      if (ult && v.de < ult.ate) {
        ult.ate = Math.max(ult.ate, v.ate);
        ult.janela = ult.janela && v.janela;
      } else fundidos.push({ ...v });
    }

    let cursor = 0;
    for (const v of fundidos) {
      peca(cursor, v.de, 0, altura);
      if (v.janela) {
        peca(v.de, v.ate, 0, JANELA_DE);
        peca(v.de, v.ate, JANELA_ATE, altura);
      } else {
        peca(v.de, v.ate, VERGA_PORTA, altura);
      }
      cursor = v.ate;
    }
    peca(cursor, L, 0, altura);
  });
  return blocos;
}

export function alturaBasePavimento(dados: DadosMaquete, pavimentoId: string): number {
  const alvo = dados.pavimentos.find((p) => p.id === pavimentoId);
  if (!alvo) return 0;
  return dados.pavimentos.filter((p) => p.nivel < alvo.nivel).reduce((s, p) => s + p.pe_direito, 0);
}

export function centroDoComodo(poligono: Ponto[]): Ponto {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poligono.length; i++) {
    const [x1, y1] = poligono[i];
    const [x2, y2] = poligono[(i + 1) % poligono.length];
    const f = x1 * y2 - x2 * y1;
    a += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const n = poligono.length || 1;
    return [poligono.reduce((s, p) => s + p[0], 0) / n, poligono.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * a), cy / (3 * a)];
}
