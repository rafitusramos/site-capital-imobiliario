import { abrirAdmin, ESTADO_ADMIN, expect, test } from "./apoio/admin";
import { AdminListaPage } from "./paginas/admin.page";

/*
 * SOMENTE LEITURA — todo deploy usa o MESMO banco de produção.
 * Abre a edição de um lançamento e o editor da maquete, mas NUNCA clica em
 * "Gerar maquete", "Gerar de novo", "Salvar rascunho", "Publicar" nem "Excluir".
 */
test.use({ storageState: ESTADO_ADMIN });

test.describe("/admin/imoveis/<id>/maquete/<tipologia> — editor 2D + 3D", () => {
  test("a aba Tipologias oferece o link da maquete e o editor abre planta e canvas", async ({ page, acoesServidor }) => {
    await abrirAdmin(page, "/admin/imoveis/");
    const lista = new AdminListaPage(page, "imoveis");
    test.skip((await lista.linksEditar.count()) === 0, "nenhum imóvel cadastrado");
    await lista.linksEditar.first().click();

    const aba = page.getByRole("button", { name: "Tipologias", exact: true });
    test.skip((await aba.count()) === 0, "o primeiro imóvel é pronto (sem aba Tipologias)");
    await aba.click();

    const link = page.getByRole("link", { name: /^(Criar|Editar) maquete 3D$/ }).first();
    test.skip((await link.count()) === 0, "nenhuma tipologia salva com planta, ou a migration 044 ainda não foi aplicada (então a UI de maquete fica oculta)");
    const rotulo = (await link.textContent()) ?? "";
    await expect(link).toBeVisible();
    await link.click();

    await expect(page.getByRole("heading", { name: "Maquete 3D", level: 1 })).toBeVisible();
    if (/^Criar/.test(rotulo)) {
      // Sem maquete: só confere o estado vazio; gerar chama o Gemini e grava no banco.
      await expect(page.getByRole("button", { name: "Gerar maquete com IA" })).toBeVisible();
    } else {
      await expect(page.getByRole("group", { name: "Planta 2D da maquete" })).toBeVisible();
      await expect(page.getByLabel("Pré-visualização 3D da maquete").locator("canvas")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("button", { name: "Publicar" }).or(page.getByRole("button", { name: "Despublicar" }))).toBeVisible();
    }
    expect(acoesServidor, "nenhuma Server Action deve ser disparada").toEqual([]);
  });
});
