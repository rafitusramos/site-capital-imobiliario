import { describe, expect, it } from "vitest";
import { alcanceDoCone, girarAlvo, moverCamera, PASSO_CAMERA_M } from "@/lib/maquete/ponto-de-vista";
import type { Comodo } from "@/lib/maquete/tipos";

const sala: Comodo = { id: "c1", pavimento_id: "p0", nome: "Sala", tipo: "sala", poligono: [[0, 0], [4, 0], [4, 2], [0, 2]] };

describe("moverCamera", () => {
  it("move a câmera e mantém o alvo", () => {
    const v = moverCamera({ camera: [1, 1], alvo: [3, 1] }, PASSO_CAMERA_M, 0, sala);
    expect(v.camera[0]).toBeCloseTo(1.1);
    expect(v.camera[1]).toBeCloseTo(1);
    expect(v.alvo).toEqual([3, 1]);
  });
  it("recusa sair do cômodo", () => {
    const antes = { camera: [3.95, 1] as [number, number], alvo: [1, 1] as [number, number] };
    expect(moverCamera(antes, 0.1, 0, sala)).toBe(antes);
  });
});

describe("girarAlvo", () => {
  it("gira 90° em torno da câmera mantendo a distância", () => {
    const v = girarAlvo({ camera: [1, 1], alvo: [3, 1] }, 90);
    expect(v.alvo[0]).toBeCloseTo(1);
    expect(v.alvo[1]).toBeCloseTo(3);
    expect(v.camera).toEqual([1, 1]);
  });
  it("câmera e alvo coincidentes ganham direção", () => {
    const v = girarAlvo({ camera: [1, 1], alvo: [1, 1] }, 0);
    expect(Math.hypot(v.alvo[0] - 1, v.alvo[1] - 1)).toBeCloseTo(1);
  });
});

describe("alcanceDoCone", () => {
  it("é o maior lado da caixa do cômodo", () => {
    expect(alcanceDoCone(sala)).toBe(4);
  });
});
