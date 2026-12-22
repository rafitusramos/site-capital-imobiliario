import { describe, expect, it } from "vitest";
import { blocosDeParede } from "@/lib/maquete/geometria";
import { ehMureta, muretasDoPavimento } from "@/lib/maquete/mureta";
import { dadosMaqueteSchema } from "@/lib/maquete/schema";
import type { Comodo, DadosMaquete, Parede } from "@/lib/maquete/tipos";

const quadrado = (x: number, y: number, l: number, h: number): [number, number][] => [
  [x, y],
  [x + l, y],
  [x + l, y + h],
  [x, y + h],
];
const comodo = (id: string, tipo: Comodo["tipo"], poligono: [number, number][], pav = "p0"): Comodo => ({
  id,
  pavimento_id: pav,
  nome: id,
  tipo,
  poligono,
});
const parede = (id: string, a: [number, number], b: [number, number], extra: Partial<Parede> = {}): Parede => ({
  id,
  pavimento_id: "p0",
  a,
  b,
  espessura: 0.15,
  externa: false,
  ...extra,
});

// Sala (0..4 x 0..4) | varanda (4..7 x 0..4). Y para baixo.
function dados(parcial: Partial<DadosMaquete> = {}): DadosMaquete {
  return {
    versao: 1,
    imagem: { largura_px: 100, altura_px: 100 },
    escala: { metros_por_px: 0.1, fonte: "manual" },
    pavimentos: [
      { id: "p0", nome: "Térreo", nivel: 0, pe_direito: 2.6 },
      { id: "p1", nome: "Superior", nivel: 1, pe_direito: 2.6 },
    ],
    comodos: [comodo("sala", "sala", quadrado(0, 0, 4, 4)), comodo("var", "varanda", quadrado(4, 0, 3, 4))],
    paredes: [],
    aberturas: [],
    moveis: [],
    ...parcial,
  };
}

const externaVaranda = parede("ext", [7, 0], [7, 4]);
const divisoria = parede("div", [4, 0], [4, 4]);
const externaSala = parede("sala-ext", [0, 0], [0, 4]);

describe("ehMureta", () => {
  it("parede externa da varanda é mureta", () => {
    expect(ehMureta(externaVaranda, dados({ paredes: [externaVaranda] }))).toBe(true);
  });

  it("parede entre sala e varanda não é mureta", () => {
    expect(ehMureta(divisoria, dados({ paredes: [divisoria] }))).toBe(false);
  });

  it("parede externa de dormitório não é mureta", () => {
    const d = dados({ comodos: [comodo("dorm", "dormitorio", quadrado(0, 0, 4, 4))] });
    expect(ehMureta(externaSala, d)).toBe(false);
  });

  it("mureta: false vence a regra e mureta: true vale para qualquer parede", () => {
    const forcaNao = { ...externaVaranda, mureta: false };
    const forcaSim = { ...externaSala, mureta: true };
    const d = dados({ paredes: [forcaNao, forcaSim] });
    expect(ehMureta(forcaNao, d)).toBe(false);
    expect(ehMureta(forcaSim, d)).toBe(true);
  });

  it("varanda em outro pavimento não conta", () => {
    const d = dados({
      comodos: [comodo("sala", "sala", quadrado(0, 0, 4, 4)), comodo("var", "varanda", quadrado(4, 0, 3, 4), "p1")],
    });
    expect(ehMureta(externaVaranda, d)).toBe(false);
  });

  it("parede de outro pavimento não é afetada pela varanda do primeiro", () => {
    const noP1 = parede("ext1", [7, 0], [7, 4], { pavimento_id: "p1" });
    expect(ehMureta(noP1, dados({ paredes: [noP1] }))).toBe(false);
  });

  it("parede sem comprimento não é mureta automática", () => {
    expect(ehMureta(parede("z", [7, 2], [7, 2]), dados())).toBe(false);
  });
});

describe("muretasDoPavimento", () => {
  it("devolve o segmento com o vetor externo apontando para o lado vazio", () => {
    const [m] = muretasDoPavimento(dados({ paredes: [externaVaranda, divisoria] }), "p0");
    expect(m.a).toEqual([7, 0]);
    expect(m.b).toEqual([7, 4]);
    expect(m.espessura).toBe(0.15);
    expect(m.externo[0]).toBeCloseTo(1);
    expect(m.externo[1]).toBeCloseTo(0);
  });

  it("aponta para o lado vazio qualquer que seja o sentido do segmento", () => {
    const invertida = parede("ext", [7, 4], [7, 0]);
    const [m] = muretasDoPavimento(dados({ paredes: [invertida] }), "p0");
    expect(m.externo[0]).toBeCloseTo(1);
    expect(m.externo[1]).toBeCloseTo(0);
  });

  it("aponta para -x quando a varanda fica à direita do vazio", () => {
    const d = dados({
      comodos: [comodo("var", "varanda", quadrado(4, 0, 3, 4))],
      paredes: [parede("esq", [4, 0], [4, 4])],
    });
    const [m] = muretasDoPavimento(d, "p0");
    expect(m.externo[0]).toBeCloseTo(-1);
  });

  it("só considera o pavimento pedido e as paredes que são mureta", () => {
    const d = dados({ paredes: [externaVaranda, divisoria, parede("p1", [7, 0], [7, 4], { pavimento_id: "p1" })] });
    expect(muretasDoPavimento(d, "p0")).toHaveLength(1);
    expect(muretasDoPavimento(d, "p1")).toHaveLength(0);
  });

  it("mureta forçada sem rótulo de lado usa um vetor unitário válido", () => {
    const d = dados({ paredes: [{ ...externaSala, mureta: true }] });
    const [m] = muretasDoPavimento(d, "p0");
    expect(Math.hypot(m.externo[0], m.externo[1])).toBeCloseTo(1);
    // sala fica em +x da parede x = 0; o lado vazio é -x.
    expect(m.externo[0]).toBeCloseTo(-1);
  });
});

describe("blocosDeParede com mureta", () => {
  it("mureta não gera bloco", () => {
    expect(blocosDeParede(dados({ paredes: [externaVaranda] }), "p0")).toHaveLength(0);
  });

  it("abertura sobre a mureta é ignorada: sem vão e sem bloco", () => {
    const d = dados({
      paredes: [externaVaranda],
      aberturas: [{ id: "a1", pavimento_id: "p0", tipo: "janela", a: [7, 1], b: [7, 2] }],
    });
    expect(blocosDeParede(d, "p0")).toHaveLength(0);
  });

  it("abertura sobre a mureta não é reatribuída a outra parede mais longe", () => {
    const d = dados({
      paredes: [externaVaranda, parede("vizinha", [7.2, 0], [7.2, 4], { mureta: false })],
      aberturas: [{ id: "a1", pavimento_id: "p0", tipo: "porta", a: [7, 1], b: [7, 2] }],
    });
    // A vizinha (a 0,2 m, dentro da tolerância) ficaria com o vão se a mureta não o capturasse:
    // a abertura é da mureta, mais próxima, e é descartada. A vizinha sai inteira.
    const blocos = blocosDeParede(d, "p0");
    expect(blocos).toHaveLength(1);
    expect(blocos[0].tamanho[0]).toBeCloseTo(4);
    expect(blocos[0].tamanho[1]).toBeCloseTo(2.6);
  });

  it("parede comum continua com seus vãos", () => {
    const d = dados({
      paredes: [divisoria],
      aberturas: [{ id: "a1", pavimento_id: "p0", tipo: "porta", a: [4, 1], b: [4, 2] }],
    });
    expect(blocosDeParede(d, "p0").length).toBeGreaterThan(1);
  });
});

describe("schema com mureta", () => {
  it("aceita dados sem o campo (maquete antiga)", () => {
    expect(dadosMaqueteSchema.safeParse(dados({ paredes: [externaVaranda] })).success).toBe(true);
  });

  it("preserva mureta: true e mureta: false num ciclo parse", () => {
    const d = dados({ paredes: [{ ...externaVaranda, mureta: true }, { ...divisoria, mureta: false }] });
    const r = dadosMaqueteSchema.parse(d);
    expect(r.paredes[0].mureta).toBe(true);
    expect(r.paredes[1].mureta).toBe(false);
    expect(dadosMaqueteSchema.parse(r).paredes[0].mureta).toBe(true);
  });

  it("rejeita mureta que não seja booleano", () => {
    const d = dados({ paredes: [{ ...externaVaranda, mureta: "sim" as unknown as boolean }] });
    expect(dadosMaqueteSchema.safeParse(d).success).toBe(false);
  });
});
