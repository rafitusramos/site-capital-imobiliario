import { describe, expect, it } from "vitest";
import { dadosMaqueteSchema } from "@/lib/maquete/schema";
import type { DadosMaquete } from "@/lib/maquete/tipos";

function minimo(): DadosMaquete {
  const q = (x: number, y: number, l: number, a: number): [number, number][] => [[x, y], [x + l, y], [x + l, y + a], [x, y + a]];
  return {
    versao: 1,
    imagem: { largura_px: 1000, altura_px: 800 },
    escala: { metros_por_px: 0.01, fonte: "ia" },
    pavimentos: [{ id: "pv1", nome: "Térreo", nivel: 0, pe_direito: 2.6 }],
    comodos: [
      { id: "c1", pavimento_id: "pv1", nome: "Sala", tipo: "sala", poligono: q(0, 0, 4, 3) },
      { id: "c2", pavimento_id: "pv1", nome: "Quarto", tipo: "dormitorio", poligono: q(4, 0, 3, 3) },
    ],
    paredes: [
      { id: "p1", pavimento_id: "pv1", a: [0, 0], b: [7, 0], espessura: 0.15, externa: true },
      { id: "p2", pavimento_id: "pv1", a: [7, 0], b: [7, 3], espessura: 0.15, externa: true },
      { id: "p3", pavimento_id: "pv1", a: [7, 3], b: [0, 3], espessura: 0.15, externa: true },
      { id: "p4", pavimento_id: "pv1", a: [0, 3], b: [0, 0], espessura: 0.15, externa: true },
    ],
    aberturas: [],
    moveis: [],
  };
}

describe("dadosMaqueteSchema", () => {
  it("aceita um fixture mínimo válido", () => {
    expect(dadosMaqueteSchema.safeParse(minimo()).success).toBe(true);
  });
  it("rejeita polígono de 2 pontos", () => {
    const d = minimo();
    d.comodos[0].poligono = [[0, 0], [1, 1]];
    expect(dadosMaqueteSchema.safeParse(d).success).toBe(false);
  });
  it("rejeita id de cômodo duplicado", () => {
    const d = minimo();
    d.comodos[1].id = "c1";
    expect(dadosMaqueteSchema.safeParse(d).success).toBe(false);
  });
  it("rejeita pavimento_id inexistente", () => {
    const d = minimo();
    d.paredes[0].pavimento_id = "pv9";
    expect(dadosMaqueteSchema.safeParse(d).success).toBe(false);
  });
  it("rejeita NaN", () => {
    const d = minimo();
    d.paredes[0].a = [NaN, 0];
    expect(dadosMaqueteSchema.safeParse(d).success).toBe(false);
  });
  it("rejeita coordenada acima do limite da imagem (×1.05)", () => {
    const d = minimo();
    d.paredes[0].b = [10.6, 0]; // limite = 1000*0.01*1.05 = 10.5
    expect(dadosMaqueteSchema.safeParse(d).success).toBe(false);
    d.paredes[0].b = [10.4, 0];
    expect(dadosMaqueteSchema.safeParse(d).success).toBe(true);
  });
  it("rejeita coordenada negativa", () => {
    const d = minimo();
    d.paredes[0].a = [-0.1, 0];
    expect(dadosMaqueteSchema.safeParse(d).success).toBe(false);
  });
});
