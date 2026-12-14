import { expect, test } from "./apoio/trava";

/*
 * Acesso anônimo ao /admin. Fica fora de admin-acesso.spec.ts de propósito: a
 * fixture de ./apoio/admin pula o arquivo inteiro quando não há usuário de QA,
 * e este bloco não precisa de login — tem de rodar em toda execução.
 * SOMENTE LEITURA: só navega.
 */
const TEXTO_NEGADO = /Sua conta não tem acesso ao painel/;

test.describe("anônimo", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("/admin/crm/ redireciona para /admin/login/", async ({ page }) => {
    await page.goto("/admin/crm/");
    await expect(page).toHaveURL(/\/admin\/login\//);
    await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
  });

  const ROTAS_PROTEGIDAS = [
    "/admin/",
    "/admin/crm/financiamento/",
    "/admin/crm/arquivados/",
    "/admin/posts/",
    "/admin/imoveis/",
    "/admin/imoveis/novo/",
    "/admin/parametros/",
    "/admin/instagram/",
    "/admin/instagram/automacoes/",
    "/admin/whatsapp/",
  ];
  for (const rota of ROTAS_PROTEGIDAS) {
    test(`${rota} sem sessão redireciona para /admin/login/ e não vaza conteúdo`, async ({ page }) => {
      await page.goto(rota);
      await expect(page).toHaveURL(/\/admin\/login\//);
      await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Navegação do painel administrativo" })).toHaveCount(0);
    });
  }

  test("/admin/login/?acesso=negado mostra o alerta", async ({ page }) => {
    await page.goto("/admin/login/?acesso=negado");
    await expect(page.getByRole("alert").filter({ hasText: TEXTO_NEGADO })).toBeVisible();
  });

  test("/admin/login/ simples não mostra alerta", async ({ page }) => {
    await page.goto("/admin/login/");
    await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
    await expect(page.getByText(TEXTO_NEGADO)).toHaveCount(0);
  });
});

