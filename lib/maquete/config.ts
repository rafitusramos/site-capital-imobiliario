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
 * Modelo de imagem (foto do cômodo por IA). Aceita imagens de entrada e devolve imagem pelo
 * `generateContent`. Nomes e lista atual: https://ai.google.dev/gemini-api/docs/image-generation
 * Troque sem deploy por `GEMINI_MODELO_IMAGEM` se o Google renomear ou aposentar o modelo.
 */
export const MODELO_IMAGEM_PADRAO = "gemini-2.5-flash-image";

/** Config do Gemini de imagem; `null` sem a chave (a mesma `GEMINI_API_KEY`). */
export function configGeminiImagem(): { chave: string; modelo: string } | null {
  const chave = process.env.GEMINI_API_KEY?.trim();
  if (!chave) return null;
  return { chave, modelo: process.env.GEMINI_MODELO_IMAGEM?.trim() || MODELO_IMAGEM_PADRAO };
}
