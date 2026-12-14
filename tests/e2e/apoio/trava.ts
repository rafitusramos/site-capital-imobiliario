import {
  test as base,
  expect,
  type APIRequestContext,
  type BrowserContext,
  type BrowserContextOptions,
  type TestInfo,
} from "@playwright/test";
import {
  decidir,
  lerReferenciasDeAcao,
  validarPermissoes,
  type ContextoDaTrava,
  type Permissao,
  type RequisicaoVista,
} from "./trava-regras";

/**
 * `test` e `expect` de TODO spec da suíte (público e admin). Importar de
 * "@playwright/test" direto é proibido (travado em tests/unidade/e2e-trava-importacao.test.ts).
 *
 * Trava de escrita (política em tests/functional-tests/README.md; regras em trava-regras.ts):
 *  - `context.route` aborta Server Actions e não-GET em /api/** do site (cobre `page`);
 *  - `context.request` (= `page.request`) e a fixture `request` têm post/put/patch/delete/fetch
 *    embrulhados: não-GET lança erro, salvo permissão nomeada.
 * Liberar uma leitura: `test.use({ permitir: ["acao:carregarDetalheLead"] })`.
 * O que foi recusado fica em `bloqueios` e vira annotation `trava-abortou`.
 */
export type Bloqueio = { rotulo: string; url: string; metodo: string };
/** Toda Server Action disparada pelo navegador (liberada ou abortada). */
export type AcaoServidor = { url: string; rotulo: string; bloqueada: boolean };

const MARCA = Symbol.for("rt.trava-escrita");
const NAO_LEITURA = ["post", "put", "patch", "delete", "fetch"] as const;

function proteger(api: APIRequestContext, montarCtx: () => ContextoDaTrava, bloqueios: Bloqueio[]): void {
  const alvo = api as unknown as Record<string | symbol, unknown>;
  if (alvo[MARCA]) return;
  alvo[MARCA] = true;
  for (const nome of NAO_LEITURA) {
    const original = (alvo[nome] as (...a: unknown[]) => Promise<unknown>).bind(api);
    alvo[nome] = async (url: unknown, opcoes?: Record<string, unknown>) => {
      const metodo = nome === "fetch" ? String(opcoes?.method ?? "GET") : nome.toUpperCase();
      if (typeof url !== "string") {
        throw new Error("trava de escrita: o request só aceita URL em texto (objeto Request não é inspecionável)");
      }
      const corpo =
        typeof opcoes?.data === "string"
          ? opcoes.data
          : opcoes?.data !== undefined && !Buffer.isBuffer(opcoes.data)
            ? JSON.stringify(opcoes.data)
            : null;
      const cabecalhos: Record<string, string> = {};
      for (const [k, v] of Object.entries((opcoes?.headers as Record<string, string>) ?? {})) {
        cabecalhos[k.toLowerCase()] = String(v);
      }
      const visto: RequisicaoVista = { metodo, url, cabecalhos, corpo };
      const d = decidir(visto, montarCtx());
      if (d.bloquear) {
        bloqueios.push({ rotulo: d.rotulo, url, metodo });
        throw new Error(`trava de escrita: ${metodo} ${url} recusado (${d.rotulo}). Peça a permissão nomeada em test.use({ permitir }) só se for leitura.`);
      }
      return original(url, opcoes);
    };
  }
}

type Estado = {
  baseURL: string | undefined;
  permitir: Permissao[];
  bloqueios: Bloqueio[];
  acoesServidor: AcaoServidor[];
  testInfo: TestInfo;
};

/** Instala a trava num BrowserContext (e no `context.request` dele). */
async function travarContexto(context: BrowserContext, e: Estado): Promise<void> {
  validarPermissoes(e.permitir);
  const origemSite = e.baseURL ?? "http://localhost";
  const nomes = new Map<string, string>();
  const pendentes = new Set<Promise<void>>();

  // O id da Server Action não diz o que ela faz; o nome vem do chunk do cliente
  // (`createServerReference("<id>", ..., "<nome>")`). Desconhecida = recusada.
  context.on("response", (resp) => {
    if (resp.request().resourceType() !== "script" || !resp.url().startsWith(origemSite)) return;
    const tarefa = resp
      .text()
      .then((js) => {
        for (const [id, nome] of lerReferenciasDeAcao(js)) nomes.set(id, nome);
      })
      .catch(() => undefined)
      .finally(() => pendentes.delete(tarefa));
    pendentes.add(tarefa);
  });

  const ctx = (): ContextoDaTrava => ({ origemSite, permitir: e.permitir, nomeDaAcao: (id) => nomes.get(id) });

  await context.route("**/*", async (route) => {
    const req = route.request();
    if (["GET", "HEAD", "OPTIONS"].includes(req.method())) return route.fallback();
    await Promise.allSettled([...pendentes]);
    const d = decidir(
      { metodo: req.method(), url: req.url(), cabecalhos: req.headers(), corpo: req.postData() },
      ctx(),
    );
    if ("next-action" in req.headers()) {
      e.acoesServidor.push({ url: req.url(), rotulo: d.rotulo, bloqueada: d.bloquear });
    }
    if (!d.bloquear) return route.fallback();
    e.bloqueios.push({ rotulo: d.rotulo, url: req.url(), metodo: req.method() });
    e.testInfo.annotations.push({ type: "trava-abortou", description: `${req.method()} ${req.url()} (${d.rotulo})` });
    return route.abort("blockedbyclient");
  });

  proteger(context.request, () => ({ ...ctx(), estrito: true }), e.bloqueios);
}

export const test = base.extend<{
  /** Permissões nomeadas deste spec (ver trava-regras.ts). Padrão: nenhuma. */
  permitir: Permissao[];
  /** Escritas recusadas neste teste (útil para provar que a trava agiu). */
  bloqueios: Bloqueio[];
  /** Server Actions observadas neste teste (as de leitura liberadas e as abortadas). */
  acoesServidor: AcaoServidor[];
  travaDeEscrita: void;
  /** Contexto de navegador extra JÁ travado (nunca use `browser.newContext` direto). */
  novoContexto: (opcoes?: BrowserContextOptions) => Promise<BrowserContext>;
  /** APIRequestContext extra JÁ travado (nunca use `playwright.request.newContext` direto). */
  novoRequest: (opcoes?: Record<string, unknown>) => Promise<APIRequestContext>;
}>({
  permitir: [[], { option: true }],
  // As fixtures abaixo vão em arrays `[fn, {}]`: a regra react-hooks/rules-of-hooks confunde o `use` do Playwright com um Hook
  // quando a função é o valor direto da propriedade. Reavaliar ao subir a versão do eslint-plugin-react-hooks.
  bloqueios: [
    async ({}, use) => {
      await use([]);
    },
    { scope: "test" },
  ],
  acoesServidor: [
    async ({}, use) => {
      await use([]);
    },
    { scope: "test" },
  ],

  travaDeEscrita: [
    async ({ context, baseURL, permitir, bloqueios, acoesServidor }, use, testInfo) => {
      await travarContexto(context, { baseURL, permitir, bloqueios, acoesServidor, testInfo });
      await use();
    },
    { auto: true },
  ],

  novoContexto: [
    async ({ browser, baseURL, permitir, bloqueios, acoesServidor }, use, testInfo) => {
      const abertos: BrowserContext[] = [];
      await use(async (opcoes) => {
        const ctx = await browser.newContext({ baseURL, ...opcoes });
        await travarContexto(ctx, { baseURL, permitir, bloqueios, acoesServidor, testInfo });
        abertos.push(ctx);
        return ctx;
      });
      for (const c of abertos) await c.close();
    },
    { scope: "test" },
  ],

  novoRequest: [
    async ({ playwright, baseURL, permitir, bloqueios }, use) => {
      validarPermissoes(permitir);
      const abertos: APIRequestContext[] = [];
      await use(async (opcoes) => {
        const api = await playwright.request.newContext({ baseURL, ...opcoes });
        proteger(api, () => ({ origemSite: baseURL ?? "http://localhost", permitir, estrito: true }), bloqueios);
        abertos.push(api);
        return api;
      });
      for (const a of abertos) await a.dispose();
    },
    { scope: "test" },
  ],

  request: [
    async ({ request, baseURL, permitir, bloqueios }, use) => {
      validarPermissoes(permitir);
      proteger(request, () => ({ origemSite: baseURL ?? "http://localhost", permitir, estrito: true }), bloqueios);
      await use(request);
    },
    { scope: "test" },
  ],
});

/**
 * Para `beforeAll`/`afterAll` (onde fixtures de teste não existem): APIRequestContext
 * novo, travado SEM permissão alguma, ou seja, só leitura. Quem chama faz `dispose()`.
 */
export async function requestSoLeitura(
  playwright: { request: { newContext: (o?: Record<string, unknown>) => Promise<APIRequestContext> } },
  baseURL: string | undefined,
): Promise<APIRequestContext> {
  const api = await playwright.request.newContext({ baseURL });
  proteger(api, () => ({ origemSite: baseURL ?? "http://localhost", permitir: [], estrito: true }), []);
  return api;
}

export { expect };
