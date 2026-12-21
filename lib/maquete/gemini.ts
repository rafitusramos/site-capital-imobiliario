import "server-only";
import { PROMPT_PLANTA, SCHEMA_RESPOSTA } from "./prompt";
import type { RespostaGemini } from "./tipos";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TEMPO_MAXIMO_MS = 110_000;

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
