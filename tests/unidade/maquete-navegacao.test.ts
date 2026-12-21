import { describe, expect, it } from "vitest";
import { navegar, type EstadoNavegacao } from "@/lib/maquete/navegacao";
import type { DadosMaquete } from "@/lib/maquete/tipos";

const q: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
const dados: DadosMaquete = {
  versao: 1,
  imagem: { largura_px: 10, altura_px: 10 },
  escala: { metros_por_px: 0.1, fonte: "manual" },
  pavimentos: [
    { id: "p0", nome: "Térreo", nivel: 0, pe_direito: 2.6 },
    { id: "p1", nome: "Superior", nivel: 1, pe_direito: 2.6 },
  ],
  comodos: [
    { id: "c1", pavimento_id: "p0", nome: "Sala", tipo: "sala", poligono: q },
    { id: "c2", pavimento_id: "p0", nome: "Cozinha", tipo: "cozinha", poligono: q },
    { id: "c3", pavimento_id: "p1", nome: "Suíte", tipo: "suite", poligono: q },
  ],
  paredes: [],
  aberturas: [],
  moveis: [],
};
const geral: EstadoNavegacao = { modo: "visao_geral", pavimentoId: "p0" };

describe("navegar", () => {
  it("entrar vai ao modo cômodo", () => {
    expect(navegar(geral, { tipo: "entrar", comodoId: "c2" }, dados)).toEqual({ modo: "comodo", comodoId: "c2" });
  });
  it("próximo no último volta ao primeiro", () => {
    expect(navegar({ modo: "comodo", comodoId: "c3" }, { tipo: "proximo" }, dados)).toEqual({ modo: "comodo", comodoId: "c1" });
  });
  it("anterior no primeiro vai ao último", () => {
    expect(navegar({ modo: "comodo", comodoId: "c1" }, { tipo: "anterior" }, dados)).toEqual({ modo: "comodo", comodoId: "c3" });
  });
  it("voltar leva à visão geral do pavimento do cômodo", () => {
    expect(navegar({ modo: "comodo", comodoId: "c3" }, { tipo: "voltar" }, dados)).toEqual({ modo: "visao_geral", pavimentoId: "p1" });
  });
  it("próximo cruza pavimentos mantendo o modo cômodo", () => {
    expect(navegar({ modo: "comodo", comodoId: "c2" }, { tipo: "proximo" }, dados)).toEqual({ modo: "comodo", comodoId: "c3" });
  });
  it("pavimento troca a visão geral", () => {
    expect(navegar(geral, { tipo: "pavimento", pavimentoId: "p1" }, dados)).toEqual({ modo: "visao_geral", pavimentoId: "p1" });
  });
  it("próximo na visão geral entra no primeiro cômodo do pavimento", () => {
    expect(navegar({ modo: "visao_geral", pavimentoId: "p1" }, { tipo: "proximo" }, dados)).toEqual({ modo: "comodo", comodoId: "c3" });
  });
  it("entrar em cômodo inexistente mantém o estado", () => {
    expect(navegar(geral, { tipo: "entrar", comodoId: "zz" }, dados)).toEqual(geral);
  });
});
