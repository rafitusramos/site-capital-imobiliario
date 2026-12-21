import { describe, expect, test } from "vitest";
import { religarFotos } from "@/lib/maquete/religar";
import type { Comodo, Ponto } from "@/lib/maquete/tipos";

const caixa = (x1: number, y1: number, x2: number, y2: number): Ponto[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];
const comodo = (id: string, nome: string, tipo: Comodo["tipo"], poligono: Ponto[]): Comodo => ({
  id,
  pavimento_id: "p1",
  nome,
  tipo,
  poligono,
});

describe("religarFotos", () => {
  test("mesmo tipo e nome sem acento/caixa religa ('Suíte' → 'suite')", () => {
    const antigos = [comodo("a1", "Suíte", "suite", caixa(0, 0, 4, 4))];
    const novos = [comodo("n1", " suite ", "suite", caixa(20, 20, 24, 24))];
    expect(religarFotos([{ id: "f1", comodo_id: "a1" }], antigos, novos)).toEqual([{ id: "f1", comodo_id: "n1" }]);
  });

  test("nome mudou: religa no cômodo de maior interseção do mesmo tipo", () => {
    const antigos = [comodo("a1", "Quarto 1", "dormitorio", caixa(0, 0, 4, 4))];
    const novos = [
      comodo("n1", "Dorm A", "dormitorio", caixa(3, 3, 6, 6)), // interseção 1
      comodo("n2", "Dorm B", "dormitorio", caixa(1, 0, 4, 4)), // interseção 12
      comodo("n3", "Sala", "sala", caixa(0, 0, 4, 4)), // tipo diferente
    ];
    expect(religarFotos([{ id: "f1", comodo_id: "a1" }], antigos, novos)[0].comodo_id).toBe("n2");
  });

  test("nenhum cômodo do mesmo tipo → null", () => {
    const antigos = [comodo("a1", "Sala", "sala", caixa(0, 0, 4, 4))];
    const novos = [comodo("n1", "Cozinha", "cozinha", caixa(0, 0, 4, 4))];
    expect(religarFotos([{ id: "f1", comodo_id: "a1" }], antigos, novos)[0].comodo_id).toBeNull();
  });

  test("mesmo tipo sem sobreposição e nome diferente → null", () => {
    const antigos = [comodo("a1", "Sala", "sala", caixa(0, 0, 2, 2))];
    const novos = [comodo("n1", "Estar", "sala", caixa(10, 10, 12, 12))];
    expect(religarFotos([{ id: "f1", comodo_id: "a1" }], antigos, novos)[0].comodo_id).toBeNull();
  });

  test("foto já null continua null; id antigo desconhecido vira null", () => {
    const antigos = [comodo("a1", "Sala", "sala", caixa(0, 0, 4, 4))];
    const novos = [comodo("n1", "Sala", "sala", caixa(0, 0, 4, 4))];
    const r = religarFotos(
      [
        { id: "f1", comodo_id: null },
        { id: "f2", comodo_id: "inexistente" },
      ],
      antigos,
      novos,
    );
    expect(r).toEqual([
      { id: "f1", comodo_id: null },
      { id: "f2", comodo_id: null },
    ]);
  });

  test("um cômodo novo recebe fotos de mais de um antigo; nenhuma foto some", () => {
    const antigos = [
      comodo("a1", "Quarto 1", "dormitorio", caixa(0, 0, 4, 4)),
      comodo("a2", "Quarto 2", "dormitorio", caixa(4, 0, 8, 4)),
    ];
    const novos = [comodo("n1", "Dormitório", "dormitorio", caixa(0, 0, 8, 4))];
    const fotos = [
      { id: "f1", comodo_id: "a1" },
      { id: "f2", comodo_id: "a2" },
      { id: "f3", comodo_id: null },
    ];
    const r = religarFotos(fotos, antigos, novos);
    expect(r.map((f) => f.id)).toEqual(["f1", "f2", "f3"]);
    expect(r.map((f) => f.comodo_id)).toEqual(["n1", "n1", null]);
  });
});
