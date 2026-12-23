import { afterEach, describe, expect, test, vi } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/maquete/config", async (orig) => ({
  ...(await orig<typeof import("@/lib/maquete/config")>()),
  configGeminiImagem: vi.fn(),
}));
vi.mock("@/lib/maquete/gemini", () => ({ gerarImagemGemini: vi.fn() }));
vi.mock("@/lib/maquete/imagem-ia", () => ({ normalizarJpeg: vi.fn(async () => ({ mime: "image/jpeg", base64: "SlBH" })) }));
vi.mock("@/lib/maquete/baixar", () => ({ baixarReferencia: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { configGeminiImagem } from "@/lib/maquete/config";
import { gerarImagemGemini } from "@/lib/maquete/gemini";
import { normalizarJpeg } from "@/lib/maquete/imagem-ia";
import { baixarReferencia } from "@/lib/maquete/baixar";
import { proporcaoMaisProxima } from "@/lib/maquete/fotos-ia";
import { POST } from "@/app/api/admin/maquete/planta-humanizada/route";

const MQ = "11111111-1111-4111-8111-111111111111";
const IMOVEL = "22222222-2222-4222-8222-222222222222";
const PLANTA = "https://lqiztovibxbrertyxead.supabase.co/storage/v1/object/public/imovel-images/planta.webp";
const ANTERIOR = `data:image/jpeg;base64,${Buffer.from([9, 9, 9]).toString("base64")}`;

const dadosMaquete = {
  versao: 1,
  imagem: { largura_px: 1200, altura_px: 800 },
  escala: { metros_por_px: 0.05, fonte: "manual" },
  pavimentos: [{ id: "p", nome: "Unidade", nivel: 0, pe_direito: 2.7 }],
  comodos: [{ id: "c1", pavimento_id: "p", nome: "Sala", tipo: "sala", poligono: [[0, 0], [4, 0], [4, 4], [0, 4]] }],
  paredes: [],
  aberturas: [],
  moveis: [{ id: "m", pavimento_id: "p", tipo: "sofa", centro: [1, 1], largura: 2, profundidade: 1, rotacao_graus: 0 }],
};

const pedido = (corpo: unknown, headers: Record<string, string> = {}) =>
  new Request("https://site.test/api/admin/maquete/planta-humanizada/", { method: "POST", headers, body: JSON.stringify(corpo) });
const corpoOk = { maqueteId: MQ };

function preparar(opts: { papel?: string | null; usuario?: boolean; chave?: boolean } = {}) {
  const falso = criarSupabaseFalso();
  falso.definirUsuario(opts.usuario === false ? null : { id: "u1" });
  if (opts.papel !== undefined) falso.definirPapel(opts.papel);
  vi.mocked(createClient).mockResolvedValue(falso.cliente as never);
  vi.mocked(configGeminiImagem).mockReturnValue(opts.chave === false ? null : { chave: "k", modelo: "m" });
  vi.mocked(baixarReferencia).mockResolvedValue({ mime: "image/webp", dados: new Uint8Array([1, 2, 3]) });
  return falso;
}

function programar(falso: ReturnType<typeof criarSupabaseFalso>, maquete?: unknown) {
  falso.programarResposta("imovel_maquetes", "select", {
    data: maquete === undefined ? { id: MQ, imovel_id: IMOVEL, dados: dadosMaquete, planta_origem_url: PLANTA } : maquete,
    error: null,
  });
}

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("POST /api/admin/maquete/planta-humanizada/", () => {
  test("403 de outra origem, antes de qualquer leitura", async () => {
    const falso = preparar();
    expect((await POST(pedido(corpoOk, { origin: "https://evil.test" }))).status).toBe(403);
    expect(falso.chamadas).toEqual([]);
  });
  test("401 sem login", async () => {
    preparar({ usuario: false });
    expect((await POST(pedido(corpoOk))).status).toBe(401);
  });
  test("403 para quem não é admin", async () => {
    const falso = preparar({ papel: "corretor" });
    expect((await POST(pedido(corpoOk))).status).toBe(403);
    expect(falso.chamadas.filter((c) => c.tabela !== "profiles")).toEqual([]);
    expect(gerarImagemGemini).not.toHaveBeenCalled();
  });
  test("503 sem a chave", async () => {
    preparar({ chave: false });
    expect((await POST(pedido(corpoOk))).status).toBe(503);
  });

  test.each([
    ["maqueteId não uuid", { maqueteId: "x" }],
    ["correção com mais de 500 após trim", { maqueteId: MQ, correcao: "a".repeat(501) }],
    ["anterior que não é data URL de imagem", { maqueteId: MQ, anterior: "https://x.test/a.jpg" }],
    ["anterior de outro tipo (svg)", { maqueteId: MQ, anterior: "data:image/svg+xml;base64,AAAA" }],
    ["campo de tipo errado", { maqueteId: MQ, correcao: 5 }],
  ])("400: %s, sem chamar o Gemini", async (_n, corpo) => {
    preparar();
    expect((await POST(pedido(corpo))).status).toBe(400);
    expect(gerarImagemGemini).not.toHaveBeenCalled();
  });
  test("400 para JSON quebrado", async () => {
    preparar();
    const r = await POST(new Request("https://site.test/x", { method: "POST", body: "{" }));
    expect(r.status).toBe(400);
  });

  test("404 quando a maquete não existe", async () => {
    const falso = preparar();
    programar(falso, null);
    expect((await POST(pedido(corpoOk))).status).toBe(404);
  });
  test("422 quando dados estão fora do schema", async () => {
    const falso = preparar();
    vi.spyOn(console, "error").mockImplementation(() => {});
    programar(falso, { id: MQ, imovel_id: IMOVEL, dados: { versao: 9 }, planta_origem_url: PLANTA });
    expect((await POST(pedido(corpoOk))).status).toBe(422);
    expect(gerarImagemGemini).not.toHaveBeenCalled();
  });
  test("422 quando a planta de origem não baixa", async () => {
    const falso = preparar();
    programar(falso);
    vi.mocked(baixarReferencia).mockResolvedValue(null);
    const r = await POST(pedido(corpoOk));
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ erro: "Não foi possível ler a planta original." });
    expect(gerarImagemGemini).not.toHaveBeenCalled();
  });

  test("200 sem correção: só a planta, descrição no prompt, proporção da imagem", async () => {
    const falso = preparar();
    programar(falso);
    vi.mocked(gerarImagemGemini).mockResolvedValue({ imagem: { mime: "image/png", base64: "QUJD" } });
    const r = await POST(pedido(corpoOk));
    expect(r.status).toBe(200);
    const { imagem } = await r.json();
    expect(imagem.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(baixarReferencia).toHaveBeenCalledWith(PLANTA);
    const [entradas, prompt, , opcoes] = vi.mocked(gerarImagemGemini).mock.calls[0];
    expect(entradas).toHaveLength(1);
    expect(entradas[0].mime).toBe("image/webp");
    expect(prompt).toContain("Sala");
    expect(prompt).toContain("sofa");
    expect(opcoes).toEqual({ proporcao: proporcaoMaisProxima(1200, 800) });
    expect(normalizarJpeg).toHaveBeenCalledWith("QUJD");
  });

  test("200 com correção e anterior: planta + anterior; correção normalizada no prompt", async () => {
    const falso = preparar();
    programar(falso);
    vi.mocked(gerarImagemGemini).mockResolvedValue({ imagem: { mime: "image/png", base64: "QUJD" } });
    const r = await POST(pedido({ maqueteId: MQ, correcao: '  a "sala"\n\nmaior  ', anterior: ANTERIOR }));
    expect(r.status).toBe(200);
    const [entradas, prompt] = vi.mocked(gerarImagemGemini).mock.calls[0];
    expect(entradas).toHaveLength(2);
    expect(entradas[1].mime).toBe("image/jpeg");
    expect(prompt).toContain('a "sala" maior');
    expect(prompt).not.toContain("\n\nmaior");
  });

  test("SEM_IMAGEM → 422, GEMINI_TEMPO → 504, GEMINI_FALHOU → 502 (com console.error)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [erro, status] of [["SEM_IMAGEM", 422], ["GEMINI_TEMPO", 504], ["GEMINI_FALHOU", 502]] as const) {
      const falso = preparar();
      programar(falso);
      vi.mocked(gerarImagemGemini).mockResolvedValue({ erro });
      expect((await POST(pedido(corpoOk))).status).toBe(status);
    }
    expect(log).toHaveBeenCalled();
  });

  test("502 quando a recompressão falha", async () => {
    const falso = preparar();
    programar(falso);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(gerarImagemGemini).mockResolvedValue({ imagem: { mime: "image/png", base64: "QUJD" } });
    vi.mocked(normalizarJpeg).mockRejectedValueOnce(new Error("sharp"));
    expect((await POST(pedido(corpoOk))).status).toBe(502);
  });

  test("nunca escreve em banco nem storage", async () => {
    const falso = preparar();
    programar(falso);
    vi.mocked(gerarImagemGemini).mockResolvedValue({ imagem: { mime: "image/png", base64: "QUJD" } });
    await POST(pedido(corpoOk));
    expect(falso.chamadas.filter((c) => c.operacao !== "select")).toEqual([]);
    expect(falso.chamadasRpc).toEqual([]);
    expect(falso.chamadasStorage).toEqual([]);
  });
});
