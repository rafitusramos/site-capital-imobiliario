import { describe, expect, test } from "vitest";
import {
  leadFinanciamentoSchema,
  leadHomeEquitySchema,
  leadImovelSchema,
  leadConsorcioSchema,
  schemaPorTipo,
} from "@/lib/validations/lead";

function baseFinanciamento() {
  return {
    nome: "Maria Silva",
    email: "maria@example.com",
    telefone: "(19) 99783-4187",
    renda: 8000,
    tipoRemuneracao: "Assalariado" as const,
    entradaDisponivel: 100000,
    usaFgts: true,
    valorImovel: 500000,
    momentoCompra: "Já escolhi o imóvel" as const,
    tipoImovel: "Apartamento" as const,
    cidade: "Vinhedo",
    estado: "sp",
    percentualEntrada: 20,
    valorCredito: 400000,
    prazoMeses: 360,
    parcelaEstimada: 4000,
    dataNascimento: "1985-05-15",
  };
}

function baseHomeEquity() {
  return {
    nome: "João Souza",
    email: "joao@example.com",
    telefone: "(19) 99783-4187",
    renda: 10000,
    tipoRemuneracao: "Assalariado" as const,
    objetivoCredito: "Investir no meu negócio" as const,
    tipoImovel: "Casa" as const,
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

function baseImovel() {
  return {
    nome: "Ana Costa",
    email: "ana@example.com",
    telefone: "(19) 99783-4187",
  };
}

describe("campos comuns (nome, email, telefone, cpf)", () => {
  test("nome com menos de 3 caracteres reprova", () => {
    const parsed = leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), nome: "Jo" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toBe("Informe seu nome completo.");
    }
  });

  test("e-mail inválido reprova", () => {
    const parsed = leadFinanciamentoSchema.safeParse({
      ...baseFinanciamento(),
      email: "não-é-email",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toBe("Informe um e-mail válido.");
    }
  });

  test("telefone é normalizado para só dígitos no parsed.data", () => {
    const parsed = leadFinanciamentoSchema.safeParse({
      ...baseFinanciamento(),
      telefone: "(19) 99783-4187",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.telefone).toBe("19997834187");
    }
  });

  test("telefone inválido reprova com mensagem específica", () => {
    const parsed = leadFinanciamentoSchema.safeParse({
      ...baseFinanciamento(),
      telefone: "123",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toBe("Informe um telefone válido com DDD.");
    }
  });

  test("CPF ausente é aceito e vira undefined", () => {
    const { ...dados } = baseFinanciamento();
    const parsed = leadFinanciamentoSchema.safeParse(dados);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.cpf).toBeUndefined();
    }
  });

  test("CPF válido mascarado vira só dígitos", () => {
    const parsed = leadFinanciamentoSchema.safeParse({
      ...baseFinanciamento(),
      cpf: "529.982.247-25",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.cpf).toBe("52998224725");
    }
  });

  test("CPF inválido reprova", () => {
    const parsed = leadFinanciamentoSchema.safeParse({
      ...baseFinanciamento(),
      cpf: "111.111.111-11",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toBe("Informe um CPF válido.");
    }
  });
});

describe("leadFinanciamentoSchema", () => {
  test("dados válidos passam", () => {
    const parsed = leadFinanciamentoSchema.safeParse(baseFinanciamento());
    expect(parsed.success).toBe(true);
  });

  test("estado é transformado para maiúsculas", () => {
    const parsed = leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), estado: "sp" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.estado).toBe("SP");
    }
  });

  test("estado com tamanho diferente de 2 reprova", () => {
    const parsed = leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), estado: "são paulo" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toBe("Informe a UF (2 letras).");
    }
  });

  test("prazoMeses aceita os limites 120 e 420", () => {
    expect(leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), prazoMeses: 120 }).success).toBe(
      true,
    );
    expect(leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), prazoMeses: 420 }).success).toBe(
      true,
    );
  });

  test("prazoMeses reprova fora dos limites 120-420", () => {
    expect(leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), prazoMeses: 119 }).success).toBe(
      false,
    );
    expect(leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), prazoMeses: 421 }).success).toBe(
      false,
    );
  });

  test("tipoImovel fora do enum reprova", () => {
    const parsed = leadFinanciamentoSchema.safeParse({
      ...baseFinanciamento(),
      tipoImovel: "Cobertura",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].path).toEqual(["tipoImovel"]);
    }
  });
});

describe("leadHomeEquitySchema", () => {
  test("dados válidos passam", () => {
    const parsed = leadHomeEquitySchema.safeParse(baseHomeEquity());
    expect(parsed.success).toBe(true);
  });

  test("prazoMeses aceita os limites 60 e 240", () => {
    expect(leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), prazoMeses: 60 }).success).toBe(true);
    expect(leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), prazoMeses: 240 }).success).toBe(true);
  });

  test("prazoMeses reprova fora dos limites 60-240", () => {
    expect(leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), prazoMeses: 59 }).success).toBe(false);
    expect(leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), prazoMeses: 241 }).success).toBe(false);
  });

  test("CEP é normalizado para 8 dígitos", () => {
    const parsed = leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), cep: "13280-000" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.cep).toBe("13280000");
    }
  });

  test("CEP com tamanho errado reprova", () => {
    const parsed = leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), cep: "1328000" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toBe("CEP inválido.");
    }
  });

  test("objetivoCredito fora do enum reprova", () => {
    const parsed = leadHomeEquitySchema.safeParse({
      ...baseHomeEquity(),
      objetivoCredito: "Comprar um carro",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].path).toEqual(["objetivoCredito"]);
    }
  });

  describe("superRefine do imóvel quitado", () => {
    test("imovelQuitado false sem saldoDevedor reprova com issue em saldoDevedor", () => {
      const { saldoDevedor: _semSaldo, ...semSaldoDevedor } = {
        ...baseHomeEquity(),
        imovelQuitado: false,
        saldoDevedor: undefined,
      };
      const parsed = leadHomeEquitySchema.safeParse(semSaldoDevedor);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0].path).toEqual(["saldoDevedor"]);
        expect(parsed.error.issues[0].message).toBe("Informe o saldo devedor.");
      }
    });

    test("imovelQuitado false com saldoDevedor presente aprova", () => {
      const parsed = leadHomeEquitySchema.safeParse({
        ...baseHomeEquity(),
        imovelQuitado: false,
        saldoDevedor: 150000,
      });
      expect(parsed.success).toBe(true);
    });

    test("imovelQuitado true sem saldoDevedor aprova", () => {
      const parsed = leadHomeEquitySchema.safeParse({
        ...baseHomeEquity(),
        imovelQuitado: true,
      });
      expect(parsed.success).toBe(true);
    });
  });
});

describe("leadImovelSchema", () => {
  test("aceita só os campos comuns, com todos os extras opcionais", () => {
    const parsed = leadImovelSchema.safeParse(baseImovel());
    expect(parsed.success).toBe(true);
  });

  test("imovelId que não é UUID reprova", () => {
    const parsed = leadImovelSchema.safeParse({ ...baseImovel(), imovelId: "não-é-um-uuid" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].path).toEqual(["imovelId"]);
    }
  });

  test("formaPagamento fora do enum reprova", () => {
    const parsed = leadImovelSchema.safeParse({ ...baseImovel(), formaPagamento: "pix" });
    expect(parsed.success).toBe(false);
  });
});

describe("schemaPorTipo", () => {
  test("mapeia cada tipo para o schema correspondente", () => {
    expect(schemaPorTipo.financiamento).toBe(leadFinanciamentoSchema);
    expect(schemaPorTipo["home-equity"]).toBe(leadHomeEquitySchema);
    expect(schemaPorTipo.imoveis).toBe(leadImovelSchema);
  });

  test("cada schema do mapa valida seus próprios dados", () => {
    expect(schemaPorTipo.financiamento.safeParse(baseFinanciamento()).success).toBe(true);
    expect(schemaPorTipo["home-equity"].safeParse(baseHomeEquity()).success).toBe(true);
    expect(schemaPorTipo.imoveis.safeParse(baseImovel()).success).toBe(true);
  });
});

describe("dataNascimento (financiamento e home equity)", () => {
  const casos = [
    ["financiamento", leadFinanciamentoSchema, baseFinanciamento],
    ["home equity", leadHomeEquitySchema, baseHomeEquity],
  ] as const;

  for (const [nome, schema, base] of casos) {
    test(`${nome}: é obrigatória`, () => {
      const { dataNascimento: _d, ...semData } = base();
      expect(schema.safeParse(semData).success).toBe(false);
    });

    test(`${nome}: aceita data real de adulto e mantém ISO`, () => {
      const parsed = schema.safeParse(base());
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.dataNascimento).toBe("1985-05-15");
    });

    test(`${nome}: rejeita futura, menor de 18, maior de 100, inexistente e formato errado`, () => {
      for (const ruim of ["2999-01-01", "2020-01-01", "1900-01-01", "1990-02-30", "15/05/1985", ""]) {
        expect(schema.safeParse({ ...base(), dataNascimento: ruim }).success, ruim).toBe(false);
      }
    });
  }

  test("imóveis não pede data de nascimento", () => {
    expect(leadImovelSchema.safeParse(baseImovel()).success).toBe(true);
  });
});

describe("limites máximos (action anônima: o schema é o limite real)", () => {
  const longo = (n: number) => "a".repeat(n);

  test("campos comuns: nome, e-mail, telefone e CPF muito longos reprovam", () => {
    expect(leadImovelSchema.safeParse({ ...baseImovel(), nome: longo(121) }).success).toBe(false);
    expect(leadImovelSchema.safeParse({ ...baseImovel(), nome: longo(120) }).success).toBe(true);
    expect(leadImovelSchema.safeParse({ ...baseImovel(), email: `${longo(250)}@x.com` }).success).toBe(false);
    expect(leadImovelSchema.safeParse({ ...baseImovel(), telefone: "1".repeat(31) }).success).toBe(false);
    expect(leadImovelSchema.safeParse({ ...baseImovel(), cpf: "1".repeat(21) }).success).toBe(false);
  });

  test("financiamento: cidade longa, valores acima de 1 bilhão e percentual acima de 100 reprovam", () => {
    expect(leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), cidade: longo(81) }).success).toBe(false);
    expect(leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), renda: 1_000_000_001 }).success).toBe(false);
    expect(leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), valorImovel: 1e12 }).success).toBe(false);
    expect(leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), percentualEntrada: 101 }).success).toBe(false);
    expect(leadFinanciamentoSchema.safeParse({ ...baseFinanciamento(), renda: 1_000_000_000 }).success).toBe(true);
  });

  test("home equity: número, CEP, área e valores acima do teto reprovam", () => {
    expect(leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), numero: longo(21) }).success).toBe(false);
    expect(leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), cep: "1".repeat(13) }).success).toBe(false);
    expect(leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), areaM2: 100_001 }).success).toBe(false);
    expect(leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), areaM2: 100_000 }).success).toBe(true);
    expect(leadHomeEquitySchema.safeParse({ ...baseHomeEquity(), valorImovel: 2e9 }).success).toBe(false);
  });

  test("imóveis: observações e possuiEntrada longas, valorEntrada gigante reprovam", () => {
    expect(leadImovelSchema.safeParse({ ...baseImovel(), observacoes: longo(1001) }).success).toBe(false);
    expect(leadImovelSchema.safeParse({ ...baseImovel(), observacoes: longo(1000) }).success).toBe(true);
    expect(leadImovelSchema.safeParse({ ...baseImovel(), possuiEntrada: longo(101) }).success).toBe(false);
    expect(leadImovelSchema.safeParse({ ...baseImovel(), valorEntrada: 5e9 }).success).toBe(false);
  });

  test("consórcio: valor da carta acima do teto reprova; o válido segue passando", () => {
    const base = {
      ...baseImovel(),
      segmento: "imovel" as const,
      valorCarta: 300000,
      prazoMeses: 180,
      objetivo: "Comprar imóvel",
      jaPossuiConsorcio: false,
    };
    expect(leadConsorcioSchema.safeParse(base).success).toBe(true);
    expect(leadConsorcioSchema.safeParse({ ...base, valorCarta: 1e10 }).success).toBe(false);
  });
});
