import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MODELO_IMAGEM_PADRAO, configGemini, configGeminiImagem } from "@/lib/maquete/config";
import { gerarImagemGemini, reconhecerPlanta } from "@/lib/maquete/gemini";
import { SCHEMA_RESPOSTA } from "@/lib/maquete/prompt";

const CHAVE = "chave-secreta-de-teste-123";
const cfg = { chave: CHAVE, modelo: "gemini-pro-latest" };
const imagem = new Uint8Array([1, 2, 3, 4]);

const respostaOk = (texto: string, status = 200) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: texto }] } }] }), { status });

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("configGemini", () => {
  test("devolve null sem a variável", () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(configGemini()).toBeNull();
  });
  test("modelo padrão gemini-pro-latest", () => {
    vi.stubEnv("GEMINI_API_KEY", CHAVE);
    vi.stubEnv("GEMINI_MODELO", "");
    expect(configGemini()).toEqual({ chave: CHAVE, modelo: "gemini-pro-latest" });
  });
  test("respeita GEMINI_MODELO", () => {
    vi.stubEnv("GEMINI_API_KEY", CHAVE);
    vi.stubEnv("GEMINI_MODELO", "gemini-x");
    expect(configGemini()?.modelo).toBe("gemini-x");
  });
});

describe("reconhecerPlanta", () => {
  test("o limite de tempo é de 100 s (cabe no maxDuration de 120 s da rota)", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    vi.mocked(fetch).mockResolvedValue(respostaOk(JSON.stringify({ pavimentos: [] })));
    await reconhecerPlanta(imagem, "image/webp", cfg);
    expect(espiao).toHaveBeenCalledWith(100_000);
  });

  test("manda a chave no header, nunca na URL, com schema e imagem em base64", async () => {
    const f = vi.mocked(fetch);
    f.mockResolvedValue(respostaOk(JSON.stringify({ tipo_de_imagem: "unidade", pavimentos: [] })));
    const r = await reconhecerPlanta(imagem, "image/webp", cfg);
    expect("resposta" in r).toBe(true);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-pro-latest:generateContent");
    expect(url).not.toContain(CHAVE);
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(CHAVE);
    const corpo = JSON.parse(init.body as string);
    expect(corpo.generationConfig.responseSchema).toEqual(SCHEMA_RESPOSTA);
    expect(corpo.generationConfig.responseMimeType).toBe("application/json");
    expect(corpo.generationConfig.temperature).toBe(0.2);
    expect(corpo.contents[0].parts[0].inline_data).toEqual({
      mime_type: "image/webp",
      data: Buffer.from(imagem).toString("base64"),
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  test("ignora partes de pensamento ao juntar o texto", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "pensando", thought: true }, { text: '{"tipo_de_imagem":"unidade","pavimentos":[]}' }] } }],
        }),
      ),
    );
    const r = await reconhecerPlanta(imagem, "image/webp", cfg);
    expect(r).toEqual({ resposta: { tipo_de_imagem: "unidade", pavimentos: [] } });
  });

  test("resposta 500 vira GEMINI_FALHOU, sem a chave no log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValue(new Response("erro interno", { status: 500 }));
    expect(await reconhecerPlanta(imagem, "image/webp", cfg)).toEqual({ erro: "GEMINI_FALHOU" });
    expect(JSON.stringify(log.mock.calls)).not.toContain(CHAVE);
  });

  test("AbortError vira GEMINI_TEMPO", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValue(new DOMException("aborted", "AbortError"));
    expect(await reconhecerPlanta(imagem, "image/webp", cfg)).toEqual({ erro: "GEMINI_TEMPO" });
  });

  test("TimeoutError também vira GEMINI_TEMPO", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    expect(await reconhecerPlanta(imagem, "image/webp", cfg)).toEqual({ erro: "GEMINI_TEMPO" });
  });

  test("falha de rede vira GEMINI_FALHOU, sem a chave nos argumentos do log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValue(new Error(`falha ${CHAVE}`));
    expect(await reconhecerPlanta(imagem, "image/webp", cfg)).toEqual({ erro: "GEMINI_FALHOU" });
    expect(JSON.stringify(log.mock.calls)).not.toContain(CHAVE);
  });

  test("JSON inválido vira GEMINI_FALHOU com console.error sem a chave", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValue(respostaOk("isto não é json"));
    expect(await reconhecerPlanta(imagem, "image/webp", cfg)).toEqual({ erro: "GEMINI_FALHOU" });
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(CHAVE);
  });

  test("resposta sem candidatos vira GEMINI_FALHOU", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ candidates: [] })));
    expect(await reconhecerPlanta(imagem, "image/webp", cfg)).toEqual({ erro: "GEMINI_FALHOU" });
  });
});

describe("SCHEMA_RESPOSTA", () => {
  test("tipo do móvel é enum do catálogo", () => {
    const s = JSON.stringify(SCHEMA_RESPOSTA);
    expect(s).toContain('"enum"');
    expect(s).toContain("cama_casal");
  });
});

describe("configGeminiImagem", () => {
  test("null sem a chave", () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(configGeminiImagem()).toBeNull();
  });
  test("modelo padrão e override por GEMINI_MODELO_IMAGEM", () => {
    vi.stubEnv("GEMINI_API_KEY", CHAVE);
    vi.stubEnv("GEMINI_MODELO_IMAGEM", "");
    expect(configGeminiImagem()).toEqual({ chave: CHAVE, modelo: MODELO_IMAGEM_PADRAO });
    vi.stubEnv("GEMINI_MODELO_IMAGEM", "img-x");
    expect(configGeminiImagem()?.modelo).toBe("img-x");
  });
});

describe("gerarImagemGemini", () => {
  const entradas = [{ mime: "image/png", dados: new Uint8Array([1, 2]) }];
  const cfgImg = { chave: CHAVE, modelo: "gemini-nano-banana-3" };
  const okImagem = () =>
    new Response(JSON.stringify({ steps: [{ type: "model_output", content: [{ type: "image", mime_type: "image/jpeg", data: "QUJD" }] }] }));

  test("chama a Interactions API com chave no header e response_format de imagem", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    const f = vi.mocked(fetch);
    f.mockResolvedValue(okImagem());
    const r = await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" });
    expect(r).toEqual({ imagem: { mime: "image/jpeg", base64: "QUJD" } });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect(String(url)).not.toContain(CHAVE);
    expect(init.headers).toMatchObject({ "x-goog-api-key": CHAVE, "Api-Revision": "2026-05-20", "Content-Type": "application/json" });
    const corpo = JSON.parse(init.body as string);
    expect(corpo.model).toBe("gemini-nano-banana-3");
    expect(corpo.input[0]).toEqual({ type: "text", text: "p" });
    expect(corpo.input[1]).toEqual({ type: "image", mime_type: "image/png", data: "AQI=" });
    expect(corpo.response_format).toEqual({ type: "image", mime_type: "image/jpeg", aspect_ratio: "4:3", image_size: "2K" });
    expect(espiao).toHaveBeenCalledWith(240_000);
  });

  test("a proporção pedida vai no response_format", async () => {
    const f = vi.mocked(fetch);
    f.mockResolvedValue(okImagem());
    await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "16:9" });
    const corpo = JSON.parse((f.mock.calls[0][1] as RequestInit).body as string);
    expect(corpo.response_format.aspect_ratio).toBe("16:9");
  });

  test("status não-ok → GEMINI_FALHOU, sem a chave no log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValue(new Response("x", { status: 500 }));
    expect(await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" })).toEqual({ erro: "GEMINI_FALHOU" });
    expect(JSON.stringify(log.mock.calls)).not.toContain(CHAVE);
  });

  test("timeout → GEMINI_TEMPO", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValue(new DOMException("t", "TimeoutError"));
    expect(await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" })).toEqual({ erro: "GEMINI_TEMPO" });
  });

  test("resposta só com pensamento ou sem imagem → SEM_IMAGEM", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ steps: [{ type: "thought", content: [{ type: "image", data: "PENSA" }] }] })),
    );
    expect(await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" })).toEqual({ erro: "SEM_IMAGEM" });
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ steps: [] })));
    expect(await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" })).toEqual({ erro: "SEM_IMAGEM" });
  });

  test("nunca loga a chave (rede e JSON ilegível)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValueOnce(new Error(`falha ${CHAVE}`));
    expect(await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" })).toEqual({ erro: "GEMINI_FALHOU" });
    vi.mocked(fetch).mockResolvedValueOnce(new Response("não é json"));
    expect(await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" })).toEqual({ erro: "GEMINI_FALHOU" });
    expect(JSON.stringify(log.mock.calls)).not.toContain(CHAVE);
  });
  test("status 400 loga error.message e error.status (truncados), nunca a chave", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const longa = "m".repeat(1000);
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ error: { message: longa, status: "INVALID_ARGUMENT" } }), { status: 400 }),
    );
    expect(await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" })).toEqual({ erro: "GEMINI_FALHOU" });
    const texto = JSON.stringify(log.mock.calls);
    expect(texto).toContain("400");
    expect(texto).toContain("INVALID_ARGUMENT");
    expect(texto).toContain("mmmm");
    expect(texto).not.toContain("m".repeat(400));
    expect(texto).not.toContain(CHAVE);
  });

  test("corpo de erro ilegível ou que não é JSON não derruba e não vaza a chave", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValue(new Response("bad gateway", { status: 502 }));
    expect(await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" })).toEqual({ erro: "GEMINI_FALHOU" });
    expect(JSON.stringify(log.mock.calls)).toContain("bad gateway");
    expect(JSON.stringify(log.mock.calls)).not.toContain(CHAVE);
  });

  test("timeout ao ler o corpo da resposta → GEMINI_TEMPO", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = new Response("{}");
    vi.spyOn(res, "json").mockRejectedValue(new DOMException("t", "TimeoutError"));
    vi.mocked(fetch).mockResolvedValue(res);
    expect(await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" })).toEqual({ erro: "GEMINI_TEMPO" });
    const res2 = new Response("{}");
    vi.spyOn(res2, "json").mockRejectedValue(new DOMException("a", "AbortError"));
    vi.mocked(fetch).mockResolvedValue(res2);
    expect(await gerarImagemGemini(entradas, "p", cfgImg, { proporcao: "4:3" })).toEqual({ erro: "GEMINI_TEMPO" });
  });
});
