import "server-only";
import { PROMPT_PLANTA, SCHEMA_RESPOSTA } from "./prompt";
import { lerImagemDaInteracao } from "./fotos-ia";
import type { RespostaGemini } from "./tipos";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TEMPO_MAXIMO_MS = 100_000;

type Cfg = { chave: string; modelo: string };

/**
 * Lê a planta com o Gemini. A chave vai no header `x-goog-api-key` (nunca na URL) e nenhum
 * log ou erro carrega a chave nem o corpo da requisição.
 */
export async function reconhecerPlanta(
  imagem: Uint8Array,
  mime: string,
  cfg: Cfg,
): Promise<{ resposta: RespostaGemini } | { erro: "GEMINI_FALHOU" | "GEMINI_TEMPO" }> {
  const corpo = {
    contents: [
      {
        parts: [
          { inline_data: { mime_type: mime, data: Buffer.from(imagem).toString("base64") } },
          { text: PROMPT_PLANTA },
        ],
      },
    ],
    generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA_RESPOSTA, temperature: 0.2 },
  };

  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(cfg.modelo)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.chave },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_MAXIMO_MS),
    });
  } catch (e) {
    const nome = e instanceof Error ? e.name : "";
    if (nome === "AbortError" || nome === "TimeoutError") {
      console.error("[maquete] Gemini excedeu o tempo.");
      return { erro: "GEMINI_TEMPO" };
    }
    // Só o nome do erro: a mensagem de rede pode ecoar a URL/cabeçalhos.
    console.error("[maquete] falha de rede ao chamar o Gemini:", nome || "erro");
    return { erro: "GEMINI_FALHOU" };
  }

  if (!res.ok) {
    console.error("[maquete] Gemini respondeu com status", res.status);
    return { erro: "GEMINI_FALHOU" };
  }

  try {
    const d = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
    };
    const partes = d.candidates?.[0]?.content?.parts ?? [];
    const texto = partes.filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    if (!texto) throw new Error("resposta sem texto");
    return { resposta: JSON.parse(texto) as RespostaGemini };
  } catch (e) {
    console.error("[maquete] resposta do Gemini ilegível:", e instanceof Error ? e.message : "erro");
    return { erro: "GEMINI_FALHOU" };
  }
}

const LIMITE_DETALHE = 300;

/**
 * Motivo do erro devolvido pela API (`error.message` e `error.status`), truncado. Só o corpo da
 * resposta: nunca a chave, os cabeçalhos nem o corpo da requisição.
 */
async function detalheDoErro(res: Response): Promise<string> {
  try {
    const texto = await res.text();
    let detalhe = texto;
    try {
      const e = (JSON.parse(texto) as { error?: { message?: unknown; status?: unknown } }).error;
      const partes = [e?.status, e?.message].filter((x): x is string => typeof x === "string" && x !== "");
      if (partes.length) detalhe = partes.join(": ");
    } catch {
      // corpo que não é JSON: usa o texto cru
    }
    return detalhe.slice(0, LIMITE_DETALHE);
  } catch {
    return "";
  }
}

type ResultadoImagem = { imagem: { mime: string; base64: string } } | { erro: "GEMINI_FALHOU" | "GEMINI_TEMPO" | "SEM_IMAGEM" };

const URL_INTERACOES = "https://generativelanguage.googleapis.com/v1beta/interactions";
const TEMPO_IMAGEM_MS = 240_000;

/**
 * Gera uma imagem pela Interactions API (Nano Banana 3). O texto vai primeiro em `input`, depois as
 * imagens em base64. Mesma regra de `reconhecerPlanta`: chave só no header; logs sem chave nem corpo.
 */
export async function gerarImagemGemini(
  entradas: { mime: string; dados: Uint8Array }[],
  prompt: string,
  cfg: Cfg,
  opcoes: { proporcao: string },
): Promise<ResultadoImagem> {
  const corpo = {
    model: cfg.modelo,
    input: [
      { type: "text", text: prompt },
      ...entradas.map((e) => ({ type: "image", mime_type: e.mime, data: Buffer.from(e.dados).toString("base64") })),
    ],
    response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: opcoes.proporcao, image_size: "2K" },
  };

  let res: Response;
  try {
    res = await fetch(URL_INTERACOES, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.chave, "Api-Revision": "2026-05-20" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_IMAGEM_MS),
    });
  } catch (e) {
    const nome = e instanceof Error ? e.name : "";
    if (nome === "AbortError" || nome === "TimeoutError") {
      console.error("[maquete] Gemini (imagem) excedeu o tempo.");
      return { erro: "GEMINI_TEMPO" };
    }
    console.error("[maquete] falha de rede ao chamar o Gemini (imagem):", nome || "erro");
    return { erro: "GEMINI_FALHOU" };
  }

  if (!res.ok) {
    console.error("[maquete] Gemini (imagem) respondeu com status", res.status, await detalheDoErro(res));
    return { erro: "GEMINI_FALHOU" };
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    const nome = e instanceof Error ? e.name : "";
    if (nome === "AbortError" || nome === "TimeoutError") {
      console.error("[maquete] Gemini (imagem) excedeu o tempo ao ler a resposta.");
      return { erro: "GEMINI_TEMPO" };
    }
    console.error("[maquete] resposta do Gemini (imagem) ilegível:", nome || "erro");
    return { erro: "GEMINI_FALHOU" };
  }
  const imagem = lerImagemDaInteracao(json);
  if (!imagem) {
    console.error("[maquete] Gemini (imagem) não devolveu imagem.");
    return { erro: "SEM_IMAGEM" };
  }
  return { imagem };
}
