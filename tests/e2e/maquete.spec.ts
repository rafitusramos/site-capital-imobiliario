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
    // Chunks de produção têm nome com hash: a prova é pelo CONTEÚDO dos JS baixados.
    const MARCA_3D = "WebGLRenderer";
    const jsCom3d: string[] = [];
    const leituras: Promise<void>[] = [];
    const erros: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") erros.push(m.text());
    });
    page.on("response", (r) => {
      if (!r.url().includes("/_next/static/") || !r.url().endsWith(".js")) return;
      leituras.push(
        r
          .text()
          .then((t) => {
            if (t.includes(MARCA_3D)) jsCom3d.push(r.url());
          })
          .catch(() => {}),
      );
    });

    const href = await acharPaginaComMaquete(page);
    test.skip(!href, "nenhum lançamento com maquete publicada neste ambiente");

    await page.goto(href!);
    await page.waitForLoadState("networkidle");
    await Promise.all(leituras);
    expect(jsCom3d, "JS do three baixado sem clique").toHaveLength(0);

    const botao = page.getByRole("button", { name: /Ver em 3D|Maquete 3D/ }).first();
    await botao.click();
    // O banner de cookies também é role="dialog": filtra pelo nome do visualizador.
    const dialogo = page.getByRole("dialog", { name: /Maquete 3D/ });
    await expect(dialogo).toBeVisible();
    await expect.poll(async () => (await Promise.all(leituras), jsCom3d.length), { message: "JS do three após o clique" }).toBeGreaterThan(0);
    await expect(dialogo.getByText("Maquete ilustrativa — medidas aproximadas")).toBeVisible();
    await expect(dialogo.locator("canvas").first()).toBeVisible();
    expect(
      erros.filter((e) => /Content Security Policy|CSP|WebGL/i.test(e)),
      "erro de CSP/WebGL no console",
    ).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(dialogo).toBeHidden();
    await expect(botao).toBeFocused();
  });
});
