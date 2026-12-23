import "server-only";
import sharp from "sharp";

const LADO_MAXIMO_PX = 2048;
const QUALIDADE_JPEG = 85;

/** Recomprime a imagem da IA: JPEG, lado maior ≤ 2048 px, qualidade 85 (sem ampliar). */
export async function normalizarJpeg(base64: string): Promise<{ mime: "image/jpeg"; base64: string }> {
  const saida = await sharp(Buffer.from(base64, "base64"))
    .rotate()
    .resize({ width: LADO_MAXIMO_PX, height: LADO_MAXIMO_PX, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: QUALIDADE_JPEG })
    .toBuffer();
  return { mime: "image/jpeg", base64: saida.toString("base64") };
}
