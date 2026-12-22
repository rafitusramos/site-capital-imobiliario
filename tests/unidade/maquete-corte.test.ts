import { describe, expect, it } from "vitest";
import { alturaDeCorte, faixaVisivel, paredeEmCorte } from "@/lib/maquete/corte";
import type { Bloco } from "@/lib/maquete/geometria";

const horizontal: Bloco = { centro: [0, 1.35, 0], tamanho: [4, 2.7, 0.15], rotacaoY: 0 };
const vertical: Bloco = { centro: [5, 1.35, 0], tamanho: [4, 2.7, 0.15], rotacaoY: Math.PI / 2 };

describe("paredeEmCorte", () => {
  it("parede entre a câmera e o alvo vira corte; do lado oposto, não", () => {
    expect(paredeEmCorte(horizontal, [0, 10], [0, -3], false)).toBe(true);
    expect(paredeEmCorte(horizontal, [0, -10], [0, -3], false)).toBe(false);
  });

  it("funciona com parede rotacionada", () => {
    expect(paredeEmCorte(vertical, [10, 0], [2, 0], false)).toBe(true);
  });

  it("histerese: perto da linha mantém o estado anterior", () => {
    expect(paredeEmCorte(horizontal, [0, 0.1], [0, -3], false)).toBe(false);
    expect(paredeEmCorte(horizontal, [0, 0.1], [0, -3], true)).toBe(true);
  });

  it("alvo sobre a linha devolve o estado anterior", () => {
    expect(paredeEmCorte(horizontal, [0, 10], [0, 0], false)).toBe(false);
    expect(paredeEmCorte(horizontal, [0, 10], [0, 0], true)).toBe(true);
  });
});

describe("alturaDeCorte", () => {
  it("usa a altura padrão e nunca passa do pé-direito", () => {
    expect(alturaDeCorte(2.7)).toBe(1.0);
    expect(alturaDeCorte(0.8)).toBe(0.8);
  });
});

describe("faixaVisivel", () => {
  it("recorta a parede inteira no limite", () => {
    expect(faixaVisivel({ ...horizontal, centro: [0, 1.35, 0], tamanho: [4, 2.7, 0.15] }, 1.0)).toEqual({ y0: 0, y1: 1 });
  });

  it("verga acima do limite some", () => {
    expect(faixaVisivel({ ...horizontal, centro: [0, 2.4, 0], tamanho: [1, 0.6, 0.15] }, 1.0)).toBeNull();
  });

  it("peitoril abaixo do limite fica inteiro", () => {
    expect(faixaVisivel({ ...horizontal, centro: [0, 0.55, 0], tamanho: [1, 1.1, 0.15] }, 2.7)).toEqual({ y0: 0, y1: 1.1 });
  });
});
