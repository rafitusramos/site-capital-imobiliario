import { describe, expect, it } from "vitest";
import { chaveDeEnquadramento } from "@/components/maquete/camera";
import { alturaBasePavimento, blocosDeParede, centroDoComodo } from "@/lib/maquete/geometria";
import type { Abertura, DadosMaquete } from "@/lib/maquete/tipos";

function dados(aberturas: Abertura[] = []): DadosMaquete {
  return {
    versao: 1,
    imagem: { largura_px: 100, altura_px: 100 },
    escala: { metros_por_px: 0.1, fonte: "manual" },
    pavimentos: [
      { id: "p0", nome: "Térreo", nivel: 0, pe_direito: 2.6 },
      { id: "p1", nome: "Superior", nivel: 1, pe_direito: 2.6 },
    ],
    comodos: [],
    paredes: [{ id: "w1", pavimento_id: "p0", a: [0, 0], b: [4, 0], espessura: 0.1, externa: false }],
    aberturas,
    moveis: [],
  };
}
const ab = (tipo: Abertura["tipo"], a: [number, number], b: [number, number]): Abertura => ({
  id: "a1",
  pavimento_id: "p0",
  tipo,
  a,
  b,
});

describe("blocosDeParede", () => {
  it("parede sem abertura vira um bloco inteiro", () => {
    const b = blocosDeParede(dados(), "p0");
    expect(b).toHaveLength(1);
    expect(b[0].tamanho[0]).toBeCloseTo(4);
    expect(b[0].tamanho[1]).toBeCloseTo(2.6);
    expect(b[0].tamanho[2]).toBeCloseTo(0.1);
    expect(b[0].centro[0]).toBeCloseTo(2);
    expect(b[0].centro[1]).toBeCloseTo(1.3);
  });

  it("porta no meio gera dois trechos e uma verga", () => {
    const b = blocosDeParede(dados([ab("porta", [1.6, 0], [2.4, 0])]), "p0");
    expect(b).toHaveLength(3);
    const solidos = b.filter((x) => Math.abs(x.tamanho[1] - 2.6) < 1e-6);
    expect(solidos).toHaveLength(2);
    solidos.forEach((s) => expect(s.tamanho[0]).toBeCloseTo(1.6));
    const verga = b.find((x) => Math.abs(x.tamanho[1] - 0.5) < 1e-6)!;
    expect(verga.tamanho[0]).toBeCloseTo(0.8);
    expect(verga.centro[1]).toBeCloseTo(2.1 + 0.25);
  });

  it("janela gera peitoril e verga", () => {
    const b = blocosDeParede(dados([ab("janela", [1.6, 0], [2.4, 0])]), "p0");
    expect(b).toHaveLength(4);
    const peitoril = b.find((x) => Math.abs(x.tamanho[1] - 1.1) < 1e-6)!;
    expect(peitoril.centro[1]).toBeCloseTo(0.55);
    const verga = b.find((x) => Math.abs(x.tamanho[1] - 0.5) < 1e-6)!;
    expect(verga.centro[1]).toBeCloseTo(2.35);
  });

  it("abertura a 0,5 m de qualquer parede é ignorada", () => {
    const b = blocosDeParede(dados([ab("porta", [1.6, 0.5], [2.4, 0.5])]), "p0");
    expect(b).toHaveLength(1);
  });

  it("abertura não paralela é ignorada", () => {
    const b = blocosDeParede(dados([ab("porta", [2, 0], [2, 0.8])]), "p0");
    expect(b).toHaveLength(1);
  });

  it("abertura de outro pavimento é ignorada", () => {
    const a = { ...ab("porta", [1.6, 0], [2.4, 0]), pavimento_id: "p1" };
    expect(blocosDeParede(dados([a]), "p0")).toHaveLength(1);
  });
});

describe("alturaBasePavimento", () => {
  it("soma os pés-direitos dos níveis abaixo", () => {
    expect(alturaBasePavimento(dados(), "p1")).toBeCloseTo(2.6);
    expect(alturaBasePavimento(dados(), "p0")).toBe(0);
  });
});

describe("centroDoComodo", () => {
  it("centroide de retângulo 2×4 na origem", () => {
    const c = centroDoComodo([[0, 0], [2, 0], [2, 4], [0, 4]]);
    expect(c[0]).toBeCloseTo(1);
    expect(c[1]).toBeCloseTo(2);
  });
});

describe("chaveDeEnquadramento", () => {
  const base = (): DadosMaquete => ({
    ...dados(),
    comodos: [{ id: "c1", pavimento_id: "p0", nome: "Sala", tipo: "sala", poligono: [[0, 0], [4, 0], [4, 3], [0, 3]] }],
  });
  it("não muda ao editar nome ou móvel", () => {
    const a = base();
    const b = { ...base(), comodos: [{ ...a.comodos[0], nome: "Outro" }] };
    for (const est of [
      { modo: "visao_geral", pavimentoId: "p0" } as const,
      { modo: "comodo", comodoId: "c1" } as const,
    ]) expect(chaveDeEnquadramento(b, est)).toBe(chaveDeEnquadramento(a, est));
  });
  it("muda quando o polígono do cômodo se move", () => {
    const a = base();
    const b = { ...base(), comodos: [{ ...a.comodos[0], poligono: [[1, 1], [5, 1], [5, 4], [1, 4]] as [number, number][] }] };
    const est = { modo: "comodo", comodoId: "c1" } as const;
    expect(chaveDeEnquadramento(b, est)).not.toBe(chaveDeEnquadramento(a, est));
  });
  it("na visão geral, mover polígono não muda a chave", () => {
    const a = base();
    const b = { ...base(), comodos: [{ ...a.comodos[0], poligono: [[1, 1], [9, 1], [9, 8], [1, 8]] as [number, number][] }] };
    const est = { modo: "visao_geral", pavimentoId: "p0" } as const;
    expect(chaveDeEnquadramento(b, est)).toBe(chaveDeEnquadramento(a, est));
  });
  it("entrar em outro cômodo muda a chave", () => {
    const a = base();
    const d = { ...a, comodos: [...a.comodos, { id: "c2", pavimento_id: "p0", nome: "Cozinha", tipo: "cozinha" as const, poligono: [[5, 0], [8, 0], [8, 3], [5, 3]] as [number, number][] }] };
    expect(chaveDeEnquadramento(d, { modo: "comodo", comodoId: "c1" })).not.toBe(
      chaveDeEnquadramento(d, { modo: "comodo", comodoId: "c2" }),
    );
  });
});
