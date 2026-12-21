import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { configGemini } from "@/lib/maquete/config";
import { reconhecerPlanta } from "@/lib/maquete/gemini";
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
