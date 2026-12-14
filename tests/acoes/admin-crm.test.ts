import { afterEach, describe, expect, test, vi } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/email/notificar", () => ({ dispararAvisosMudancaEtapa: vi.fn() }));
vi.mock("@/lib/simulacao/armazenar", () => ({
  caminhosDasSimulacoesDoLead: vi.fn(async () => []),
  removerArquivosDasSimulacoes: vi.fn(async () => undefined),
}));

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { dispararAvisosMudancaEtapa } from "@/lib/email/notificar";
import { caminhosDasSimulacoesDoLead, removerArquivosDasSimulacoes } from "@/lib/simulacao/armazenar";
import { ERRO_SEM_ACESSO_CRM } from "@/lib/admin/auth";
import {
  alternarFavorito,
  arquivarLead,
  atribuirResponsavel,
  atualizarLead,
  concluirLembrete,
  criarLead,
  criarTag,
  definirTags,
  editarInteracao,
  excluirInteracao,
  excluirLead,
  moverLead,
  reagendarLembrete,
  registrarInteracao,
  restaurarLead,
} from "@/app/actions/admin-crm";
import * as modulo from "@/app/actions/admin-crm";

const LEAD_1 = "11111111-1111-4111-8111-111111111111";
const LEAD_2 = "22222222-2222-4222-8222-222222222222";
const LEMBRETE_1 = "33333333-3333-4333-8333-333333333333";
const CORRETOR_1 = "44444444-4444-4444-8444-444444444444";
const INTERACAO_1 = "66666666-6666-4666-8666-666666666666";
const IMOVEL_1 = "55555555-5555-4555-8555-555555555555";

function montarSupabase() {
  const falso = criarSupabaseFalso();
  vi.mocked(createClient).mockResolvedValue(falso.cliente as never);
  return falso;
}

afterEach(() => {
  vi.clearAllMocks();
});

/** Toda action começa lendo o próprio perfil (exigirMembroCRM); "não toca no banco" é sobre o resto. */
function chamadasAlemDoPerfil(falso: ReturnType<typeof criarSupabaseFalso>) {
  return falso.chamadas.filter((c) => c.tabela !== "profiles");
}

const acoes: Array<[string, () => Promise<unknown>]> = [
  ["moverLead", () => moverLead({ leadId: LEAD_1, etapa: "criado" })],
  ["criarLead", () => criarLead({ tipo: "financiamento", dados: {} })],
  ["atualizarLead", () => atualizarLead({ leadId: LEAD_1, tipo: "financiamento" })],
  ["arquivarLead", () => arquivarLead(LEAD_1)],
  ["restaurarLead", () => restaurarLead(LEAD_1)],
  ["excluirLead", () => excluirLead(LEAD_1, "pedido do titular")],
  ["registrarInteracao", () => registrarInteracao({ leadId: LEAD_1, tipo: "nota", conteudo: "oi" })],
  ["editarInteracao", () => editarInteracao({ interacaoId: INTERACAO_1, conteudo: "novo" })],
  ["excluirInteracao", () => excluirInteracao(INTERACAO_1)],
  ["concluirLembrete", () => concluirLembrete(LEMBRETE_1)],
  ["reagendarLembrete", () => reagendarLembrete(LEMBRETE_1, "2026-01-01T00:00:00.000Z")],
  ["alternarFavorito", () => alternarFavorito(LEAD_1)],
  ["definirTags", () => definirTags(LEAD_1, [])],
  ["atribuirResponsavel", () => atribuirResponsavel(LEAD_1, null)],
  ["criarTag", () => criarTag("Urgente")],
];

test("a lista de ações cobre todas as exportadas por admin-crm.ts", () => {
  const exportadas = Object.keys(modulo).filter((k) => typeof (modulo as Record<string, unknown>)[k] === "function");
  expect(acoes.map(([nome]) => nome).sort()).toEqual(exportadas.sort());
});

describe("sessão expirada", () => {
  test.each(acoes)("%s sem usuário autenticado devolve erro de sessão", async (_nome, chamar) => {
    montarSupabase().definirUsuario(null);
    const resultado = await chamar();
    expect(resultado).toMatchObject({
      sucesso: false,
      erro: "Sessão expirada. Faça login novamente.",
    });
  });
});

describe("conta logada sem perfil (fora da equipe)", () => {
  test.each(acoes)("%s é barrada e não escreve nem chama RPC", async (_nome, chamar) => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-sem-perfil" });
    falso.definirPapel(null);

    const resultado = await chamar();

    expect(resultado).toMatchObject({ sucesso: false, erro: ERRO_SEM_ACESSO_CRM });
    expect(falso.chamadasRpc).toEqual([]);
    expect(falso.chamadas.filter((c) => c.tabela !== "profiles")).toEqual([]);
    expect(falso.chamadas.filter((c) => c.operacao && c.operacao !== "select")).toEqual([]);
  });
});

describe("moverLead", () => {
  test("dados inválidos (etapa vazia) devolve erro sem chamar o RPC", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await moverLead({ leadId: LEAD_1, etapa: "" as never });

    expect(resultado.sucesso).toBe(false);
    expect(falso.chamadasRpc).toEqual([]);
  });

  test("sucesso chama mover_lead_crm e revalida o quadro", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    // Leitura prévia do lead (para o "de" do e-mail): aqui ilegível, então nada é agendado.
    falso.programarResposta("leads", "select", { data: null, error: null });
    falso.programarRpc("mover_lead_crm", { data: { id: LEAD_1, status: "simulacao" }, error: null });

    const resultado = await moverLead({ leadId: LEAD_1, etapa: "simulacao" });

    expect(resultado).toEqual({ sucesso: true });
    const chamada = falso.chamadasRpc.find((c) => c.nome === "mover_lead_crm");
    expect(chamada?.params).toMatchObject({ p_lead_id: LEAD_1, p_etapa: "simulacao" });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
  });

  test.each([
    ["LEAD_NAO_ENCONTRADO", "Lead não encontrado."],
    ["LEAD_DESATUALIZADO", "Este lead mudou em outra aba. Atualize a página."],
    ["ETAPA_INVALIDA", "Etapa inválida para este pipeline."],
    ["MOTIVO_OBRIGATORIO", "Selecione um motivo para mover para esta etapa."],
    ["MOTIVO_OBS_OBRIGATORIA", "Descreva o motivo em pelo menos 5 caracteres."],
  ])("traduz a exceção %s do banco", async (codigo, mensagem) => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "select", { data: null, error: null });
    falso.programarRpc("mover_lead_crm", { data: null, error: { message: codigo } });

    const resultado = await moverLead({ leadId: LEAD_1, etapa: "perdido", motivo: "preco" });

    expect(resultado).toEqual({ sucesso: false, erro: mensagem });
  });

  test("erro não mapeado devolve mensagem genérica", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "select", { data: null, error: null });
    falso.programarRpc("mover_lead_crm", { data: null, error: { message: "algo_desconhecido" } });

    const resultado = await moverLead({ leadId: LEAD_1, etapa: "simulacao" });

    expect(resultado).toEqual({ sucesso: false, erro: "Não foi possível mover o lead." });
  });

  test("RPC sem erro mas sem dado devolve 'Lead não encontrado.'", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "select", { data: null, error: null });
    falso.programarRpc("mover_lead_crm", { data: null, error: null });

    const resultado = await moverLead({ leadId: LEAD_1, etapa: "simulacao" });

    expect(resultado).toEqual({ sucesso: false, erro: "Lead não encontrado." });
  });
});

describe("moverLead — e-mails", () => {
  const LEAD_ANTES = {
    id: LEAD_1,
    tipo: "financiamento",
    status: "criado",
    nome: "Maria Silva",
    email: "maria@example.com",
    telefone: "(19) 99783-4187",
    protocolo: "RT-1",
  };

  function preparar(statusAntes: string | null) {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1", email: "rafael@rt.com" });
    falso.programarResposta("leads", "select", {
      data: statusAntes ? { ...LEAD_ANTES, status: statusAntes } : null,
      error: null,
    });
    falso.programarRpc("mover_lead_crm", { data: { id: LEAD_1 }, error: null });
    const agendados: Array<() => unknown> = [];
    vi.mocked(after).mockImplementation(((cb: () => unknown) => {
      agendados.push(cb);
    }) as never);
    return { falso, agendados };
  }

  test("lê o lead ANTES do RPC e agenda os avisos em after()", async () => {
    const { falso, agendados } = preparar("criado");
    falso.programarResposta("crm_simulacoes", "select", { data: [], error: null });

    const resultado = await moverLead({ leadId: LEAD_1, etapa: "simulacao", motivo: "x", motivoObs: "y" });

    expect(resultado).toEqual({ sucesso: true });
    const idxLeitura = falso.chamadas.findIndex((c) => c.tabela === "leads" && c.operacao === "select");
    expect(idxLeitura).toBeGreaterThanOrEqual(0);
    expect(falso.chamadasRpc.find((c) => c.nome === "mover_lead_crm")).toBeDefined();
    expect(dispararAvisosMudancaEtapa).not.toHaveBeenCalled();
    expect(agendados).toHaveLength(2); // e-mails + WhatsApp

    await agendados[0]();
    expect(dispararAvisosMudancaEtapa).toHaveBeenCalledWith({
      lead: expect.objectContaining({ id: LEAD_1, tipo: "financiamento", email: "maria@example.com" }),
      de: "criado",
      para: "simulacao",
      motivo: "x",
      motivoObs: "y",
      quemMoveu: "rafael@rt.com",
    });
  });

  test("suprimirAvisoLead segue até os avisos, e o RPC continua sendo a única forma de mover", async () => {
    const { falso, agendados } = preparar("criado");

    const resultado = await moverLead({ leadId: LEAD_1, etapa: "simulacao", suprimirAvisoLead: true });

    expect(resultado).toEqual({ sucesso: true });
    expect(falso.chamadasRpc.find((c) => c.nome === "mover_lead_crm")).toBeDefined();
    await agendados[0]();
    expect(dispararAvisosMudancaEtapa).toHaveBeenCalledWith(expect.objectContaining({ suprimirAvisoLead: true }));
  });

  test("sem a opção, o aviso ao lead não é suprimido", async () => {
    const { falso, agendados } = preparar("criado");
    falso.programarResposta("crm_simulacoes", "select", { data: [], error: null });
    await moverLead({ leadId: LEAD_1, etapa: "simulacao" });
    await agendados[0]();
    const chamada = vi.mocked(dispararAvisosMudancaEtapa).mock.calls[0][0];
    expect(chamada.suprimirAvisoLead).toBeFalsy();
  });

  describe("aviso de etapa quando o lead tem simulação", () => {
    const leituras = (falso: ReturnType<typeof montarSupabase>) =>
      falso.chamadas.filter((c) => c.tabela === "crm_simulacoes");

    test("financiamento indo para simulação COM simulação anexada: o aviso ao lead é suprimido, venha de onde vier", async () => {
      const { falso, agendados } = preparar("criado");
      falso.programarResposta("crm_simulacoes", "select", { data: [{ id: "sim-1" }], error: null });

      // Sem suprimirAvisoLead no input: é o caso do "Mover sem enviar" do teste manual.
      const resultado = await moverLead({ leadId: LEAD_1, etapa: "simulacao" });

      expect(resultado).toEqual({ sucesso: true });
      expect(leituras(falso)[0].filtros).toEqual(expect.arrayContaining([{ metodo: "eq", args: ["lead_id", LEAD_1] }]));
      await agendados[0]();
      expect(dispararAvisosMudancaEtapa).toHaveBeenCalledWith(expect.objectContaining({ suprimirAvisoLead: true, para: "simulacao" }));
    });

    test("financiamento indo para simulação SEM simulação: o aviso normal segue (não suprimido)", async () => {
      const { falso, agendados } = preparar("criado");
      falso.programarResposta("crm_simulacoes", "select", { data: [], error: null });

      await moverLead({ leadId: LEAD_1, etapa: "simulacao" });

      await agendados[0]();
      expect(vi.mocked(dispararAvisosMudancaEtapa).mock.calls[0][0].suprimirAvisoLead).toBeFalsy();
    });

    test("leitura de crm_simulacoes falhando não derruba o movimento: console.error e segue como sem simulação", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const { falso, agendados } = preparar("criado");
      falso.programarResposta("crm_simulacoes", "select", { data: null, error: { message: "relation does not exist" } });

      const resultado = await moverLead({ leadId: LEAD_1, etapa: "simulacao" });

      expect(resultado).toEqual({ sucesso: true });
      expect(falso.chamadasRpc.find((c) => c.nome === "mover_lead_crm")).toBeDefined();
      expect(log).toHaveBeenCalled();
      await agendados[0]();
      expect(vi.mocked(dispararAvisosMudancaEtapa).mock.calls[0][0].suprimirAvisoLead).toBeFalsy();
      log.mockRestore();
    });

    test("outra etapa de destino não consulta simulações nem suprime", async () => {
      const { falso, agendados } = preparar("simulacao");
      await moverLead({ leadId: LEAD_1, etapa: "pre-aprovacao" });
      expect(leituras(falso)).toEqual([]);
      await agendados[0]();
      expect(vi.mocked(dispararAvisosMudancaEtapa).mock.calls[0][0].suprimirAvisoLead).toBeFalsy();
    });

    test("home equity para simulação não consulta simulações (a regra é só do financiamento)", async () => {
      const falso = montarSupabase();
      falso.definirUsuario({ id: "user-1", email: "rafael@rt.com" });
      falso.programarResposta("leads", "select", { data: { ...LEAD_ANTES, tipo: "home-equity" }, error: null });
      falso.programarRpc("mover_lead_crm", { data: { id: LEAD_1 }, error: null });
      const agendados: Array<() => unknown> = [];
      vi.mocked(after).mockImplementation(((cb: () => unknown) => {
        agendados.push(cb);
      }) as never);

      await moverLead({ leadId: LEAD_1, etapa: "simulacao" });

      expect(leituras(falso)).toEqual([]);
      await agendados[0]();
      expect(vi.mocked(dispararAvisosMudancaEtapa).mock.calls[0][0].suprimirAvisoLead).toBeFalsy();
    });
  });

  test("etapa de destino igual à atual não envia nada", async () => {
    const { agendados } = preparar("simulacao");
    await moverLead({ leadId: LEAD_1, etapa: "simulacao" });
    expect(agendados).toHaveLength(0);
  });

  test("RPC com erro não envia nada", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "select", { data: LEAD_ANTES, error: null });
    falso.programarRpc("mover_lead_crm", { data: null, error: { message: "ETAPA_INVALIDA" } });

    await moverLead({ leadId: LEAD_1, etapa: "simulacao" });

    expect(after).not.toHaveBeenCalled();
  });

  test("lead ilegível (sem leitura) ainda move, só não envia", async () => {
    const { agendados } = preparar(null);
    const resultado = await moverLead({ leadId: LEAD_1, etapa: "simulacao" });
    expect(resultado).toEqual({ sucesso: true });
    expect(agendados).toHaveLength(0);
  });

  test("falha ao agendar os avisos não faz o movimento falhar", async () => {
    const { falso } = preparar("criado");
    falso.programarResposta("crm_simulacoes", "select", { data: [], error: null });
    vi.mocked(after).mockImplementation((() => {
      throw new Error("fora do escopo");
    }) as never);
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await moverLead({ leadId: LEAD_1, etapa: "simulacao" })).toEqual({ sucesso: true });
  });
});

describe("criarLead", () => {
  function dadosMinimos() {
    return { nome: "Maria Silva", email: "maria@example.com", telefone: "(19) 99783-4187" };
  }

  test("dados inválidos devolve erro sem inserir nada", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await criarLead({ tipo: "financiamento", dados: { nome: "Jo" } });

    expect(resultado.sucesso).toBe(false);
    expect(chamadasAlemDoPerfil(falso)).toEqual([]);
  });

  test("cria o lead e a linha de detalhe (financiamento) com campos mapeados para snake_case", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "insert", {
      data: { id: "lead-novo", protocolo: "RT-2026-0001" },
      error: null,
    });
    falso.programarResposta("lead_financiamento", "insert", { data: null, error: null });

    const resultado = await criarLead({
      tipo: "financiamento",
      dados: { ...dadosMinimos(), valorImovel: 500_000, percentualEntrada: 20, prazoMeses: 360 },
    });

    expect(resultado).toEqual({ sucesso: true, id: "lead-novo", protocolo: "RT-2026-0001" });

    const chamadaLead = falso.chamadas.find((c) => c.tabela === "leads" && c.operacao === "insert");
    expect(chamadaLead).toBeDefined();
    const payloadLead = chamadaLead!.payload as Record<string, unknown>;
    expect(payloadLead.status).toBe("criado");
    expect(payloadLead.nome).toBe("Maria Silva");

    const chamadaDetalhe = falso.chamadas.find((c) => c.tabela === "lead_financiamento" && c.operacao === "insert");
    expect(chamadaDetalhe).toBeDefined();
    const payloadDetalhe = chamadaDetalhe!.payload as Record<string, unknown>;
    expect(payloadDetalhe.lead_id).toBe("lead-novo");
    expect(payloadDetalhe.valor_imovel).toBe(500_000);
    expect(payloadDetalhe.percentual_entrada).toBe(20);
    expect(payloadDetalhe.prazo_meses).toBe(360);

    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
  });

  test("tipo imóveis com imovelId grava em leads.imovel_id, não na tabela de detalhe", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "insert", { data: { id: "lead-novo", protocolo: "RT-2026-0002" }, error: null });
    falso.programarResposta("lead_imovel", "insert", { data: null, error: null });

    await criarLead({
      tipo: "imoveis",
      dados: { ...dadosMinimos(), imovelId: IMOVEL_1 },
    });

    const chamadaLead = falso.chamadas.find((c) => c.tabela === "leads" && c.operacao === "insert");
    expect((chamadaLead!.payload as Record<string, unknown>).imovel_id).toBe(IMOVEL_1);

    const chamadaDetalhe = falso.chamadas.find((c) => c.tabela === "lead_imovel" && c.operacao === "insert");
    expect((chamadaDetalhe!.payload as Record<string, unknown>).imovel_id).toBeUndefined();
  });

  test("erro ao inserir o lead devolve erro genérico e não tenta o detalhe", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "insert", { data: null, error: { message: "falha" } });

    const resultado = await criarLead({ tipo: "financiamento", dados: dadosMinimos() });

    expect(resultado).toEqual({ sucesso: false, erro: "Não foi possível criar o lead." });
    expect(falso.chamadas.some((c) => c.tabela === "lead_financiamento")).toBe(false);
  });

  test("erro ao inserir o detalhe não desfaz o lead — sucesso com aviso", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "insert", { data: { id: "lead-novo", protocolo: "RT-2026-0003" }, error: null });
    falso.programarResposta("lead_financiamento", "insert", { data: null, error: { message: "falha" } });

    const resultado = await criarLead({ tipo: "financiamento", dados: dadosMinimos() });

    expect(resultado.sucesso).toBe(true);
    expect(resultado.id).toBe("lead-novo");
    expect(resultado.erro).toMatch(/campos específicos/);
  });
});

describe("atualizarLead", () => {
  test("leadId inválido devolve erro sem consultar o banco", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await atualizarLead({ leadId: "não-é-uuid", tipo: "financiamento" });

    expect(resultado).toEqual({ sucesso: false, erro: "Lead inválido." });
    expect(chamadasAlemDoPerfil(falso)).toEqual([]);
  });

  test("atualiza dados comuns e revalida", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "update", { data: [{ id: LEAD_1 }], error: null });

    const resultado = await atualizarLead({
      leadId: LEAD_1,
      tipo: "financiamento",
      comum: { nome: "Novo Nome" },
    });

    expect(resultado).toEqual({ sucesso: true });
    const chamada = falso.chamadas.find((c) => c.tabela === "leads" && c.operacao === "update");
    expect((chamada!.payload as Record<string, unknown>).nome).toBe("Novo Nome");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
  });

  test("update comum que não casa nenhuma linha devolve erro de permissão", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "update", { data: [], error: null });

    const resultado = await atualizarLead({
      leadId: LEAD_1,
      tipo: "financiamento",
      comum: { nome: "Novo Nome" },
    });

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Lead não encontrado ou você não tem permissão para editá-lo.",
    });
  });

  // Um único UPSERT atômico (PK lead_id): cobre o lead sem linha de detalhe (caso de borda 5)
  // e o que já tem, sem a corrida do select-depois-escreve.
  test.each([
    ["financiamento", "lead_financiamento", { bancoSimulado: "Banco X" }, "banco_simulado", "Banco X"],
    ["home-equity", "lead_home_equity", { finalidade: "Capital de giro" }, "finalidade", "Capital de giro"],
    ["imoveis", "lead_imovel", { imovelDesejado: "Jabô Studio" }, "imovel_desejado", "Jabô Studio"],
    ["consorcio", "lead_consorcio", { grupo: "G-12" }, "grupo", "G-12"],
  ] as const)("origem de %s grava com um único upsert em %s (onConflict lead_id)", async (tipo, tabela, origem, coluna, valor) => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta(tabela, "upsert", { data: [{ lead_id: LEAD_1 }], error: null });

    const resultado = await atualizarLead({ leadId: LEAD_1, tipo, origem } as never);

    expect(resultado).toEqual({ sucesso: true });
    const daTabela = falso.chamadas.filter((c) => c.tabela === tabela);
    expect(daTabela).toHaveLength(1); // nada de select antes nem insert/update depois
    expect(daTabela[0]).toMatchObject({ operacao: "upsert", opcoes: { onConflict: "lead_id" } });
    expect(daTabela[0].payload).toMatchObject({ lead_id: LEAD_1, [coluna]: valor });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
  });

  test("upsert da origem que devolve zero linhas não é sucesso", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("lead_financiamento", "upsert", { data: [], error: null });

    const resultado = await atualizarLead({ leadId: LEAD_1, tipo: "financiamento", origem: { bancoSimulado: "Banco Y" } });

    expect(resultado).toEqual({ sucesso: false, erro: "Não foi possível salvar os campos específicos." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test("erro do banco no upsert da origem devolve a mensagem amigável", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("lead_financiamento", "upsert", { data: null, error: { message: "boom" } });

    const resultado = await atualizarLead({ leadId: LEAD_1, tipo: "financiamento", origem: { bancoSimulado: "Banco Y" } });

    expect(resultado).toEqual({ sucesso: false, erro: "Não foi possível salvar os campos específicos." });
  });

  test("origem inválida devolve erro sem tocar no banco", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await atualizarLead({
      leadId: LEAD_1,
      tipo: "financiamento",
      origem: { prazoMeses: 99999 },
    });

    expect(resultado.sucesso).toBe(false);
    expect(falso.chamadas.some((c) => c.tabela === "lead_financiamento")).toBe(false);
  });
});

describe("arquivarLead / restaurarLead", () => {
  test("arquivarLead grava arquivado_em/arquivado_por e revalida quadro + arquivados", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "update", { data: [{ id: LEAD_1 }], error: null });

    const resultado = await arquivarLead(LEAD_1);

    expect(resultado).toEqual({ sucesso: true });
    const chamada = falso.chamadas.find((c) => c.tabela === "leads" && c.operacao === "update");
    const payload = chamada!.payload as Record<string, unknown>;
    expect(payload.arquivado_em).toBeTruthy();
    expect(payload.arquivado_por).toBe("user-1");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/arquivados");
  });

  test("arquivarLead sem linha afetada devolve erro de permissão", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "update", { data: [], error: null });

    const resultado = await arquivarLead(LEAD_1);

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Lead não encontrado ou você não tem permissão para arquivá-lo.",
    });
  });

  test("restaurarLead limpa arquivado_em/arquivado_por", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "update", { data: [{ id: LEAD_1 }], error: null });

    const resultado = await restaurarLead(LEAD_1);

    expect(resultado).toEqual({ sucesso: true });
    const chamada = falso.chamadas.find((c) => c.tabela === "leads" && c.operacao === "update");
    const payload = chamada!.payload as Record<string, unknown>;
    expect(payload.arquivado_em).toBeNull();
    expect(payload.arquivado_por).toBeNull();
    // Marca a restauração para o arquivamento automático (migration 023) não re-arquivar o lead na noite seguinte.
    expect(typeof payload.restaurado_em).toBe("string");
    expect(Number.isNaN(Date.parse(payload.restaurado_em as string))).toBe(false);
  });

  test("arquivarLead não toca em restaurado_em", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "update", { data: [{ id: LEAD_1 }], error: null });

    await arquivarLead(LEAD_1);

    const chamada = falso.chamadas.find((c) => c.tabela === "leads" && c.operacao === "update");
    expect(chamada!.payload as Record<string, unknown>).not.toHaveProperty("restaurado_em");
  });

  test("restaurarLead sem linha afetada devolve erro de permissão", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "update", { data: [], error: null });

    const resultado = await restaurarLead(LEAD_1);

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Lead não encontrado ou você não tem permissão para restaurá-lo.",
    });
  });
});

describe("excluirLead", () => {
  test("corretor (não admin) não pode excluir", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("profiles", "select", { data: { role: "corretor" }, error: null });

    const resultado = await excluirLead(LEAD_1, "pedido do titular");

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Somente administradores podem excluir leads definitivamente.",
    });
    expect(falso.chamadas.some((c) => c.tabela === "crm_exclusoes")).toBe(false);
    expect(falso.chamadas.some((c) => c.tabela === "leads" && c.operacao === "delete")).toBe(false);
  });

  test("admin: grava crm_exclusoes ANTES do delete, e revalida quadro + arquivados", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("profiles", "select", { data: { role: "admin" }, error: null });
    falso.programarResposta("leads", "select", { data: { protocolo: "RT-2026-0009", tipo: "financiamento" }, error: null });
    falso.programarResposta("crm_exclusoes", "insert", { data: null, error: null });
    falso.programarResposta("leads", "delete", { data: [{ id: LEAD_1 }], error: null });

    const resultado = await excluirLead(LEAD_1, "pedido do titular");

    expect(resultado).toEqual({ sucesso: true });

    const indiceInsert = falso.chamadas.findIndex((c) => c.tabela === "crm_exclusoes" && c.operacao === "insert");
    const indiceDelete = falso.chamadas.findIndex((c) => c.tabela === "leads" && c.operacao === "delete");
    expect(indiceInsert).toBeGreaterThanOrEqual(0);
    expect(indiceDelete).toBeGreaterThan(indiceInsert);

    const payloadExclusao = falso.chamadas[indiceInsert].payload as Record<string, unknown>;
    expect(payloadExclusao).toMatchObject({
      protocolo: "RT-2026-0009",
      tipo: "financiamento",
      excluido_por: "admin-1",
      motivo: "pedido do titular",
    });

    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/arquivados");
  });

  test("apaga do bucket os PDFs de simulação do lead, listados ANTES do delete (cascade apaga as linhas)", async () => {
    vi.mocked(caminhosDasSimulacoesDoLead).mockResolvedValueOnce(["lead/1.pdf", "lead/2.pdf"]);
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("profiles", "select", { data: { role: "admin" }, error: null });
    falso.programarResposta("leads", "select", { data: { protocolo: "RT-2026-0009", tipo: "financiamento" }, error: null });
    falso.programarResposta("crm_exclusoes", "insert", { data: null, error: null });
    falso.programarResposta("leads", "delete", { data: [{ id: LEAD_1 }], error: null });

    expect(await excluirLead(LEAD_1, "pedido do titular")).toEqual({ sucesso: true });

    expect(caminhosDasSimulacoesDoLead).toHaveBeenCalledWith(LEAD_1);
    expect(removerArquivosDasSimulacoes).toHaveBeenCalledWith(["lead/1.pdf", "lead/2.pdf"]);
  });

  test("falha ao limpar o bucket não bloqueia a exclusão", async () => {
    vi.mocked(removerArquivosDasSimulacoes).mockRejectedValueOnce(new Error("storage fora do ar"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("profiles", "select", { data: { role: "admin" }, error: null });
    falso.programarResposta("leads", "select", { data: { protocolo: "RT-2026-0009", tipo: "financiamento" }, error: null });
    falso.programarResposta("crm_exclusoes", "insert", { data: null, error: null });
    falso.programarResposta("leads", "delete", { data: [{ id: LEAD_1 }], error: null });

    expect(await excluirLead(LEAD_1, "pedido do titular")).toEqual({ sucesso: true });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  test("se o delete falha, os PDFs ficam no bucket", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("profiles", "select", { data: { role: "admin" }, error: null });
    falso.programarResposta("leads", "select", { data: { protocolo: "RT-2026-0009", tipo: "financiamento" }, error: null });
    falso.programarResposta("crm_exclusoes", "insert", { data: null, error: null });
    falso.programarResposta("leads", "delete", { data: [], error: null });
    await excluirLead(LEAD_1, "pedido do titular");
    expect(removerArquivosDasSimulacoes).not.toHaveBeenCalled();
  });

  test("lead não encontrado devolve erro sem gravar exclusão", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("profiles", "select", { data: { role: "admin" }, error: null });
    falso.programarResposta("leads", "select", { data: null, error: null });

    const resultado = await excluirLead(LEAD_1, "pedido do titular");

    expect(resultado).toEqual({ sucesso: false, erro: "Lead não encontrado." });
    expect(falso.chamadas.some((c) => c.tabela === "crm_exclusoes")).toBe(false);
  });

  test("delete que não casa linha nenhuma devolve erro de permissão", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("profiles", "select", { data: { role: "admin" }, error: null });
    falso.programarResposta("leads", "select", { data: { protocolo: "RT-2026-0009", tipo: "financiamento" }, error: null });
    falso.programarResposta("crm_exclusoes", "insert", { data: null, error: null });
    falso.programarResposta("leads", "delete", { data: [], error: null });

    const resultado = await excluirLead(LEAD_1, "pedido do titular");

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Lead não encontrado ou você não tem permissão para excluí-lo.",
    });
  });

  test("motivo ausente, curto ou só espaços é recusado sem tocar no banco", async () => {
    for (const motivo of [undefined, "", "   ", "abc", "  ab  "]) {
      const falso = montarSupabase();
      falso.definirUsuario({ id: "admin-1" });

      const resultado = await excluirLead(LEAD_1, motivo as string);

      expect(resultado.sucesso).toBe(false);
      expect(resultado.erro).toMatch(/motivo/i);
      expect(chamadasAlemDoPerfil(falso)).toEqual([]);
    }
  });

  test("grava o motivo aparado em crm_exclusoes", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("leads", "select", { data: { protocolo: "RT-2026-0009", tipo: "financiamento" }, error: null });
    falso.programarResposta("crm_exclusoes", "insert", { data: null, error: null });
    falso.programarResposta("leads", "delete", { data: [{ id: LEAD_1 }], error: null });

    await excluirLead(LEAD_1, "  pedido do titular via e-mail  ");

    const insert = falso.chamadas.find((c) => c.tabela === "crm_exclusoes" && c.operacao === "insert");
    expect(insert?.payload).toMatchObject({ motivo: "pedido do titular via e-mail" });
  });
});

describe("editarInteracao", () => {
  test("conteúdo vazio é recusado sem tocar no banco", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await editarInteracao({ interacaoId: INTERACAO_1, conteudo: "   " });

    expect(resultado.sucesso).toBe(false);
    expect(chamadasAlemDoPerfil(falso)).toEqual([]);
  });

  test("interação inexistente (ou invisível pela RLS) devolve erro", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("lead_interacoes", "select", { data: null, error: null });

    const resultado = await editarInteracao({ interacaoId: INTERACAO_1, conteudo: "novo texto" });

    expect(resultado).toEqual({ sucesso: false, erro: "Interação não encontrada." });
    expect(falso.chamadas.some((c) => c.operacao === "update")).toBe(false);
  });

  test("outro corretor não pode editar interação alheia", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.definirPapel("corretor");
    falso.programarResposta("lead_interacoes", "select", { data: { autor_id: "outro", automatica: false }, error: null });

    const resultado = await editarInteracao({ interacaoId: INTERACAO_1, conteudo: "novo texto" });

    expect(resultado).toEqual({ sucesso: false, erro: "Só o autor ou um administrador pode alterar esta interação." });
    expect(falso.chamadas.some((c) => c.operacao === "update")).toBe(false);
  });

  test("interação automática (log do sistema) não é editável nem por admin", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("lead_interacoes", "select", { data: { autor_id: null, automatica: true }, error: null });

    const resultado = await editarInteracao({ interacaoId: INTERACAO_1, conteudo: "novo texto" });

    expect(resultado.sucesso).toBe(false);
    expect(falso.chamadas.some((c) => c.operacao === "update")).toBe(false);
  });

  test("autor edita: atualiza conteúdo e editada_em, e revalida o quadro", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.definirPapel("corretor");
    falso.programarResposta("lead_interacoes", "select", { data: { autor_id: "user-1", automatica: false }, error: null });
    falso.programarResposta("lead_interacoes", "update", { data: [{ id: INTERACAO_1 }], error: null });

    const resultado = await editarInteracao({ interacaoId: INTERACAO_1, conteudo: "  texto corrigido  " });

    expect(resultado).toEqual({ sucesso: true });
    const upd = falso.chamadas.find((c) => c.tabela === "lead_interacoes" && c.operacao === "update");
    expect(upd?.payload).toMatchObject({ conteudo: "texto corrigido" });
    expect((upd?.payload as Record<string, unknown>).editada_em).toEqual(expect.any(String));
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
  });

  test("admin edita interação de outro autor", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("lead_interacoes", "select", { data: { autor_id: "user-9", automatica: false }, error: null });
    falso.programarResposta("lead_interacoes", "update", { data: [{ id: INTERACAO_1 }], error: null });

    expect(await editarInteracao({ interacaoId: INTERACAO_1, conteudo: "texto corrigido" })).toEqual({ sucesso: true });
  });

  test("update que não casa linha (RLS) devolve erro em vez de 'salvo'", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("lead_interacoes", "select", { data: { autor_id: "admin-1", automatica: false }, error: null });
    falso.programarResposta("lead_interacoes", "update", { data: [], error: null });

    const resultado = await editarInteracao({ interacaoId: INTERACAO_1, conteudo: "texto corrigido" });

    expect(resultado.sucesso).toBe(false);
  });
});

describe("excluirInteracao", () => {
  test("id inválido é recusado", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    expect((await excluirInteracao("x")).sucesso).toBe(false);
    expect(chamadasAlemDoPerfil(falso)).toEqual([]);
  });

  test("outro corretor não pode apagar interação alheia", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.definirPapel("corretor");
    falso.programarResposta("lead_interacoes", "select", { data: { autor_id: "outro", automatica: false }, error: null });

    const resultado = await excluirInteracao(INTERACAO_1);

    expect(resultado).toEqual({ sucesso: false, erro: "Só o autor ou um administrador pode alterar esta interação." });
    expect(falso.chamadas.some((c) => c.operacao === "delete")).toBe(false);
  });

  test("interação automática não pode ser apagada", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("lead_interacoes", "select", { data: { autor_id: "admin-1", automatica: true }, error: null });

    expect((await excluirInteracao(INTERACAO_1)).sucesso).toBe(false);
    expect(falso.chamadas.some((c) => c.operacao === "delete")).toBe(false);
  });

  test("autor apaga e o quadro é revalidado", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.definirPapel("corretor");
    falso.programarResposta("lead_interacoes", "select", { data: { autor_id: "user-1", automatica: false }, error: null });
    falso.programarResposta("lead_interacoes", "delete", { data: [{ id: INTERACAO_1 }], error: null });

    expect(await excluirInteracao(INTERACAO_1)).toEqual({ sucesso: true });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
  });

  test("admin apaga interação de outro autor", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("lead_interacoes", "select", { data: { autor_id: "user-9", automatica: false }, error: null });
    falso.programarResposta("lead_interacoes", "delete", { data: [{ id: INTERACAO_1 }], error: null });

    expect(await excluirInteracao(INTERACAO_1)).toEqual({ sucesso: true });
  });

  test("delete que não casa linha devolve erro", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("lead_interacoes", "select", { data: { autor_id: "admin-1", automatica: false }, error: null });
    falso.programarResposta("lead_interacoes", "delete", { data: [], error: null });

    expect((await excluirInteracao(INTERACAO_1)).sucesso).toBe(false);
  });
});

describe("registrarInteracao", () => {
  test("conteúdo vazio devolve erro sem chamar o RPC", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await registrarInteracao({ leadId: LEAD_1, tipo: "nota", conteudo: "" });

    expect(resultado.sucesso).toBe(false);
    expect(falso.chamadasRpc).toEqual([]);
  });

  test("sucesso sem lembrete envia p_lembrete_em/p_lembrete_desc nulos", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarRpc("registrar_interacao_crm", { data: { id: "int-1" }, error: null });

    const resultado = await registrarInteracao({ leadId: LEAD_1, tipo: "ligacao", conteudo: "Cliente retornou." });

    expect(resultado).toEqual({ sucesso: true });
    const chamada = falso.chamadasRpc.find((c) => c.nome === "registrar_interacao_crm");
    expect(chamada?.params).toMatchObject({ p_lembrete_em: null, p_lembrete_desc: null });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
  });

  test("sucesso com lembrete envia data e descrição", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarRpc("registrar_interacao_crm", { data: { id: "int-2" }, error: null });
    const futuro = new Date(Date.now() + 86_400_000).toISOString();

    await registrarInteracao({
      leadId: LEAD_1,
      tipo: "ligacao",
      conteudo: "Cliente pediu retorno.",
      lembrete: { agendadoPara: futuro, descricao: "Ligar de novo" },
    });

    const chamada = falso.chamadasRpc.find((c) => c.nome === "registrar_interacao_crm");
    expect(chamada?.params).toMatchObject({ p_lembrete_em: futuro, p_lembrete_desc: "Ligar de novo" });
  });

  test("traduz LEMBRETE_DESCRICAO_OBRIGATORIA do banco", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarRpc("registrar_interacao_crm", { data: null, error: { message: "LEMBRETE_DESCRICAO_OBRIGATORIA" } });

    const resultado = await registrarInteracao({ leadId: LEAD_1, tipo: "nota", conteudo: "Nota qualquer." });

    expect(resultado).toEqual({ sucesso: false, erro: "Descreva o lembrete." });
  });

  test("RPC sem erro mas sem dado devolve erro genérico", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarRpc("registrar_interacao_crm", { data: null, error: null });

    const resultado = await registrarInteracao({ leadId: LEAD_1, tipo: "nota", conteudo: "Nota qualquer." });

    expect(resultado).toEqual({ sucesso: false, erro: "Não foi possível registrar a interação." });
  });
});

describe("concluirLembrete / reagendarLembrete", () => {
  test("concluirLembrete grava concluido/concluido_em/concluido_por", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("crm_lembretes", "update", { data: [{ id: LEMBRETE_1 }], error: null });

    const resultado = await concluirLembrete(LEMBRETE_1);

    expect(resultado).toEqual({ sucesso: true });
    const chamada = falso.chamadas.find((c) => c.tabela === "crm_lembretes" && c.operacao === "update");
    const payload = chamada!.payload as Record<string, unknown>;
    expect(payload.concluido).toBe(true);
    expect(payload.concluido_por).toBe("user-1");
  });

  test("concluirLembrete com id inválido devolve erro sem tocar no banco", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await concluirLembrete("não-é-uuid");

    expect(resultado).toEqual({ sucesso: false, erro: "Lembrete inválido." });
    expect(chamadasAlemDoPerfil(falso)).toEqual([]);
  });

  test("concluirLembrete sem linha afetada devolve erro de permissão", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("crm_lembretes", "update", { data: [], error: null });

    const resultado = await concluirLembrete(LEMBRETE_1);

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Lembrete não encontrado ou você não tem permissão para alterá-lo.",
    });
  });

  test("reagendarLembrete grava a nova data", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("crm_lembretes", "update", { data: [{ id: LEMBRETE_1 }], error: null });

    const novaData = "2026-01-01T10:00:00.000Z";
    const resultado = await reagendarLembrete(LEMBRETE_1, novaData);

    expect(resultado).toEqual({ sucesso: true });
    const chamada = falso.chamadas.find((c) => c.tabela === "crm_lembretes" && c.operacao === "update");
    expect((chamada!.payload as Record<string, unknown>).agendado_para).toBe(novaData);
  });

  test("reagendarLembrete com data em formato inválido devolve erro", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await reagendarLembrete(LEMBRETE_1, "não é uma data");

    expect(resultado.sucesso).toBe(false);
    expect(chamadasAlemDoPerfil(falso)).toEqual([]);
  });
});

describe("alternarFavorito", () => {
  test("de false para true", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "select", { data: { favorito: false }, error: null });
    falso.programarResposta("leads", "update", { data: [{ id: LEAD_1 }], error: null });

    const resultado = await alternarFavorito(LEAD_1);

    expect(resultado).toEqual({ sucesso: true });
    const chamada = falso.chamadas.find((c) => c.tabela === "leads" && c.operacao === "update");
    expect((chamada!.payload as Record<string, unknown>).favorito).toBe(true);
  });

  test("de true para false", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "select", { data: { favorito: true }, error: null });
    falso.programarResposta("leads", "update", { data: [{ id: LEAD_1 }], error: null });

    await alternarFavorito(LEAD_1);

    const chamada = falso.chamadas.find((c) => c.tabela === "leads" && c.operacao === "update");
    expect((chamada!.payload as Record<string, unknown>).favorito).toBe(false);
  });

  test("lead não encontrado (ou fora do alcance da RLS) devolve erro", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "select", { data: null, error: null });

    const resultado = await alternarFavorito(LEAD_1);

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Lead não encontrado ou você não tem permissão para acessá-lo.",
    });
  });

  test("update sem linha afetada devolve erro de permissão", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarResposta("leads", "select", { data: { favorito: false }, error: null });
    falso.programarResposta("leads", "update", { data: [], error: null });

    const resultado = await alternarFavorito(LEAD_1);

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Lead não encontrado ou você não tem permissão para alterá-lo.",
    });
  });
});

describe("definirTags", () => {
  test("mais de 8 tags devolve erro sem tocar no banco", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await definirTags(LEAD_1, ["a", "b", "c", "d", "e", "f", "g", "h", "i"]);

    expect(resultado.sucesso).toBe(false);
    expect(chamadasAlemDoPerfil(falso)).toEqual([]);
  });

  test("lead não encontrado (ou fora do alcance da RLS) devolve erro da RPC traduzido", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarRpc("definir_tags_lead", { data: null, error: { message: "LEAD_NAO_ENCONTRADO" } });

    const resultado = await definirTags(LEAD_1, ["urgente"]);

    expect(resultado).toEqual({ sucesso: false, erro: "Lead não encontrado." });
  });

  test("lista vazia chama a RPC com array vazio, sem escrita avulsa", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarRpc("definir_tags_lead", { data: null, error: null });

    const resultado = await definirTags(LEAD_1, []);

    expect(resultado).toEqual({ sucesso: true });
    expect(falso.chamadasRpc).toEqual([{ nome: "definir_tags_lead", params: { p_lead_id: LEAD_1, p_tags: [] } }]);
    expect(falso.chamadas.some((c) => c.tabela === "lead_tags")).toBe(false);
  });

  test("substitui o conjunto numa única chamada de RPC", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarRpc("definir_tags_lead", { data: null, error: null });

    const resultado = await definirTags(LEAD_1, ["urgente", "capital-de-giro"]);

    expect(resultado).toEqual({ sucesso: true });
    expect(falso.chamadasRpc).toHaveLength(1);
    expect(falso.chamadasRpc[0]).toEqual({
      nome: "definir_tags_lead",
      params: { p_lead_id: LEAD_1, p_tags: ["urgente", "capital-de-giro"] },
    });
    expect(falso.chamadas.some((c) => c.tabela === "lead_tags")).toBe(false);
  });

  test("erro da RPC devolve mensagem específica", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    falso.programarRpc("definir_tags_lead", { data: null, error: { message: "falha" } });

    const resultado = await definirTags(LEAD_1, []);

    expect(resultado).toEqual({ sucesso: false, erro: "Não foi possível atualizar as tags." });
  });
});

describe("atribuirResponsavel", () => {
  test("corretorId inválido devolve erro sem tocar no banco", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await atribuirResponsavel(LEAD_1, "não-é-uuid");

    expect(resultado.sucesso).toBe(false);
    expect(chamadasAlemDoPerfil(falso)).toEqual([]);
  });

  test("sucesso ao assumir um lead sem dono (null -> corretor)", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: CORRETOR_1 });
    falso.programarResposta("leads", "update", { data: [{ id: LEAD_1 }], error: null });

    const resultado = await atribuirResponsavel(LEAD_1, CORRETOR_1);

    expect(resultado).toEqual({ sucesso: true });
    const chamada = falso.chamadas.find((c) => c.tabela === "leads" && c.operacao === "update");
    expect((chamada!.payload as Record<string, unknown>).corretor_id).toBe(CORRETOR_1);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
  });

  test("null desatribui (largar o lead)", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("leads", "update", { data: [{ id: LEAD_1 }], error: null });

    await atribuirResponsavel(LEAD_1, null);

    const chamada = falso.chamadas.find((c) => c.tabela === "leads" && c.operacao === "update");
    expect((chamada!.payload as Record<string, unknown>).corretor_id).toBeNull();
  });

  test("traduz ATRIBUICAO_NAO_PERMITIDA (trigger trg_leads_atribuicao)", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: CORRETOR_1 });
    falso.programarResposta("leads", "update", { data: null, error: { message: "ATRIBUICAO_NAO_PERMITIDA" } });

    const resultado = await atribuirResponsavel(LEAD_1, LEAD_2);

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Você não tem permissão para reatribuir este lead.",
    });
  });

  test("update sem linha afetada (fora do alcance da RLS) devolve erro de permissão", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: CORRETOR_1 });
    falso.programarResposta("leads", "update", { data: [], error: null });

    const resultado = await atribuirResponsavel(LEAD_1, CORRETOR_1);

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Lead não encontrado ou você não tem permissão para reatribuí-lo.",
    });
  });
});

describe("criarTag", () => {
  test("label curto demais devolve erro sem tocar no banco", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });

    const resultado = await criarTag("a");

    expect(resultado.sucesso).toBe(false);
    expect(chamadasAlemDoPerfil(falso)).toEqual([]);
  });

  test("slug já existente devolve a tag existente sem inserir", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "user-1" });
    // Busca direta pelo slug (não baixa o catálogo inteiro).
    falso.programarResposta("crm_tags", "select", {
      data: { slug: "urgente", label: "Urgente", cor: "#8A3B2E" },
      error: null,
    });

    const resultado = await criarTag("urgente");

    expect(resultado).toEqual({
      sucesso: true,
      tag: { slug: "urgente", label: "Urgente", cor: "#8A3B2E" },
    });
    expect(falso.chamadas.find((c) => c.tabela === "crm_tags")!.filtros).toContainEqual({ metodo: "eq", args: ["slug", "urgente"] });
    expect(falso.chamadas.some((c) => c.tabela === "crm_tags" && c.operacao === "insert")).toBe(false);
  });

  test("caminho feliz: cria a tag com ordem = maior ordem atual + 1 e revalida", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("crm_tags", "select", { data: null, error: null }); // slug livre
    falso.programarResposta("crm_tags", "select", { data: [{ ordem: 3 }], error: null }); // maior ordem
    falso.programarResposta("crm_tags", "insert", {
      data: { slug: "parceiro", label: "Parceiro", cor: "#8A6C48" },
      error: null,
    });

    const resultado = await criarTag("Parceiro");

    // A maior ordem vem do banco (ordenada e limitada), não de um catálogo baixado inteiro.
    const leituraOrdem = falso.chamadas.filter((c) => c.tabela === "crm_tags" && c.operacao === "select")[1];
    expect(leituraOrdem.filtros).toEqual(
      expect.arrayContaining([
        { metodo: "order", args: ["ordem", { ascending: false }] },
        { metodo: "limit", args: [1] },
      ]),
    );

    expect(resultado).toEqual({
      sucesso: true,
      tag: { slug: "parceiro", label: "Parceiro", cor: "#8A6C48" },
    });
    const chamadaInsert = falso.chamadas.find((c) => c.tabela === "crm_tags" && c.operacao === "insert");
    expect(chamadaInsert).toBeDefined();
    expect(chamadaInsert!.payload).toMatchObject({ slug: "parceiro", label: "Parceiro", ordem: 4 });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/crm/[origem]", "page");
  });

  test("catálogo vazio: primeira tag nasce com ordem 1", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "admin-1" });
    falso.programarResposta("crm_tags", "select", { data: null, error: null });
    falso.programarResposta("crm_tags", "select", { data: [], error: null });
    falso.programarResposta("crm_tags", "insert", {
      data: { slug: "prioridade", label: "Prioridade", cor: "#8A6C48" },
      error: null,
    });

    await criarTag("Prioridade");

    const chamadaInsert = falso.chamadas.find((c) => c.tabela === "crm_tags" && c.operacao === "insert");
    expect(chamadaInsert!.payload).toMatchObject({ ordem: 1 });
  });

  test("RLS barra corretor não-admin: erro 42501 vira mensagem clara", async () => {
    const falso = montarSupabase();
    falso.definirUsuario({ id: "corretor-1" });
    falso.programarResposta("crm_tags", "select", { data: null, error: null });
    falso.programarResposta("crm_tags", "select", { data: [], error: null });
    falso.programarResposta("crm_tags", "insert", {
      data: null,
      error: { message: "new row violates row-level security policy for table \"crm_tags\"", code: "42501" },
    });

    const resultado = await criarTag("Nova tag");

    expect(resultado).toEqual({ sucesso: false, erro: "Só administradores podem criar tags novas." });
  });

  test("erro ao procurar o slug ou a maior ordem não insere nada", async () => {
    for (const falhaNaSegunda of [false, true]) {
      const falso = montarSupabase();
      falso.definirUsuario({ id: "admin-1" });
      if (falhaNaSegunda) falso.programarResposta("crm_tags", "select", { data: null, error: null });
      falso.programarResposta("crm_tags", "select", { data: null, error: { message: "boom" } });

      const resultado = await criarTag("Parceiro");

      expect(resultado).toEqual({ sucesso: false, erro: "Não foi possível verificar as tags existentes." });
      expect(falso.chamadas.some((c) => c.tabela === "crm_tags" && c.operacao === "insert")).toBe(false);
    }
  });
});
