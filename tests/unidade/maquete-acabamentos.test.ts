import { describe, expect, it } from "vitest";
import { ESPESSURA_BASE, TAMANHO_TEXTURA_M, acabamentoDoPiso } from "@/lib/maquete/acabamentos";
import type { TipoComodo } from "@/lib/maquete/tipos";

const ESPERADO: Record<TipoComodo, string> = {
  sala: "madeira",
  dormitorio: "madeira",
  suite: "madeira",
  closet: "madeira",
  circulacao: "madeira",
  outro: "madeira",
  banheiro: "ceramica",
  cozinha: "ceramica",
  servico: "ceramica",
  varanda: "deck",
  externo: "deck",
  garagem: "cimento",
};

describe("acabamentoDoPiso", () => {
  for (const [tipo, acab] of Object.entries(ESPERADO)) {
    it(`${tipo} → ${acab}`, () => {
      expect(acabamentoDoPiso(tipo)).toBe(acab);
    });
  }

  it("tipo desconhecido cai em madeira, sem lançar", () => {
    expect(acabamentoDoPiso("inexistente")).toBe("madeira");
    expect(acabamentoDoPiso("")).toBe("madeira");
  });
});

describe("constantes", () => {
  it("todo tamanho de textura é positivo", () => {
    for (const v of Object.values(TAMANHO_TEXTURA_M)) expect(v).toBeGreaterThan(0);
  });

  it("valores combinados", () => {
    expect(TAMANHO_TEXTURA_M).toEqual({ madeira: 1.2, ceramica: 0.6, deck: 1.0, cimento: 2.0 });
    expect(ESPESSURA_BASE).toBe(0.15);
  });
});
