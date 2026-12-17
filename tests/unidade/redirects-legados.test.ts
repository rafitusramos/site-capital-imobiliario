import { describe, expect, it } from "vitest";
import { REDIRECTS_LEGADOS } from "@/lib/seo/redirects-legados";

// Links quebrados do blog (auditoria 28/11/2026): redirects 308 de URLs legadas.

const PROTEGIDAS = [
  "/",
  "/financiamento/",
  "/home_equity/",
  "/blog/",
  "/sobre/",
  "/blog/home-equity-empresario-capital-de-giro/",
  "/blog/home-equity-o-que-e-como-funciona/",
  "/blog/melhor-taxa-financiamento-imobiliario-bancos/",
  "/politica-de-privacidade/",
  "/termos-de-uso/",
];

const ESPERADOS: Record<string, string> = {
  "/home-equity/": "/home_equity/",
  "/home-equity/simulador/": "/home_equity/",
  "/simulador/home-equity/": "/home_equity/",
  "/simulador/financiamento/": "/financiamento/",
  "/financiamento/simulador/": "/financiamento/",
  "/fiananciamento/": "/financiamento/",
  "/blog/taxas-financiamento-imobiliario-2026/": "/blog/taxas-de-financiamento-imobiliario/",
  "/blog/como-usar-fgts-financiamento-2026/":
    "/blog/como-usar-o-fgts-no-financiamento-e-na-compra-do-imovel/",
  "/blog/custos-compra-imovel-itbi-escritura-registro/":
    "/blog/quanto-custa-comprar-um-imovel-cartorio-itbi/",
  "/blog/portabilidade-financiamento-imobiliario/":
    "/blog/portabilidade-de-financiamento-vale-a-pena/",
  "/blog/quanto-meu-imovel-libera-credito/": "/blog/quanto-meu-imovel-libera-de-credito/",
  "/blog/sac-ou-price-qual-tabela-escolher/":
    "/blog/tabela-sac-ou-price-que-os-bancos-nao-mostram-no-balcao/",
  "/blog/condominios-vinhedo-analise-mercado/": "/blog/os-condominios-de-vinhedo-analise-dos-precos/",
};

describe("redirects legados", () => {
  it("todo source termina com barra (trailingSlash: true)", () => {
    for (const r of REDIRECTS_LEGADOS) expect(r.source.endsWith("/")).toBe(true);
  });

  it("todo destination começa e termina com barra", () => {
    for (const r of REDIRECTS_LEGADOS) {
      expect(r.destination.startsWith("/")).toBe(true);
      expect(r.destination.endsWith("/")).toBe(true);
    }
  });

  it("todos permanentes", () => {
    for (const r of REDIRECTS_LEGADOS) expect(r.permanent).toBe(true);
  });

  it("nenhum source é destino de outro (sem cadeia)", () => {
    const destinos = new Set(REDIRECTS_LEGADOS.map((r) => r.destination));
    for (const r of REDIRECTS_LEGADOS) expect(destinos.has(r.source)).toBe(false);
  });

  it("sources não se repetem", () => {
    const sources = REDIRECTS_LEGADOS.map((r) => r.source);
    expect(new Set(sources).size).toBe(sources.length);
  });

  it("nenhum source é URL protegida", () => {
    for (const r of REDIRECTS_LEGADOS) expect(PROTEGIDAS).not.toContain(r.source);
  });

  it("contém exatamente o mapeamento combinado", () => {
    const atual = Object.fromEntries(REDIRECTS_LEGADOS.map((r) => [r.source, r.destination]));
    expect(atual).toEqual(ESPERADOS);
  });
});
