import { describe, expect, test } from "vitest";
import { conePontoDeVista, descreverPontoDeVista, validarPontoDeVista } from "@/lib/maquete/ponto-de-vista";
import type { DadosMaquete } from "@/lib/maquete/tipos";

const dados: DadosMaquete = {
  versao: 1,
  imagem: { largura_px: 400, altura_px: 400 },
  escala: { metros_por_px: 0.02, fonte: "manual" }, // planta de 8 m × 8 m
  pavimentos: [{ id: "p", nome: "Unidade", nivel: 0, pe_direito: 2.7 }],
  comodos: [
    { id: "sala", pavimento_id: "p", nome: "Sala", tipo: "sala", poligono: [[0, 0], [4, 0], [4, 3], [0, 3]] },
    { id: "quintal", pavimento_id: "p", nome: "Quintal", tipo: "externo", poligono: [[0, 3], [4, 3], [4, 6], [0, 6]] },
  ],
  paredes: [],
  aberturas: [{ id: "a1", pavimento_id: "p", tipo: "porta_correr", a: [1, 3], b: [3, 3] }],
  moveis: [{ id: "m1", pavimento_id: "p", tipo: "mesa_jantar", centro: [2, 4.5], largura: 1.6, profundidade: 0.9, rotacao_graus: 0 }],
};
const quintal = dados.comodos[1];

describe("descreverPontoDeVista", () => {
  test("garden: canto inferior direito olhando a porta da sala", () => {
    const t = descreverPontoDeVista(dados, quintal, { camera: [3.8, 5.8], alvo: [2, 3] });
    expect(t).toContain("canto inferior direito");
    expect(t).toContain('"Quintal"');
    expect(t).toContain('porta de correr que leva a "Sala"');
    expect(t).toContain("1,6 m");
  });
  test("alvo em outro cômodo sem abertura no caminho cita o cômodo", () => {
    const t = descreverPontoDeVista(dados, quintal, { camera: [0.3, 5.5], alvo: [0.3, 1] });
    expect(t).toContain('o ambiente "Sala"');
    expect(t).not.toContain("porta de correr");
  });
  test("alvo perto de um móvel cita o móvel", () => {
    expect(descreverPontoDeVista(dados, quintal, { camera: [0.3, 3.3], alvo: [2, 4.5] })).toContain("mesa");
  });
  test("sem abertura, cômodo nem móvel: a parede na direção do olhar", () => {
    expect(descreverPontoDeVista(dados, quintal, { camera: [2, 4], alvo: [3.9, 4] })).toContain("a parede à direita");
    expect(descreverPontoDeVista(dados, quintal, { camera: [3.5, 4], alvo: [0.1, 4] })).toContain("a parede à esquerda");
    expect(descreverPontoDeVista(dados, quintal, { camera: [3, 5.5], alvo: [3.9, 3.4] })).toContain("a parede para cima");
    expect(descreverPontoDeVista(dados, quintal, { camera: [0.5, 3.5], alvo: [0.3, 5.8] })).toContain("a parede para baixo");
  });
  test("abertura atrás da câmera ou fora de 25° é ignorada", () => {
    // olhando para baixo (parede inferior), a porta fica atrás
    expect(descreverPontoDeVista(dados, quintal, { camera: [2, 4], alvo: [3.9, 5.9] })).not.toContain("porta de correr");
  });
  test("centro e lados", () => {
    expect(descreverPontoDeVista(dados, quintal, { camera: [2, 4.5], alvo: [2, 3.2] })).toContain("centro");
    expect(descreverPontoDeVista(dados, quintal, { camera: [0.2, 4.5], alvo: [3, 4.5] })).toContain("lado esquerdo");
    expect(descreverPontoDeVista(dados, quintal, { camera: [3.9, 4.5], alvo: [0, 4.5] })).toContain("lado direito");
    expect(descreverPontoDeVista(dados, quintal, { camera: [2, 5.9], alvo: [2, 3.2] })).toContain("parte inferior");
    expect(descreverPontoDeVista(dados, quintal, { camera: [2, 3.1], alvo: [2, 5.9] })).toContain("parte superior");
  });
  test("abertura para o exterior", () => {
    const d: DadosMaquete = { ...dados, aberturas: [{ id: "j", pavimento_id: "p", tipo: "janela", a: [1, 6], b: [3, 6] }] };
    expect(descreverPontoDeVista(d, quintal, { camera: [2, 3.2], alvo: [2, 6] })).toContain("a janela que dá para o exterior");
  });
});

describe("validarPontoDeVista", () => {
  test("mensagens e caso válido", () => {
    expect(validarPontoDeVista(dados, quintal, { camera: [2, 1], alvo: [2, 4] })).toMatch(/dentro do cômodo/);
    expect(validarPontoDeVista(dados, quintal, { camera: [2, 4], alvo: [2, 4.05] })).toMatch(/direção/);
    expect(validarPontoDeVista(dados, quintal, { camera: [2, 4], alvo: [999, 4] })).toMatch(/planta/);
    expect(validarPontoDeVista(dados, quintal, { camera: [NaN, 4], alvo: [2, 3] })).not.toBeNull();
    expect(validarPontoDeVista(dados, quintal, { camera: [3.8, 5.8], alvo: [2, 3] })).toBeNull();
  });
});

describe("conePontoDeVista", () => {
  test("abre 70° em torno da direção, bordas a `alcance` da câmera", () => {
    const [c, b1, b2] = conePontoDeVista({ camera: [1, 1], alvo: [3, 1] }, 2);
    expect(c).toEqual([1, 1]);
    expect(Math.hypot(b1[0] - 1, b1[1] - 1)).toBeCloseTo(2);
    expect(Math.hypot(b2[0] - 1, b2[1] - 1)).toBeCloseTo(2);
    const ang = Math.acos(((b1[0] - 1) * (b2[0] - 1) + (b1[1] - 1) * (b2[1] - 1)) / 4) * (180 / Math.PI);
    expect(ang).toBeCloseTo(70);
  });
  test("abertura configurável", () => {
    const [, b1, b2] = conePontoDeVista({ camera: [0, 0], alvo: [0, 5] }, 1, 90);
    expect(b1[0] * b2[0] + b1[1] * b2[1]).toBeCloseTo(0);
  });
});
