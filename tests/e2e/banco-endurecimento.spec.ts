import { existsSync, readFileSync } from "node:fs";
import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./apoio/trava";
import { abrirAdmin, ESTADO_ADMIN, test as testeAdmin } from "./apoio/admin";
import { lerJsonLd, metaContent } from "./apoio/pagina";
import { ListagemImoveisPage } from "./paginas/listagem-imoveis.page";

/*
 * Smoke do PR #113 (migration 042, endurecimento do banco). SOMENTE LEITURA.
 *
 * - (a), (b) e (e) devem passar ANTES e DEPOIS da 042: provam que revogar grants e
 *   trocar as policies de SELECT do storage nao quebrou imagem publica nem o admin.
 * - (c) afirma o comportamento POS-042 (listagem anonima do bucket negada). Antes do
 *   merge ele FALHA de proposito: e o vermelho do TDD. Passou a verde = 042 aplicada.
 * - (d) (RPC anonimo de lead recusado) NAO e chamado aqui: chamar `criar_lead_imovel`
 *   ou `registrar_tentativa_lead` escreveria no banco de producao. Conferir grants no catalogo.
 *
 * O POST em /storage/v1/object/list/<bucket> e uma LEITURA (so lista nomes).
 */

function lerEnvLocal(): Record<string, string> {
  const saida: Record<string, string> = {};
  if (!existsSync(".env.local")) return saida;
  for (const linha of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^\s*(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_ANON_KEY)\s*=\s*(.*?)\s*$/.exec(linha);
    if (m) saida[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return saida;
}

const ENV = lerEnvLocal();
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ENV.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ENV.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/** GET direto na URL original do storage: 200 e content-type de imagem. */
async function esperarImagemPublica(request: APIRequestContext, url: string) {
  const resposta = await request.get(url);
  expect(resposta.status(), `GET ${url}`).toBe(200);
  expect(resposta.headers()["content-type"] ?? "", `content-type de ${url}`).toMatch(/^image\//);
}

test.describe("storage publico continua servindo imagem (a, b)", () => {
  test.describe.configure({ timeout: 60_000 });

  test("(a) imovel publicado: original do Supabase e /_next/image respondem 200", async ({ page, request }) => {
    const listagem = new ListagemImoveisPage(page);
    await listagem.goto();
    const hrefs = await listagem.hrefs();
    test.skip(hrefs.length === 0, "nenhum imovel publicado");

    const resposta = await page.goto(hrefs[0]);
    expect(resposta?.status()).toBe(200);

    // og:image e a URL original do bucket (nunca /_next/image, ver CLAUDE.md).
    const og = await metaContent(page, 'meta[property="og:image"]');
    const nos = await lerJsonLd(page);
    const daJsonLd = nos.flatMap((n) => {
      const img = n["image"];
      return (Array.isArray(img) ? img : img ? [img] : []).filter((x): x is string => typeof x === "string");
    });
    const original = [og, ...daJsonLd].find((u) => u.includes("/storage/v1/object/public/imovel-images/"));
    expect(original, "URL do bucket imovel-images em og:image ou JSON-LD").toBeTruthy();
    await esperarImagemPublica(request, original as string);

    // As fotos renderizadas passam pelo otimizador: cada /_next/image deve dar 200.
    const srcs = await page
      .locator('img[src*="/_next/image"]')
      .evaluateAll((els) => els.slice(0, 3).map((e) => (e as HTMLImageElement).src));
    expect(srcs.length, "ao menos uma foto via /_next/image").toBeGreaterThan(0);
    for (const src of srcs) {
      const r = await request.get(src);
      expect(r.status(), `GET ${src}`).toBe(200);
      expect(r.headers()["content-type"] ?? "").toMatch(/^image\//);
    }
  });

  test("(b) artigo com capa: URL do bucket blog-images responde 200", async ({ page, request }) => {
    const html = await (await request.get("/blog/")).text();
    // O HTML do RSC traz URLs dentro de strings JSON escapadas: a barra invertida encerra a URL.
    const capas = [
      ...new Set(
        [...html.matchAll(/https:\/\/[^"'\s)\\]+\/storage\/v1\/object\/public\/blog-images\/[^"'\s)\\]+/g)].map((m) => m[0]),
      ),
    ];
    // Capas tambem chegam pelo otimizador, com a URL original codificada no query.
    const viaOtimizador = [...html.matchAll(/\/_next\/image\?url=([^&"']+)/g)]
      .map((m) => decodeURIComponent(m[1].replace(/&amp;/g, "&")))
      .filter((u) => u.includes("/storage/v1/object/public/blog-images/"));
    const candidatas = [...capas, ...viaOtimizador];
    if (candidatas.length === 0) {
      // Fallback: og:image de um artigo.
      const slug = /href="\/blog\/([a-z0-9-]+)\/"/.exec(html)?.[1];
      test.skip(!slug, "nenhum artigo na listagem");
      await page.goto(`/blog/${slug}/`);
      const og = await metaContent(page, 'meta[property="og:image"]');
      test.skip(!og.includes("/blog-images/"), "nenhum artigo com capa no bucket blog-images");
      candidatas.push(og);
    }
    await esperarImagemPublica(request, candidatas[0]);
  });
});

test.describe("listagem anonima do storage negada (c)", () => {
  test.use({ permitir: ["storage-list-anonimo"] });

  for (const bucket of ["imovel-images", "blog-images"]) {
    test(`(c) anon nao lista o bucket ${bucket} (POS-042; falha antes do merge)`, async ({ request }) => {
      test.skip(!SUPABASE_URL || !ANON_KEY, "NEXT_PUBLIC_SUPABASE_URL/ANON_KEY ausentes em .env.local");
      const resposta = await request.post(`${SUPABASE_URL}/storage/v1/object/list/${bucket}`, {
        headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, "Content-Type": "application/json" },
        data: { prefix: "", limit: 5 },
      });
      if (resposta.status() >= 400) return; // 4xx = negado
      const corpo = (await resposta.json()) as unknown;
      expect(Array.isArray(corpo) ? corpo.length : -1, `listagem anonima de ${bucket} devolveu objetos`).toBe(0);
    });
  }
});

testeAdmin.describe("admin continua enxergando imagens e listas (e)", () => {
  testeAdmin.use({ storageState: ESTADO_ADMIN });
  testeAdmin.describe.configure({ timeout: 90_000 });
  testeAdmin.beforeEach(({}, testInfo) => {
    testInfo.skip(testInfo.project.name === "mobile", "admin só roda no projeto desktop");
  });

  testeAdmin("(e) /admin/posts/ carrega a lista", async ({ page }) => {
    await abrirAdmin(page, "/admin/posts/");
    await expect(page.getByRole("link", { name: /^Editar artigo / }).first()).toBeVisible();
  });

  testeAdmin("(e) /admin/imoveis/ lista e o editor mostra a galeria (sem salvar)", async ({ page }) => {
    await abrirAdmin(page, "/admin/imoveis/");
    const editar = page.getByRole("link", { name: /^Editar imóvel / }).first();
    await expect(editar).toBeVisible();
    await editar.click();
    await expect(page).toHaveURL(/\/admin\/imoveis\/[^/]+\/?$/);

    await page.getByRole("button", { name: "Galeria", exact: true }).click();

    // Miniaturas da galeria vem do bucket publico imovel-images; precisam decodificar.
    const miniaturas = page.locator('img[src*="imovel-images"]');
    await expect(miniaturas.first()).toBeAttached({ timeout: 30_000 });
    await expect
      .poll(async () => miniaturas.evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0).length), {
        timeout: 30_000,
        message: "ao menos uma imagem da galeria do editor carregou",
      })
      .toBeGreaterThan(0);
  });
});
