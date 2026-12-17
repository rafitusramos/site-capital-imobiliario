import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./apoio/trava";

/**
 * PR #114: 13 redirects 308 de URLs legadas + rastreamento de links internos
 * dos artigos + h2 sr-only da listagem. Somente leitura (GET).
 */

const REDIRECTS: Array<[string, string]> = [
  ["/home-equity/", "/home_equity/"],
  ["/home-equity/simulador/", "/home_equity/"],
  ["/simulador/home-equity/", "/home_equity/"],
  ["/simulador/financiamento/", "/financiamento/"],
  ["/financiamento/simulador/", "/financiamento/"],
  ["/fiananciamento/", "/financiamento/"],
  ["/blog/taxas-financiamento-imobiliario-2026/", "/blog/taxas-de-financiamento-imobiliario/"],
  [
    "/blog/como-usar-fgts-financiamento-2026/",
    "/blog/como-usar-o-fgts-no-financiamento-e-na-compra-do-imovel/",
  ],
  ["/blog/custos-compra-imovel-itbi-escritura-registro/", "/blog/quanto-custa-comprar-um-imovel-cartorio-itbi/"],
  ["/blog/portabilidade-financiamento-imobiliario/", "/blog/portabilidade-de-financiamento-vale-a-pena/"],
  ["/blog/quanto-meu-imovel-libera-credito/", "/blog/quanto-meu-imovel-libera-de-credito/"],
  ["/blog/sac-ou-price-qual-tabela-escolher/", "/blog/tabela-sac-ou-price-que-os-bancos-nao-mostram-no-balcao/"],
  ["/blog/condominios-vinhedo-analise-mercado/", "/blog/os-condominios-de-vinhedo-analise-dos-precos/"],
];

const PROTEGIDAS = [
  "/",
  "/financiamento/",
  "/home_equity/",
  "/blog/",
  "/sobre/",
  "/imoveis/",
  "/politica-de-privacidade/",
  "/termos-de-uso/",
  "/blog/home-equity-empresario-capital-de-giro/",
  "/blog/home-equity-o-que-e-como-funciona/",
  "/blog/melhor-taxa-financiamento-imobiliario-bancos/",
];

/** Segue redirects manualmente e devolve a cadeia de saltos. */
async function cadeia(request: APIRequestContext, caminho: string) {
  const saltos: Array<{ url: string; status: number }> = [];
  let atual = caminho;
  for (let i = 0; i < 6; i++) {
    const r = await request.get(atual, { maxRedirects: 0 });
    saltos.push({ url: atual, status: r.status() });
    const loc = r.headers()["location"];
    if (r.status() >= 300 && r.status() < 400 && loc) {
      const u = new URL(loc, "http://x");
      atual = u.pathname + u.search;
      continue;
    }
    break;
  }
  return saltos;
}

test.describe("redirects 308 legados", () => {
  for (const [origem, destino] of REDIRECTS) {
    test(`${origem} -> ${destino} (308 direto, sem cadeia)`, async ({ request }) => {
      const r = await request.get(origem, { maxRedirects: 0 });
      expect(r.status()).toBe(308);
      expect(new URL(r.headers()["location"], "http://x").pathname).toBe(destino);
      const saltos = await cadeia(request, origem);
      expect(saltos.length, JSON.stringify(saltos)).toBe(2);
      expect(saltos[1]).toEqual({ url: destino, status: 200 });
    });

    test(`${origem} sem barra final termina em 200 em ${destino}`, async ({ request }) => {
      const saltos = await cadeia(request, origem.replace(/\/$/, ""));
      const ultimo = saltos[saltos.length - 1];
      expect(ultimo.status, JSON.stringify(saltos)).toBe(200);
      expect(ultimo.url).toBe(destino);
    });
  }
});

test.describe("URLs protegidas", () => {
  for (const url of PROTEGIDAS) {
    test(`${url} responde 200 sem redirect`, async ({ request }) => {
      const r = await request.get(url, { maxRedirects: 0 });
      expect(r.status()).toBe(200);
    });
  }
  test("/sobre.html continua 308 para /sobre/", async ({ request }) => {
    const r = await request.get("/sobre.html", { maxRedirects: 0 });
    expect(r.status()).toBe(308);
    expect(new URL(r.headers()["location"], "http://x").pathname).toBe("/sobre/");
  });
});

test.describe("links internos dos artigos", () => {
  test("todo link interno de todo artigo termina em 200", async ({ request }) => {
    test.setTimeout(240_000);
    const sitemap = await (await request.get("/sitemap.xml")).text();
    const artigos = [
      ...new Set(
        [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
          .map((m) => new URL(m[1]).pathname)
          .filter((p) => /^\/blog\/[^/]+\/$/.test(p)),
      ),
    ];
    expect(artigos.length).toBeGreaterThan(0);

    const links = new Map<string, string[]>();
    for (const artigo of artigos) {
      const html = await (await request.get(artigo)).text();
      for (const m of html.matchAll(/<a\b[^>]*\shref="([^"#]+)[^"]*"/g)) {
        const href = m[1].replace(/&amp;/g, "&");
        let caminho: string;
        if (href.startsWith("/") && !href.startsWith("//")) caminho = href;
        else if (/^https?:\/\/(www\.)?rtcapitalimobiliario\.com\.br/.test(href))
          caminho = new URL(href).pathname;
        else continue;
        if (/^\/(_next|admin|ir|api)\//.test(caminho)) continue;
        const o = links.get(caminho) ?? [];
        o.push(artigo);
        links.set(caminho, o);
      }
    }

    const ruins: string[] = [];
    const resumo: string[] = [];
    for (const [caminho, origens] of links) {
      const saltos = await cadeia(request, caminho);
      const ult = saltos[saltos.length - 1];
      if (ult.status !== 200) ruins.push(`${caminho} -> ${ult.status} (em ${origens[0]})`);
      if (saltos.length > 1) resumo.push(`${caminho} => ${ult.url} [${saltos.map((s) => s.status).join(",")}]`);
    }
    console.log(`ARTIGOS=${artigos.length} LINKS_UNICOS=${links.size}`);
    console.log("VIA_REDIRECT:\n" + resumo.join("\n"));
    expect(ruins, ruins.join("\n")).toEqual([]);
  });
});

test.describe("/imoveis/ headings", () => {
  test("h1 -> h2 sr-only 'Imóveis disponíveis' -> h3, sem pulo", async ({ page }) => {
    await page.goto("/imoveis/");
    const niveis = await page.evaluate(() =>
      [...document.querySelectorAll("h1, h2, h3, h4")].map((h) => ({
        n: Number(h.tagName[1]),
        t: (h.textContent ?? "").trim(),
      })),
    );
    expect(niveis[0].n).toBe(1);
    for (let i = 1; i < niveis.length; i++) {
      expect(niveis[i].n - niveis[i - 1].n, JSON.stringify(niveis)).toBeLessThanOrEqual(1);
    }
    const h2 = page.getByRole("heading", { level: 2, name: "Imóveis disponíveis" });
    await expect(h2).toHaveCount(1);
    const box = await h2.boundingBox();
    expect(box === null || (box.width <= 1 && box.height <= 1), `box=${JSON.stringify(box)}`).toBe(true);
    await page.screenshot({ path: `tests/functional-tests/.artefatos/imoveis-${test.info().project.name}.png`, fullPage: false });
  });
});

test.describe("sanidade de title e canonical", () => {
  for (const url of [
    "/financiamento/",
    "/home_equity/",
    "/blog/home-equity-o-que-e-como-funciona/",
    "/blog/melhor-taxa-financiamento-imobiliario-bancos/",
  ]) {
    test(`${url} tem title e canonical`, async ({ page }) => {
      await page.goto(url);
      expect((await page.title()).length).toBeGreaterThan(5);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      expect(canonical).toMatch(new RegExp(url.replace(/\//g, "\\/") + "$"));
    });
  }
});
