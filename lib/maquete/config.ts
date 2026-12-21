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
