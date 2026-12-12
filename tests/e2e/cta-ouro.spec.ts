import { aguardarHidratacao } from "./apoio/pagina";
import { expect, test } from "./apoio/trava";

// Somente leitura: apenas navega e lê estilos computados. Nada é clicado nem enviado.
// Botão principal (.cta) = ouro #B8904A com texto abissal #0A241C; o banner de
// consentimento mantém o jade #1F6B4E.
const OURO = "rgb(184, 144, 74)";
const ABISSAL = "rgb(10, 36, 28)";
const JADE = "rgb(31, 107, 78)";

for (const caminho of ["/", "/financiamento/", "/home_equity/", "/consorcio/"]) {
  test.describe(`${caminho} — botão principal em ouro`, () => {
    test("CTA do hero tem fundo ouro e texto abissal", async ({ page }) => {
      const resposta = await page.goto(caminho);
      expect(resposta?.status()).toBe(200);

      const cta = page.locator(".cta:not(.consentimento-aceitar)").first(); // o banner vem antes no DOM
      await expect(cta).toBeVisible();
      await expect(cta, "fundo do CTA").toHaveCSS("background-color", OURO);
      await expect(cta, "texto do CTA").toHaveCSS("color", ABISSAL);
    });
  });
}

test.describe("banner de consentimento", () => {
  test("botão de aceitar continua jade", async ({ page }) => {
    await page.goto("/");
    const aceitar = page.locator(".consentimento-aceitar");
    // O banner só aparece depois da hidratação (lê o localStorage num efeito); contexto novo do
    // Playwright não tem escolha gravada, então ele TEM de aparecer. Avaliar antes pulava o teste por engano.
    await aguardarHidratacao(page);
    await expect(aceitar).toBeVisible();
    await expect(aceitar, "fundo do aceitar").toHaveCSS("background-color", JADE);
  });
});
