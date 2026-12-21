import { describe, expect, test } from "vitest";
import {
  adicionarItem,
  fotosSemComodo,
  inserirVertice,
  moverParede,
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
