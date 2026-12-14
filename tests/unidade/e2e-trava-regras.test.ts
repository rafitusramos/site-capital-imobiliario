import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  decidir,
  lerReferenciasDeAcao,
  validarPermissoes,
  type ContextoDaTrava,
  type RequisicaoVista,
} from "../e2e/apoio/trava-regras";

/**
 * A trava de escrita da suíte E2E (tests/e2e/apoio/trava.ts) decide com estas regras puras.
 * Política: todo deploy usa o MESMO banco de produção, então a suíte é somente leitura.
 */
const ORIGEM = "https://deploy.example.vercel.app";
const ZERO = "00000000-0000-4000-8000-000000000000";
const REAL = "5b0c2f4e-2b0d-4c1e-9d55-3f6a1b7c9e21";

const ctx = (extra: Partial<ContextoDaTrava> = {}): ContextoDaTrava => ({
  origemSite: ORIGEM,
  permitir: [],
  ...extra,
});
const req = (r: Partial<RequisicaoVista>): RequisicaoVista => ({
  metodo: "POST",
  url: `${ORIGEM}/api/x/`,
  cabecalhos: {},
  corpo: null,
  ...r,
});

describe("trava E2E: leitura passa", () => {
  test.each(["GET", "HEAD", "OPTIONS", "get"])("%s nunca é bloqueado", (metodo) => {
    expect(decidir(req({ metodo }), ctx({ estrito: true })).bloquear).toBe(false);
  });
});

describe("trava E2E: Server Actions", () => {
  const acao = req({ url: `${ORIGEM}/admin/crm/`, cabecalhos: { "next-action": "abc123def456abc123" } });

  test("ação de escrita nomeada é bloqueada mesmo com permissão tentada", () => {
    const c = ctx({ nomeDaAcao: () => "moverLead", permitir: ["acao:moverLead"] });
    expect(decidir(acao, c)).toEqual({ bloquear: true, rotulo: "acao:moverLead" });
  });

  test("ação desconhecida é bloqueada (falha fechada)", () => {
    expect(decidir(acao, ctx()).bloquear).toBe(true);
    expect(decidir(acao, ctx()).rotulo).toMatch(/^acao:desconhecida/);
  });

  test("leitura nomeada só passa se o spec a pediu", () => {
    const nome = () => "carregarDetalheLead";
    expect(decidir(acao, ctx({ nomeDaAcao: nome })).bloquear).toBe(true);
    expect(decidir(acao, ctx({ nomeDaAcao: nome, permitir: ["acao:carregarDetalheLead"] })).bloquear).toBe(false);
  });
});

describe("trava E2E: /api/** do site", () => {
  test("não-GET em /api/ é bloqueado por padrão", () => {
    expect(decidir(req({}), ctx()).bloquear).toBe(true);
    expect(decidir(req({ metodo: "DELETE" }), ctx()).bloquear).toBe(true);
  });

  test("simulação: prévia só com simulacao-previa; enviar nunca", () => {
    const url = `${ORIGEM}/api/admin/crm/simulacao/`;
    const previa = req({ url, corpo: JSON.stringify({ acao: "previa", leadId: REAL }) });
    const enviar = req({ url, corpo: JSON.stringify({ acao: "enviar", leadId: REAL }) });
    expect(decidir(previa, ctx()).bloquear).toBe(true);
    expect(decidir(previa, ctx({ permitir: ["simulacao-previa"] })).bloquear).toBe(false);
    expect(decidir(enviar, ctx({ permitir: ["simulacao-previa"] })).bloquear).toBe(true);
  });

  test("simulacao-recusada: só lead inexistente, inválido ou corpo ilegível", () => {
    const url = `${ORIGEM}/api/admin/crm/simulacao/`;
    const c = ctx({ permitir: ["simulacao-recusada"] });
    const corpo = (leadId: string, acao = "enviar") => JSON.stringify({ acao, leadId });
    expect(decidir(req({ url, corpo: corpo(ZERO) }), c).bloquear).toBe(false);
    expect(decidir(req({ url, corpo: corpo("nao-e-uuid") }), c).bloquear).toBe(false);
    expect(decidir(req({ url, corpo: "{nao e json" }), c).bloquear).toBe(false);
    expect(decidir(req({ url, corpo: corpo(REAL) }), c).bloquear).toBe(true);
    expect(decidir(req({ url, corpo: corpo(REAL, "previa") }), c).bloquear).toBe(true);
  });

  test("webhook e disparador só com api-recusa-sem-credencial", () => {
    for (const rota of ["/api/meta/webhook/", "/api/meta/disparar/"]) {
      const r = req({ url: `${ORIGEM}${rota}` });
      expect(decidir(r, ctx()).bloquear).toBe(true);
      expect(decidir(r, ctx({ permitir: ["api-recusa-sem-credencial"] })).bloquear).toBe(false);
    }
  });

  test("a permissão de uma rota não libera outra", () => {
    const c = ctx({ permitir: ["api-recusa-sem-credencial", "simulacao-previa"] });
    expect(decidir(req({ url: `${ORIGEM}/api/admin/qualquer/` }), c).bloquear).toBe(true);
  });
});

describe("trava E2E: fora do site", () => {
  const externo = req({ url: "https://abc.supabase.co/rest/v1/leads" });

  test("no navegador (contexto) terceiros ficam de fora da regra", () => {
    expect(decidir(externo, ctx()).bloquear).toBe(false);
  });

  test("no APIRequestContext (estrito) qualquer não-GET é avaliado", () => {
    expect(decidir(externo, ctx({ estrito: true })).bloquear).toBe(true);
  });

  test("listagem de storage só com storage-list-anonimo", () => {
    const lista = req({ url: "https://abc.supabase.co/storage/v1/object/list/blog-images" });
    expect(decidir(lista, ctx({ estrito: true })).bloquear).toBe(true);
    expect(decidir(lista, ctx({ estrito: true, permitir: ["storage-list-anonimo"] })).bloquear).toBe(false);
  });
});

describe("trava E2E: permissões e nomes de ação", () => {
  test("permissão desconhecida lança", () => {
    expect(() => validarPermissoes(["acao:moverLead"])).toThrow(/desconhecida/);
    expect(() => validarPermissoes(["qualquer"])).toThrow(/desconhecida/);
    expect(() => validarPermissoes(["acao:carregarDetalheLead", "simulacao-previa"])).not.toThrow();
  });

  test("lê id e nome de createServerReference nos chunks do cliente", () => {
    const js =
      'x=(0,r.createServerReference)("606954d08fb68cb646b49c80ebda6b5f2e23d38cd8",r.callServer,void 0,r.findSourceMapURL,"publicarImovel");' +
      'y=(0,s.createServerReference)("40c0c6dd9285ab4bb2470ccbccebd131e20559c93a",s.callServer,void 0,s.findSourceMapURL,"salvarImovel")';
    const mapa = lerReferenciasDeAcao(js);
    expect(mapa.get("606954d08fb68cb646b49c80ebda6b5f2e23d38cd8")).toBe("publicarImovel");
    expect(mapa.get("40c0c6dd9285ab4bb2470ccbccebd131e20559c93a")).toBe("salvarImovel");
  });
});

describe("trava E2E: todo spec importa test/expect da trava", () => {
  const pasta = join(process.cwd(), "tests", "e2e");
  const specs = readdirSync(pasta).filter((f) => f.endsWith(".spec.ts"));

  test.each(specs)("%s não usa test/expect cru de @playwright/test nem cria contexto à mão", (arquivo) => {
    const src = readFileSync(join(pasta, arquivo), "utf8");
    const importaValor = [...src.matchAll(/import\s+(?!type\b)\{([^}]*)\}\s+from\s+"@playwright\/test"/g)].filter((m) =>
      /\b(test|expect)\b/.test(m[1]),
    );
    expect(importaValor, "importe { test, expect } de ./apoio/trava (ou ./apoio/admin)").toEqual([]);
    expect(src, "use as fixtures novoContexto/novoRequest/requestSoLeitura").not.toMatch(/\.newContext\(/);
  });

  test("há specs", () => {
    expect(specs.length).toBeGreaterThan(10);
  });
});
