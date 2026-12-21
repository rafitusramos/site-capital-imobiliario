import { expect, test } from "./apoio/trava";

// SOMENTE LEITURA. Só abre e fecha o visualizador: nunca clica no CTA "Agendar visita",
// que abriria o formulário de lead (enviar criaria lead real no banco compartilhado).

async function acharPaginaComMaquete(page: import("@playwright/test").Page): Promise<string | null> {
  await page.goto("/imoveis/");
  const links = await page
    .locator('a[href^="/imoveis/"]')
    .evaluateAll((els) => [...new Set(els.map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? ""))]);
  for (const href of links.filter((h) => /^\/imoveis\/[^/]+\/$/.test(h)).slice(0, 15)) {
    await page.goto(href);
    if ((await page.getByRole("button", { name: /Ver em 3D|Maquete 3D/ }).count()) > 0) return href;
  }
  return null;
}

test.describe("maquete 3D pública", () => {
  test("a página não baixa three antes do clique; o botão abre o diálogo e Esc fecha", async ({ page }) => {
    const pedidos: string[] = [];
    page.on("request", (r) => pedidos.push(r.url()));

    const href = await acharPaginaComMaquete(page);
    test.skip(!href, "nenhum lançamento com maquete publicada neste ambiente");

    await page.goto(href!);
    await page.waitForLoadState("networkidle");
    const chunksTres = pedidos.filter((u) => u.includes("/_next/static/") && /three/i.test(u));
    expect(chunksTres, "chunk do three baixado sem clique").toHaveLength(0);

    const botao = page.getByRole("button", { name: /Ver em 3D|Maquete 3D/ }).first();
    await botao.click();
    const dialogo = page.getByRole("dialog");
    await expect(dialogo).toBeVisible();
    await expect(dialogo.getByText("Maquete ilustrativa — medidas aproximadas")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialogo).toBeHidden();
    await expect(botao).toBeFocused();
  });
});
