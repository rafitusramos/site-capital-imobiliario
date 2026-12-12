import type { APIRequestContext, Page } from "@playwright/test";
import { expect as expectBase, test as testePublico } from "./apoio/trava";
import { appendFileSync } from "node:fs";
import { abrirAdmin, abrirModalDoLead, ESTADO_ADMIN, test as testeAdmin } from "./apoio/admin";

/*
 * Endurecimento HTTP (PR #129): cabeçalhos de segurança, CSP em modo Report-Only,
 * JSON-LD seguro, envelope do lead e checagem de Origin na rota da simulação.
 *
 * SOMENTE LEITURA (ver tests/functional-tests/README.md): nenhum formulário é enviado,
 * nenhum lead é movido ou criado, nenhuma ação `anexar`/`enviar` da simulação é chamada
 * (só `previa`, que não grava nem envia e-mail).
 */

const expect = expectBase;

const CABECALHOS_ESPERADOS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "strict-transport-security": "max-age=63072000; includeSubDomains",
};

type Violacao = { diretiva: string; bloqueado: string; pagina: string; fonte: string };

/** Origem (esquema + host) de uma URL de violação; mantém o texto se não for URL. */
function origemDe(bloqueado: string): string {
  try {
    const u = new URL(bloqueado);
    return `${u.protocol}//${u.host}`;
  } catch {
    return bloqueado;
  }
}

/**
 * Registra cada `securitypolicyviolation` (estruturado, com diretiva e origem bloqueada).
 * `vercel.live` (barra de feedback que a Vercel injeta SÓ em deploy de preview) é ruído de
 * preview e fica fora da asserção; o aviso de `upgrade-insecure-requests` em Report-Only é
 * só informativo do navegador. Ambos aparecem no arquivo apontado por E2E_CSP_LOG, se definido.
 */
async function vigiarCsp(page: Page): Promise<Violacao[]> {
  const violacoes: Violacao[] = [];
  await page.exposeFunction("__relatarCsp", (diretiva: string, bloqueado: string, pagina: string, fonte: string) => {
    const v = { diretiva, bloqueado: origemDe(bloqueado), pagina, fonte };
    if (process.env.E2E_CSP_LOG) appendFileSync(process.env.E2E_CSP_LOG, JSON.stringify(v) + "\n");
    violacoes.push(v);
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      const w = window as unknown as { __relatarCsp: (a: string, b: string, c: string, d: string) => void };
      w.__relatarCsp(e.violatedDirective, e.blockedURI || "(inline)", location.pathname, e.sourceFile || "");
    });
  });
  return violacoes;
}
async function rolarAteOFim(page: Page) {
  await page.evaluate(async () => {
    const passo = Math.max(300, Math.floor(window.innerHeight * 0.7));
    for (let y = 0; y < document.body.scrollHeight + passo; y += passo) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 150));
    }
    window.scrollTo(0, 0);
  });
}

function relatar(violacoes: Violacao[]): string {
  if (violacoes.length === 0) return "nenhuma";
  const unicas = new Map<string, Violacao>();
  for (const v of violacoes) unicas.set(`${v.diretiva}|${v.bloqueado}|${v.pagina}`, v);
  return [...unicas.values()].map((v) => `- ${v.diretiva} | ${v.bloqueado} | em ${v.pagina}${v.fonte ? ` | fonte ${v.fonte}` : ""}`).join("\n");
}

async function caminhosDoSite(request: APIRequestContext) {
  const blog = await (await request.get("/blog/")).text();
  const slugArtigo = /href="\/blog\/([a-z0-9-]+)\/"/.exec(blog)?.[1];
  const imoveis = await (await request.get("/imoveis/")).text();
  const slugImovel = /href="\/imoveis\/([a-z0-9-]+)\/"/.exec(imoveis)?.[1];
  return {
    artigo: slugArtigo ? `/blog/${slugArtigo}/` : null,
    imovel: slugImovel ? `/imoveis/${slugImovel}/` : null,
  };
}

// ---------------------------------------------------------------- a. cabeçalhos
testePublico.describe("a. cabeçalhos de segurança", () => {
  testePublico("presentes e exatos nas rotas públicas e no login do admin", async ({ request }) => {
    const { artigo, imovel } = await caminhosDoSite(request);
    const rotas = ["/", "/financiamento/", artigo, imovel, "/admin/login/"].filter((r): r is string => !!r);
    for (const rota of rotas) {
      const r = await request.get(rota, { maxRedirects: 0 });
      expect(r.status(), `${rota} status`).toBeLessThan(400);
      const h = r.headers();
      for (const [nome, valor] of Object.entries(CABECALHOS_ESPERADOS)) {
        expect.soft(h[nome], `${rota} ${nome}`).toBe(valor);
      }
      expect.soft(h["x-powered-by"], `${rota} x-powered-by`).toBeUndefined();
      expect.soft(h["content-security-policy-report-only"], `${rota} CSP report-only`).toBeTruthy();
      expect.soft(h["content-security-policy"], `${rota} CSP enforcing deve estar ausente`).toBeUndefined();
    }
  });
});

testePublico("a. preview: a CSP Report-Only contém vercel.live e upgrade-insecure-requests não existe (modo report-only)", async ({ request }) => {
  const r = await request.get("/", { maxRedirects: 0 });
  const csp = r.headers()["content-security-policy-report-only"] ?? "";
  expect(csp, "CSP report-only").toBeTruthy();
  expect(csp).toContain("https://vercel.live");
  expect(csp).toContain("https://analytics.google.com");
  expect(csp).toMatch(/img-src 'self' data: blob: https:(;|$)/);
  expect(csp).not.toContain("upgrade-insecure-requests");
  // Produção não pode ser checada antes do merge: conferir no smoke pós-merge que lá NÃO há vercel.live.
});
// ---------------------------------------------------------------- b. violações de CSP (site público)
testePublico.describe("b. CSP report-only, site público", () => {
  testePublico.setTimeout(120_000);

  const rotasSimples = ["/", "/home_equity/", "/consorcio/", "/blog/", "/imoveis/", "/sobre/", "/politica-de-privacidade/"];
  for (const rota of rotasSimples) {
    testePublico(`sem violações em ${rota} (aceitando cookies)`, async ({ page }) => {
      const violacoes = await vigiarCsp(page);
      await page.goto(rota);
      const aceitar = page.getByRole("button", { name: "Aceitar" });
      if (await aceitar.isVisible().catch(() => false)) await aceitar.click();
      await rolarAteOFim(page);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      expect(violacoes, `Violações de CSP:\n${relatar(violacoes)}`).toEqual([]);
    });
  }

  testePublico("sem violações em /financiamento/ (simulador e passo 1 do formulário, sem enviar)", async ({ page }) => {
    const violacoes = await vigiarCsp(page);
    await page.goto("/financiamento/");
    const aceitar = page.getByRole("button", { name: "Aceitar" });
    if (await aceitar.isVisible().catch(() => false)) await aceitar.click();
    const sac = page.getByRole("radio", { name: "SAC", exact: true });
    const price = page.getByRole("radio", { name: "PRICE", exact: true });
    await expect(async () => {
      await price.click();
      await expect(price).toHaveAttribute("aria-checked", "true", { timeout: 1_000 });
    }).toPass();
    await sac.click();
    const painel = page.locator(".scrim.aberto .painel");
    await expect(async () => {
      await page.getByRole("button", { name: "Solicitar pré-aprovação sem custo" }).click();
      await expect(painel).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await rolarAteOFim(page);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    expect(violacoes, `Violações de CSP:\n${relatar(violacoes)}`).toEqual([]);
  });

  testePublico("sem aviso de console 'upgrade-insecure-requests ignorada' (regressão da rodada 1, corrigida)", async ({ page }) => {
    const avisos: string[] = [];
    page.on("console", (msg) => {
      if (/Content Security Policy/i.test(msg.text()) && /ignored|ignorada/i.test(msg.text())) avisos.push(`${msg.type()}: ${msg.text()}`);
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle").catch(() => undefined);
    expect(avisos, "a diretiva upgrade-insecure-requests é ignorada em Report-Only e vira console.error").toEqual([]);
  });
  testePublico("sem violações recusando cookies", async ({ page }) => {
    const violacoes = await vigiarCsp(page);
    await page.goto("/");
    const recusar = page.getByRole("button", { name: "Recusar" });
    await expect(recusar).toBeVisible();
    await recusar.click();
    await rolarAteOFim(page);
    await page.reload();
    await page.waitForLoadState("networkidle").catch(() => undefined);
    expect(violacoes, `Violações de CSP:\n${relatar(violacoes)}`).toEqual([]);
  });

  testePublico("sem violações em um artigo", async ({ page, request }) => {
    const { artigo } = await caminhosDoSite(request);
    testePublico.skip(!artigo, "nenhum artigo publicado");
    const violacoes = await vigiarCsp(page);
    await page.goto(artigo!);
    const aceitar = page.getByRole("button", { name: "Aceitar" });
    if (await aceitar.isVisible().catch(() => false)) await aceitar.click();
    await rolarAteOFim(page);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    expect(violacoes, `Violações de CSP:\n${relatar(violacoes)}`).toEqual([]);
  });

  testePublico("sem violações em um imóvel (carrossel, vídeo, mapa)", async ({ page, request }) => {
    const { imovel } = await caminhosDoSite(request);
    testePublico.skip(!imovel, "nenhum imóvel publicado");
    const violacoes = await vigiarCsp(page);
    await page.goto(imovel!);
    const aceitar = page.getByRole("button", { name: "Aceitar" });
    if (await aceitar.isVisible().catch(() => false)) await aceitar.click();
    await rolarAteOFim(page);
    await rolarAteOFim(page);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    expect(violacoes, `Violações de CSP:\n${relatar(violacoes)}`).toEqual([]);
  });
});

// ---------------------------------------------------------------- b. violações de CSP (admin)
testeAdmin.describe("b. CSP report-only, admin", () => {
  testeAdmin.use({ storageState: ESTADO_ADMIN, permitir: ["acao:carregarDetalheLead", "acao:simulacaoPendenteDoLead"] });
  testeAdmin.setTimeout(120_000);

  testeAdmin.beforeEach(({}, testInfo) => {
    testeAdmin.skip(testInfo.project.name === "mobile", "admin só no projeto desktop");
  });

  testeAdmin("CRM com modal de lead aberto", async ({ page }) => {
    const violacoes = await vigiarCsp(page);
    await abrirAdmin(page, "/admin/crm/financiamento/");
    const editar = page.getByRole("button", { name: "Editar lead" });
    if ((await editar.count()) > 0) {
      const modal = await abrirModalDoLead(page, editar.first());
      await expect(modal).toBeVisible();
    }
    await page.waitForLoadState("networkidle").catch(() => undefined);
    expect(violacoes, `Violações de CSP:\n${relatar(violacoes)}`).toEqual([]);
  });

  testeAdmin("editor de imóvel, aba Galeria (sem salvar)", async ({ page }) => {
    const violacoes = await vigiarCsp(page);
    await abrirAdmin(page, "/admin/imoveis/");
    const link = page.getByRole("link", { name: /^Editar imóvel "/ });
    testeAdmin.skip((await link.count()) === 0, "nenhum imóvel cadastrado");
    await link.first().click();
    await page.waitForLoadState("networkidle").catch(() => undefined);
    const aba = page.getByRole("tab", { name: /Galeria|Fotos/i }).or(page.getByRole("button", { name: /^(Galeria|Fotos)/i }));
    if ((await aba.count()) > 0) await aba.first().click();
    await rolarAteOFim(page);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    expect(violacoes, `Violações de CSP:\n${relatar(violacoes)}`).toEqual([]);
  });

  for (const rota of ["/admin/posts/", "/admin/parametros/", "/admin/instagram/", "/admin/whatsapp/"]) {
    testeAdmin(`sem violações em ${rota}`, async ({ page }) => {
      const violacoes = await vigiarCsp(page);
      await page.goto(rota);
      const atual = new URL(page.url()).pathname;
      testeAdmin.skip(!atual.startsWith(rota.replace(/\/$/, "")), `sem acesso a ${rota} (redirecionado para ${atual})`);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      expect(violacoes, `Violações de CSP:\n${relatar(violacoes)}`).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------- c. JSON-LD
testePublico.describe("c. JSON-LD parseável", () => {
  async function conferir(page: Page, rota: string) {
    await page.goto(rota);
    const textos = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(textos.length, `${rota} deve ter JSON-LD`).toBeGreaterThan(0);
    for (const texto of textos) {
      const bruto = JSON.parse(texto) as Record<string, unknown> | Record<string, unknown>[];
      const itens = Array.isArray(bruto) ? bruto : [bruto];
      for (const item of itens) {
        expect(item["@context"] ?? item["@graph"], `${rota} @context/@graph`).toBeTruthy();
        expect(item["@type"] ?? item["@graph"], `${rota} @type/@graph`).toBeTruthy();
      }
    }
  }
  testePublico("landing /financiamento/", async ({ page }) => conferir(page, "/financiamento/"));
  testePublico("layout (home)", async ({ page }) => conferir(page, "/"));
  testePublico("artigo", async ({ page, request }) => {
    const { artigo } = await caminhosDoSite(request);
    testePublico.skip(!artigo, "nenhum artigo");
    await conferir(page, artigo!);
  });
  testePublico("imóvel", async ({ page, request }) => {
    const { imovel } = await caminhosDoSite(request);
    testePublico.skip(!imovel, "nenhum imóvel");
    await conferir(page, imovel!);
  });
});

// ---------------------------------------------------------------- d. rota da simulação
const ROTA_SIM = "/api/admin/crm/simulacao/";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const dadosFicticios = {
  data: "27/11/2026",
  valor_imovel: 500000,
  valor_financiamento: 400000,
  renda_media: 12000,
  meses: [1, 12, 60, 360],
  bancos: [
    { nome: "Banco Teste", taxa: 10.5, cet: 11.2, custo_total: 820000, prazo: 360, indexador: "TR", sistema: "SAC", primeira: 4200, ultima: 1500, parcelas: [4200, 4000, 3000, 1500], logo: null },
  ],
};

testeAdmin.describe("d. rota da simulação e Origin", () => {
  testeAdmin.use({
    storageState: ESTADO_ADMIN,
    permitir: ["acao:carregarDetalheLead", "acao:simulacaoPendenteDoLead", "simulacao-previa", "simulacao-recusada"],
  });
  testeAdmin.setTimeout(120_000);

  testeAdmin.beforeEach(({}, testInfo) => {
    testeAdmin.skip(testInfo.project.name === "mobile", "admin só no projeto desktop");
  });

  testeAdmin("fetch do navegador (Origin real) gera o PDF: 200 application/pdf", async ({ page }) => {
    let leadId: string | null = null;
    page.on("request", (req) => {
      if (req.method() === "POST" && "next-action" in req.headers() && !leadId) {
        leadId = UUID.exec(req.postData() ?? "")?.[0] ?? null;
      }
    });
    await abrirAdmin(page, "/admin/crm/financiamento/");
    const editar = page.getByRole("button", { name: "Editar lead" });
    testeAdmin.skip((await editar.count()) === 0, "nenhum lead de financiamento visível");
    await abrirModalDoLead(page, editar.first());
    await expect.poll(() => leadId).not.toBeNull();

    const r = await page.evaluate(
      async ({ rota, leadId, dados }) => {
        const resp = await fetch(rota, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ acao: "previa", leadId, dados }),
        });
        const tipo = resp.headers.get("content-type") ?? "";
        const buf = await resp.arrayBuffer();
        const inicio = new TextDecoder("latin1").decode(buf.slice(0, 5));
        const texto = tipo.includes("json") ? new TextDecoder().decode(buf) : "<binário>";
        return { origem: location.origin, status: resp.status, tipo, inicio, tamanho: buf.byteLength, texto };
      },
      { rota: ROTA_SIM, leadId, dados: dadosFicticios },
    );
    console.log(`[sim-origin] Origin enviado=${r.origem} status=${r.status} tipo=${r.tipo} tamanho=${r.tamanho}`);
    expect(r.status, `Origin ${r.origem}; corpo: ${r.texto}`).toBe(200);
    expect(r.tipo).toContain("application/pdf");
    expect(r.inicio).toBe("%PDF-");
  });

  testeAdmin("POST com Origin de outro site responde 403", async ({ page }) => {
    const resposta = await page.request.post(ROTA_SIM, {
      headers: { Origin: "https://evil.example" },
      data: { acao: "previa", leadId: "00000000-0000-4000-8000-000000000000", dados: {} },
      maxRedirects: 0,
    });
    expect(resposta.status()).toBe(403);
    expect((await resposta.json()).erro).toMatch(/Origem/);
  });
});

testePublico.use({ permitir: ["simulacao-recusada"] });
testePublico("d. sem sessão e com Origin de outro site: 403 (Origin antes da sessão)", async ({ request }) => {
  const resposta = await request.post(ROTA_SIM, {
    headers: { Origin: "https://evil.example" },
    data: { acao: "previa", leadId: "00000000-0000-4000-8000-000000000000", dados: {} },
    maxRedirects: 0,
  });
  expect(resposta.status()).toBe(403);
});

// ---------------------------------------------------------------- e. limites do formulário público
testePublico.describe("e. limites do formulário (sem enviar)", () => {
  testePublico("nome de 300 caracteres no passo 1 de /financiamento/", async ({ page }) => {
    await page.goto("/financiamento/");
    const painel = page.locator(".scrim.aberto .painel");
    await expect(async () => {
      await page.getByRole("button", { name: "Solicitar pré-aprovação sem custo" }).click();
      await expect(painel).toBeVisible({ timeout: 1_000 });
    }).toPass();
    const campo = painel.getByLabel(/nome/i).first();
    await campo.fill("A".repeat(300));
    const maxLength = await campo.getAttribute("maxlength");
    const tamanho = (await campo.inputValue()).length;
    console.log(`[limites] campo nome: maxlength=${maxLength ?? "ausente"} valor=${tamanho} caracteres`);
    testePublico.info().annotations.push({ type: "limite-nome", description: `maxlength=${maxLength ?? "ausente"}; aceitou ${tamanho} de 300` });
    // Nada é enviado: o botão final nunca é clicado.
    expect(tamanho).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- f. maxLength dos formulários
const LIMITES = { nome: 120, email: 254, telefone: 30, cpf: 20, cidade: 80, numero: 20, cep: 12 };

async function conferirMaxLength(page: Page, campos: Record<string, number>) {
  for (const [id, limite] of Object.entries(campos)) {
    const campo = page.locator(`#${id}`);
    await expect(campo, `#${id} existe no DOM`).toHaveCount(1);
    await expect(campo, `#${id} maxlength`).toHaveAttribute("maxlength", String(limite));
  }
}
async function digitar300NoNome(page: Page, id: string) {
  const nome = page.locator(`#${id}`);
  await expect(nome).toBeVisible();
  await nome.click();
  await nome.pressSequentially("A".repeat(300), { delay: 0 });
  expect((await nome.inputValue()).length, "300 caracteres digitados no nome").toBe(LIMITES.nome);
}

testePublico.describe("f. maxLength nos formulários públicos (sem enviar)", () => {
  testePublico.setTimeout(90_000);

  testePublico("financiamento", async ({ page }) => {
    await page.goto("/financiamento/");
    const painel = page.locator(".scrim.aberto .painel");
    await expect(async () => {
      await page.getByRole("button", { name: "Solicitar pré-aprovação sem custo" }).click();
      await expect(painel).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await digitar300NoNome(page, "f-nome");
    await conferirMaxLength(page, { "f-nome": LIMITES.nome, "f-cpf": LIMITES.cpf, "f-tel": LIMITES.telefone, "f-email": LIMITES.email, "f-cidade": LIMITES.cidade });
  });

  testePublico("home equity", async ({ page }) => {
    await page.goto("/home_equity/");
    const painel = page.locator(".scrim.aberto .painel");
    await expect(async () => {
      await page.getByRole("button", { name: "Solicitar análise sem custo" }).first().click();
      await expect(painel).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await digitar300NoNome(page, "f-nome");
    await conferirMaxLength(page, { "f-nome": LIMITES.nome, "f-cpf": LIMITES.cpf, "f-tel": LIMITES.telefone, "f-email": LIMITES.email, "f-cep": LIMITES.cep, "f-num": LIMITES.numero });
  });

  testePublico("consórcio", async ({ page }) => {
    await page.goto("/consorcio/");
    const painel = page.locator(".scrim.aberto .painel");
    await expect(async () => {
      await page.locator("[data-abrir-lead]").first().click();
      await expect(painel).toBeVisible({ timeout: 1_000 });
    }).toPass();
    // O nome fica no passo 3: avança preenchendo valores válidos e clicando só em "Próximo" (nunca em "Enviar solicitação").
    const bloco = (n: number) => painel.locator(`[data-bloco="${n}"]`);
    await bloco(0).locator("#f-segmento").selectOption({ index: 1 });
    await bloco(0).locator("#f-objetivo").selectOption({ index: 1 });
    await bloco(0).locator("#f-carta").fill("300000");
    await painel.getByRole("button", { name: "Próximo" }).click();
    await bloco(1).locator("#f-prazo").selectOption({ index: 1 });
    await bloco(1).locator("#f-possui").selectOption("nao");
    await painel.getByRole("button", { name: "Próximo" }).click();
    await digitar300NoNome(page, "f-nome");
    await conferirMaxLength(page, { "f-nome": LIMITES.nome, "f-tel": LIMITES.telefone, "f-email": LIMITES.email });
  });

  testePublico("modal do imóvel", async ({ page, request }) => {
    const { imovel } = await caminhosDoSite(request);
    testePublico.skip(!imovel, "nenhum imóvel publicado");
    await page.goto(imovel!);
    const gatilho = page.locator("[data-abrir-lead]:visible").first();
    await expect(async () => {
      await gatilho.click();
      await expect(page.locator("#li-nome")).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await digitar300NoNome(page, "li-nome");
    await conferirMaxLength(page, { "li-nome": LIMITES.nome, "li-telefone": LIMITES.telefone, "li-email": LIMITES.email });
  });
});

