import { afterEach, describe, expect, test, vi } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/maquete/config", async (orig) => ({
  ...(await orig<typeof import("@/lib/maquete/config")>()),
  configGeminiImagem: vi.fn(),
}));
vi.mock("@/lib/maquete/gemini", () => ({ gerarImagemGemini: vi.fn() }));
vi.mock("@/lib/maquete/imagem-ia", () => ({
  normalizarJpeg: vi.fn(async () => ({ mime: "image/jpeg", base64: "SlBH" })),
  desenharPontoDeVista: vi.fn(async () => new Uint8Array([9, 9, 9])),
}));

import { createClient } from "@/lib/supabase/server";
import { configGeminiImagem } from "@/lib/maquete/config";
import { gerarImagemGemini } from "@/lib/maquete/gemini";
import { desenharPontoDeVista, normalizarJpeg } from "@/lib/maquete/imagem-ia";
import { POST } from "@/app/api/admin/maquete/foto-ia/route";

const MQ = "11111111-1111-4111-8111-111111111111";
const IMOVEL = "22222222-2222-4222-8222-222222222222";
const BUCKET = "https://lqiztovibxbrertyxead.supabase.co/storage/v1/object/public/imovel-images";
const PLANTA = `${BUCKET}/planta.png`;
const HUMANIZADA = "11/22/humanizada.png";
const MENSAGEM_409 = "Gere e aceite a planta humanizada primeiro.";

const dadosMaquete = {
  versao: 1,
  imagem: { largura_px: 400, altura_px: 400 },
  escala: { metros_por_px: 0.05, fonte: "manual" },
  pavimentos: [{ id: "p", nome: "Unidade", nivel: 0, pe_direito: 2.7 }],
  comodos: [
    { id: "c1", pavimento_id: "p", nome: "Sala", tipo: "sala", poligono: [[0, 0], [4, 0], [4, 4], [0, 4]] },
    { id: "c2", pavimento_id: "p", nome: "Suíte", tipo: "suite", poligono: [[4, 0], [8, 0], [8, 4], [4, 4]] },
  ],
  paredes: [],
  aberturas: [],
  moveis: [{ id: "m", pavimento_id: "p", tipo: "sofa", centro: [1, 1], largura: 2, profundidade: 1, rotacao_graus: 0 }],
};

const pedido = (corpo: unknown, headers: Record<string, string> = {}) =>
  new Request("https://site.test/api/admin/maquete/foto-ia/", { method: "POST", headers, body: JSON.stringify(corpo) });
const corpoOk = { maqueteId: MQ, comodoId: "c1", camera: [3.5, 3.5], alvo: [1, 1] };

function preparar(opts: { papel?: string | null; usuario?: boolean; chave?: boolean } = {}) {
  const falso = criarSupabaseFalso();
  falso.definirUsuario(opts.usuario === false ? null : { id: "u1" });
  if (opts.papel !== undefined) falso.definirPapel(opts.papel);
  vi.mocked(createClient).mockResolvedValue(falso.cliente as never);
  vi.mocked(configGeminiImagem).mockReturnValue(opts.chave === false ? null : { chave: "k", modelo: "m" });
  return falso;
}

function programarLeituras(falso: ReturnType<typeof criarSupabaseFalso>, over: { maquete?: unknown; fotos?: unknown[]; decorado?: unknown[] } = {}) {
  falso.programarResposta("imovel_maquetes", "select", {
    data:
      over.maquete === undefined
        ? { id: MQ, imovel_id: IMOVEL, dados: dadosMaquete, planta_origem_url: PLANTA, planta_humanizada_original: HUMANIZADA }
        : over.maquete,
    error: null,
  });
  falso.programarResposta("imovel_maquete_fotos", "select", { data: over.fotos ?? [], error: null });
  falso.programarResposta("imovel_imagens", "select", { data: over.decorado ?? [], error: null });
}

const png = () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/webp" } });
const humanizadaOk = (falso: ReturnType<typeof criarSupabaseFalso>) =>
  falso.programarDownload("imovel-images-originais", { data: new Blob([new Uint8Array([7, 7])], { type: "image/png" }), error: null });
/** Planta de origem, humanizada e referências: tudo baixa bem por padrão. */
const fetchOk = () => vi.fn(async () => png());

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("POST /api/admin/maquete/foto-ia/", () => {
  test("403 de outra origem, antes de qualquer leitura", async () => {
    const falso = preparar();
    const r = await POST(pedido(corpoOk, { origin: "https://evil.test" }));
    expect(r.status).toBe(403);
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
  test("400 para corpo inválido", async () => {
    preparar();
    expect((await POST(pedido({ ...corpoOk, maqueteId: "x" }))).status).toBe(400);
    expect((await POST(pedido({ ...corpoOk, comodoId: "" }))).status).toBe(400);
    expect((await POST(pedido({ maqueteId: MQ, comodoId: "c1", alvo: [1, 1] }))).status).toBe(400);
    expect((await POST(pedido({ maqueteId: MQ, comodoId: "c1", camera: [1, 1] }))).status).toBe(400);
    expect((await POST(pedido({ ...corpoOk, camera: [1, 2, 3] }))).status).toBe(400);
    expect((await POST(pedido({ ...corpoOk, alvo: ["a", 1] }))).status).toBe(400);
  });
  test("400 para o formato antigo, com `vista`", async () => {
    preparar();
    const r = await POST(pedido({ ...corpoOk, vista: "data:image/png;base64,AAAA" }));
    expect(r.status).toBe(400);
    expect(gerarImagemGemini).not.toHaveBeenCalled();
  });
  test("503 sem a chave", async () => {
    preparar({ chave: false });
    expect((await POST(pedido(corpoOk))).status).toBe(503);
  });
  test("404 quando a maquete não existe", async () => {
    const falso = preparar();
    programarLeituras(falso, { maquete: null });
    expect((await POST(pedido(corpoOk))).status).toBe(404);
  });
  test("400 quando o cômodo não está em dados", async () => {
    const falso = preparar();
    programarLeituras(falso);
    expect((await POST(pedido({ ...corpoOk, comodoId: "nao-existe" }))).status).toBe(400);
    expect(gerarImagemGemini).not.toHaveBeenCalled();
  });

  describe("ponto de vista inválido", () => {
    test.each([
      ["câmera fora do cômodo", { camera: [6, 1], alvo: [1, 1] }, /dentro do cômodo/],
      ["sem direção", { camera: [2, 2], alvo: [2, 2.05] }, /direção/],
      ["fora da planta", { camera: [2, 2], alvo: [999, 2] }, /fora da planta/],
    ])("%s → 400 com a mensagem, sem chamar o Gemini", async (_n, pv, msg) => {
      const falso = preparar();
      programarLeituras(falso);
      vi.stubGlobal("fetch", fetchOk());
      const r = await POST(pedido({ ...corpoOk, ...pv }));
      expect(r.status).toBe(400);
      expect((await r.json()).erro).toMatch(msg);
      expect(gerarImagemGemini).not.toHaveBeenCalled();
      expect(desenharPontoDeVista).not.toHaveBeenCalled();
    });
  });

  describe("planta humanizada ausente", () => {
    test("sem planta_humanizada_original → 409", async () => {
      const falso = preparar();
      programarLeituras(falso, {
        maquete: { id: MQ, imovel_id: IMOVEL, dados: dadosMaquete, planta_origem_url: PLANTA, planta_humanizada_original: null },
      });
      const r = await POST(pedido(corpoOk));
      expect(r.status).toBe(409);
      expect((await r.json()).erro).toBe(MENSAGEM_409);
      expect(gerarImagemGemini).not.toHaveBeenCalled();
    });
    test("coluna ausente no retorno (migration 045 ainda não aplicada) → 409", async () => {
      const falso = preparar();
      programarLeituras(falso, { maquete: { id: MQ, imovel_id: IMOVEL, dados: dadosMaquete, planta_origem_url: PLANTA } });
      const r = await POST(pedido(corpoOk));
      expect(r.status).toBe(409);
      expect((await r.json()).erro).toBe(MENSAGEM_409);
    });
    test("select falha porque a coluna não existe → 409 com console.error", async () => {
      const falso = preparar();
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      falso.programarResposta("imovel_maquetes", "select", {
        data: null,
        error: { code: "42703", message: "column imovel_maquetes.planta_humanizada_original does not exist" },
      });
      const r = await POST(pedido(corpoOk));
      expect(r.status).toBe(409);
      expect((await r.json()).erro).toBe(MENSAGEM_409);
      expect(log).toHaveBeenCalled();
    });
    test("outro erro de leitura → 500", async () => {
      const falso = preparar();
      vi.spyOn(console, "error").mockImplementation(() => {});
      falso.programarResposta("imovel_maquetes", "select", { data: null, error: { code: "XX000", message: "boom" } });
      expect((await POST(pedido(corpoOk))).status).toBe(500);
    });
    test("download do original no bucket privado falha → 409 com a mesma mensagem e console.error", async () => {
      const falso = preparar();
      programarLeituras(falso);
      vi.stubGlobal("fetch", fetchOk());
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      falso.programarDownload("imovel-images-originais", { data: null, error: { message: "Object not found" } });
      const r = await POST(pedido(corpoOk));
      expect(r.status).toBe(409);
      expect((await r.json()).erro).toBe(MENSAGEM_409);
      expect(log).toHaveBeenCalled();
      expect(gerarImagemGemini).not.toHaveBeenCalled();
    });
  });

  test("422 quando a planta de origem não baixa", async () => {
    const falso = preparar();
    programarLeituras(falso);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 404 })));
    expect((await POST(pedido(corpoOk))).status).toBe(422);
    expect(gerarImagemGemini).not.toHaveBeenCalled();
  });

  test("referência fora do bucket não é baixada; falha numa referência segue com as outras", async () => {
    const falso = preparar();
    programarLeituras(falso, {
      fotos: [
        { comodo_id: "c1", url: "https://evil.test/a.webp", origem: "construtora" },
        { comodo_id: "c1", url: `${BUCKET}/falha.webp`, origem: "construtora" },
        { comodo_id: "c2", url: `${BUCKET}/ok.webp`, origem: "construtora" },
      ],
    });
    humanizadaOk(falso);
    const f = vi.fn(async (url: string) => (url.endsWith("falha.webp") ? Promise.reject(new DOMException("t", "TimeoutError")) : png()));
    vi.stubGlobal("fetch", f);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(gerarImagemGemini).mockResolvedValue({ imagem: { mime: "image/png", base64: "QUJD" } });
    const r = await POST(pedido(corpoOk));
    expect(r.status).toBe(200);
    const urls = f.mock.calls.map((c) => c[0]);
    expect(urls).not.toContain("https://evil.test/a.webp");
    const [entradas, prompt] = vi.mocked(gerarImagemGemini).mock.calls[0];
    expect(entradas).toHaveLength(3); // planta com seta + humanizada + ok.webp
    expect(prompt).toContain("Sala");
    expect(prompt).toContain("sofa");
  });

  describe("download das referências", () => {
    const cfgRef = () => {
      const falso = preparar();
      programarLeituras(falso, {
        fotos: [
          { comodo_id: "c1", url: `${BUCKET}/ruim.webp`, origem: "construtora" },
          { comodo_id: "c2", url: `${BUCKET}/ok.webp`, origem: "construtora" },
        ],
      });
      humanizadaOk(falso);
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(gerarImagemGemini).mockResolvedValue({ imagem: { mime: "image/png", base64: "QUJD" } });
    };
    const fluxo = (tamanhos: number[], onPull?: () => void, onCancel?: () => void) => {
      let i = 0;
      return new ReadableStream<Uint8Array>({
        pull(c) {
          onPull?.();
          if (i >= tamanhos.length) return c.close();
          c.enqueue(new Uint8Array(tamanhos[i++]));
        },
        cancel() {
          onCancel?.();
        },
      }, { highWaterMark: 0 });
    };

    test("redirect da referência não é seguido; a geração continua com as outras", async () => {
      cfgRef();
      const f = vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("ruim.webp")) {
          if (init?.redirect === "error") throw new TypeError("redirect");
          return png(); // seguiria o redirect para outro host
        }
        return png();
      });
      vi.stubGlobal("fetch", f);
      expect((await POST(pedido(corpoOk))).status).toBe(200);
      expect(f.mock.calls.every((c) => (c[1] as RequestInit).redirect === "error")).toBe(true);
      expect(vi.mocked(gerarImagemGemini).mock.calls[0][0]).toHaveLength(3); // planta + humanizada + ok
    });

    test("referência com tipo que não é png/jpeg/webp (ex.: svg, gif) é ignorada com console.error", async () => {
      cfgRef();
      const f = vi.fn(async (url: string) =>
        url.endsWith("ruim.webp") ? new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/svg+xml" } }) : png(),
      );
      vi.stubGlobal("fetch", f);
      expect((await POST(pedido(corpoOk))).status).toBe(200);
      expect(vi.mocked(gerarImagemGemini).mock.calls[0][0]).toHaveLength(3);
      expect(console.error).toHaveBeenCalled();
    });

    test("content-length acima do teto: ignorada sem ler o corpo", async () => {
      cfgRef();
      const pull = vi.fn();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
          url.endsWith("ruim.webp")
            ? new Response(fluxo([1], pull), { headers: { "content-type": "image/webp", "content-length": String(11 * 1024 * 1024) } })
            : png(),
        ),
      );
      expect((await POST(pedido(corpoOk))).status).toBe(200);
      expect(pull).not.toHaveBeenCalled();
      expect(vi.mocked(gerarImagemGemini).mock.calls[0][0]).toHaveLength(3);
    });

    test("sem content-length, corpo maior que o teto: ignorada e leitura abortada", async () => {
      cfgRef();
      const cancel = vi.fn();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
          url.endsWith("ruim.webp")
            ? new Response(fluxo(Array(12).fill(1024 * 1024), undefined, cancel), { headers: { "content-type": "image/webp" } })
            : png(),
        ),
      );
      expect((await POST(pedido(corpoOk))).status).toBe(200);
      expect(cancel).toHaveBeenCalled();
      expect(vi.mocked(gerarImagemGemini).mock.calls[0][0]).toHaveLength(3);
    });
  });

  describe("erros do Gemini", () => {
    const pronto = () => {
      const falso = preparar();
      programarLeituras(falso);
      humanizadaOk(falso);
      vi.stubGlobal("fetch", fetchOk());
    };
    test("SEM_IMAGEM → 422 com a mensagem", async () => {
      pronto();
      vi.mocked(gerarImagemGemini).mockResolvedValue({ erro: "SEM_IMAGEM" });
      const r = await POST(pedido(corpoOk));
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ erro: "A IA não devolveu uma imagem. Tente gerar de novo." });
    });
    test("GEMINI_TEMPO → 504", async () => {
      pronto();
      vi.mocked(gerarImagemGemini).mockResolvedValue({ erro: "GEMINI_TEMPO" });
      expect((await POST(pedido(corpoOk))).status).toBe(504);
    });
    test("GEMINI_FALHOU → 502 com console.error", async () => {
      pronto();
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(gerarImagemGemini).mockResolvedValue({ erro: "GEMINI_FALHOU" });
      expect((await POST(pedido(corpoOk))).status).toBe(502);
      expect(log).toHaveBeenCalled();
    });
  });

  test("200: entradas = [planta com seta, humanizada original, ...referências]; devolve data URL e nunca escreve", async () => {
    const falso = preparar();
    programarLeituras(falso, { fotos: [{ comodo_id: "c2", url: `${BUCKET}/ok.webp`, origem: "construtora" }] });
    humanizadaOk(falso);
    vi.stubGlobal("fetch", fetchOk());
    vi.mocked(gerarImagemGemini).mockResolvedValue({ imagem: { mime: "image/png", base64: "QUJD" } });
    const r = await POST(pedido(corpoOk));
    expect(r.status).toBe(200);
    expect((await r.json()).imagem).toBe("data:image/jpeg;base64,SlBH");
    expect(normalizarJpeg).toHaveBeenCalledWith("QUJD");

    // seta em px: metros / 0,05
    const [plantaBytes, pv] = vi.mocked(desenharPontoDeVista).mock.calls[0];
    expect(Array.from(plantaBytes)).toEqual([1, 2, 3]);
    expect(pv.camera[0]).toBeCloseTo(70);
    expect(pv.camera[1]).toBeCloseTo(70);
    expect(pv.alvo[0]).toBeCloseTo(20);
    expect(pv.alvo[1]).toBeCloseTo(20);

    const [entradas, prompt, , opcoes] = vi.mocked(gerarImagemGemini).mock.calls[0];
    expect(entradas).toHaveLength(3);
    expect(entradas[0]).toEqual({ mime: "image/png", dados: new Uint8Array([9, 9, 9]) });
    expect(Array.from(entradas[1].dados)).toEqual([7, 7]);
    expect(entradas[1].mime).toBe("image/png");
    expect(prompt).toContain("A foto é tirada do");
    expect(opcoes).toEqual({ proporcao: "4:3" });

    expect(falso.chamadasStorage).toEqual([{ bucket: "imovel-images-originais", metodo: "download", args: [HUMANIZADA] }]);
    expect(falso.chamadas.filter((c) => c.operacao !== "select")).toEqual([]);
    expect(falso.chamadasRpc).toEqual([]);
  });

  test("502 quando a recompressão da imagem falha", async () => {
    const falso = preparar();
    programarLeituras(falso);
    humanizadaOk(falso);
    vi.stubGlobal("fetch", fetchOk());
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(gerarImagemGemini).mockResolvedValue({ imagem: { mime: "image/png", base64: "QUJD" } });
    vi.mocked(normalizarJpeg).mockRejectedValueOnce(new Error("sharp"));
    expect((await POST(pedido(corpoOk))).status).toBe(502);
  });
});
