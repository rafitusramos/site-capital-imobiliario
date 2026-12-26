import { expect, test } from "./apoio/trava";

// SOMENTE LEITURA. Cobre o PR da fase 2 da maquete (planta humanizada + foto por IA) pelo que é
// observável sem admin: a rota pública da maquete segue 200 e o visualizador abre; as duas rotas
// novas do admin existem e recusam GET (405) sem efeito colateral. Não faz POST: o POST sem
// credencial não tem permissão nomeada na trava e, mesmo recusado, tocaria rota que gasta Gemini.

const SLUG_GRAN_VIC = "/imoveis/gran-vic-niagara-vinhedo/";

test.describe("maquete — fase 2 (fotos por IA): site público", () => {
  test("o visualizador abre e a rota pública da maquete responde 200 com dados", async ({ page }) => {
    await page.goto(SLUG_GRAN_VIC);
    const botao = page.getByRole("button", { name: /Ver em 3D|Maquete 3D/ }).first();
    test.skip((await botao.count()) === 0, "lançamento sem maquete publicada neste ambiente");

    const respostaPromise = page.waitForResponse(
      (r) => /\/api\/imoveis\/maquete\/[^/]+\/?$/.test(new URL(r.url()).pathname) && r.request().method() === "GET",
    );
    await botao.click();
    const resposta = await respostaPromise;
    expect(resposta.status()).toBe(200);
    const corpo = await resposta.json();
    expect(JSON.stringify(corpo).length).toBeGreaterThan(50);
    await expect(page.getByRole("dialog", { name: /Maquete 3D/ }).locator("canvas").first()).toBeVisible();
  });
});

test.describe("rotas novas do admin da maquete", () => {
  for (const rota of ["/api/admin/maquete/planta-humanizada/", "/api/admin/maquete/foto-ia/"]) {
    test(`GET ${rota} não é aceito (405) e não vaza conteúdo`, async ({ request }) => {
      const resposta = await request.get(rota, { maxRedirects: 0 });
      expect(resposta.status()).toBe(405);
      expect(resposta.headers()["content-type"] ?? "").not.toContain("image");
    });
  }
});
