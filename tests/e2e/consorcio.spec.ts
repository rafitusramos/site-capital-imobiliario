import { expect, test } from "@playwright/test";
import { LandingPage } from "./paginas/landing.page";
import { lerJsonLd, tiposJsonLd } from "./apoio/pagina";
import { TEXTO_CONSENTIMENTO } from "../../lib/legal";

// SOMENTE LEITURA. Nenhum formulário é enviado: enviar cria lead real no banco de produção
// (mesmo banco em todo deploy), dispara e-mail e WhatsApp. O modal só é aberto e validado.

const CAMINHO = "/consorcio/";

test.describe("/consorcio/ — landing", () => {
  test("responde 200, tem H1 e canonical relativa com barra final", async ({ page }) => {
    const landing = new LandingPage(page, CAMINHO);
    await landing.goto();

    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toContainText("planejamento");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/consorcio\/$/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /consórcio/i);
  });

  test("JSON-LD tem Service, BreadcrumbList e FAQPage; FAQ visível = FAQ do JSON-LD", async ({ page }) => {
    const landing = new LandingPage(page, CAMINHO);
    await landing.goto();

    const nos = await lerJsonLd(page);
    const tipos = tiposJsonLd(nos);
    for (const tipo of ["Service", "BreadcrumbList", "FAQPage"]) {
      expect(tipos, `JSON-LD ${tipo}`).toContain(tipo);
    }

    const faq = nos.find((n) => n["@type"] === "FAQPage") as { mainEntity: unknown[] };
    const total = faq.mainEntity.length;
    expect(total).toBeGreaterThanOrEqual(6);
    await expect(landing.faqs).toHaveCount(total);
  });

  test("cada pergunta do FAQ abre e fecha", async ({ page }) => {
    const landing = new LandingPage(page, CAMINHO);
    await landing.goto();

    const total = await landing.faqs.count();
    for (let i = 0; i < total; i++) {
      const item = landing.faqs.nth(i);
      await item.scrollIntoViewIfNeeded();
      await item.locator("summary").click();
      await expect(item, `pergunta ${i + 1} abre`).toHaveJSProperty("open", true);
      await item.locator("summary").click();
      await expect(item, `pergunta ${i + 1} fecha`).toHaveJSProperty("open", false);
    }
  });

  test('sem posts de consórcio publicados, não há bloco "Leia também" vazio', async ({ page }) => {
    const landing = new LandingPage(page, CAMINHO);
    await landing.goto();
    const secao = page.locator("#leia-tambem");
    if ((await secao.count()) > 0) {
      expect((await landing.artigosLeiaTambem()).length).toBeGreaterThan(0);
    }
  });

  test("não há rolagem horizontal em 360px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await new LandingPage(page, CAMINHO).goto();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});

test.describe("/consorcio/ — modal de lead (sem enviar)", () => {
  test("o CTA abre o modal com os campos e o texto de consentimento; envio vazio é bloqueado", async ({ page }) => {
    await new LandingPage(page, CAMINHO).goto();
    const painel = page.locator(".scrim.aberto .painel");

    // Clique antes da hidratação é perdido: repete até o modal abrir.
    await expect(async () => {
      await page.getByRole("link", { name: "Quero conhecer o consórcio" }).first().click();
      await expect(painel).toBeVisible({ timeout: 1_000 });
    }).toPass();

    // Etapa 1: nenhum campo é preenchido; "Próximo" só exibe os erros.
    await expect(painel.getByLabel("Para que você quer a carta de crédito?")).toBeVisible();
    await expect(painel.getByLabel("Valor da carta desejado")).toBeVisible();
    await painel.locator(".form-nav .cta").click();
    await expect(painel.getByText("Selecione o objetivo.")).toBeVisible();
    await expect(painel.getByText("Informe o valor da carta desejado.")).toBeVisible();

    // O consentimento fica à vista em todas as etapas, com o texto idêntico ao das outras landings.
    await expect(painel.locator(".consentimento")).toContainText(TEXTO_CONSENTIMENTO);

    // Os campos das etapas seguintes existem no DOM (o trilho só os desloca).
    for (const rotulo of ["Prazo de pagamento", "Você já tem um consórcio?", "Nome completo", "Telefone (WhatsApp)", "E-mail"]) {
      await expect(painel.getByLabel(rotulo), rotulo).toHaveCount(1);
    }
  });
});

test.describe("/consorcio/ — descoberta", () => {
  test("o card da home aponta para /consorcio/", async ({ page }) => {
    const resposta = await page.goto("/");
    expect(resposta?.status()).toBe(200);
    const card = page.locator('a.card[href="/consorcio/"]');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("Consórcio Imobiliário");
    await expect(page.locator(".badge-breve")).toHaveCount(0);
  });

  test("o sitemap lista /consorcio/", async ({ request }) => {
    const resposta = await request.get("/sitemap.xml");
    expect(resposta.status()).toBe(200);
    expect(await resposta.text()).toMatch(/<loc>[^<]*\/consorcio\/<\/loc>/);
  });
});
