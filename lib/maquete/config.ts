import "server-only";

/** Modelo padrão do spike (2026-12): lê planta humanizada com boa geometria. */
export const MODELO_PADRAO = "gemini-pro-latest";

/** Config do Gemini; `null` sem a chave. A chave só existe no servidor e nunca é logada. */
export function configGemini(): { chave: string; modelo: string } | null {
  const chave = process.env.GEMINI_API_KEY?.trim();
  if (!chave) return null;
  const modelo = process.env.GEMINI_MODELO?.trim() || MODELO_PADRAO;
  return { chave, modelo };
}

/**
 * Modelo de imagem (foto do cômodo por IA).
 * Verificado em https://ai.google.dev/gemini-api/docs/image-generation: a página oficial hoje recomenda
 * `gemini-nano-banana-3` (pela API interactions) e chama `gemini-2.5-flash-image` de legado. O padrão foi
 * mantido porque usa o formato `generateContent` com `inlineData`, que é o que `gerarFotoComodo` fala.
 * A validação real é no deploy, com a chave. `GEMINI_MODELO_IMAGEM` troca o modelo sem mexer em código.
 */
export const MODELO_IMAGEM_PADRAO = "gemini-2.5-flash-image";

/** Config do Gemini de imagem; `null` sem a chave (a mesma `GEMINI_API_KEY`). */
export function configGeminiImagem(): { chave: string; modelo: string } | null {
  const chave = process.env.GEMINI_API_KEY?.trim();
  if (!chave) return null;
  return { chave, modelo: process.env.GEMINI_MODELO_IMAGEM?.trim() || MODELO_IMAGEM_PADRAO };
}
