import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
import { Planta2D } from "@/components/admin/maquete/Planta2D";
import type { DadosMaquete } from "@/lib/maquete/tipos";

// Sem DOM no Vitest (ambiente node): o teste confere o markup. Alça de vértice/ponto médio captura o
// pointerdown (stopPropagation) e impediria o clique no canto de chegar ao svg do ponto de vista.
const dados = {
  imagem: { largura_px: 100, altura_px: 100 },
  escala: { metros_por_px: 0.1 },
  pavimentos: [{ id: "p", nome: "T" }],
  comodos: [{ id: "c", pavimento_id: "p", nome: "Sala", tipo: "sala", poligono: [[0, 0], [5, 0], [5, 5], [0, 5]] }],
  paredes: [],
  aberturas: [],
  moveis: [],
} as unknown as DadosMaquete;

function render(modo: boolean): string {
  return renderToStaticMarkup(
    createElement(Planta2D, {
      dados,
      pavimentoId: "p",
      imagemUrl: "/x.png",
      selecionadoId: "c",
      onSelecionar: vi.fn(),
      itemSelecionado: null,
      onSelecionarItem: vi.fn(),
      onMudar: vi.fn(),
      modoPontoDeVista: modo,
      onPontoDeVista: vi.fn(),
    }),
  );
}

describe("Planta2D no modo ponto de vista", () => {
  test("fora do modo, mostra as alças de vértice e de ponto médio", () => {
    const html = render(false);
    expect(html).toContain("Vértice 1 de 4");
    expect(html).toContain("Inserir vértice após o vértice 1");
  });
  test("no modo, não renderiza alças: o pointerdown no canto vai ao svg", () => {
    const html = render(true);
    expect(html).not.toContain("Vértice 1 de 4");
    expect(html).not.toContain("Inserir vértice");
    expect(html).toContain("Modo ponto de vista");
  });
});
