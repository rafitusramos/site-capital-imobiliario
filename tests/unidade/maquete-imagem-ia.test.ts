import { describe, expect, test } from "vitest";
import sharp from "sharp";
import { desenharPontoDeVista, normalizarJpeg } from "@/lib/maquete/imagem-ia";

describe("desenharPontoDeVista", () => {
  test("planta de 4000 px sai com no máximo 2048 px no lado maior, mesma proporção", async () => {
    const original = await sharp({ create: { width: 4000, height: 2000, channels: 3, background: "#ffffff" } }).png().toBuffer();
    const r = await desenharPontoDeVista(new Uint8Array(original), { camera: [1000, 1000], alvo: [3000, 1000] });
    const meta = await sharp(Buffer.from(r)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 2048, 1024]);
    // a câmera (1000,1000) vira (512,512) na escala reduzida e fica marcada
    const px = (await sharp(Buffer.from(r)).extract({ left: 512, top: 512, width: 1, height: 1 }).raw().toBuffer()).toString("hex");
    expect(px).not.toBe("ffffff");
  });

  test("devolve PNG do mesmo tamanho com a câmera marcada", async () => {
    const original = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#ffffff" } }).png().toBuffer();
    const r = await desenharPontoDeVista(new Uint8Array(original), { camera: [100, 150], alvo: [300, 150] });
    const meta = await sharp(Buffer.from(r)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 400, 300]);
    const px = async (b: Buffer) => (await sharp(b).extract({ left: 100, top: 150, width: 1, height: 1 }).raw().toBuffer()).toString("hex");
    expect(await px(Buffer.from(r))).not.toBe(await px(original));
  });
});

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
