import { afterEach, describe, expect, test, vi } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

// Os ramos de resposta da rota (413/400/404/500/502, no-store). O serviço é trocado por
// dublês: o que está em teste aqui é a rota, não a geração do PDF. `ErroSimulacao` fica real.
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/simulacao/pdf", () => ({ gerarPdfSimulacao: vi.fn() }));
vi.mock("@/lib/email/notificar", () => ({ dependenciasEmailDoAmbiente: vi.fn() }));
vi.mock("@/lib/simulacao/servico", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/simulacao/servico")>()),
  executarSimulacao: vi.fn(),
  obterPdfAnexado: vi.fn(),
  enviarSimulacaoAnexada: vi.fn(),
}));

import { createClient } from "@/lib/supabase/server";
import { POST } from "@/app/api/admin/crm/simulacao/route";
import { ErroSimulacao, enviarSimulacaoAnexada, executarSimulacao, obterPdfAnexado } from "@/lib/simulacao/servico";
import { ERRO_SESSAO_EXPIRADA } from "@/lib/admin/auth";
import { LIMITE_CORPO_BYTES } from "@/lib/simulacao/schema";

const LEAD_ID = "11111111-1111-4111-8111-111111111111";
const SIM_ID = "22222222-2222-4222-8222-222222222222";
const URL_ROTA = "https://site.test/api/admin/crm/simulacao/";
const LEAD = { id: LEAD_ID, tipo: "financiamento", nome: "Maria", email: "maria@example.com", telefone: "19", protocolo: "RT-1" };

const DADOS = {
  data: "",
  valor_imovel: 400000,
  valor_financiamento: 260000,
  renda_media: null,
  meses: [1],
  bancos: [
    { nome: "Banco", taxa: 12, cet: 13, custo_total: 1, prazo: 420, indexador: "TR", sistema: "SAC", primeira: 1, ultima: 1, parcelas: [1], logo: null },
  ],
};

const pedido = (corpo: unknown, extras: RequestInit = {}) =>
  new Request(URL_ROTA, { method: "POST", body: typeof corpo === "string" ? corpo : JSON.stringify(corpo), ...extras });
const obter = () => ({ acao: "obter", leadId: LEAD_ID, simulacaoId: SIM_ID });

function montar(opcoes: { lead?: unknown; erroLead?: unknown; semUsuario?: boolean } = {}) {
  const falso = criarSupabaseFalso();
  falso.definirUsuario(opcoes.semUsuario ? null : { id: "u1" });
  vi.mocked(createClient).mockResolvedValue(falso.cliente as never);
  if (!opcoes.semUsuario) {
    falso.programarResposta("leads", "select", {
      data: "lead" in opcoes ? opcoes.lead : LEAD,
      error: opcoes.erroLead ?? null,
    });
  }
  return falso;
}

const semCache = (r: Response) => expect(r.headers.get("Cache-Control")).toBe("no-store");

afterEach(() => vi.clearAllMocks());

describe("POST /api/admin/crm/simulacao/ — limites e validação", () => {
  test("Content-Length declarado acima do limite responde 413 sem ler o corpo nem o lead", async () => {
    const falso = montar();
    const r = await POST(pedido(obter(), { headers: { "content-length": String(LIMITE_CORPO_BYTES + 1) } }));
    expect(r.status).toBe(413);
    expect(await r.json()).toEqual({ erro: "Dados grandes demais." });
    semCache(r);
    expect(falso.chamadas.filter((c) => c.tabela === "leads")).toEqual([]);
  });

  test("corpo que não é JSON responde 400", async () => {
    montar();
    const r = await POST(pedido("isto não é json"));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ erro: "Corpo inválido." });
    semCache(r);
  });

  test.each([
    ["ação desconhecida", { acao: "apagar", leadId: LEAD_ID }],
    ["leadId que não é uuid", { acao: "obter", leadId: "x", simulacaoId: SIM_ID }],
    ["prévia sem dados", { acao: "previa", leadId: LEAD_ID }],
    ["dados com lista de bancos vazia", { acao: "previa", leadId: LEAD_ID, dados: { ...DADOS, bancos: [] } }],
  ])("%s responde 400 sem ler o lead", async (_nome, corpo) => {
    const falso = montar();
    const r = await POST(pedido(corpo));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ erro: "Dados da simulação inválidos." });
    semCache(r);
    expect(falso.chamadas.filter((c) => c.tabela === "leads")).toEqual([]);
  });
});

describe("POST /api/admin/crm/simulacao/ — lead", () => {
  test("lead que não é financiamento responde 400 e o serviço não é chamado", async () => {
    montar({ lead: { ...LEAD, tipo: "home-equity" } });
    const r = await POST(pedido(obter()));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ erro: "A simulação só vale para leads de financiamento." });
    semCache(r);
    expect(obterPdfAnexado).not.toHaveBeenCalled();
  });

  test("lead invisível para a RLS (ou inexistente) responde 404", async () => {
    montar({ lead: null });
    const r = await POST(pedido(obter()));
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ erro: "Lead não encontrado." });
    semCache(r);
  });

  test("erro ao ler o lead responde 500, com console.error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    montar({ lead: null, erroLead: { message: "boom" } });
    const r = await POST(pedido(obter()));
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ erro: "Não foi possível localizar o lead." });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  test("falha ao confirmar o perfil (não é falta de acesso) responde 500", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const falso = criarSupabaseFalso();
    falso.definirUsuario({ id: "u1" });
    falso.programarResposta("profiles", "select", { data: null, error: { message: "timeout" } });
    vi.mocked(createClient).mockResolvedValue(falso.cliente as never);
    const r = await POST(pedido(obter()));
    expect(r.status).toBe(500);
    semCache(r);
    log.mockRestore();
  });

  test("sem sessão responde 401 com no-store", async () => {
    montar({ semUsuario: true });
    const r = await POST(pedido(obter()));
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ erro: ERRO_SESSAO_EXPIRADA });
    semCache(r);
  });

  test("Origin de outro site responde 403 com no-store", async () => {
    const r = await POST(pedido(obter(), { headers: { origin: "https://evil.example.com" } }));
    expect(r.status).toBe(403);
    semCache(r);
  });

  test("Origin ilegível é tratada como de outro site (403)", async () => {
    const r = await POST(pedido(obter(), { headers: { origin: "isto-nao-e-url" } }));
    expect(r.status).toBe(403);
  });
});

describe("POST /api/admin/crm/simulacao/ — ações", () => {
  test("prévia devolve o PDF inline, sem cache", async () => {
    montar();
    vi.mocked(executarSimulacao).mockResolvedValue({ acao: "previa", pdf: Buffer.from("%PDF"), nomeArquivo: "Simulacao-RT-RT-1.pdf" });
    const r = await POST(pedido({ acao: "previa", leadId: LEAD_ID, dados: DADOS }));
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/pdf");
    expect(r.headers.get("Content-Disposition")).toBe('inline; filename="Simulacao-RT-RT-1.pdf"');
    semCache(r);
    expect(Buffer.from(await r.arrayBuffer()).toString()).toBe("%PDF");
    // O id do usuário vem da sessão, e o lead do banco (nunca do corpo).
    expect(vi.mocked(executarSimulacao).mock.calls[0].slice(1, 3)).toEqual(["previa", LEAD]);
    expect(vi.mocked(executarSimulacao).mock.calls[0][4]).toBe("u1");
  });

  test("anexar devolve só o id da simulação, sem cache", async () => {
    montar();
    vi.mocked(executarSimulacao).mockResolvedValue({ acao: "anexar", simulacaoId: SIM_ID, nomeArquivo: "x.pdf" });
    const r = await POST(pedido({ acao: "anexar", leadId: LEAD_ID, dados: DADOS }));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, simulacaoId: SIM_ID });
    semCache(r);
  });

  test("obter devolve o PDF gravado", async () => {
    montar();
    vi.mocked(obterPdfAnexado).mockResolvedValue({ pdf: Buffer.from("%PDF-gravado"), nomeArquivo: "g.pdf" });
    const r = await POST(pedido(obter()));
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/pdf");
    semCache(r);
  });

  test("enviar com sucesso responde ok", async () => {
    montar();
    vi.mocked(enviarSimulacaoAnexada).mockResolvedValue({ emailStatus: "enviado", erroEmail: null, simulacaoId: SIM_ID });
    const r = await POST(pedido({ acao: "enviar", leadId: LEAD_ID, simulacaoId: SIM_ID }));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, simulacaoId: SIM_ID });
    semCache(r);
  });

  test("enviar sem chave do Resend responde 502 explicando que o ambiente não está configurado", async () => {
    montar();
    vi.mocked(enviarSimulacaoAnexada).mockResolvedValue({ emailStatus: "sem-chave", erroEmail: null, simulacaoId: SIM_ID });
    const r = await POST(pedido({ acao: "enviar", leadId: LEAD_ID, simulacaoId: SIM_ID }));
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ ok: false, erro: "O envio de e-mail não está configurado neste ambiente." });
    semCache(r);
  });

  test("enviar com falha do provedor responde 502 pedindo nova tentativa", async () => {
    montar();
    vi.mocked(enviarSimulacaoAnexada).mockResolvedValue({ emailStatus: "falhou", erroEmail: "domínio", simulacaoId: SIM_ID });
    const r = await POST(pedido({ acao: "enviar", leadId: LEAD_ID, simulacaoId: SIM_ID }));
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ ok: false, erro: "O e-mail não foi enviado. Tente novamente." });
    semCache(r);
  });

  test("ErroSimulacao do serviço vira o status e a mensagem dele", async () => {
    montar();
    vi.mocked(enviarSimulacaoAnexada).mockRejectedValue(new ErroSimulacao("Esta simulação já foi enviada.", 409));
    const r = await POST(pedido({ acao: "enviar", leadId: LEAD_ID, simulacaoId: SIM_ID }));
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ erro: "Esta simulação já foi enviada." });
    semCache(r);
  });

  test("exceção inesperada responde 500 genérico, sem vazar a mensagem, e é registrada", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    montar();
    vi.mocked(obterPdfAnexado).mockRejectedValue(new Error("senha=segredo"));
    const r = await POST(pedido(obter()));
    expect(r.status).toBe(500);
    const corpo = await r.json();
    expect(corpo).toEqual({ erro: "Não foi possível processar a simulação." });
    expect(JSON.stringify(corpo)).not.toContain("segredo");
    expect(log).toHaveBeenCalled();
    semCache(r);
    log.mockRestore();
  });
});
