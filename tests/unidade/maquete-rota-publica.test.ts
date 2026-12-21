import { afterEach, describe, expect, test, vi } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

vi.mock("@/lib/supabase/static", () => ({ createStaticClient: vi.fn() }));

import { createStaticClient } from "@/lib/supabase/static";
import { GET } from "@/app/api/imoveis/maquete/[id]/route";

const ID = "3f2b8a52-0c1d-4f4e-9a3b-7d6e5c4b3a21";

afterEach(() => vi.restoreAllMocks());

function montar() {
  const falso = criarSupabaseFalso();
  vi.mocked(createStaticClient).mockReturnValue(falso.cliente as never);
  return falso;
}

function chamar(id: string) {
  return GET(new Request(`http://localhost/api/imoveis/maquete/${id}/`), { params: Promise.resolve({ id }) });
}

const dados = {
  versao: 1,
  pavimentos: [{ id: "p1", nome: "Térreo", nivel: 0, pe_direito: 2.6 }],
  comodos: [
    { id: "c1", pavimento_id: "p1", nome: "Sala", tipo: "sala", poligono: [] },
    { id: "c2", pavimento_id: "p1", nome: "Quarto", tipo: "dormitorio", poligono: [] },
  ],
};

describe("GET /api/imoveis/maquete/[id]", () => {
  test("id que não é UUID → 404 sem consultar o banco", async () => {
    const falso = montar();
    const res = await chamar("abc");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ erro: "Maquete não encontrada." });
    expect(falso.chamadas).toHaveLength(0);
  });

  test("erro do banco → 404 com console.error", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    montar().programarResposta("imovel_maquetes", "select", { data: null, error: { message: "boom" } });
    const res = await chamar(ID);
    expect(res.status).toBe(404);
    expect(erro).toHaveBeenCalled();
  });

  test("rascunho, imóvel inativo ou removido (RLS devolve nada) → 404", async () => {
    montar().programarResposta("imovel_maquetes", "select", { data: null, error: null });
    expect((await chamar(ID)).status).toBe(404);
  });

  test("imóvel invisível pela RLS (relação nula) → 404", async () => {
    montar().programarResposta("imovel_maquetes", "select", {
      data: { dados, fotos: [], tipologia: { nome: "2 dorms" }, imovel: null },
      error: null,
    });
    expect((await chamar(ID)).status).toBe(404);
  });

  test("200 omite foto sem cômodo ou de cômodo inexistente, ordena e não vaza campos internos", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "select", {
      data: {
        id: ID,
        dados,
        rascunho_ia: { segredo: true },
        planta_origem_url: "https://x/planta.png",
        tipologia: { nome: "2 dorms" },
        imovel: { titulo: "Gran VIC", cidade: "Vinhedo", bairro: "Marambaia", tipo: { nome: "Apartamento" } },
        fotos: [
          { comodo_id: null, url: "u-nula", origem: "construtora", ordem: 0 },
          { comodo_id: "fantasma", url: "u-fantasma", origem: "construtora", ordem: 1 },
          { comodo_id: "c2", url: "u2", origem: "ia", ordem: 3 },
          { comodo_id: "c1", url: "u1", origem: "construtora", ordem: 2 },
        ],
      },
      error: null,
    });
    const res = await chamar(ID);
    expect(res.status).toBe(200);
    const corpo = await res.json();
    expect(corpo.fotos.map((f: { url: string }) => f.url)).toEqual(["u1", "u2"]);
    expect(corpo.tipologia).toEqual({ nome: "2 dorms" });
    expect(corpo.imovel).toEqual({ titulo: "Gran VIC", cidade: "Vinhedo", bairro: "Marambaia", tipo: "Apartamento" });
    const texto = JSON.stringify(corpo);
    expect(texto).not.toContain("rascunho_ia");
    expect(texto).not.toContain("planta_origem_url");
    const select = falso.chamadas[0].filtros.find((f) => f.metodo === "select")?.args[0] ?? "";
    expect(String(select)).not.toContain("rascunho_ia");
    expect(String(select)).not.toContain("planta_origem_url");
    expect(String(select)).not.toContain("*");
  });
});
