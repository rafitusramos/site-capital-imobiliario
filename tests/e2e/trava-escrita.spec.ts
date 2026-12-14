import { expect, test } from "./apoio/trava";
import { aguardarHidratacao } from "./apoio/pagina";

/*
 * Prova de que a trava de escrita (tests/e2e/apoio/trava.ts) funciona. NUNCA envia
 * formulário real: as sondas usam um id de Server Action inexistente e uma rota
 * /api/ inexistente. Mesmo que a trava falhasse, o servidor responderia 404 e nada
 * seria gravado; o spec falha porque a requisição CHEGARIA à rede.
 */
const ID_ACAO_FALSO = "7f".padEnd(42, "0");

test.describe("trava de escrita do navegador", () => {
  test("Server Action disparada numa página pública é abortada antes de sair do navegador", async ({
    page,
    baseURL,
    acoesServidor,
    bloqueios,
  }) => {
    await page.goto("/financiamento/");
    await aguardarHidratacao(page);
    const aoServidor: string[] = [];
    page.on("requestfinished", (r) => {
      if (r.method() === "POST" && r.url().startsWith(baseURL ?? "")) aoServidor.push(r.url()); // beacons de terceiros ficam de fora
    });

    const resultado = await page.evaluate(async (id) => {
      try {
        await fetch("/financiamento/", {
          method: "POST",
          headers: { "Next-Action": id, "Content-Type": "text/plain;charset=UTF-8" },
          body: "[]",
        });
        return "chegou";
      } catch {
        return "abortada";
      }
    }, ID_ACAO_FALSO);

    expect(resultado, "o fetch da Server Action tem de falhar no navegador").toBe("abortada");
    expect(aoServidor, "nenhum POST concluído").toEqual([]);
    expect(acoesServidor).toHaveLength(1);
    expect(acoesServidor[0]).toMatchObject({ bloqueada: true });
    expect(bloqueios.map((b) => b.rotulo).join()).toContain("acao:");
  });

  test("não-GET em /api/** do site é abortado", async ({ page, bloqueios }) => {
    await page.goto("/");
    const resultado = await page.evaluate(async () => {
      try {
        await fetch("/api/qa-trava-sonda/", { method: "POST", body: "{}" });
        return "chegou";
      } catch {
        return "abortada";
      }
    });
    expect(resultado).toBe("abortada");
    expect(bloqueios).toHaveLength(1);
    expect(bloqueios[0].rotulo).toBe("api:POST /api/qa-trava-sonda/");
  });

  test("GET em /api/** continua passando (a trava não atrapalha leitura)", async ({ page }) => {
    await page.goto("/");
    const status = await page.evaluate(async () => (await fetch("/api/qa-trava-sonda/")).status);
    expect(status).toBe(404);
  });

  test("a anotação trava-abortou fica registrada para o relatório", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => fetch("/api/qa-trava-sonda/", { method: "DELETE" }).catch(() => undefined));
    const anotacoes = test.info().annotations.filter((a) => a.type === "trava-abortou");
    expect(anotacoes).toHaveLength(1);
    expect(anotacoes[0].description).toContain("DELETE");
  });
});

test.describe("trava de escrita do request (APIRequestContext)", () => {
  test("request.post, put, patch, delete e fetch não-GET lançam, sem chegar à rede", async ({ request, bloqueios }) => {
    await expect(request.post("/api/qa-trava-sonda/", { data: {} })).rejects.toThrow(/trava de escrita/);
    await expect(request.put("/api/qa-trava-sonda/")).rejects.toThrow(/trava de escrita/);
    await expect(request.patch("/api/qa-trava-sonda/")).rejects.toThrow(/trava de escrita/);
    await expect(request.delete("/api/qa-trava-sonda/")).rejects.toThrow(/trava de escrita/);
    await expect(request.fetch("/api/qa-trava-sonda/", { method: "POST" })).rejects.toThrow(/trava de escrita/);
    expect(bloqueios).toHaveLength(5);
  });

  test("request.get e fetch GET passam", async ({ request }) => {
    expect((await request.get("/api/qa-trava-sonda/")).status()).toBe(404);
    expect((await request.fetch("/api/qa-trava-sonda/")).status()).toBe(404);
  });

  test("page.request (APIRequestContext do contexto) também é travado", async ({ page }) => {
    await expect(page.request.post("/api/qa-trava-sonda/", { data: {} })).rejects.toThrow(/trava de escrita/);
  });

  test("POST para outro host também é recusado no request", async ({ request }) => {
    await expect(request.post("https://example.invalid/qualquer", { data: {} })).rejects.toThrow(/trava de escrita/);
  });

  test("contexto extra criado por novoContexto herda a trava", async ({ novoContexto }) => {
    const ctx = await novoContexto();
    const page = await ctx.newPage();
    await page.goto("/");
    const resultado = await page.evaluate(async () => {
      try {
        await fetch("/api/qa-trava-sonda/", { method: "POST", body: "{}" });
        return "chegou";
      } catch {
        return "abortada";
      }
    });
    expect(resultado).toBe("abortada");
    await expect(ctx.request.post("/api/qa-trava-sonda/", { data: {} })).rejects.toThrow(/trava de escrita/);
  });
});

test.describe("permissões nomeadas", () => {
  test.describe("sem permissão, a rota da simulação é recusada pelo cliente", () => {
    test("POST /api/admin/crm/simulacao/ lança", async ({ request }) => {
      await expect(
        request.post("/api/admin/crm/simulacao/", { data: { acao: "previa", leadId: "00000000-0000-4000-8000-000000000000" } }),
      ).rejects.toThrow(/trava de escrita/);
    });
  });

  test.describe("com simulacao-recusada, só passa lead inexistente", () => {
    test.use({ permitir: ["simulacao-recusada"] });

    test("anônimo recebe 401 e um leadId plausível continua recusado pelo cliente", async ({ request }) => {
      const r = await request.post("/api/admin/crm/simulacao/", {
        data: { acao: "enviar", leadId: "00000000-0000-4000-8000-000000000000", dados: {} },
        maxRedirects: 0,
      });
      expect([401, 403]).toContain(r.status());
      await expect(
        request.post("/api/admin/crm/simulacao/", {
          data: { acao: "enviar", leadId: "5b0c2f4e-2b0d-4c1e-9d55-3f6a1b7c9e21", dados: {} },
        }),
      ).rejects.toThrow(/trava de escrita/);
    });
  });

  test("permissão inexistente falha cedo", async () => {
    const { validarPermissoes } = await import("./apoio/trava-regras");
    expect(() => validarPermissoes(["acao:moverLead"])).toThrow(/desconhecida/);
  });
});
