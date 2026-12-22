import { describe, expect, it } from "vitest";
import { TIPOS_MOVEL } from "@/lib/maquete/catalogo-moveis";
import { pecasDoMovel, type Peca } from "@/lib/maquete/pecas-moveis";

const TOL = 1e-6;
const TIPOS = Object.keys(TIPOS_MOVEL) as (keyof typeof TIPOS_MOVEL)[];
const TAMANHOS: [number, number][] = [
  [0.2, 0.2],
  [1.6, 2.0],
  [6, 3],
];

const topo = (p: Peca) => p.centro[1] + p.tamanho[1] / 2;

describe("pecasDoMovel", () => {
  for (const tipo of TIPOS) {
    for (const [l, p] of TAMANHOS) {
      it(`${tipo} ${l}x${p}: toda peça cabe no retângulo do móvel e tem tamanho > 0`, () => {
        const { altura } = TIPOS_MOVEL[tipo];
        for (const peca of pecasDoMovel(tipo, l, p)) {
          for (const t of peca.tamanho) expect(t).toBeGreaterThan(0);
          expect(peca.centro[0] - peca.tamanho[0] / 2).toBeGreaterThanOrEqual(-l / 2 - TOL);
          expect(peca.centro[0] + peca.tamanho[0] / 2).toBeLessThanOrEqual(l / 2 + TOL);
          expect(peca.centro[1] - peca.tamanho[1] / 2).toBeGreaterThanOrEqual(-TOL);
          expect(peca.centro[1] + peca.tamanho[1] / 2).toBeLessThanOrEqual(altura + TOL);
          expect(peca.centro[2] - peca.tamanho[2] / 2).toBeGreaterThanOrEqual(-p / 2 - TOL);
          expect(peca.centro[2] + peca.tamanho[2] / 2).toBeLessThanOrEqual(p / 2 + TOL);
          expect(peca.cor).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/i);
        }
      });
    }
  }

  it("todo tipo exceto outro devolve ao menos 2 peças; outro, ao menos 1", () => {
    for (const tipo of TIPOS) {
      const n = pecasDoMovel(tipo, 1.2, 0.8).length;
      expect(n).toBeGreaterThanOrEqual(tipo === "outro" ? 1 : 2);
    }
  });

  it("tipo inexistente cai em outro", () => {
    expect(pecasDoMovel("inexistente", 1.2, 0.8)).toEqual(pecasDoMovel("outro", 1.2, 0.8));
  });

  it("cama de casal: travesseiros acima do colchão e cabeceira (peça mais alta) no lado -z", () => {
    const { altura } = TIPOS_MOVEL.cama_casal;
    const pecas = pecasDoMovel("cama_casal", 1.6, 2.0);
    const colchaoTopo = altura * 0.6;
    expect(pecas.filter((p) => topo(p) > colchaoTopo + TOL).length).toBeGreaterThanOrEqual(2);
    const maisAlto = Math.max(...pecas.map(topo));
    for (const p of pecas.filter((q) => topo(q) >= maisAlto - TOL)) {
      expect(p.centro[2]).toBeLessThan(0);
    }
  });

  it("sofá: o encosto é a peça mais alta e fica no lado -z", () => {
    const pecas = pecasDoMovel("sofa", 2.0, 0.9);
    const maisAlto = Math.max(...pecas.map(topo));
    const altas = pecas.filter((p) => topo(p) >= maisAlto - TOL);
    expect(altas.length).toBeGreaterThanOrEqual(1);
    for (const p of altas) expect(p.centro[2]).toBeLessThan(0);
  });
});
