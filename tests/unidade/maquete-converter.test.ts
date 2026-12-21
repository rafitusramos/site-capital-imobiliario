import { describe, expect, it } from "vitest";
import { converterRespostaGemini } from "@/lib/maquete/converter";
import { dadosMaqueteSchema } from "@/lib/maquete/schema";
import type { RespostaGemini } from "@/lib/maquete/tipos";

const quad = (x1: number, y1: number, x2: number, y2: number) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

function base(over: Partial<RespostaGemini> = {}): RespostaGemini {
  return {
    tipo_de_imagem: "unidade",
    escala: { metros_por_unidade: 0.016, como_estimou: "cama" },
    pavimentos: [
      {
        nome: "Unidade",
        comodos: [
          { nome: "Sala de Estar e Jantar", tipo: "Sala", poligono: quad(100, 100, 500, 500) },
          { nome: "Suíte", tipo: "Suíte", poligono: quad(500, 100, 900, 500) },
          { nome: "Banheiro", tipo: "Banheiro", poligono: quad(500, 500, 700, 700) },
        ],
        paredes: [
          { x1: 100, y1: 100, x2: 900, y2: 100, externa: true },
          { x1: 500, y1: 100, x2: 500, y2: 500, externa: false },
        ],
        aberturas: [
          { x1: 200, y1: 100, x2: 300, y2: 100, tipo: "janela" },
          { x1: 500, y1: 200, x2: 500, y2: 300, tipo: "porta" },
        ],
        moveis: [
          { tipo: "cama", caixa: [600, 150, 800, 350], rotacao_graus: 0 },
          { tipo: "objeto_misterioso", caixa: [110, 110, 150, 150] },
          { tipo: "sofa", caixa: [200, 200, 400, 300] },
        ],
      },
    ],
    observacoes: "",
    ...over,
  };
}

describe("converterRespostaGemini", () => {
  const img = { largura_px: 1600, altura_px: 900 };

  it("pavimento com várias unidades vira erro PLANTA_DE_PAVIMENTO", () => {
    expect(converterRespostaGemini(base({ tipo_de_imagem: "pavimento_com_varias_unidades" }), img)).toEqual({ erro: "PLANTA_DE_PAVIMENTO" });
  });

  it("sem cômodos vira SEM_GEOMETRIA", () => {
    const r = base();
    r.pavimentos[0].comodos = [];
    expect(converterRespostaGemini(r, img)).toEqual({ erro: "SEM_GEOMETRIA" });
  });

  it("[500,500] em 1600×900 com metros_por_px=0.01 vira [8, 4.5]", () => {
    // metros_por_unidade = 0.01 * 1600 / 1000 = 0.016
    const r = base();
    r.pavimentos[0].comodos = [{ nome: "Sala", tipo: "Sala", poligono: [[0, 0], [500, 0], [500, 500]] }];
    const res = converterRespostaGemini(r, img);
    if (!("dados" in res)) throw new Error("esperava dados");
    expect(res.dados.escala.metros_por_px).toBeCloseTo(0.01, 10);
    expect(res.dados.escala.fonte).toBe("ia");
    expect(res.dados.comodos[0].poligono[2][0]).toBeCloseTo(8, 10);
    expect(res.dados.comodos[0].poligono[2][1]).toBeCloseTo(4.5, 10);
  });

  it("escala nula cai para 12 m na largura da imagem", () => {
    const r = base({ escala: { metros_por_unidade: null } });
    const res = converterRespostaGemini(r, img);
    if (!("dados" in res)) throw new Error("esperava dados");
    expect(res.dados.escala.metros_por_px).toBeCloseTo(12 / 1600, 10);
    expect(res.dados.escala.fonte).toBe("ia");
  });

  it("gera ids estáveis por coleção, tipos e espessuras", () => {
    const res = converterRespostaGemini(base(), img);
    if (!("dados" in res)) throw new Error("esperava dados");
    const d = res.dados;
    expect(d.comodos.map((c) => c.id)).toEqual(["c1", "c2", "c3"]);
    expect(d.comodos.map((c) => c.tipo)).toEqual(["sala", "suite", "banheiro"]);
    expect(d.paredes.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(d.paredes.map((p) => p.espessura)).toEqual([0.15, 0.1]);
    expect(d.aberturas.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(d.aberturas.map((a) => a.tipo)).toEqual(["janela", "porta"]);
    expect(d.moveis.map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
    expect(d.pavimentos[0]).toMatchObject({ nivel: 0, pe_direito: 2.6 });
    expect(dadosMaqueteSchema.safeParse(d).success).toBe(true);
  });

  it("móvel de tipo desconhecido vira 'outro' e cama vira cama_solteiro/casal conhecido", () => {
    const res = converterRespostaGemini(base(), img);
    if (!("dados" in res)) throw new Error("esperava dados");
    expect(res.dados.moveis[1].tipo).toBe("outro");
    expect(res.dados.moveis[2].tipo).toBe("sofa");
  });

  it("caixa vira centro + largura/profundidade", () => {
    const r = base();
    r.pavimentos[0].moveis = [{ tipo: "sofa", caixa: [200, 100, 600, 300], rotacao_graus: 90 }];
    const res = converterRespostaGemini(r, img);
    if (!("dados" in res)) throw new Error("esperava dados");
    const m = res.dados.moveis[0];
    const mpp = res.dados.escala.metros_por_px;
    expect(m.largura).toBeCloseTo(0.4 * 1600 * mpp, 8);
    expect(m.profundidade).toBeCloseTo(0.2 * 900 * mpp, 8);
    expect(m.centro[0]).toBeCloseTo(0.4 * 1600 * mpp, 8);
    expect(m.centro[1]).toBeCloseTo(0.2 * 900 * mpp, 8);
    expect(m.rotacao_graus).toBe(90);
  });

  it("dois pavimentos (Villagio reduzido) geram nivel 0 e 1", () => {
    const r = base({ tipo_de_imagem: "varios_pavimentos", escala: { metros_por_unidade: 0.02 } });
    const inferior = r.pavimentos[0];
    inferior.nome = "Pavimento Inferior";
    r.pavimentos.push({
      nome: "Pavimento Superior",
      comodos: [{ nome: "Dormitório", tipo: "Dormitório", poligono: quad(200, 200, 600, 600) }],
      paredes: [],
      aberturas: [],
      moveis: [],
    });
    const res = converterRespostaGemini(r, { largura_px: 1000, altura_px: 1000 });
    if (!("dados" in res)) throw new Error("esperava dados");
    expect(res.dados.pavimentos.map((p) => p.nivel)).toEqual([0, 1]);
    expect(res.dados.comodos[3]).toMatchObject({ id: "c4", pavimento_id: res.dados.pavimentos[1].id, tipo: "dormitorio" });
    expect(dadosMaqueteSchema.safeParse(res.dados).success).toBe(true);
  });

  describe("endurecimento", () => {
    const dados = (r: RespostaGemini) => {
      const res = converterRespostaGemini(r, img);
      if (!("dados" in res)) throw new Error("esperava dados");
      return res.dados;
    };

    it("descarta paredes e aberturas com menos de 0,05 m", () => {
      const r = base();
      r.pavimentos[0].paredes = [
        { x1: 100, y1: 100, x2: 100, y2: 100, externa: true },
        { x1: 100, y1: 100, x2: 900, y2: 100, externa: true },
      ];
      r.pavimentos[0].aberturas = [
        { x1: 200, y1: 100, x2: 200, y2: 100, tipo: "porta" },
        { x1: 200, y1: 100, x2: 300, y2: 100, tipo: "janela" },
      ];
      const d = dados(r);
      expect(d.paredes.map((p) => p.id)).toEqual(["p1"]);
      expect(d.aberturas.map((a) => a.id)).toEqual(["a1"]);
      expect(d.aberturas[0].tipo).toBe("janela");
    });

    it("nome de pavimento vazio vira 'Pavimento N' e nomes longos são cortados em 120", () => {
      const r = base();
      r.pavimentos[0].nome = "   ";
      r.pavimentos[0].comodos[0].nome = "  " + "x".repeat(200) + "  ";
      r.pavimentos.push({ ...r.pavimentos[0], nome: "y".repeat(300) });
      const d = dados(r);
      expect(d.pavimentos[0].nome).toBe("Pavimento 1");
      expect(d.pavimentos[1].nome).toHaveLength(120);
      expect(d.comodos[0].nome).toBe("x".repeat(120));
      expect(dadosMaqueteSchema.safeParse(d).success).toBe(true);
    });

    it("banheiro e closet da suíte não viram suíte; wc/hall só como palavra", () => {
      const tipos = (nomes: [string, string][]) => {
        const r = base();
        r.pavimentos[0].comodos = nomes.map(([nome, tipo], i) => ({ nome, tipo, poligono: quad(i * 10, 0, i * 10 + 50, 50) }));
        return dados(r).comodos.map((c) => c.tipo);
      };
      expect(tipos([["Banheiro da suíte", "Suíte"], ["Closet da suíte", "Suíte"], ["Suíte", "Suíte"]])).toEqual(["banheiro", "closet", "suite"]);
      expect(tipos([["WC", "Banheiro"], ["Hall", "Outro"], ["Lavabo", "Outro"], ["Newcomer room", "Outro"], ["Shallow", "Outro"]])).toEqual(["banheiro", "circulacao", "banheiro", "outro", "outro"]);
    });
  });
});

describe("converterRespostaGemini — robustez e prefixo da geração", () => {
  const img = { largura_px: 1600, altura_px: 900 };
  const q = (x1: number, y1: number, x2: number, y2: number) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
  const lixo = (v: unknown) => v as unknown as RespostaGemini;

  it("resposta sem pavimentos (ou fora de forma) vira SEM_GEOMETRIA, sem lançar", () => {
    expect(converterRespostaGemini(lixo({ tipo_de_imagem: "unidade", escala: {} }), img)).toEqual({ erro: "SEM_GEOMETRIA" });
    expect(converterRespostaGemini(lixo({ pavimentos: "x" }), img)).toEqual({ erro: "SEM_GEOMETRIA" });
    expect(converterRespostaGemini(lixo(null), img)).toEqual({ erro: "SEM_GEOMETRIA" });
    expect(converterRespostaGemini(lixo({ pavimentos: [null, 3] }), img)).toEqual({ erro: "SEM_GEOMETRIA" });
  });

  it("coleções que não são lista e itens malformados são ignorados", () => {
    const r = lixo({
      tipo_de_imagem: "unidade",
      escala: { metros_por_unidade: 0.016 },
      pavimentos: [
        {
          nome: "U",
          comodos: [
            { nome: "Sala", tipo: "sala", poligono: q(0, 0, 400, 400) },
            { nome: "Sem tipo", poligono: q(0, 0, 400, 400) },
            { nome: "Poligono ruim", tipo: "sala", poligono: "abc" },
            null,
          ],
          paredes: "não é lista",
          aberturas: [{ x1: 0, y1: 0, x2: 100, y2: 0 }, null],
          moveis: [{ tipo: "sofa", caixa: "x" }, { caixa: [1, 1, 2, 2] }],
        },
      ],
    });
    const res = converterRespostaGemini(r, img);
    if (!("dados" in res)) throw new Error("esperava dados");
    expect(res.dados.comodos.map((c) => c.nome)).toEqual(["Sala"]);
    expect(res.dados.paredes).toEqual([]);
    expect(res.dados.aberturas).toEqual([]);
    expect(res.dados.moveis).toEqual([]);
  });

  it("com prefixo, os ids dos cômodos mudam por geração e a sequência segue estável", () => {
    const r: RespostaGemini = {
      tipo_de_imagem: "unidade",
      escala: { metros_por_unidade: 0.016 },
      pavimentos: [{ nome: "U", comodos: [
        { nome: "Sala", tipo: "sala", poligono: q(0, 0, 400, 400) },
        { nome: "Quarto", tipo: "dormitorio", poligono: q(400, 0, 800, 400) },
      ], paredes: [], aberturas: [], moveis: [] }],
    };
    const a = converterRespostaGemini(r, img, { prefixo: "lx9k" });
    const b = converterRespostaGemini(r, img, { prefixo: "lx9m" });
    if (!("dados" in a) || !("dados" in b)) throw new Error("esperava dados");
    expect(a.dados.comodos.map((c) => c.id)).toEqual(["clx9k-1", "clx9k-2"]);
    expect(b.dados.comodos.map((c) => c.id)).toEqual(["clx9m-1", "clx9m-2"]);
    expect(dadosMaqueteSchema.safeParse(a.dados).success).toBe(true);
  });
});