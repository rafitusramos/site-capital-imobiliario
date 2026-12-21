import { describe, expect, it } from "vitest";
import { areaPoligono, areaTotalComodos, calibrarEscala, FATOR_PAREDES, TIPOS_FORA_DA_CALIBRACAO } from "@/lib/maquete/calibrar";
import type { DadosMaquete, Ponto, TipoComodo } from "@/lib/maquete/tipos";

const ret = (x: number, y: number, l: number, a: number): Ponto[] => [[x, y], [x + l, y], [x + l, y + a], [x, y + a]];

function dadosCom(comodos: { tipo: TipoComodo; p: Ponto[] }[]): DadosMaquete {
  return {
    versao: 1,
    imagem: { largura_px: 1000, altura_px: 1000 },
    escala: { metros_por_px: 0.02, fonte: "ia" },
    pavimentos: [{ id: "pv1", nome: "T", nivel: 0, pe_direito: 2.6 }],
    comodos: comodos.map((c, i) => ({ id: `c${i + 1}`, pavimento_id: "pv1", nome: c.tipo, tipo: c.tipo, poligono: c.p })),
    paredes: [{ id: "p1", pavimento_id: "pv1", a: [0, 0], b: [4, 0], espessura: 0.15, externa: true }],
    aberturas: [{ id: "a1", pavimento_id: "pv1", tipo: "porta", a: [1, 0], b: [2, 0] }],
    moveis: [{ id: "m1", pavimento_id: "pv1", tipo: "sofa", centro: [2, 2], largura: 2, profundidade: 1, rotacao_graus: 0 }],
  };
}

describe("areaPoligono", () => {
  it("quadrado 3×4 = 12", () => expect(areaPoligono(ret(0, 0, 3, 4))).toBe(12));
  it("independe do sentido", () => expect(areaPoligono([...ret(0, 0, 3, 4)].reverse())).toBe(12));
});

describe("calibrarEscala", () => {
  it("escala pela área da tipologia × 0.90", () => {
    const d = dadosCom([{ tipo: "sala", p: ret(0, 0, 5, 4) }]); // 20 m²
    const { dados, aviso } = calibrarEscala(d, 54);
    expect(FATOR_PAREDES).toBe(0.9);
    expect(areaTotalComodos(dados)).toBeCloseTo(54 * 0.9, 2);
    expect(dados.escala.fonte).toBe("area_tipologia");
    const k = Math.sqrt(48.6 / 20);
    expect(dados.escala.metros_por_px).toBeCloseTo(0.02 * k, 6);
    expect(dados.comodos[0].poligono[2][0]).toBeCloseTo(5 * k, 6);
    expect(dados.paredes[0].b[0]).toBeCloseTo(4 * k, 6);
    expect(dados.paredes[0].espessura).toBe(0.15);
    expect(dados.pavimentos[0].pe_direito).toBe(2.6);
    expect(dados.moveis[0].largura).toBeCloseTo(2 * k, 6);
    expect(dados.moveis[0].centro[0]).toBeCloseTo(2 * k, 6);
    expect(aviso).not.toBeNull(); // k≈1.56 > 1.5
  });
  it("fator dentro de [0.65, 1.5] não gera aviso", () => {
    const d = dadosCom([{ tipo: "sala", p: ret(0, 0, 5, 4) }]);
    expect(calibrarEscala(d, 40).aviso).toBeNull(); // k = sqrt(36/20) ≈ 1.34
  });
  it("varanda entra na soma; externo e garagem não", () => {
    const d = dadosCom([
      { tipo: "sala", p: ret(0, 0, 4, 4) },
      { tipo: "varanda", p: ret(0, 0, 2, 2) },
      { tipo: "externo", p: ret(0, 0, 10, 10) },
      { tipo: "garagem", p: ret(0, 0, 5, 5) },
    ]);
    expect(TIPOS_FORA_DA_CALIBRACAO).toEqual(["externo", "garagem"]);
    expect(areaTotalComodos(d)).toBe(20);
  });
  it("sem área na tipologia: dados iguais, fonte ia e aviso", () => {
    const d = dadosCom([{ tipo: "sala", p: ret(0, 0, 5, 4) }]);
    const r = calibrarEscala(d, null);
    expect(r.dados).toEqual(d);
    expect(r.dados.escala.fonte).toBe("ia");
    expect(r.aviso).toBe("Sem área cadastrada na tipologia: escala estimada pela IA.");
  });
  it("fator fora de [0.65, 1.5] gera aviso de divergência", () => {
    const d = dadosCom([{ tipo: "sala", p: ret(0, 0, 5, 4) }]);
    const r = calibrarEscala(d, 200); // k = sqrt(180/20) = 3
    expect(r.aviso).toBe("A escala da IA divergiu muito da área cadastrada. Confira as medidas.");
    expect(calibrarEscala(d, 5).aviso).toBe("A escala da IA divergiu muito da área cadastrada. Confira as medidas.");
  });
  it("sem área mantém fonte 'manual'; 'area_tipologia' volta para 'ia'", () => {
    const d = dadosCom([{ tipo: "sala", p: ret(0, 0, 5, 4) }]);
    expect(calibrarEscala({ ...d, escala: { ...d.escala, fonte: "manual" } }, null).dados.escala.fonte).toBe("manual");
    expect(calibrarEscala({ ...d, escala: { ...d.escala, fonte: "area_tipologia" } }, null).dados.escala.fonte).toBe("ia");
  });
  it("área da tipologia <= 0 cai no aviso de sem área", () => {
    const d = dadosCom([{ tipo: "sala", p: ret(0, 0, 5, 4) }]);
    for (const a of [0, -10]) {
      const r = calibrarEscala(d, a);
      expect(r.dados).toEqual(d);
      expect(r.aviso).toBe("Sem área cadastrada na tipologia: escala estimada pela IA.");
    }
  });
  it("soma de cômodos zero cai no aviso de sem área", () => {
    const d = dadosCom([{ tipo: "externo", p: ret(0, 0, 5, 4) }]);
    const r = calibrarEscala(d, 54);
    expect(r.dados).toEqual(d);
    expect(r.aviso).toBe("Sem área cadastrada na tipologia: escala estimada pela IA.");
  });
});
