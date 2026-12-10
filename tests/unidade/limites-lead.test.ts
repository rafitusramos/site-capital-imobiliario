import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { LIMITES_CAMPO_LEAD as L } from "@/lib/validations/limites-lead";
import { leadFinanciamentoSchema, leadHomeEquitySchema, leadImovelSchema } from "@/lib/validations/lead";

/**
 * O `maxLength` dos formulários do site e o `.max()` do schema saem da mesma fonte
 * (`lib/validations/limites-lead.ts`). Se um lado ganhar número solto, os dois divergem e a
 * pessoa só descobre o limite no envio (ou o servidor aceita mais do que o campo mostra).
 */

const RAIZ = join(__dirname, "..", "..");
const ler = (arquivo: string) => readFileSync(join(RAIZ, arquivo), "utf8");

// Leitura do fonte de propósito: os formulários são client components grandes, e o que se
// quer travar é a ligação campo → limite, não o comportamento do React.
const FORMULARIOS: Record<string, (keyof typeof L)[]> = {
  "components/financiamento/SimuladorFinanciamento.tsx": ["nome", "cpf", "telefone", "email", "cidade"],
  "components/home-equity/SimuladorHomeEquity.tsx": ["nome", "cpf", "telefone", "email", "cep", "numero"],
  "components/consorcio/LeadConsorcioModal.tsx": ["nome", "telefone", "email"],
  "components/imoveis/LeadImovelModal.tsx": ["nome", "telefone", "email"],
};

describe("maxLength dos formulários públicos de lead", () => {
  test.each(Object.entries(FORMULARIOS))("%s usa LIMITES_CAMPO_LEAD", (arquivo, campos) => {
    const fonte = ler(arquivo);
    for (const campo of campos) {
      expect(fonte, `${arquivo}: falta maxLength de ${campo}`).toContain(`maxLength={LIMITES_CAMPO_LEAD.${campo}}`);
    }
  });

  test("nenhum maxLength numérico solto nos campos de texto livre", () => {
    for (const arquivo of Object.keys(FORMULARIOS)) {
      // Só data (10) e UF (2) têm número próprio: são máscara de formato, não limite de texto.
      const soltos = [...ler(arquivo).matchAll(/maxLength=\{(\d+)\}/g)].map((m) => Number(m[1]));
      expect(soltos.every((n) => n === 10 || n === 2), `${arquivo}: ${soltos.join(", ")}`).toBe(true);
    }
  });
});

describe("schema recusa um caractere acima do limite", () => {
  const base = {
    nome: "Maria da Silva",
    email: "maria@exemplo.com.br",
    telefone: "(19) 99999-9999",
  };

  test("nome", () => {
    expect(leadImovelSchema.safeParse({ ...base, nome: "a".repeat(L.nome) }).success).toBe(true);
    expect(leadImovelSchema.safeParse({ ...base, nome: "a".repeat(L.nome + 1) }).success).toBe(false);
  });

  test("e-mail", () => {
    const local = "a".repeat(L.email - "@exemplo.com".length + 1);
    expect(leadImovelSchema.safeParse({ ...base, email: `${local}@exemplo.com` }).success).toBe(false);
  });

  test("cidade (financiamento) e número/CEP (home equity) usam os limites da fonte única", () => {
    const fonteSchema = ler("lib/validations/lead.ts");
    for (const campo of ["nome", "email", "telefone", "cpf", "cidade", "cep", "numero"] as const) {
      expect(fonteSchema).toContain(`max(L.${campo},`);
    }
    // Os schemas continuam exportados e construídos (sanidade do import acima).
    expect(leadFinanciamentoSchema).toBeDefined();
    expect(leadHomeEquitySchema).toBeDefined();
  });
});
