import { describe, expect, it } from "vitest";
import {
  ACABAMENTOS,
  ESPESSURA_BASE,
  ROTULOS_ACABAMENTO,
  TAMANHO_TEXTURA_M,
  acabamentoDoComodo,
  acabamentoDoPiso,
} from "@/lib/maquete/acabamentos";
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
    expect(TAMANHO_TEXTURA_M).toEqual({ madeira: 1.2, ceramica: 0.6, deck: 1.0, cimento: 2.0, grama: 1.5 });
    expect(ESPESSURA_BASE).toBe(0.15);
  });

  it("acabamentos disponíveis, na ordem do seletor, com rótulos", () => {
    expect(ACABAMENTOS).toEqual(["madeira", "ceramica", "deck", "cimento", "grama"]);
    expect(ROTULOS_ACABAMENTO).toEqual({
      madeira: "Madeira",
      ceramica: "Cerâmica",
      deck: "Deck",
      cimento: "Cimento",
      grama: "Gramado",
    });
  });
});

describe("acabamentoDoComodo", () => {
  it("sem escolha segue o automático do tipo (externo continua deck)", () => {
    expect(acabamentoDoComodo({ tipo: "externo" })).toBe("deck");
    expect(acabamentoDoComodo({ tipo: "cozinha" })).toBe("ceramica");
  });

  it("a escolha do editor vence o tipo", () => {
    expect(acabamentoDoComodo({ tipo: "externo", piso: "grama" })).toBe("grama");
    expect(acabamentoDoComodo({ tipo: "sala", piso: "ceramica" })).toBe("ceramica");
  });
});
