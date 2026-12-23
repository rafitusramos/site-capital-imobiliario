import { describe, expect, test } from "vitest";
import sharp from "sharp";
import { normalizarJpeg } from "@/lib/maquete/imagem-ia";

async function png(largura: number, altura: number): Promise<string> {
  const buf = await sharp({ create: { width: largura, height: altura, channels: 3, background: "#884422" } }).png().toBuffer();
  return buf.toString("base64");
}

describe("normalizarJpeg", () => {
  test("reduz para no máximo 2048 px no lado maior e devolve JPEG", async () => {
    const r = await normalizarJpeg(await png(3000, 2000));
    expect(r.mime).toBe("image/jpeg");
    const meta = await sharp(Buffer.from(r.base64, "base64")).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(2048);
    expect(meta.height).toBe(1365);
  });
  test("imagem pequena mantém o tamanho", async () => {
    const r = await normalizarJpeg(await png(800, 600));
    const meta = await sharp(Buffer.from(r.base64, "base64")).metadata();
    expect([meta.width, meta.height]).toEqual([800, 600]);
    expect(meta.format).toBe("jpeg");
  });
});
