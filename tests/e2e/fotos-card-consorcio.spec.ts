import type { Page } from "@playwright/test";
import { expect, test } from "./apoio/trava";
import { lerJsonLd } from "./apoio/pagina";

// PR #126 (feature/card-consorcio-foto). Somente leitura: só GET de páginas e imagens públicas.
// Cada teste nomeia a mudança de produção que o derrubaria.

const ARTIGO = "/blog/home-equity-o-que-e-como-funciona/";
const FOTO_NOVA = "rafael-teixeira-2026.jpg";
const FOTO_ANTIGA = /rafael-teixeira\.jpg/;

/** Rola até a imagem e espera o decode: lazy-load só dispara com a imagem à vista. */
async function carregada(page: Page, seletor: string) {
  const img = page.locator(seletor).first();
  await img.scrollIntoViewIfNeeded();
  await expect.poll(async () => img.evaluate((e) => (e as HTMLImageElement).naturalWidth), {
    message: `naturalWidth de ${seletor}`,
  }).toBeGreaterThan(0);
  return img;
}

test.describe("cards de #solucoes da home", () => {
  test("os 3 cards têm imagem carregada", async ({ page }) => {
    // Falha se algum card perder o <img> ou apontar para arquivo inexistente.
    await page.goto("/");
    for (const produto of ["financiamento", "home_equity", "consorcio"]) {
      await carregada(page, `#solucoes a[data-produto="${produto}"] .card-img img`);
    }
    await expect(page.locator("#solucoes .card-img img")).toHaveCount(3);
  });

  test("card Consórcio usa card-consorcio.jpg com alt vazio", async ({ page }) => {
    // Falha se o src mudar de nome ou alt deixar de ser decorativo.
    await page.goto("/");
    const img = page.locator('a[data-produto="consorcio"] .card-img img');
    await expect(img).toHaveAttribute("src", /\/images\/card-consorcio\.jpg$/);
    await expect(img).toHaveAttribute("alt", "");
  });
});

test.describe("foto nova do Rafael", () => {
  for (const rota of ["/", "/sobre/"]) {
    test(`${rota}: servida por /_next/image, carrega, 896x1200`, async ({ page }) => {
      // Falha se o arquivo, as dimensões declaradas ou o otimizador mudarem.
      await page.goto(rota);
      const img = await carregada(page, `img[src*="url=%2Fimages%2F${FOTO_NOVA.replace(".", "\.")}"]`);
      await expect(img).toHaveAttribute("src", /^\/_next\/image\/?\?url=%2Fimages%2Frafael-teixeira-2026\.jpg&/);
      await expect(img).toHaveAttribute("width", "896");
      await expect(img).toHaveAttribute("height", "1200");
    });
  }

  test("artigo: caixa do autor mostra a foto nova e ela carrega", async ({ page }) => {
    // Falha se lib/autor.ts voltar ao nome antigo.
    await page.goto(ARTIGO);
    const img = await carregada(page, `.caixa-autor-foto`);
    expect(await img.getAttribute("src")).toContain("rafael-teixeira-2026.jpg");
  });
});

test.describe("sem referência à foto antiga nem imagem quebrada", () => {
  for (const rota of ["/", "/sobre/", ARTIGO]) {
    test(`${rota}: nenhuma requisição ao nome antigo nem imagem 4xx/5xx`, async ({ page }) => {
      const urls: string[] = [];
      const ruins: string[] = [];
      page.on("request", (r) => urls.push(decodeURIComponent(r.url())));
      page.on("response", (r) => {
        if (r.request().resourceType() === "image" && r.status() >= 400) ruins.push(`${r.status()} ${r.url()}`);
      });
      await page.goto(rota);
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((r) => requestAnimationFrame(() => r(null)));
        }
      });
      await page.waitForLoadState("networkidle");
      expect(urls.filter((u) => FOTO_ANTIGA.test(u)), "requisições ao nome antigo").toEqual([]);
      expect(ruins, "imagens com erro HTTP").toEqual([]);
    });
  }
});

test("JSON-LD da home: #rafael aponta para a foto nova", async ({ page }) => {
  // Falha se lib/seo/negocio.ts voltar ao nome antigo (o domínio é o de produção).
  await page.goto("/");
  const nos = await lerJsonLd(page);
  const rafael = nos.find((n) => String(n["@id"] ?? "").endsWith("#rafael"));
  expect(rafael, "nó #rafael").toBeTruthy();
  const imagem = rafael!["image"];
  const url = typeof imagem === "string" ? imagem : String((imagem as { url?: string })?.url ?? "");
  expect(url).toMatch(/\/images\/rafael-teixeira-2026\.jpg$/);
});

test("arquivos estáticos respondem 200 como imagem", async ({ request }) => {
  // Falha se o arquivo não for commitado/publicado.
  for (const caminho of ["/images/card-consorcio.jpg", "/images/rafael-teixeira-2026.jpg"]) {
    const r = await request.get(caminho);
    expect(r.status(), caminho).toBe(200);
    expect(r.headers()["content-type"], caminho).toMatch(/^image\//);
  }
});
