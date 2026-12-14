import type { Page } from "@playwright/test";
import { expect, test } from "./apoio/trava";
import { lerJsonLd } from "./apoio/pagina";

// PR #116 (hot-fix/desempenho-imagens). Somente leitura: só GET de páginas e
// de imagens públicas. Cada teste nomeia a mudança de produção que o derrubaria.

const ARTIGO = "/blog/investir-em-imovel-em-2026-a-conta-inteira-contra-a-selic-a-14/";
const IMOVEL = "/imoveis/villagio-santanna-vinhedo/";
const BUCKET_BLOG = "supabase.co/storage/v1/object/public/blog-images/";

/** Rola a página inteira para disparar o loading="lazy" das capas. */
async function carregarCapas(page: Page, seletor: string) {
  const imgs = page.locator(seletor);
  const n = await imgs.count();
  for (let i = 0; i < n; i++) await imgs.nth(i).scrollIntoViewIfNeeded();
  await expect
    .poll(async () => imgs.evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).complete).length))
    .toBe(n);
  return n;
}

test.describe("capas do blog pelo otimizador do next/image", () => {
  test.describe.configure({ timeout: 90_000 });

  for (const rota of ["/financiamento/", ARTIGO]) {
    // Falha se as capas voltarem a ser <img src="...supabase...blog-images/..."> direto.
    test(`${rota}: capas de card vêm de /_next/image, 200, imagem e menores que o original`, async ({
      page,
      request,
    }) => {
      await page.goto(rota);
      const seletor = ".post-card-img img";
      const n = await carregarCapas(page, ".post-card-img img");
      expect(n, "cards com capa").toBeGreaterThan(0);

      const srcs = await page.locator(seletor).evaluateAll((els) => els.map((e) => (e as HTMLImageElement).currentSrc));
      expect(srcs.length, "capas do bucket blog-images").toBeGreaterThan(0);

      for (const src of srcs.slice(0, 4)) {
        const u = new URL(src);
        expect(u.pathname, src).toMatch(/^\/_next\/image\/?$/);
        const original = u.searchParams.get("url")!;
        expect(original, src).toContain(BUCKET_BLOG);

        const otimizada = await request.get(src, { headers: { accept: "image/avif,image/webp,image/*" } });
        expect(otimizada.status(), src).toBe(200);
        expect(otimizada.headers()["content-type"], src).toMatch(/^image\//);
        const bruta = await request.get(original);
        expect(bruta.status(), original).toBe(200);
        const tOtim = (await otimizada.body()).length;
        const tOrig = (await bruta.body()).length;
        expect(tOtim, `${tOtim} B otimizada vs ${tOrig} B original`).toBeLessThan(tOrig);
      }
    });
  }

  test("artigo: capa principal usa /_next/image com prioridade alta", async ({ page }) => {
    await page.goto(ARTIGO);
    const capa = page.locator("figure.artigo-imagem img");
    await expect(capa).toHaveCount(1);
    const src = (await capa.getAttribute("src"))!;
    expect(src).toMatch(/^\/_next\/image\/?\?url=/);
    expect(decodeURIComponent(src)).toContain(BUCKET_BLOG);
    expect(await capa.getAttribute("fetchpriority")).toBe("high");
    expect(await capa.getAttribute("loading")).not.toBe("lazy");
  });
});

test.describe("dados de descoberta seguem com a URL original", () => {
  // Falha se og:image ou o JSON-LD passarem a apontar para /_next/image.
  test("artigo: og:image e JSON-LD image não passam por /_next/image", async ({ page }) => {
    await page.goto(ARTIGO);
    // og:image usa a transformação do próprio Supabase (render/image, 1200x630): segue no
    // Supabase e no bucket do blog, nunca no otimizador do Next.
    const og = (await page.locator('meta[property="og:image"]').first().getAttribute("content")) ?? "";
    expect(og).toMatch(/supabase\.co\/storage\/v1\/(object|render\/image)\/public\/blog-images\//);
    expect(og).not.toContain("/_next/image");

    const nos = await lerJsonLd(page);
    const post = nos.find((n) => n["@type"] === "BlogPosting");
    expect(post, "BlogPosting").toBeTruthy();
    const imagem = JSON.stringify(post!.image);
    expect(imagem).toContain(BUCKET_BLOG);
    expect(imagem).not.toContain("/_next/image");
  });
});

test.describe("hero do imóvel", () => {
  // Em produção (antes do PR) o primeiro preload do hero não tem fetchpriority.
  test("todo preload de imagem do hero tem fetchpriority=high", async ({ page }) => {
    await page.goto(IMOVEL);
    const preloads = page.locator('link[rel="preload"][as="image"]');
    const n = await preloads.count();
    expect(n, "link rel=preload as=image").toBeGreaterThan(0);
    await expect(page.locator('link[rel="preload"][as="image"][fetchpriority="high"]')).toHaveCount(n);
  });
});

test.describe("nome acessível da logo", () => {
  for (const rota of ["/", "/financiamento/", ARTIGO]) {
    // Falha se o aria-label não contiver o texto visível (WCAG 2.5.3 Label in Name).
    test(`${rota}: o nome da logo contém o texto visível`, async ({ page }) => {
      await page.goto(rota);
      const logo = page.locator("a.marca").first();
      // textContent, não innerText: o CSS põe "Capital Imobiliário" em caixa alta.
      const visivel = ((await logo.textContent()) ?? "").replace(/\s+/g, " ").trim();
      expect(visivel).toContain("Rafael Teixeira");
      expect(visivel).toContain("Capital Imobiliário");
      const nome = (await logo.getAttribute("aria-label")) ?? "";
      // O texto visível inteiro, com as palavras separadas, tem de estar dentro do nome
      // (é a regra label-content-name-mismatch do axe); sem os {" "} no JSX ele sai colado.
      expect(visivel).toContain("Teixeira Capital");
      expect(nome.toLowerCase()).toContain(visivel.toLowerCase());
      // roles: o link precisa ser localizável por esse nome
      await expect(page.getByRole("link", { name: /Rafael Teixeira.*Capital Imobiliário/ }).first()).toBeVisible();
    });
  }
});

test.describe("layout das capas dos cards", () => {
  for (const vp of [
    { nome: "mobile 412", largura: 412, altura: 900 },
    { nome: "desktop 1280", largura: 1280, altura: 900 },
  ]) {
    // Falha se o <Image fill> deixar de preencher o .post-card-img (faixas ou altura zero).
    test(`${vp.nome}: a imagem preenche o contêiner do card`, async ({ page }) => {
      await page.setViewportSize({ width: vp.largura, height: vp.altura });
      await page.goto("/financiamento/");
      const n = await carregarCapas(page, ".post-card-img img");
      expect(n).toBeGreaterThan(0);
      const medidas = await page.locator(".post-card-img").evaluateAll((els) =>
        els
          .map((c) => {
            const img = c.querySelector("img");
            if (!img) return null;
            const a = c.getBoundingClientRect();
            const b = img.getBoundingClientRect();
            return { cw: a.width, ch: a.height, iw: b.width, ih: b.height, dx: Math.abs(a.left - b.left), dy: Math.abs(a.top - b.top) };
          })
          .filter(Boolean),
      );
      expect(medidas.length).toBeGreaterThan(0);
      for (const m of medidas as { cw: number; ch: number; iw: number; ih: number; dx: number; dy: number }[]) {
        expect(m.cw).toBeGreaterThan(100);
        expect(m.ch).toBeGreaterThan(60);
        expect(Math.abs(m.iw - m.cw)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.ih - m.ch)).toBeLessThanOrEqual(1);
        expect(m.dx).toBeLessThanOrEqual(1);
        expect(m.dy).toBeLessThanOrEqual(1);
      }
      const rolagem = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(rolagem, "rolagem horizontal da página").toBeLessThanOrEqual(0);
    });
  }
});
