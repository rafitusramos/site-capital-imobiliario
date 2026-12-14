import { afterEach, describe, expect, test, vi } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { salvarParametros } from "@/app/actions/admin-parametros";

function montar() {
  const falso = criarSupabaseFalso();
  vi.mocked(createClient).mockResolvedValue(falso.cliente as never);
  falso.definirUsuario({ id: "admin-1" });
  return falso;
}

const tabelaDeTaxas = (falso: ReturnType<typeof criarSupabaseFalso>) =>
  falso.chamadas.filter((c) => c.tabela === "parametros_simulador");

afterEach(() => vi.clearAllMocks());

describe("salvarParametros", () => {
  test("sem sessão devolve erro de sessão e não grava", async () => {
    const falso = montar();
    falso.definirUsuario(null);
    expect(await salvarParametros({ financiamentoTaxaAnual: 11.5, homeEquityTaxaMensal: 1.09 })).toEqual({
      sucesso: false,
      erro: "Sessão expirada. Faça login novamente.",
    });
    expect(tabelaDeTaxas(falso)).toEqual([]);
  });

  test("corretor é barrado e nada é gravado", async () => {
    const falso = montar();
    falso.definirPapel("corretor");
    const r = await salvarParametros({ financiamentoTaxaAnual: 11.5, homeEquityTaxaMensal: 1.09 });
    expect(r.sucesso).toBe(false);
    expect(tabelaDeTaxas(falso)).toEqual([]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test("converte percentual em decimal antes de gravar (11,5 vira 0.115; 1,09 vira 0.0109)", async () => {
    const falso = montar();
    falso.programarResposta("parametros_simulador", "update", { data: [{ id: 1 }], error: null });

    const r = await salvarParametros({ financiamentoTaxaAnual: 11.5, homeEquityTaxaMensal: 1.09 });

    expect(r).toEqual({ sucesso: true });
    const [gravacao] = tabelaDeTaxas(falso);
    expect(gravacao.operacao).toBe("update");
    expect(gravacao.payload).toEqual({
      financiamento_taxa_anual: 0.115,
      home_equity_taxa_mensal: 0.0109,
      atualizado_por: "admin-1",
    });
    expect(gravacao.filtros).toContainEqual({ metodo: "eq", args: ["id", 1] });
  });

  test("não deixa lixo de ponto flutuante (19,9 grava 0.199, não 0.19899999999999998)", async () => {
    const falso = montar();
    falso.programarResposta("parametros_simulador", "update", { data: [{ id: 1 }], error: null });
    await salvarParametros({ financiamentoTaxaAnual: 19.9, homeEquityTaxaMensal: 0.7 });
    expect(tabelaDeTaxas(falso)[0].payload).toMatchObject({ financiamento_taxa_anual: 0.199, home_equity_taxa_mensal: 0.007 });
  });

  test("revalida as duas landings depois de salvar", async () => {
    const falso = montar();
    falso.programarResposta("parametros_simulador", "update", { data: [{ id: 1 }], error: null });
    await salvarParametros({ financiamentoTaxaAnual: 11.5, homeEquityTaxaMensal: 1.09 });
    expect(revalidatePath).toHaveBeenCalledWith("/financiamento");
    expect(revalidatePath).toHaveBeenCalledWith("/home_equity");
  });

  test.each([
    ["financiamento zero", { financiamentoTaxaAnual: 0, homeEquityTaxaMensal: 1.09 }],
    ["financiamento acima de 30%", { financiamentoTaxaAnual: 115, homeEquityTaxaMensal: 1.09 }],
    ["home equity acima de 5%", { financiamentoTaxaAnual: 11.5, homeEquityTaxaMensal: 109 }],
    ["home equity negativo", { financiamentoTaxaAnual: 11.5, homeEquityTaxaMensal: -1 }],
    ["valor não numérico", { financiamentoTaxaAnual: "11,5" as never, homeEquityTaxaMensal: 1.09 }],
  ])("recusa %s antes de tocar no banco", async (_nome, entrada) => {
    const falso = montar();
    const r = await salvarParametros(entrada);
    expect(r.sucesso).toBe(false);
    expect(r.erro).toBeTruthy();
    expect(tabelaDeTaxas(falso)).toEqual([]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test("UPDATE que não casa linha é erro (aponta a migration 013), não sucesso", async () => {
    const falso = montar();
    falso.programarResposta("parametros_simulador", "update", { data: [], error: null });
    const r = await salvarParametros({ financiamentoTaxaAnual: 11.5, homeEquityTaxaMensal: 1.09 });
    expect(r.sucesso).toBe(false);
    expect(r.erro).toContain("013_parametros_simulador");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test("erro do banco vira mensagem amigável, é logado e não revalida", async () => {
    const falso = montar();
    falso.programarResposta("parametros_simulador", "update", { data: null, error: { message: "boom" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await salvarParametros({ financiamentoTaxaAnual: 11.5, homeEquityTaxaMensal: 1.09 });
    expect(r).toEqual({ sucesso: false, erro: "Não foi possível salvar as taxas." });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
