import { describe, expect, it } from "vitest";
import {
  ALTURA_ALVO,
  ALTURA_OLHOS,
  arquivoDaDataUrl,
  cameraDaVista,
  fotoIaTravada,
  MOTIVO_SALVAR_ANTES,
  MOTIVO_SEM_PLANTA_HUMANIZADA,
  motivoSemIa,
  motivoSemPlantaHumanizada,
  pontoDeVistaPadrao,
  pontoNoPoligono,
} from "@/lib/maquete/vista";
import type { Comodo, Ponto } from "@/lib/maquete/tipos";

const comodo = (poligono: Ponto[]): Comodo => ({ id: "c1", pavimento_id: "p0", nome: "Sala", tipo: "sala", poligono });

/** Posição da câmera (cena x, z) volta para a planta (x, y). */
const naPlanta = (p: [number, number, number]): Ponto => [p[0], p[2]];

describe("cameraDaVista", () => {
  it("quadrado 4×4: posição dentro, nos olhos, olhando para o centro a 1,2 m", () => {
    const { posicao, alvo } = cameraDaVista(comodo([[0, 0], [4, 0], [4, 4], [0, 4]]));
    expect(ALTURA_OLHOS).toBe(1.6);
    expect(posicao[1]).toBeCloseTo(1.6);
    expect(pontoNoPoligono(naPlanta(posicao), [[0, 0], [4, 0], [4, 4], [0, 4]])).toBe(true);
    expect(alvo[0]).toBeCloseTo(2);
    expect(alvo[1]).toBeCloseTo(ALTURA_ALVO);
    expect(ALTURA_ALVO).toBe(1.2);
    expect(alvo[2]).toBeCloseTo(2);
    // 70% do caminho do centro (2,2) até o vértice mais distante (todos empatam: o primeiro, 0,0).
    expect(posicao[0]).toBeCloseTo(0.6);
    expect(posicao[2]).toBeCloseTo(0.6);
  });

  it("cômodo em L (6×6 sem o quadrante superior direito): posição dentro do polígono", () => {
    const l: Ponto[] = [[0, 0], [3, 0], [3, 3], [6, 3], [6, 6], [0, 6]];
    const { posicao, alvo } = cameraDaVista(comodo(l));
    expect(posicao[1]).toBeCloseTo(1.6);
    expect(pontoNoPoligono(naPlanta(posicao), l)).toBe(true);
    expect(alvo[1]).toBeCloseTo(1.2);
  });

  it("L cujo centro cai fora do polígono: recua e nunca devolve ponto fora", () => {
    // L fino: o centroide fica no vão do "L".
    const l: Ponto[] = [[0, 0], [1, 0], [1, 5], [5, 5], [5, 6], [0, 6]];
    const { posicao } = cameraDaVista(comodo(l));
    expect(Number.isFinite(posicao[0]) && Number.isFinite(posicao[2])).toBe(true);
    expect(posicao[1]).toBeCloseTo(1.6);
    expect(pontoNoPoligono(naPlanta(posicao), l)).toBe(true);
  });

  it("triângulo: posição dentro", () => {
    const t: Ponto[] = [[0, 0], [6, 0], [0, 4]];
    const { posicao } = cameraDaVista(comodo(t));
    expect(pontoNoPoligono(naPlanta(posicao), t)).toBe(true);
    expect(posicao[1]).toBeCloseTo(1.6);
  });

  it("posição e alvo nunca coincidem", () => {
    const { posicao, alvo } = cameraDaVista(comodo([[0, 0], [4, 0], [4, 4], [0, 4]]));
    expect(Math.hypot(posicao[0] - alvo[0], posicao[2] - alvo[2])).toBeGreaterThan(0.5);
  });
});

describe("motivoSemIa", () => {
  it("com planta humanizada: geometria não salva bloqueia, salva libera", () => {
    expect(motivoSemIa({ dadosMudaram: true, temPlantaHumanizada: true })).toBe(MOTIVO_SALVAR_ANTES);
    expect(motivoSemIa({ dadosMudaram: false, temPlantaHumanizada: true })).toBeNull();
  });
  it("sem planta humanizada: o motivo da planta vence, com geometria suja ou não", () => {
    expect(motivoSemIa({ dadosMudaram: false, temPlantaHumanizada: false })).toBe(MOTIVO_SEM_PLANTA_HUMANIZADA);
    expect(motivoSemIa({ dadosMudaram: true, temPlantaHumanizada: false })).toBe(MOTIVO_SEM_PLANTA_HUMANIZADA);
    expect(MOTIVO_SEM_PLANTA_HUMANIZADA).toBe("Gere e aceite a planta humanizada primeiro.");
  });
});

describe("pontoDeVistaPadrao", () => {
  it("retângulo: câmera dentro do polígono e alvo no centro, em metros da planta", () => {
    const ret: Ponto[] = [[0, 0], [4, 0], [4, 2], [0, 2]];
    const v = pontoDeVistaPadrao(comodo(ret));
    expect(pontoNoPoligono(v.camera, ret)).toBe(true);
    expect(v.alvo[0]).toBeCloseTo(2);
    expect(v.alvo[1]).toBeCloseTo(1);
  });
  it("sai da cameraDaVista (x, z)", () => {
    const c = comodo([[0, 0], [4, 0], [4, 4], [0, 4]]);
    const { posicao, alvo } = cameraDaVista(c);
    expect(pontoDeVistaPadrao(c)).toEqual({ camera: [posicao[0], posicao[2]], alvo: [alvo[0], alvo[2]] });
  });
});

describe("fotoIaTravada", () => {
  it("só trava foto de IA cujo arquivo tem o prefixo ia-", () => {
    expect(fotoIaTravada({ origem: "ia", url: "https://x/imovel-images/imoveis/ia-abc.webp" })).toBe(true);
    expect(fotoIaTravada({ origem: "ia", url: "https://x/imovel-images/imoveis/abc.webp" })).toBe(false);
    expect(fotoIaTravada({ origem: "construtora", url: "https://x/imovel-images/imoveis/ia-abc.webp" })).toBe(false);
  });
});

describe("arquivoDaDataUrl", () => {
  it("converte data URL em File com o tipo certo", async () => {
    const f = arquivoDaDataUrl("data:image/png;base64,iVBORw0KGgo=", "foto");
    expect(f).not.toBeNull();
    expect(f!.type).toBe("image/png");
    expect(f!.name).toBe("foto.png");
    expect(new Uint8Array(await f!.arrayBuffer())[1]).toBe(0x50);
  });
  it("recusa o que não é data URL de imagem", () => {
    expect(arquivoDaDataUrl("data:text/plain;base64,aGk=", "x")).toBeNull();
    expect(arquivoDaDataUrl("https://exemplo.com/a.png", "x")).toBeNull();
  });
});

describe("motivoSemPlantaHumanizada", () => {
  it("pede para salvar quando a geometria mudou", () => {
    expect(motivoSemPlantaHumanizada({ dadosMudaram: true })).toBe(MOTIVO_SALVAR_ANTES);
  });
  it("libera quando a geometria está salva", () => {
    expect(motivoSemPlantaHumanizada({ dadosMudaram: false })).toBeNull();
  });
});
