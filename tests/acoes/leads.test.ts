import { afterEach, describe, expect, test, vi } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/email/notificar", () => ({ dispararAvisosNovoLead: vi.fn() }));

import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { after } from "next/server";
import { dispararAvisosNovoLead } from "@/lib/email/notificar";
import { criarLead, type CriarLeadInput } from "@/app/actions/leads";

function mockHeaders(valores: Record<string, string> = {}) {
  vi.mocked(headers).mockResolvedValue({
    get: (nome: string) => valores[nome] ?? null,
  } as never);
}

function montarAdmin() {
  const falso = criarSupabaseFalso();
  vi.mocked(createAdminClient).mockReturnValue(falso.cliente as never);
  // Todo lead criado com sucesso carimba o consentimento de WhatsApp (leads.update, uma vez);
  // os testes de leads-whatsapp.test.ts cobrem o carimbo em detalhe, aqui só o declaramos.
  falso.programarPadrao("leads", "update", { data: [{ id: "lead-x" }], error: null });
  return falso;
}

function dadosFinanciamento() {
  return {
    nome: "Maria Silva",
    email: "maria@example.com",
    telefone: "(19) 99783-4187",
    renda: 8000,
    tipoRemuneracao: "Assalariado",
    entradaDisponivel: 100000,
    usaFgts: true,
    valorImovel: 500000,
    momentoCompra: "Já escolhi o imóvel",
    tipoImovel: "Apartamento",
    cidade: "Vinhedo",
    estado: "sp",
    percentualEntrada: 20,
    valorCredito: 400000,
    prazoMeses: 360,
    parcelaEstimada: 4000,
    dataNascimento: "1985-05-15",
  };
}

function dadosConsorcio() {
  return {
    nome: "Carlos Lima",
    email: "carlos@example.com",
    telefone: "(19) 99783-4187",
    segmento: "imovel",
    valorCarta: 300000,
    prazoMeses: 180,
    objetivo: "Comprar imóvel",
    jaPossuiConsorcio: false,
  };
}

function dadosHomeEquity() {
  return {
    nome: "João Souza",
    email: "joao@example.com",
    telefone: "(19) 99783-4187",
    renda: 10000,
    tipoRemuneracao: "Assalariado",
    objetivoCredito: "Investir no meu negócio",
    tipoImovel: "Casa",
    cep: "13280-000",
    numero: "123",
    areaM2: 120,
    valorImovel: 600000,
    imovelQuitado: true,
    valorCreditoEstimado: 300000,
    prazoMeses: 180,
    parcelaEstimada: 3000,
    dataNascimento: "1985-05-15",
  };
}

function dadosImovel() {
  return {
    nome: "Ana Costa",
    email: "ana@example.com",
    telefone: "(19) 99783-4187",
  };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("criarLead — honeypot", () => {
  test("honeypot preenchido devolve sucesso vazio sem chamar o Supabase", async () => {
    const falso = montarAdmin();
    mockHeaders();

    const resultado = await criarLead({
      tipo: "financiamento",
      dados: { qualquerCoisa: "lixo" },
      paginaUrl: "/financiamento",
      honeypot: "bot preencheu isso",
      consentimentoLgpd: true,
    });

    expect(resultado).toEqual({ sucesso: true, protocolo: "" });
    expect(createAdminClient).not.toHaveBeenCalled();
    expect(falso.chamadasRpc).toEqual([]);
  });
});

describe("criarLead — validação", () => {
  test("dados que reprovam no schema devolvem erro genérico sem chamar RPC de criação", async () => {
    const falso = montarAdmin();
    mockHeaders();

    const resultado = await criarLead({
      tipo: "financiamento",
      dados: { nome: "Jo" }, // nome curto, faltam campos obrigatórios
      paginaUrl: "/financiamento",
      consentimentoLgpd: true,
    });

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Dados inválidos. Revise o formulário.",
    });
    expect(falso.chamadasRpc.some((c) => c.nome.startsWith("criar_lead_"))).toBe(false);
  });
});

describe("criarLead — rate limit", () => {
  test("rate limit reprovado devolve erro sem chamar a RPC de criação", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: false, error: null });

    const resultado = await criarLead({
      tipo: "financiamento",
      dados: dadosFinanciamento(),
      paginaUrl: "/financiamento",
      consentimentoLgpd: true,
    });

    expect(resultado).toEqual({
      sucesso: false,
      erro: "Muitas tentativas. Tente novamente em instantes.",
    });
    expect(falso.chamadasRpc.some((c) => c.nome === "criar_lead_financiamento")).toBe(false);
  });

  test("rate limit retornando erro faz a action lançar", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", {
      data: null,
      error: new Error("falha ao checar rate limit"),
    });

    await expect(
      criarLead({
        tipo: "financiamento",
        dados: dadosFinanciamento(),
        paginaUrl: "/financiamento",
        consentimentoLgpd: true,
      }),
    ).rejects.toThrow("falha ao checar rate limit");
  });
});

describe("criarLead — sucesso por tipo", () => {
  test("financiamento: chama a RPC certa com origem e telefone normalizados", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_financiamento", {
      data: { id: "lead-1", protocolo: "FIN-0001", nome: "Maria Silva", telefone: "19997834187" },
      error: null,
    });

    const resultado = await criarLead({
      tipo: "financiamento",
      dados: dadosFinanciamento(),
      paginaUrl: "/financiamento",
      consentimentoLgpd: true,
    });

    expect(resultado).toEqual({ sucesso: true, protocolo: "FIN-0001" });
    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_financiamento");
    expect(chamada).toBeDefined();
    const params = chamada!.params as Record<string, unknown>;
    expect(params.p_origem).toBe("lp-financiamento-sbpe");
    expect(params.p_telefone).toBe("19997834187");
    expect(params.p_cpf).toBeNull();
    expect(params.p_consentimento_lgpd).toBe(true);
  });

  test("home-equity: chama a RPC certa com origem e telefone normalizados", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_home_equity", {
      data: { id: "lead-2", protocolo: "HE-0001", nome: "João Souza", telefone: "19997834187" },
      error: null,
    });

    const resultado = await criarLead({
      tipo: "home-equity",
      dados: dadosHomeEquity(),
      paginaUrl: "/home_equity",
      consentimentoLgpd: true,
    });

    expect(resultado).toEqual({ sucesso: true, protocolo: "HE-0001" });
    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_home_equity");
    expect(chamada).toBeDefined();
    const params = chamada!.params as Record<string, unknown>;
    expect(params.p_origem).toBe("lp-home-equity");
    expect(params.p_telefone).toBe("19997834187");
    expect(params.p_cpf).toBeNull();
    expect(params.p_consentimento_lgpd).toBe(true);
  });

  test("consórcio: chama a RPC certa com origem lp-consorcio e segmento imóvel", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_consorcio", {
      data: { id: "lead-4", protocolo: "CON-0001", nome: "Carlos Lima", telefone: "19997834187" },
      error: null,
    });

    const resultado = await criarLead({
      tipo: "consorcio",
      dados: dadosConsorcio(),
      paginaUrl: "/consorcio/",
      consentimentoLgpd: true,
    });

    expect(resultado).toEqual({ sucesso: true, protocolo: "CON-0001" });
    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_consorcio");
    expect(chamada).toBeDefined();
    const params = chamada!.params as Record<string, unknown>;
    expect(params.p_origem).toBe("lp-consorcio");
    expect(params.p_telefone).toBe("19997834187");
    expect(params.p_valor_carta).toBe(300000);
    expect(params.p_prazo_meses).toBe(180);
    expect(params.p_objetivo).toBe("Comprar imóvel");
    expect(params.p_ja_possui_consorcio).toBe(false);
    expect(params.p_segmento).toBe("imovel");
    expect(params.p_consentimento_lgpd).toBe(true);
  });

  test.each([
    ["imovel", "Construir ou reformar"],
    ["veiculo", "Trocar de carro"],
    ["pesados", "Renovar frota"],
  ])("consórcio: segmento %s é repassado à RPC", async (segmento, objetivo) => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_consorcio", {
      data: { id: "lead-5", protocolo: "CON-0002", nome: "Carlos Lima", telefone: "19997834187" },
      error: null,
    });
    const resultado = await criarLead({
      tipo: "consorcio",
      dados: { ...dadosConsorcio(), segmento, objetivo },
      paginaUrl: "/consorcio/",
      consentimentoLgpd: true,
    });
    expect(resultado.sucesso).toBe(true);
    const params = falso.chamadasRpc.find((c) => c.nome === "criar_lead_consorcio")!.params as Record<string, unknown>;
    expect(params.p_segmento).toBe(segmento);
    expect(params.p_objetivo).toBe(objetivo);
  });

  test.each([
    ["segmento ausente", { segmento: undefined }],
    ["segmento desconhecido", { segmento: "barcos" }],
    ["objetivo de outro segmento", { segmento: "veiculo", objetivo: "Comprar imóvel" }],
  ])("consórcio: %s é recusado sem chamar a RPC", async (_nome, extra) => {
    const falso = montarAdmin();
    mockHeaders();
    const resultado = await criarLead({
      tipo: "consorcio",
      dados: { ...dadosConsorcio(), ...extra },
      paginaUrl: "/consorcio/",
      consentimentoLgpd: true,
    });
    expect(resultado.sucesso).toBe(false);
    expect(falso.chamadasRpc.some((c) => c.nome === "criar_lead_consorcio")).toBe(false);
  });

  test("consórcio: prazo de 60 meses é aceito", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_consorcio", {
      data: { id: "lead-6", protocolo: "CON-0003", nome: "Carlos Lima", telefone: "19997834187" },
      error: null,
    });
    const resultado = await criarLead({
      tipo: "consorcio",
      dados: { ...dadosConsorcio(), prazoMeses: 60 },
      paginaUrl: "/consorcio/",
      consentimentoLgpd: true,
    });
    expect(resultado.sucesso).toBe(true);
  });

  test("consórcio: prazo fora das faixas oferecidas é recusado sem chamar a RPC", async () => {
    const falso = montarAdmin();
    mockHeaders();
    const resultado = await criarLead({
      tipo: "consorcio",
      dados: { ...dadosConsorcio(), prazoMeses: 999 },
      paginaUrl: "/consorcio/",
      consentimentoLgpd: true,
    });
    expect(resultado.sucesso).toBe(false);
    expect(falso.chamadasRpc.some((c) => c.nome === "criar_lead_consorcio")).toBe(false);
  });

  test("imóvel: chama a RPC certa com origem e telefone normalizados", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_imovel", {
      data: { id: "lead-3", protocolo: "IMV-0001", nome: "Ana Costa", telefone: "19997834187" },
      error: null,
    });

    const resultado = await criarLead({
      tipo: "imoveis",
      dados: dadosImovel(),
      paginaUrl: "/imoveis/residencial-x",
      consentimentoLgpd: true,
    });

    expect(resultado).toEqual({ sucesso: true, protocolo: "IMV-0001" });
    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_imovel");
    expect(chamada).toBeDefined();
    const params = chamada!.params as Record<string, unknown>;
    expect(params.p_origem).toBe("lp-imovel");
    expect(params.p_telefone).toBe("19997834187");
    expect(params.p_cpf).toBeNull();
    expect(params.p_consentimento_lgpd).toBe(true);
  });
});

describe("criarLead — IP", () => {
  function montarInput(): CriarLeadInput {
    return {
      tipo: "financiamento",
      dados: dadosFinanciamento(),
      paginaUrl: "/financiamento",
      consentimentoLgpd: true,
    };
  }

  function programarSucesso(falso: ReturnType<typeof criarSupabaseFalso>) {
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_financiamento", {
      data: { id: "lead-1", protocolo: "FIN-0001" },
      error: null,
    });
  }

  // O IP só é enviado à RPC de rate limit (registrar_tentativa_lead) — as RPCs
  // de criação de lead (criar_lead_*) não recebem p_ip.
  test("usa o primeiro IP de x-forwarded-for", async () => {
    const falso = montarAdmin();
    mockHeaders({ "x-forwarded-for": "203.0.113.7, 70.41.3.18" });
    programarSucesso(falso);

    await criarLead(montarInput());

    const chamada = falso.chamadasRpc.find((c) => c.nome === "registrar_tentativa_lead");
    expect((chamada!.params as Record<string, unknown>).p_ip).toBe("203.0.113.7");
  });

  test("usa x-real-ip quando x-forwarded-for está ausente", async () => {
    const falso = montarAdmin();
    mockHeaders({ "x-real-ip": "198.51.100.9" });
    programarSucesso(falso);

    await criarLead(montarInput());

    const chamada = falso.chamadasRpc.find((c) => c.nome === "registrar_tentativa_lead");
    expect((chamada!.params as Record<string, unknown>).p_ip).toBe("198.51.100.9");
  });

  test("usa 'desconhecido' quando nenhum header de IP está presente", async () => {
    const falso = montarAdmin();
    mockHeaders();
    programarSucesso(falso);

    await criarLead(montarInput());

    const chamada = falso.chamadasRpc.find((c) => c.nome === "registrar_tentativa_lead");
    expect((chamada!.params as Record<string, unknown>).p_ip).toBe("desconhecido");
  });
});

describe("criarLead — RPC de criação com problema", () => {
  test("erro na RPC de criação faz a action lançar", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_financiamento", {
      data: null,
      error: new Error("constraint violation"),
    });

    await expect(
      criarLead({
        tipo: "financiamento",
        dados: dadosFinanciamento(),
        paginaUrl: "/financiamento",
        consentimentoLgpd: true,
      }),
    ).rejects.toThrow("constraint violation");
  });

  test("RPC sem erro mas sem dados faz a action lançar mensagem específica", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_financiamento", { data: null, error: null });

    await expect(
      criarLead({
        tipo: "financiamento",
        dados: dadosFinanciamento(),
        paginaUrl: "/financiamento",
        consentimentoLgpd: true,
      }),
    ).rejects.toThrow("RPC de criação de lead não retornou dados.");
  });
});

describe("criarLead — UTM", () => {
  test("utm ausente vira objeto vazio no parâmetro p_utm", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_financiamento", {
      data: { id: "lead-1", protocolo: "FIN-0001" },
      error: null,
    });

    await criarLead({
      tipo: "financiamento",
      dados: dadosFinanciamento(),
      paginaUrl: "/financiamento",
      consentimentoLgpd: true,
    });

    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_financiamento");
    expect((chamada!.params as Record<string, unknown>).p_utm).toEqual({});
  });
});

describe("criarLead — consentimento LGPD", () => {
  test("sem consentimento devolve erro e não chama nenhuma RPC (nem a de rate limit)", async () => {
    const falso = montarAdmin();
    mockHeaders();

    const resultado = await criarLead({
      tipo: "financiamento",
      dados: dadosFinanciamento(),
      paginaUrl: "/financiamento",
      consentimentoLgpd: false,
    });

    expect(resultado).toEqual({
      sucesso: false,
      erro: "É necessário autorizar o uso dos dados para enviar a solicitação.",
    });
    expect(falso.chamadasRpc).toEqual([]);
  });

  test("com consentimento e dados válidos, a RPC de criação recebe p_consentimento_lgpd: true — financiamento", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_financiamento", {
      data: { id: "lead-1", protocolo: "FIN-0001" },
      error: null,
    });

    const resultado = await criarLead({
      tipo: "financiamento",
      dados: dadosFinanciamento(),
      paginaUrl: "/financiamento",
      consentimentoLgpd: true,
    });

    expect(resultado.sucesso).toBe(true);
    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_financiamento");
    expect((chamada!.params as Record<string, unknown>).p_consentimento_lgpd).toBe(true);
  });

  test("com consentimento e dados válidos, a RPC de criação recebe p_consentimento_lgpd: true — home-equity", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_home_equity", {
      data: { id: "lead-2", protocolo: "HE-0001" },
      error: null,
    });

    const resultado = await criarLead({
      tipo: "home-equity",
      dados: dadosHomeEquity(),
      paginaUrl: "/home_equity",
      consentimentoLgpd: true,
    });

    expect(resultado.sucesso).toBe(true);
    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_home_equity");
    expect((chamada!.params as Record<string, unknown>).p_consentimento_lgpd).toBe(true);
  });

  test("com consentimento e dados válidos, a RPC de criação recebe p_consentimento_lgpd: true — imóveis", async () => {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_imovel", {
      data: { id: "lead-3", protocolo: "IMV-0001" },
      error: null,
    });

    const resultado = await criarLead({
      tipo: "imoveis",
      dados: dadosImovel(),
      paginaUrl: "/imoveis/residencial-x",
      consentimentoLgpd: true,
    });

    expect(resultado.sucesso).toBe(true);
    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_imovel");
    expect((chamada!.params as Record<string, unknown>).p_consentimento_lgpd).toBe(true);
  });
});

describe("criarLead — e-mails", () => {
  function sucessoFinanciamento() {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_financiamento", {
      data: { id: "lead-1", protocolo: "FIN-0001", nome: "Maria Silva", telefone: "19997834187", email: "maria@example.com" },
      error: null,
    });
    return falso;
  }
  const entrada = () => ({
    tipo: "financiamento" as const,
    dados: dadosFinanciamento(),
    paginaUrl: "/financiamento",
    consentimentoLgpd: true,
  });

  test("agenda os avisos em after() sem esperar por eles na resposta", async () => {
    sucessoFinanciamento();
    const agendados: Array<() => unknown> = [];
    vi.mocked(after).mockImplementation(((cb: () => unknown) => {
      agendados.push(cb);
    }) as never);

    const resultado = await criarLead(entrada());

    expect(resultado).toEqual({ sucesso: true, protocolo: "FIN-0001" });
    expect(dispararAvisosNovoLead).not.toHaveBeenCalled();
    expect(agendados).toHaveLength(2); // e-mails + WhatsApp (o carimbo de consentimento gravou)

    await agendados[0]();
    expect(dispararAvisosNovoLead).toHaveBeenCalledWith(
      expect.objectContaining({ id: "lead-1", tipo: "financiamento", email: "maria@example.com", protocolo: "FIN-0001" }),
      expect.arrayContaining([expect.objectContaining({ rotulo: "Cidade", valor: "Vinhedo" })]),
    );
  });

  test("falha ao agendar os avisos não derruba a captação", async () => {
    sucessoFinanciamento();
    vi.mocked(after).mockImplementation((() => {
      throw new Error("fora do escopo da requisição");
    }) as never);
    vi.spyOn(console, "error").mockImplementation(() => {});

    const resultado = await criarLead(entrada());

    expect(resultado).toEqual({ sucesso: true, protocolo: "FIN-0001" });
  });
});

describe("criarLead — data de nascimento e migration 033", () => {
  function programarOk(falso: ReturnType<typeof montarAdmin>, rpc: string) {
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    return rpc;
  }
  const leadOk = { id: "lead-1", protocolo: "FIN-0001", nome: "Maria Silva", telefone: "19997834187" };

  test("financiamento envia p_data_nascimento em ISO", async () => {
    const falso = montarAdmin();
    mockHeaders();
    programarOk(falso, "criar_lead_financiamento");
    falso.programarRpc("criar_lead_financiamento", { data: leadOk, error: null });

    await criarLead({ tipo: "financiamento", dados: dadosFinanciamento(), paginaUrl: "/f", consentimentoLgpd: true });

    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_financiamento")!;
    expect((chamada.params as Record<string, unknown>).p_data_nascimento).toBe("1985-05-15");
  });

  test("home equity envia p_data_nascimento em ISO", async () => {
    const falso = montarAdmin();
    mockHeaders();
    programarOk(falso, "criar_lead_home_equity");
    falso.programarRpc("criar_lead_home_equity", { data: { ...leadOk, protocolo: "HE-1" }, error: null });

    await criarLead({ tipo: "home-equity", dados: dadosHomeEquity(), paginaUrl: "/h", consentimentoLgpd: true });

    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_home_equity")!;
    expect((chamada.params as Record<string, unknown>).p_data_nascimento).toBe("1985-05-15");
  });

  test("erro de RPC lança, sem repetir a chamada", async () => {
    const falso = montarAdmin();
    mockHeaders();
    programarOk(falso, "criar_lead_financiamento");
    falso.programarRpc("criar_lead_financiamento", { data: null, error: { code: "23505", message: "duplicado" } });

    await expect(
      criarLead({ tipo: "financiamento", dados: dadosFinanciamento(), paginaUrl: "/f", consentimentoLgpd: true }),
    ).rejects.toMatchObject({ code: "23505" });
    expect(falso.chamadasRpc.filter((c) => c.nome === "criar_lead_financiamento")).toHaveLength(1);
  });

  test("imóveis nunca recebe p_data_nascimento", async () => {
    const falso = montarAdmin();
    mockHeaders();
    programarOk(falso, "criar_lead_imovel");
    falso.programarRpc("criar_lead_imovel", { data: { ...leadOk, protocolo: "IMV-1" }, error: null });

    await criarLead({ tipo: "imoveis", dados: dadosImovel(), paginaUrl: "/i", consentimentoLgpd: true });

    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_imovel")!;
    expect("p_data_nascimento" in (chamada.params as object)).toBe(false);
  });
});

describe("criarLead — envelope (tipo, paginaUrl, utm)", () => {
  test("tipo desconhecido devolve erro amigável, sem exceção e sem nenhuma RPC", async () => {
    const falso = montarAdmin();
    mockHeaders();

    const resultado = await criarLead({
      tipo: "inexistente" as never,
      dados: dadosFinanciamento(),
      paginaUrl: "/financiamento",
      consentimentoLgpd: true,
    });

    expect(resultado).toEqual({ sucesso: false, erro: "Dados inválidos. Revise o formulário." });
    expect(falso.chamadasRpc).toEqual([]);
  });

  test("tipo herdado do protótipo (constructor, toString) também é recusado", async () => {
    const falso = montarAdmin();
    mockHeaders();
    for (const tipo of ["constructor", "toString", "__proto__"]) {
      const r = await criarLead({
        tipo: tipo as never,
        dados: {},
        paginaUrl: "/",
        consentimentoLgpd: true,
      });
      expect(r.sucesso).toBe(false);
    }
    expect(falso.chamadasRpc).toEqual([]);
  });

  test("campo estourando o limite do schema é recusado antes de qualquer RPC", async () => {
    const falso = montarAdmin();
    mockHeaders();

    const resultado = await criarLead({
      tipo: "financiamento",
      dados: { ...dadosFinanciamento(), nome: "x".repeat(5000) },
      paginaUrl: "/financiamento",
      consentimentoLgpd: true,
    });

    expect(resultado.sucesso).toBe(false);
    expect(falso.chamadasRpc).toEqual([]);
  });

  async function parametrosGravados(paginaUrl: unknown, utm: unknown) {
    const falso = montarAdmin();
    mockHeaders();
    falso.programarRpc("registrar_tentativa_lead", { data: true, error: null });
    falso.programarRpc("criar_lead_financiamento", {
      data: { id: "lead-1", protocolo: "FIN-0001" },
      error: null,
    });
    const r = await criarLead({
      tipo: "financiamento",
      dados: dadosFinanciamento(),
      paginaUrl: paginaUrl as string,
      utm: utm as Record<string, string>,
      consentimentoLgpd: true,
    });
    expect(r.sucesso).toBe(true);
    const chamada = falso.chamadasRpc.find((c) => c.nome === "criar_lead_financiamento");
    return chamada!.params as Record<string, unknown>;
  }

  test("utm: só as chaves conhecidas, textos cortados em 200 caracteres", async () => {
    const p = await parametrosGravados("/financiamento/", {
      utm_source: "google",
      gclid: "g".repeat(500),
      referrer: "https://www.google.com/",
      lixo: "x",
      utm_medium: 42,
      __proto__: "x",
    });
    expect(p.p_utm).toEqual({
      utm_source: "google",
      gclid: "g".repeat(200),
      referrer: "https://www.google.com/",
    });
  });

  test("utm que não é objeto vira vazio", async () => {
    expect((await parametrosGravados("/", "texto")).p_utm).toEqual({});
    expect((await parametrosGravados("/", ["utm_source"])).p_utm).toEqual({});
  });

  test("paginaUrl do próprio site vira só caminho + query", async () => {
    const p = await parametrosGravados("https://rtcapitalimobiliario.com.br/financiamento/?gclid=abc#topo", {});
    expect(p.p_pagina_url).toBe("/financiamento/?gclid=abc");
  });

  test("paginaUrl de preview da Vercel e de localhost é aceita; de terceiros vira vazia", async () => {
    expect((await parametrosGravados("https://site-abc-rt.vercel.app/imoveis/x/", {})).p_pagina_url).toBe("/imoveis/x/");
    expect((await parametrosGravados("http://localhost:3000/home_equity/", {})).p_pagina_url).toBe("/home_equity/");
    expect((await parametrosGravados("https://evil.example.com/phishing", {})).p_pagina_url).toBe("");
    expect((await parametrosGravados("javascript:alert(1)", {})).p_pagina_url).toBe("");
    expect((await parametrosGravados(12345, {})).p_pagina_url).toBe("");
  });

  test("paginaUrl enorme é cortada em 500 caracteres", async () => {
    const p = await parametrosGravados(`/financiamento/?q=${"a".repeat(2000)}`, {});
    expect((p.p_pagina_url as string).length).toBe(500);
  });
});
