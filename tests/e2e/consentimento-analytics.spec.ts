import type { Page, Request } from "@playwright/test";
import { aguardarHidratacao } from "./apoio/pagina";
import { expect, test } from "./apoio/trava";

/*
 * SOMENTE LEITURA. Consentimento opt-out (lib/consentimento.ts): as tags carregam na
 * entrada e param quando a pessoa recusa. Os domínios de analytics são SUBSTITUÍDOS por
 * respostas vazias (nada chega ao GA4/Meta de verdade, então a suíte não polui as métricas);
 * o que se observa é se o navegador TENTOU chamá-los.
 */
const CHAVE = "rt-consentimento-v1";
const GA = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net/;
const META = /connect\.facebook\.net|facebook\.com\/tr/;
const TERCEIROS = new RegExp(`${GA.source}|${META.source}`);

async function observarTerceiros(page: Page) {
  const vistas: string[] = [];
  await page.route(TERCEIROS, (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  page.on("request", (req: Request) => {
    if (TERCEIROS.test(req.url())) vistas.push(req.url());
  });
  return vistas;
}

async function guardarEscolha(page: Page, valor: "aceito" | "recusado") {
  await page.addInitScript(([chave, v]) => window.localStorage.setItem(chave, v), [CHAVE, valor]);
}

test.describe("consentimento e medição", () => {
  test("escolha 'recusado' guardada: nenhuma requisição a GA nem Meta, e sem banner", async ({ page }) => {
    const vistas = await observarTerceiros(page);
    await guardarEscolha(page, "recusado");
    await page.goto("/");
    await aguardarHidratacao(page);
    await page.waitForLoadState("networkidle");
    expect(vistas, `requisições de terceiros após recusa:\n${vistas.join("\n")}`).toEqual([]);
    await expect(page.getByRole("dialog", { name: "Preferências de cookies e privacidade" })).toHaveCount(0);
  });

  test("escolha 'aceito' guardada: GA4 e Meta só carregam no domínio de produção", async ({ page }) => {
    const vistas = await observarTerceiros(page);
    await guardarEscolha(page, "aceito");
    await page.goto("/");
    await aguardarHidratacao(page);
    await page.waitForLoadState("networkidle");
    // Em preview e localhost nenhuma tag entra (lib/analytics/ambiente.ts): a suíte não polui o GA4.
    if (new URL(page.url()).hostname !== "rtcapitalimobiliario.com.br") {
      expect(vistas, `tags de medição fora de produção:\n${vistas.join("\n")}`).toEqual([]);
      return;
    }
    const ga = vistas.filter((u) => GA.test(u));
    test.skip(ga.length === 0, "deploy sem NEXT_PUBLIC_GA4_ID/GOOGLE_ADS_ID: não há tag para carregar");
    expect(ga.some((u) => u.includes("googletagmanager.com/gtag/js")), "gtag.js pedido").toBe(true);
    const meta = vistas.filter((u) => META.test(u));
    test.info().annotations.push({ type: "meta-pixel", description: meta.length ? "carregou" : "sem NEXT_PUBLIC_META_PIXEL_ID neste deploy" });
  });

  test("primeira visita: banner aparece, Recusar avisa o gtag e a recarga não chama mais ninguém", async ({ page }) => {
    const vistas = await observarTerceiros(page);
    await page.goto("/");
    await aguardarHidratacao(page);
    const banner = page.getByRole("dialog", { name: "Preferências de cookies e privacidade" });
    await expect(banner).toBeVisible();

    await banner.getByRole("button", { name: "Recusar" }).click();
    await expect(banner).toBeHidden();
    expect(await page.evaluate((c) => window.localStorage.getItem(c), CHAVE)).toBe("recusado");

    // Se o gtag existe nesta página, o consentimento foi atualizado para "denied".
    const consent = await page.evaluate(() => {
      const fila = (window.dataLayer ?? []) as unknown[];
      return fila
        .map((a) => Array.from(a as ArrayLike<unknown>))
        .filter((a) => a[0] === "consent" && a[1] === "update");
    });
    if (consent.length > 0) {
      expect(consent.at(-1)?.[2]).toMatchObject({ analytics_storage: "denied", ad_storage: "denied" });
    }

    vistas.length = 0;
    await page.reload();
    await aguardarHidratacao(page);
    await page.waitForLoadState("networkidle");
    expect(vistas, `requisições de terceiros após recarregar recusado:\n${vistas.join("\n")}`).toEqual([]);
    await expect(banner).toHaveCount(0);
  });

  test("Aceitar grava a escolha e fecha o banner", async ({ page }) => {
    await observarTerceiros(page);
    await page.goto("/");
    await aguardarHidratacao(page);
    const banner = page.getByRole("dialog", { name: "Preferências de cookies e privacidade" });
    await expect(banner).toBeVisible();
    await banner.getByRole("button", { name: "Aceitar" }).click();
    await expect(banner).toBeHidden();
    expect(await page.evaluate((c) => window.localStorage.getItem(c), CHAVE)).toBe("aceito");
  });

  test("/admin/login/ não carrega nenhuma tag de medição", async ({ page }) => {
    const vistas = await observarTerceiros(page);
    await page.goto("/admin/login/");
    await aguardarHidratacao(page);
    await page.waitForLoadState("networkidle");
    expect(vistas).toEqual([]);
  });
});
