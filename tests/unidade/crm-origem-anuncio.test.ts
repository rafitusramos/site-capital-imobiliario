import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { BarraFiltros, FILTROS_INICIAIS, reducerFiltros } from "@/components/admin/crm/BarraFiltros";
import { OrigemAnuncio } from "@/components/admin/crm/OrigemAnuncio";
import { codigoDoAnuncio, descreverOrigem } from "@/lib/crm/origem-anuncio";

const META = { utm_source: "meta", utm_medium: "paid", utm_campaign: "c1", utm_content: "AB12CD" };

describe("descreverOrigem", () => {
  test("anúncio da Meta enviado pelo hub mostra o código", () => {
    expect(descreverOrigem(META)).toBe("Anúncio da Meta · código AB12CD");
    expect(descreverOrigem({ ...META, fbclid: "x", referrer: "https://l.facebook.com/" })).toBe(
      "Anúncio da Meta · código AB12CD",
    );
  });

  test("código sai em maiúsculas, igual ao painel do hub", () => {
    expect(descreverOrigem({ ...META, utm_content: " ab12cd " })).toBe("Anúncio da Meta · código AB12CD");
  });

  test("anúncio da Meta sem código válido não inventa código", () => {
    for (const utm_content of [undefined, "", "AB12C", "AB12CDE", "AB-2CD"]) {
      expect(descreverOrigem({ ...META, utm_content })).toBe("Anúncio da Meta");
    }
  });

  test.each([
    [{ gclid: "abc" }, "Anúncio do Google"],
    [{ gbraid: "abc" }, "Anúncio do Google"],
    [{ wbraid: "abc" }, "Anúncio do Google"],
    [{ utm_source: "google", utm_medium: "cpc" }, "Anúncio do Google"],
    [{ utm_source: "instagram", utm_medium: "dm", utm_campaign: "guia" }, "Mensagem automática do Instagram"],
    // Link da bio: a própria Meta põe estes utm, e não é anúncio.
    [{ utm_source: "ig", utm_medium: "social", utm_content: "link_in_bio" }, "Facebook ou Instagram"],
    // A Meta põe fbclid também em link comum: não dá para afirmar que foi anúncio.
    [{ fbclid: "abc" }, "Facebook ou Instagram"],
    [{ utm_source: "newsletter", utm_medium: "email" }, "Link de campanha · newsletter"],
    [{ utm_campaign: "natal" }, "Link de campanha"],
  ])("%j vira %s", (utm, esperado) => {
    expect(descreverOrigem(utm)).toBe(esperado);
  });

  test.each([[null], [undefined], [{}], [{ referrer: "https://www.google.com/" }], [{ utm_source: 5 }], [{ utm_source: " " }]])(
    "sem utm aproveitável (%j) não há o que mostrar",
    (utm) => {
      expect(descreverOrigem(utm)).toBeNull();
    },
  );
});

describe("codigoDoAnuncio", () => {
  test("só existe para anúncio da Meta", () => {
    expect(codigoDoAnuncio(META)).toBe("AB12CD");
    expect(codigoDoAnuncio({ ...META, utm_source: "newsletter" })).toBeNull();
    expect(codigoDoAnuncio({ ...META, utm_medium: "social" })).toBeNull();
    expect(codigoDoAnuncio(null)).toBeNull();
  });
});

describe("OrigemAnuncio (detalhe do lead)", () => {
  test("lead com utm mostra a origem", () => {
    const html = renderToStaticMarkup(createElement(OrigemAnuncio, { utm: META }));
    expect(html).toContain("Origem");
    expect(html).toContain("Anúncio da Meta · código AB12CD");
  });

  test("lead sem utm não renderiza nada", () => {
    expect(renderToStaticMarkup(createElement(OrigemAnuncio, { utm: null }))).toBe("");
    expect(renderToStaticMarkup(createElement(OrigemAnuncio, { utm: {} }))).toBe("");
  });

  test("valor vindo da URL do visitante é escapado", () => {
    const html = renderToStaticMarkup(createElement(OrigemAnuncio, { utm: { utm_source: "<img src=x>" } }));
    expect(html).not.toContain("<img");
  });
});

describe("BarraFiltros: filtro por anúncio", () => {
  const barra = (anuncios: string[], anuncio?: string) =>
    renderToStaticMarkup(
      createElement(BarraFiltros, {
        filtros: { ...FILTROS_INICIAIS, anuncio },
        dispatch: () => {},
        corretores: [],
        tags: [],
        anuncios,
      }),
    );

  test("sem lead de anúncio na aba, a barra segue igual", () => {
    expect(barra([])).not.toContain("filtro-anuncio");
  });

  test("lista os códigos da aba", () => {
    expect(barra(["AB12CD"])).toContain("Anúncio AB12CD");
  });

  test("código vindo da URL aparece mesmo sem lead na aba", () => {
    expect(barra([], "ZZ99ZZ")).toContain("Anúncio ZZ99ZZ");
  });

  test("escolher e limpar", () => {
    const com = reducerFiltros(FILTROS_INICIAIS, { tipo: "ANUNCIO", valor: "AB12CD" });
    expect(com.anuncio).toBe("AB12CD");
    expect(reducerFiltros(com, { tipo: "LIMPAR" }).anuncio).toBeUndefined();
  });
});
