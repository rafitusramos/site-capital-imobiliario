import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MODELO_IMAGEM_PADRAO, configGemini, configGeminiImagem } from "@/lib/maquete/config";
import { gerarFotoComodo, reconhecerPlanta } from "@/lib/maquete/gemini";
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

describe("gerarFotoComodo", () => {
  const entradas = [{ mime: "image/png", dados: new Uint8Array([9, 8]) }, { mime: "image/jpeg", dados: new Uint8Array([7]) }];
  const cfgImg = { chave: CHAVE, modelo: "img-x" };
  const okImagem = () =>
    new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }, { inlineData: { mimeType: "image/png", data: "QUJD" } }] } }] }));

  test("chave no header, vista primeiro, modalidade IMAGE e tempo de 100 s", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    const f = vi.mocked(fetch);
    f.mockResolvedValue(okImagem());
    const r = await gerarFotoComodo(entradas, "prompt", cfgImg);
    expect(r).toEqual({ imagem: { mime: "image/png", base64: "QUJD" } });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/img-x:generateContent");
    expect(url).not.toContain(CHAVE);
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(CHAVE);
    const corpo = JSON.parse(init.body as string);
    expect(corpo.generationConfig.responseModalities).toEqual(["IMAGE"]);
    expect(corpo.generationConfig.imageConfig).toEqual({ aspectRatio: "4:3" });
    const partes = corpo.contents[0].parts;
    expect(partes[0].inline_data).toEqual({ mime_type: "image/png", data: Buffer.from([9, 8]).toString("base64") });
    expect(partes[1].inline_data.mime_type).toBe("image/jpeg");
    expect(partes[2]).toEqual({ text: "prompt" });
    expect(espiao).toHaveBeenCalledWith(100_000);
  });

  test("resposta sem imagem → SEM_IMAGEM", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "não posso" }] } }] })));
    expect(await gerarFotoComodo(entradas, "p", cfgImg)).toEqual({ erro: "SEM_IMAGEM" });
  });

  test("status 500 → GEMINI_FALHOU sem a chave no log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValue(new Response("x", { status: 500 }));
    expect(await gerarFotoComodo(entradas, "p", cfgImg)).toEqual({ erro: "GEMINI_FALHOU" });
    expect(JSON.stringify(log.mock.calls)).not.toContain(CHAVE);
  });

  test("TimeoutError → GEMINI_TEMPO", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValue(new DOMException("t", "TimeoutError"));
    expect(await gerarFotoComodo(entradas, "p", cfgImg)).toEqual({ erro: "GEMINI_TEMPO" });
  });

  test("falha de rede → GEMINI_FALHOU sem a chave no log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValue(new Error(`falha ${CHAVE}`));
    expect(await gerarFotoComodo(entradas, "p", cfgImg)).toEqual({ erro: "GEMINI_FALHOU" });
    expect(JSON.stringify(log.mock.calls)).not.toContain(CHAVE);
  });

  test("JSON ilegível → GEMINI_FALHOU", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValue(new Response("não é json"));
    expect(await gerarFotoComodo(entradas, "p", cfgImg)).toEqual({ erro: "GEMINI_FALHOU" });
  });
});
