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

  test("título e descrição cobrem imóveis, automóveis e veículos pesados", async ({ page }) => {
    await new LandingPage(page, CAMINHO).goto();
    await expect(page).toHaveTitle(/imóveis, automóveis e veículos pesados/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /veículos pesados/);
  });

  test('seção "O que dá para comprar" tem os três segmentos', async ({ page }) => {
    await new LandingPage(page, CAMINHO).goto();
    const secao = page.locator("section", { has: page.getByRole("heading", { name: "Uma carta de crédito, três tipos de compra" }) });
    await expect(secao).toBeVisible();
    for (const nome of ["Imóvel", "Automóvel", "Veículo pesado"]) {
      await expect(secao.getByRole("heading", { name: nome, level: 3 }), nome).toBeVisible();
    }
  });

  test('seção "Tipos de lance" explica lance fixo, livre e fidelidade', async ({ page }) => {
    await new LandingPage(page, CAMINHO).goto();
    const secao = page.locator("#tipos-de-lance");
    await expect(secao).toBeVisible();
    for (const nome of ["Lance fixo", "Lance livre", "Lance fidelidade"]) {
      await expect(secao.getByRole("heading", { name: nome, level: 3 }), nome).toBeVisible();
    }
    await expect(secao).toContainText("regulamento");
    await expect(secao).toContainText("lance embutido");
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
    await expect(painel.getByLabel("O que você quer comprar?")).toBeVisible();
    await expect(painel.getByLabel("Para que você quer a carta de crédito?")).toBeVisible();
    await expect(painel.getByLabel("Valor da carta desejado")).toBeVisible();
    await painel.locator(".form-nav .cta").click();
    await expect(painel.getByText("Selecione o que você quer comprar.")).toBeVisible();
    await expect(painel.getByText("Selecione o objetivo.")).toBeVisible();
    await expect(painel.getByText("Informe o valor da carta desejado.")).toBeVisible();

    // O consentimento fica à vista em todas as etapas, com o texto idêntico ao das outras landings.
    await expect(painel.locator(".consentimento")).toContainText(TEXTO_CONSENTIMENTO);

    // Segmento e objetivos: as opções do objetivo mudam com o segmento. Só seleciona, nunca envia.
    const segmento = painel.getByLabel("O que você quer comprar?");
    const objetivo = painel.getByLabel("Para que você quer a carta de crédito?");
    await expect(segmento.locator("option:not([disabled])")).toHaveText(["Imóvel", "Automóvel", "Veículo pesado"]);
    await expect(objetivo).toBeDisabled();
    const casos: Array<[string, string[]]> = [
      ["imovel", ["Comprar imóvel", "Construir ou reformar", "Investimento"]],
      ["veiculo", ["Comprar carro", "Trocar de carro"]],
      ["pesados", ["Comprar caminhão ou ônibus", "Comprar máquina ou implemento", "Renovar frota"]],
    ];
    for (const [valor, esperado] of casos) {
      await segmento.selectOption(valor);
      await expect(objetivo).toBeEnabled();
      await expect(objetivo.locator("option:not([disabled])"), valor).toHaveText(esperado);
    }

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
    await expect(card).toContainText("Consórcio");
    await expect(card).toContainText("automóvel");
    await expect(page.locator(".badge-breve")).toHaveCount(0);
  });

  test("o sitemap lista /consorcio/", async ({ request }) => {
    const resposta = await request.get("/sitemap.xml");
    expect(resposta.status()).toBe(200);
    expect(await resposta.text()).toMatch(/<loc>[^<]*\/consorcio\/<\/loc>/);
  });
});
