import { describe, expect, test } from "vitest";
import { ehArquivoIlustrativo, PREFIXO_ILUSTRATIVA } from "@/lib/imoveis/ilustrativa";

describe("ehArquivoIlustrativo", () => {
  test("o prefixo é ia-", () => {
    expect(PREFIXO_ILUSTRATIVA).toBe("ia-");
  });

  test("URL pública cujo arquivo começa com ia-", () => {
    expect(
      ehArquivoIlustrativo("https://x/storage/v1/object/public/imovel-images/ia-abc.webp"),
    ).toBe(true);
  });

  test("nome simples sem prefixo", () => {
    expect(ehArquivoIlustrativo("abc.webp")).toBe(false);
  });

  test("nome simples com prefixo", () => {
    expect(ehArquivoIlustrativo("ia-abc.webp")).toBe(true);
  });

  test("só o último segmento conta", () => {
    expect(ehArquivoIlustrativo("pasta/ia-x/abc.webp")).toBe(false);
  });

  test("ignora query string", () => {
    expect(ehArquivoIlustrativo("https://x/ia-abc.webp?v=1")).toBe(true);
  });
});
