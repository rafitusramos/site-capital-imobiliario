import { readFileSync } from "node:fs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

vi.mock("@/lib/supabase/static", () => ({ createStaticClient: vi.fn() }));

import { createStaticClient } from "@/lib/supabase/static";
import { obterTaxasSimulador, TAXAS_PADRAO } from "@/lib/queries/parametros";

afterEach(() => vi.clearAllMocks());

function montar() {
  const falso = criarSupabaseFalso();
  vi.mocked(createStaticClient).mockReturnValue(falso.cliente as never);
  return falso;
}

describe("obterTaxasSimulador", () => {
  test("o fallback espelha o seed da migration 013", () => {
    const sql = readFileSync("supabase/migrations/013_parametros_simulador.sql", "utf8");
    expect(sql).toContain("values (1, 0.115, 0.0109)");
    expect(TAXAS_PADRAO).toEqual({ financiamentoTaxaAnual: 0.115, homeEquityTaxaMensal: 0.0109 });
  });

  test("lê a linha 1 e converte o numeric (string do PostgREST) em número", async () => {
    const falso = montar();
    falso.programarResposta("parametros_simulador", "select", {
      data: { financiamento_taxa_anual: "0.1250", home_equity_taxa_mensal: "0.0099" },
      error: null,
    });
    expect(await obterTaxasSimulador()).toEqual({ financiamentoTaxaAnual: 0.125, homeEquityTaxaMensal: 0.0099 });
    expect(falso.chamadas[0].filtros).toContainEqual({ metodo: "eq", args: ["id", 1] });
  });

  test("falha na leitura cai em TAXAS_PADRAO (landing de captação não responde 500)", async () => {
    montar().programarResposta("parametros_simulador", "select", { data: null, error: { message: "boom" } });
    expect(await obterTaxasSimulador()).toEqual(TAXAS_PADRAO);
  });

  test("tabela sem a linha cai em TAXAS_PADRAO", async () => {
    montar().programarResposta("parametros_simulador", "select", { data: null, error: null });
    expect(await obterTaxasSimulador()).toEqual(TAXAS_PADRAO);
  });

  test("exceção ao criar o cliente também cai em TAXAS_PADRAO", async () => {
    vi.mocked(createStaticClient).mockImplementation(() => {
      throw new Error("sem variáveis de ambiente");
    });
    expect(await obterTaxasSimulador()).toEqual(TAXAS_PADRAO);
  });
});
