import { describe, expect, test } from "vitest";
import {
  adicionarItem,
  centroDaPlanta,
  definirMureta,
  definirPiso,
  fotosSemComodo,
  inserirVertice,
  moverAbertura,
  moverMovel,
  moverParede,
  novaAbertura,
  novaParede,
  novoMovel,
  moverVertice,
  reordenarComodos,
  removerItem,
  removerVertice,
  renomearComodo,
} from "@/components/admin/maquete/edicao";
import { dadosMaqueteSchema } from "@/lib/maquete/schema";
import type { DadosMaquete } from "@/lib/maquete/tipos";

const base = (): DadosMaquete => ({
  versao: 1,
  imagem: { largura_px: 1000, altura_px: 800 },
  escala: { metros_por_px: 0.02, fonte: "manual" },
  pavimentos: [{ id: "p1", nome: "Unidade", nivel: 0, pe_direito: 2.6 }],
  comodos: [
    { id: "c1", pavimento_id: "p1", nome: "Sala", tipo: "sala", poligono: [[0, 0], [4, 0], [4, 4], [0, 4]] },
    { id: "c2", pavimento_id: "p1", nome: "Quarto", tipo: "dormitorio", poligono: [[4, 0], [8, 0], [4, 4]] },
  ],
  paredes: [{ id: "w1", pavimento_id: "p1", a: [0, 0], b: [4, 0], espessura: 0.15, externa: true }],
  aberturas: [{ id: "a1", pavimento_id: "p1", tipo: "porta", a: [1, 0], b: [2, 0] }],
  moveis: [],
});

const valida = (d: DadosMaquete) => expect(dadosMaqueteSchema.safeParse(d).success).toBe(true);

describe("definirPiso e schema do piso", () => {
  test("grava a escolha, só no cômodo pedido, sem mutar a entrada", () => {
    const d = base();
    const r = definirPiso(d, "c1", "grama");
    expect(r.comodos[0].piso).toBe("grama");
    expect(r.comodos[1]).toBe(d.comodos[1]);
    expect("piso" in d.comodos[0]).toBe(false);
    valida(r);
  });

  test("undefined volta ao automático: a chave sai (não fica undefined)", () => {
    const r = definirPiso(definirPiso(base(), "c1", "grama"), "c1", undefined);
    expect("piso" in r.comodos[0]).toBe(false);
  });

  test("id desconhecido devolve os mesmos dados", () => {
    const d = base();
    expect(definirPiso(d, "nao-existe", "grama")).toBe(d);
  });

  test("trocar tipo/nome do cômodo mantém o piso escolhido", () => {
    const r = renomearComodo(definirPiso(base(), "c1", "grama"), "c1", "Quintal", "externo");
    expect(r.comodos[0].piso).toBe("grama");
  });

  test("schema preserva piso válido, recusa desconhecido e aceita ausência sem criar a chave", () => {
    const ok = dadosMaqueteSchema.parse(definirPiso(base(), "c1", "grama"));
    expect(ok.comodos[0].piso).toBe("grama");
    const semPiso = dadosMaqueteSchema.parse(base());
    expect("piso" in semPiso.comodos[0]).toBe(false);
    const ruim = base();
    (ruim.comodos[0] as unknown as { piso: string }).piso = "marmore";
    expect(dadosMaqueteSchema.safeParse(ruim).success).toBe(false);
  });
});

describe("edicao da maquete", () => {
  test("moverVertice muda só aquele ponto e não muta a entrada", () => {
    const d = base();
    const r = moverVertice(d, "c1", 2, [5, 5]);
    expect(r.comodos[0].poligono).toEqual([[0, 0], [4, 0], [5, 5], [0, 4]]);
    expect(r.comodos[1]).toBe(d.comodos[1]);
    expect(d.comodos[0].poligono[2]).toEqual([4, 4]);
    valida(r);
  });

  test("inserirVertice põe o ponto médio depois do índice (inclusive o fechamento)", () => {
    const r = inserirVertice(base(), "c1", 0);
    expect(r.comodos[0].poligono).toEqual([[0, 0], [2, 0], [4, 0], [4, 4], [0, 4]]);
    const f = inserirVertice(base(), "c1", 3);
    expect(f.comodos[0].poligono).toHaveLength(5);
    expect(f.comodos[0].poligono[4]).toEqual([0, 2]);
    valida(r);
  });

  test("removerVertice num triângulo devolve os dados inalterados", () => {
    const d = base();
    expect(removerVertice(d, "c2", 0)).toBe(d);
    const r = removerVertice(d, "c1", 1);
    expect(r.comodos[0].poligono).toHaveLength(3);
    valida(r);
  });

  test("moverParede troca as pontas", () => {
    const r = moverParede(base(), "w1", [1, 1], [3, 1]);
    expect(r.paredes[0]).toMatchObject({ a: [1, 1], b: [3, 1] });
    valida(r);
  });

  test("adicionarItem e removerItem", () => {
    const novo = { id: "c3", pavimento_id: "p1", nome: "Banho", tipo: "banheiro" as const, poligono: [[0, 0], [1, 0], [1, 1]] as [number, number][] };
    const d = adicionarItem(base(), "comodos", novo);
    expect(d.comodos).toHaveLength(3);
    valida(d);
    const r = removerItem(d, "paredes", "w1");
    expect(r.dados.paredes).toHaveLength(0);
    expect(r.fotosParaBandeja).toEqual([]);
    valida(r.dados);
  });

  test("removerItem('comodos') devolve os ids das fotos ligadas", () => {
    const fotos = [
      { id: "f1", comodo_id: "c1" },
      { id: "f2", comodo_id: "c2" },
      { id: "f3", comodo_id: "c1" },
    ];
    const r = removerItem(base(), "comodos", "c1", fotos);
    expect(r.dados.comodos.map((c) => c.id)).toEqual(["c2"]);
    expect(r.fotosParaBandeja).toEqual(["f1", "f3"]);
    valida(r.dados);
  });

  test("renomearComodo", () => {
    const r = renomearComodo(base(), "c1", "Living", "outro");
    expect(r.comodos[0]).toMatchObject({ nome: "Living", tipo: "outro" });
    valida(r);
  });

  test("reordenarComodos reordena e lança com id faltando ou desconhecido", () => {
    const r = reordenarComodos(base(), ["c2", "c1"]);
    expect(r.comodos.map((c) => c.id)).toEqual(["c2", "c1"]);
    valida(r);
    expect(() => reordenarComodos(base(), ["c1"])).toThrow(Error);
    expect(() => reordenarComodos(base(), ["c1", "zz"])).toThrow(Error);
  });

  test("fotosSemComodo: nulo ou id que não existe mais vai para a bandeja", () => {
    const fotos = [
      { id: "f1", comodo_id: null },
      { id: "f2", comodo_id: "c1" },
      { id: "f3", comodo_id: "removido" },
    ];
    expect(fotosSemComodo(fotos, base()).map((f) => f.id)).toEqual(["f1", "f3"]);
  });
});

describe("itens novos e movimento de abertura/móvel", () => {
  test("moverAbertura e moverMovel mudam só o alvo e ignoram id desconhecido", () => {
    const d = { ...base(), moveis: [novoMovel(base(), "p1", "sofa", [2, 2])] };
    const idM = d.moveis[0].id;
    const r = moverAbertura(d, "a1", [3, 0], [4, 0]);
    expect(r.aberturas[0]).toMatchObject({ a: [3, 0], b: [4, 0] });
    expect(d.aberturas[0].a).toEqual([1, 0]);
    expect(moverAbertura(d, "zz", [0, 0], [1, 1])).toBe(d);
    expect(moverMovel(d, idM, [5, 6]).moveis[0].centro).toEqual([5, 6]);
    expect(moverMovel(d, "zz", [5, 6])).toBe(d);
  });

  test("centroDaPlanta é o meio da imagem em metros", () => {
    expect(centroDaPlanta(base())).toEqual([10, 8]);
  });

  test("novaParede, novaAbertura e novoMovel entram no centro, com ids únicos e passam no schema", () => {
    let d = base();
    d = adicionarItem(d, "paredes", novaParede(d, "p1"));
    d = adicionarItem(d, "paredes", novaParede(d, "p1"));
    d = adicionarItem(d, "aberturas", novaAbertura(d, "p1", "janela"));
    d = adicionarItem(d, "aberturas", novaAbertura(d, "p1", "porta"));
    d = adicionarItem(d, "moveis", novoMovel(d, "p1", "cama_casal"));
    expect(new Set(d.paredes.map((w) => w.id)).size).toBe(3);
    expect(d.paredes[1]).toMatchObject({ a: [9, 8], b: [11, 8], espessura: 0.1, externa: false });
    const [janela, porta] = d.aberturas.slice(1);
    expect(janela.b[0] - janela.a[0]).toBeCloseTo(1.2, 10);
    expect(porta.b[0] - porta.a[0]).toBeCloseTo(0.9, 10);
    expect(d.moveis[0]).toMatchObject({ tipo: "cama_casal", centro: [10, 8], largura: 1, profundidade: 1, rotacao_graus: 0 });
    valida(d);
  });

  test("removerItem apaga parede, abertura e móvel pelo id", () => {
    let d = base();
    d = adicionarItem(d, "moveis", novoMovel(d, "p1", "sofa"));
    const idM = d.moveis[0].id;
    expect(removerItem(d, "paredes", "w1").dados.paredes).toEqual([]);
    expect(removerItem(d, "aberturas", "a1").dados.aberturas).toEqual([]);
    expect(removerItem(d, "moveis", idM).dados.moveis).toEqual([]);
  });
});
describe("definirMureta", () => {
  test("grava true e false sem mutar a entrada", () => {
    const d = base();
    const sim = definirMureta(d, "w1", true);
    expect(sim.paredes[0].mureta).toBe(true);
    expect(definirMureta(d, "w1", false).paredes[0].mureta).toBe(false);
    expect("mureta" in d.paredes[0]).toBe(false);
    valida(sim);
  });

  test("undefined remove a chave (volta para automático)", () => {
    const d = definirMureta(base(), "w1", true);
    const r = definirMureta(d, "w1", undefined);
    expect("mureta" in r.paredes[0]).toBe(false);
    valida(r);
  });

  test("id inexistente devolve os dados iguais", () => {
    const d = base();
    expect(definirMureta(d, "nao-existe", true)).toBe(d);
  });
});
