import { afterEach, describe, expect, test, vi } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { ERRO_APENAS_ADMIN } from "@/lib/admin/auth";
import {
  definirPlantaHumanizada,
  despublicarMaquete,
  excluirMaquete,
  publicarMaquete,
  salvarFotosMaquete,
  salvarMaquete,
} from "@/app/actions/admin-maquetes";
import {
  getMaquetesPublicadas,
  getMaquetesDoImovelAdmin,
  getMaqueteAdmin,
  getMaqueteAdminPorTipologia,
} from "@/lib/queries/maquetes";
import type { DadosMaquete } from "@/lib/maquete/tipos";

const M = "55555555-5555-4555-8555-555555555555";
const IMOVEL = "22222222-2222-4222-8222-222222222222";

function montar(papel?: string | null) {
  const falso = criarSupabaseFalso();
  falso.definirUsuario({ id: "u1" });
  if (papel !== undefined) falso.definirPapel(papel);
  vi.mocked(createClient).mockResolvedValue(falso.cliente as never);
  return falso;
}

const dadosValidos = (): DadosMaquete => ({
  versao: 1,
  imagem: { largura_px: 1000, altura_px: 800 },
  escala: { metros_por_px: 0.02, fonte: "manual" },
  pavimentos: [{ id: "p1", nome: "Unidade", nivel: 0, pe_direito: 2.6 }],
  comodos: [
    {
      id: "c1",
      pavimento_id: "p1",
      nome: "Sala",
      tipo: "sala",
      poligono: [
        [0, 0],
        [4, 0],
        [4, 4],
        [0, 4],
      ],
    },
  ],
  paredes: [],
  aberturas: [],
  moveis: [],
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("actions de maquete", () => {
  test("não admin recebe ERRO_APENAS_ADMIN em todas", async () => {
    const falso = montar("corretor");
    const rs = [
      await salvarMaquete(M, dadosValidos()),
      await publicarMaquete(M),
      await despublicarMaquete(M),
      await salvarFotosMaquete(M, []),
      await excluirMaquete(M),
    ];
    for (const r of rs) expect(r).toEqual({ sucesso: false, erro: ERRO_APENAS_ADMIN });
    expect(falso.chamadas.filter((c) => c.tabela !== "profiles")).toEqual([]);
  });

  test("salvarMaquete com dados inválidos devolve a mensagem do zod e não chama o banco", async () => {
    const falso = montar();
    const r = await salvarMaquete(M, { versao: 2 });
    expect(r.sucesso).toBe(false);
    expect(r.erro).toBeTruthy();
    expect(falso.chamadas.filter((c) => c.tabela !== "profiles")).toEqual([]);
  });

  test("salvarMaquete recusa id inválido", async () => {
    const falso = montar();
    const r = await salvarMaquete("x", dadosValidos());
    expect(r.sucesso).toBe(false);
    expect(falso.chamadas.filter((c) => c.tabela !== "profiles")).toEqual([]);
  });

  test("salvarMaquete grava dados e revisado_em", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "update", {
      data: [{ id: M, status: "rascunho", imovel: { slug: "x" } }],
      error: null,
    });
    const r = await salvarMaquete(M, dadosValidos());
    expect(r).toEqual({ sucesso: true, id: M });
    const up = falso.chamadas.find((c) => c.tabela === "imovel_maquetes" && c.operacao === "update")!;
    const p = up.payload as { dados: unknown; revisado_em: unknown };
    expect(p.dados).toEqual(dadosValidos());
    expect(typeof p.revisado_em).toBe("string");
  });

  test("UPDATE com 0 linhas → 'Maquete não encontrada.'", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "update", { data: [], error: null });
    expect(await salvarMaquete(M, dadosValidos())).toEqual({ sucesso: false, erro: "Maquete não encontrada." });
  });

  test("publicarMaquete grava status publicada e revalida", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "update", {
      data: [{ id: M, imovel: { slug: "jabo" } }],
      error: null,
    });
    const r = await publicarMaquete(M);
    expect(r.sucesso).toBe(true);
    const up = falso.chamadas.find((c) => c.tabela === "imovel_maquetes" && c.operacao === "update")!;
    const p = up.payload as { status: string; publicado_em: unknown };
    expect(p.status).toBe("publicada");
    expect(typeof p.publicado_em).toBe("string");
    expect(revalidatePath).toHaveBeenCalledWith("/imoveis/jabo");
    expect(revalidatePath).toHaveBeenCalledWith(`/api/imoveis/maquete/${M}`);
  });

  test("despublicarMaquete volta a rascunho e zera publicado_em", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "update", { data: [{ id: M, imovel: { slug: "jabo" } }], error: null });
    expect((await despublicarMaquete(M)).sucesso).toBe(true);
    const up = falso.chamadas.find((c) => c.tabela === "imovel_maquetes" && c.operacao === "update")!;
    expect(up.payload).toEqual({ status: "rascunho", publicado_em: null });
  });

  test("salvarFotosMaquete chama o RPC com os itens", async () => {
    const falso = montar();
    falso.programarRpc("salvar_maquete_fotos", { data: null, error: null });
    const itens = [{ comodo_id: null, url: "https://x.test/a.webp", origem: "ia" as const, ordem: 0 }];
    expect((await salvarFotosMaquete(M, itens)).sucesso).toBe(true);
    expect(falso.cliente.rpc).toHaveBeenCalledWith("salvar_maquete_fotos", { p_maquete_id: M, p_itens: itens });
  });

  test("salvarFotosMaquete traduz MAQUETE_NAO_ENCONTRADA e valida itens", async () => {
    const falso = montar();
    vi.spyOn(console, "error").mockImplementation(() => {});
    falso.programarRpc("salvar_maquete_fotos", { data: null, error: { message: "MAQUETE_NAO_ENCONTRADA" } });
    const ok = [{ comodo_id: null, url: "https://x.test/a.webp", origem: "ia" as const, ordem: 0 }];
    expect(await salvarFotosMaquete(M, ok)).toEqual({ sucesso: false, erro: "Maquete não encontrada." });
    const r = await salvarFotosMaquete(M, [{ comodo_id: null, url: "", origem: "x" as never, ordem: 0 }]);
    expect(r.sucesso).toBe(false);
  });

  test("excluirMaquete apaga e confere linhas", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "delete", { data: [{ id: M, imovel: { slug: "jabo" } }], error: null });
    expect((await excluirMaquete(M)).sucesso).toBe(true);
    falso.programarResposta("imovel_maquetes", "delete", { data: [], error: null });
    expect(await excluirMaquete(M)).toEqual({ sucesso: false, erro: "Maquete não encontrada." });
  });
});

describe("queries de maquete: nunca lançam", () => {
  test("getMaquetesPublicadas com erro → [] e console.error", async () => {
    const falso = criarSupabaseFalso();
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: { message: "relation does not exist" } });
    vi.mocked(createSupabaseClient).mockReturnValue(falso.cliente as never);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getMaquetesPublicadas(IMOVEL)).toEqual([]);
    expect(log).toHaveBeenCalled();
  });

  test("getMaquetesDoImovelAdmin com erro → indisponível; getMaqueteAdmin com erro → null", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: { message: "boom" } });
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: { message: "boom" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getMaquetesDoImovelAdmin(IMOVEL)).toEqual({ itens: [], disponivel: false });
    expect(await getMaqueteAdmin(M)).toBeNull();
    expect(log).toHaveBeenCalledTimes(2);
  });

  test("getMaquetesDoImovelAdmin devolve os itens e marca disponível", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "select", { data: [{ id: M, tipologia_id: "t1", status: "rascunho" }], error: null });
    expect(await getMaquetesDoImovelAdmin(IMOVEL)).toEqual({
      itens: [{ id: M, tipologia_id: "t1", status: "rascunho" }],
      disponivel: true,
    });
  });

  test("getMaqueteAdmin devolve linha + fotos ordenadas", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "select", {
      data: {
        id: M,
        fotos: [
          { id: "b", ordem: 2 },
          { id: "a", ordem: 1 },
        ],
      },
      error: null,
    });
    const r = await getMaqueteAdmin(M);
    expect(r?.fotos.map((f) => f.id)).toEqual(["a", "b"]);
  });
  test("getMaqueteAdminPorTipologia: linha + fotos ordenadas; erro → null com log", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "select", {
      data: { id: M, fotos: [{ id: "b", ordem: 2 }, { id: "a", ordem: 1 }] },
      error: null,
    });
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: { message: "boom" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await getMaqueteAdminPorTipologia("t1");
    expect(r?.fotos.map((f) => f.id)).toEqual(["a", "b"]);
    expect(await getMaqueteAdminPorTipologia("t1")).toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
  });

});

describe("definirPlantaHumanizada", () => {
  const UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const OUTRO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const URL_OK = `https://lqiztovibxbrertyxead.supabase.co/storage/v1/object/public/imovel-images/ia-${UUID}.webp`;
  const ORIGINAL_OK = `ia-${UUID}.jpg`;
  const semEscrita = (falso: ReturnType<typeof montar>) =>
    expect(falso.chamadas.filter((c) => c.tabela !== "profiles")).toEqual([]);

  test("não admin recebe ERRO_APENAS_ADMIN, sem update", async () => {
    const falso = montar("corretor");
    expect(await definirPlantaHumanizada(M, URL_OK, ORIGINAL_OK)).toEqual({ sucesso: false, erro: ERRO_APENAS_ADMIN });
    semEscrita(falso);
  });

  test.each([
    ["url fora do bucket público", "https://evil.test/ia-" + UUID + ".webp", ORIGINAL_OK],
    ["url sem prefixo ia-", URL_OK.replace("/ia-", "/"), ORIGINAL_OK],
    ["original fora do padrão", URL_OK, "foto.jpg"],
    ["original com extensão estranha", URL_OK, `ia-${UUID}.svg`],
    ["original com caminho", URL_OK, `../ia-${UUID}.jpg`],
    ["uuid diferente entre url e original", URL_OK, `ia-${OUTRO}.jpg`],
  ])("%s → erro sem update", async (_n, url, original) => {
    const falso = montar();
    const r = await definirPlantaHumanizada(M, url, original);
    expect(r.sucesso).toBe(false);
    expect(r.erro).toBeTruthy();
    semEscrita(falso);
  });

  test("id inválido não chama o banco", async () => {
    const falso = montar();
    expect((await definirPlantaHumanizada("x", URL_OK, ORIGINAL_OK)).sucesso).toBe(false);
    semEscrita(falso);
  });

  test("sucesso grava as três colunas, confere com select e não revalida", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "update", { data: [{ id: M }], error: null });
    expect(await definirPlantaHumanizada(M, URL_OK, ORIGINAL_OK)).toEqual({ sucesso: true, id: M });
    const up = falso.chamadas.find((c) => c.tabela === "imovel_maquetes" && c.operacao === "update")!;
    const p = up.payload as Record<string, unknown>;
    expect(p.planta_humanizada_url).toBe(URL_OK);
    expect(p.planta_humanizada_original).toBe(ORIGINAL_OK);
    expect(typeof p.planta_humanizada_em).toBe("string");
    expect(Number.isNaN(Date.parse(p.planta_humanizada_em as string))).toBe(false);
    expect(Object.keys(p).sort()).toEqual(["planta_humanizada_em", "planta_humanizada_original", "planta_humanizada_url"]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test("zero linhas → Maquete não encontrada", async () => {
    const falso = montar();
    falso.programarResposta("imovel_maquetes", "update", { data: [], error: null });
    expect(await definirPlantaHumanizada(M, URL_OK, ORIGINAL_OK)).toEqual({ sucesso: false, erro: "Maquete não encontrada." });
  });

  test("erro do banco → console.error e mensagem amigável", async () => {
    const falso = montar();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    falso.programarResposta("imovel_maquetes", "update", { data: null, error: { message: "boom" } });
    const r = await definirPlantaHumanizada(M, URL_OK, ORIGINAL_OK);
    expect(r.sucesso).toBe(false);
    expect(r.erro).toBe("Não foi possível guardar a planta humanizada.");
    expect(log).toHaveBeenCalled();
  });
});
