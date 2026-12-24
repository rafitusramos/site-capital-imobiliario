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

const COR_SETA = "#ff1f8f";

/**
 * Desenha o ponto de vista na planta (PNG (lado maior ≤ 2048 px)): círculo na câmera e seta até o alvo,
 * em rosa com contorno branco. Coordenadas em pixels da planta. Sem texto no SVG (sem dependência
 * de fonte no servidor).
 */
export async function desenharPontoDeVista(
  planta: Uint8Array,
  v: { camera: [number, number]; alvo: [number, number] },
): Promise<Uint8Array> {
  const meta = await sharp(Buffer.from(planta)).metadata();
  const larguraOriginal = meta.width ?? 0;
  const alturaOriginal = meta.height ?? 0;
  if (!larguraOriginal || !alturaOriginal) throw new Error("planta sem dimensões");

  // Lado maior ≤ 2048 px (sem ampliar): a marcação acompanha a mesma escala.
  const fator = Math.min(1, LADO_MAXIMO_PX / Math.max(larguraOriginal, alturaOriginal));
  const largura = Math.max(1, Math.round(larguraOriginal * fator));
  const altura = Math.max(1, Math.round(alturaOriginal * fator));
  const base = fator < 1 ? sharp(Buffer.from(planta)).resize(largura, altura, { fit: "fill" }) : sharp(Buffer.from(planta));

  const raio = Math.max(largura, altura) * 0.012;
  const [cx, cy] = [v.camera[0] * fator, v.camera[1] * fator];
  const [ax, ay] = [v.alvo[0] * fator, v.alvo[1] * fator];
  const ang = Math.atan2(ay - cy, ax - cx);
  const ponta = raio * 2.6;
  const abre = Math.PI / 7;
  const p1 = [ax - Math.cos(ang - abre) * ponta, ay - Math.sin(ang - abre) * ponta];
  const p2 = [ax - Math.cos(ang + abre) * ponta, ay - Math.sin(ang + abre) * ponta];
  // A linha termina na base da ponta para não furar a seta.
  const bx = ax - Math.cos(ang) * ponta * 0.7;
  const by = ay - Math.sin(ang) * ponta * 0.7;
  const n = (x: number) => x.toFixed(2);
  const triangulo = `${n(ax)},${n(ay)} ${n(p1[0])},${n(p1[1])} ${n(p2[0])},${n(p2[1])}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}">
<line x1="${n(cx)}" y1="${n(cy)}" x2="${n(bx)}" y2="${n(by)}" stroke="#ffffff" stroke-width="${n(raio * 0.9 + raio * 0.5)}" stroke-linecap="round"/>
<line x1="${n(cx)}" y1="${n(cy)}" x2="${n(bx)}" y2="${n(by)}" stroke="${COR_SETA}" stroke-width="${n(raio * 0.9)}" stroke-linecap="round"/>
<polygon points="${triangulo}" fill="${COR_SETA}" stroke="#ffffff" stroke-width="${n(raio * 0.35)}" stroke-linejoin="round"/>
<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(raio)}" fill="${COR_SETA}" stroke="#ffffff" stroke-width="${n(raio * 0.35)}"/>
</svg>`;

  const saida = await base.composite([{ input: Buffer.from(svg, "utf8") }]).png().toBuffer();
  return new Uint8Array(saida);
}
