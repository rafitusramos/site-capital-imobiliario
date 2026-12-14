import { afterEach, describe, expect, test, vi } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ERRO_SEM_ACESSO_CRM } from "@/lib/admin/auth";
import * as modulo from "@/app/actions/admin-simulacao";
import { simulacaoPendenteDoLead, urlDownloadSimulacao } from "@/app/actions/admin-simulacao";

const LEAD = "11111111-1111-4111-8111-111111111111";

function montar() {
  const falso = criarSupabaseFalso();
  vi.mocked(createClient).mockResolvedValue(falso.cliente as never);
  falso.definirUsuario({ id: "user-1" });
  return falso;
}

afterEach(() => vi.clearAllMocks());

describe("conta logada sem perfil (fora da equipe)", () => {
  const acoes: Array<[string, () => Promise<unknown>]> = [
    ["urlDownloadSimulacao", () => urlDownloadSimulacao(LEAD)],
    ["simulacaoPendenteDoLead", () => simulacaoPendenteDoLead(LEAD)],
  ];

  test("a lista cobre todas as ações exportadas", () => {
    const exportadas = Object.keys(modulo).filter((k) => typeof (modulo as Record<string, unknown>)[k] === "function");
    expect(acoes.map(([nome]) => nome).sort()).toEqual(exportadas.sort());
  });

  test.each(acoes)("%s é barrada sem tocar em tabela de CRM", async (_nome, chamar) => {
    const falso = montar();
    falso.definirPapel(null);
    expect(await chamar()).toMatchObject({ sucesso: false, erro: ERRO_SEM_ACESSO_CRM });
    expect(falso.chamadas.filter((c) => c.tabela !== "profiles")).toEqual([]);
  });
});

describe("simulacaoPendenteDoLead", () => {
  test("sem sessão devolve erro de sessão", async () => {
    montar().definirUsuario(null);
    expect(await simulacaoPendenteDoLead(LEAD)).toMatchObject({ sucesso: false });
  });

  test("id que não é uuid é recusado sem consultar o banco", async () => {
    const falso = montar();
    expect(await simulacaoPendenteDoLead("x")).toMatchObject({ sucesso: false });
    expect(falso.chamadas.filter((c) => c.tabela !== "profiles")).toEqual([]);
  });

  test("devolve a mais recente que ainda não foi enviada (anexada, falha ou sem chave)", async () => {
    const falso = montar();
    falso.programarResposta("crm_simulacoes", "select", {
      data: { id: "sim-9", created_at: "2026-11-09T12:00:00+00:00" },
      error: null,
    });

    const r = await simulacaoPendenteDoLead(LEAD);

    expect(r).toEqual({ sucesso: true, simulacao: { id: "sim-9", anexadaEm: "2026-11-09T12:00:00+00:00" } });
    const filtros = falso.chamadas.find((c) => c.tabela === "crm_simulacoes")!.filtros;
    expect(filtros).toEqual(
      expect.arrayContaining([
        { metodo: "eq", args: ["lead_id", LEAD] },
        { metodo: "neq", args: ["email_status", "enviado"] },
        { metodo: "order", args: ["created_at", { ascending: false }] },
        { metodo: "limit", args: [1] },
      ]),
    );
  });

  test("sem simulação pendente devolve null (o diálogo pede o PDF)", async () => {
    const falso = montar();
    falso.programarResposta("crm_simulacoes", "select", { data: null, error: null });
    expect(await simulacaoPendenteDoLead(LEAD)).toEqual({ sucesso: true, simulacao: null });
  });

  test("falha na leitura não quebra o diálogo: console.error e cai em 'sem simulação'", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const falso = montar();
    falso.programarResposta("crm_simulacoes", "select", { data: null, error: { message: "boom" } });
    expect(await simulacaoPendenteDoLead(LEAD)).toEqual({ sucesso: true, simulacao: null });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("urlDownloadSimulacao", () => {
  const SIM = "22222222-2222-4222-8222-222222222222";
  const LINHA = { storage_path: `${LEAD}/x.pdf`, lead_id: LEAD };

  function assinador(resposta: { data: { signedUrl: string } | null; error: unknown } | Error) {
    const createSignedUrl = vi.fn(async () => {
      if (resposta instanceof Error) throw resposta;
      return resposta;
    });
    const from = vi.fn(() => ({ createSignedUrl }));
    vi.mocked(createAdminClient).mockReturnValue({ storage: { from } } as never);
    return { createSignedUrl, from };
  }

  test("sem sessão devolve erro de sessão", async () => {
    montar().definirUsuario(null);
    expect(await urlDownloadSimulacao(SIM)).toMatchObject({ sucesso: false });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  test("id que não é uuid é recusado sem consultar o banco nem assinar", async () => {
    const falso = montar();
    expect(await urlDownloadSimulacao("x")).toEqual({ sucesso: false, erro: "Simulação inválida." });
    expect(falso.chamadas.filter((c) => c.tabela !== "profiles")).toEqual([]);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  test("assina o PDF do bucket privado por 60 s, com o protocolo no nome do download", async () => {
    const falso = montar();
    falso.programarResposta("crm_simulacoes", "select", { data: LINHA, error: null });
    falso.programarResposta("leads", "select", { data: { protocolo: "RT-2026-0042" }, error: null });
    const { createSignedUrl, from } = assinador({ data: { signedUrl: "https://x.supabase.co/assinada" }, error: null });

    expect(await urlDownloadSimulacao(SIM)).toEqual({ sucesso: true, url: "https://x.supabase.co/assinada" });

    expect(from).toHaveBeenCalledWith("crm-simulacoes");
    expect(createSignedUrl).toHaveBeenCalledWith(LINHA.storage_path, 60, { download: "Simulacao-RT-RT-2026-0042.pdf" });
    // A linha é lida com o cliente de cookies (a RLS decide), filtrando pelo id pedido.
    expect(falso.chamadas.find((c) => c.tabela === "crm_simulacoes")!.filtros).toContainEqual({ metodo: "eq", args: ["id", SIM] });
  });

  test("lead sem protocolo: baixa com o nome do arquivo gravado", async () => {
    const falso = montar();
    falso.programarResposta("crm_simulacoes", "select", { data: LINHA, error: null });
    falso.programarResposta("leads", "select", { data: { protocolo: null }, error: null });
    const { createSignedUrl } = assinador({ data: { signedUrl: "https://x/u" }, error: null });
    await urlDownloadSimulacao(SIM);
    expect(createSignedUrl).toHaveBeenCalledWith(LINHA.storage_path, 60, { download: true });
  });

  test("simulação que a RLS não mostra (ou inexistente) responde 'não encontrada' e não assina", async () => {
    const falso = montar();
    falso.programarResposta("crm_simulacoes", "select", { data: null, error: null });
    expect(await urlDownloadSimulacao(SIM)).toEqual({ sucesso: false, erro: "Simulação não encontrada." });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  test("erro ao ler a simulação: mensagem amigável e console.error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    montar().programarResposta("crm_simulacoes", "select", { data: null, error: { message: "boom" } });
    expect(await urlDownloadSimulacao(SIM)).toEqual({ sucesso: false, erro: "Não foi possível localizar a simulação." });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  test("falha ao assinar (erro ou exceção) vira mensagem amigável, registrada", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const resposta of [{ data: null, error: { message: "Object not found" } }, new Error("sem chave de serviço")]) {
      const falso = montar();
      falso.programarResposta("crm_simulacoes", "select", { data: LINHA, error: null });
      falso.programarResposta("leads", "select", { data: { protocolo: "RT-1" }, error: null });
      assinador(resposta);
      expect(await urlDownloadSimulacao(SIM)).toEqual({ sucesso: false, erro: "Não foi possível gerar o link do PDF." });
    }
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});
