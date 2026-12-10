import "@/lib/validations/zod-config";
import { z } from "zod";
import { cpfValido, telefoneValido } from "@/lib/financeiro";
import { isoDataNascimentoValida } from "@/lib/data-nascimento";
import { LIMITES_CAMPO_LEAD as L } from "@/lib/validations/limites-lead";

/**
 * Schemas Zod para os leads capturados pelo site (financiamento, home-equity,
 * consórcio, imóveis). Cada schema normaliza (remove máscara) e valida no
 * servidor, independente do que o cliente mandou — não confia na
 * formatação do input.
 */

// Limites máximos: esta action é anônima e o corpo aceito pelo servidor é grande
// (serverActions.bodySizeLimit = 5mb, necessário para o upload do admin). Quem segura o
// tamanho do que entra no banco são estes `.max()`, não o limite do corpo.
const nomeSchema = z
  .string()
  .trim()
  .min(3, "Informe seu nome completo.")
  .max(L.nome, "Nome muito longo.");

const emailSchema = z.string().trim().max(L.email, "E-mail muito longo.").email("Informe um e-mail válido.");

// O telefone chega com máscara; 30 caracteres de sobra para "+55 (19) 99999-9999".
const telefoneSchema = z.string().max(L.telefone, "Telefone inválido.").transform((valor, ctx) => {
  if (!telefoneValido(valor)) {
    ctx.addIssue({ code: "custom", message: "Informe um telefone válido com DDD." });
    return z.NEVER;
  }
  return valor.replace(/\D/g, "");
});

const cpfSchema = z
  .string()
  .max(L.cpf, "Informe um CPF válido.")
  .optional()
  .transform((valor) => {
    if (!valor) return undefined;
    return valor.replace(/\D/g, "");
  })
  .refine((valor) => valor === undefined || cpfValido(valor), {
    message: "Informe um CPF válido.",
  });

// ISO "aaaa-mm-dd" (o formulário converte do dd/mm/aaaa). Obrigatória só nos
// leads de crédito: a idade entra no seguro MIP. Imóveis não pede.
const dataNascimentoSchema = z
  .string()
  .max(10, "Informe uma data de nascimento válida.")
  .refine((v) => isoDataNascimentoValida(v), { message: "Informe uma data de nascimento válida." });

const camposComuns = {
  nome: nomeSchema,
  email: emailSchema,
  telefone: telefoneSchema,
  cpf: cpfSchema,
};

const numeroPositivo = z.number().finite().nonnegative();
// Teto de valores em reais (1 bilhão) e de área (m²): nada legítimo passa disso.
const valorMonetario = numeroPositivo.max(1_000_000_000, "Valor acima do permitido.");
const areaMaxima = numeroPositivo.max(100_000, "Área acima do permitido.");

export const leadFinanciamentoSchema = z.object({
  ...camposComuns,
  dataNascimento: dataNascimentoSchema,
  renda: valorMonetario,
  tipoRemuneracao: z.enum(["Assalariado", "Empresário / Autônomo"]),
  entradaDisponivel: valorMonetario,
  usaFgts: z.boolean(),
  valorImovel: valorMonetario,
  momentoCompra: z.enum(["Ainda procurando", "Já escolhi o imóvel", "Em negociação"]),
  tipoImovel: z.enum([
    "Apartamento",
    "Casa",
    "Casa em condomínio",
    "Terreno em condomínio",
    "Sala Comercial",
  ]),
  cidade: z.string().trim().min(2, "Informe a cidade.").max(L.cidade, "Cidade muito longa."),
  estado: z.string().trim().length(2, "Informe a UF (2 letras).").toUpperCase(),
  // Derivados do simulador no momento do envio (lib/financeiro.ts).
  percentualEntrada: numeroPositivo.max(100, "Percentual inválido."),
  valorCredito: valorMonetario,
  prazoMeses: z.number().int().min(120).max(420),
  parcelaEstimada: valorMonetario,
});

export const leadHomeEquitySchema = z.object({
  ...camposComuns,
  dataNascimento: dataNascimentoSchema,
  renda: valorMonetario,
  tipoRemuneracao: z.enum(["Assalariado", "Empresário / Autônomo"]),
  objetivoCredito: z.enum([
    "Investir no meu negócio",
    "Quitação de dívidas caras",
    "Reformas e construções",
    "Planejamento sucessório",
    "Consumo",
  ]),
  tipoImovel: z.enum(["Apartamento", "Casa", "Terreno em condomínio", "Galpão", "Sala Comercial", "Loja"]),
  cep: z.string().max(L.cep, "CEP inválido.").transform((v) => v.replace(/\D/g, "")).refine((v) => v.length === 8, "CEP inválido."),
  numero: z.string().trim().min(1, "Informe o número.").max(L.numero, "Número muito longo."),
  areaM2: areaMaxima,
  valorImovel: valorMonetario,
  imovelQuitado: z.boolean(),
  saldoDevedor: valorMonetario.optional(),
  // Derivados do simulador no momento do envio.
  valorCreditoEstimado: valorMonetario,
  prazoMeses: z.number().int().min(60).max(240),
  parcelaEstimada: valorMonetario,
}).superRefine((dados, ctx) => {
  if (!dados.imovelQuitado && dados.saldoDevedor === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["saldoDevedor"],
      message: "Informe o saldo devedor.",
    });
  }
});

export const leadImovelSchema = z.object({
  ...camposComuns,
  imovelId: z.string().uuid().optional(),
  formaPagamento: z.enum(["financiamento", "a_vista", "fgts_financiamento", "permuta"]).optional(),
  prazoCompra: z.enum(["imediato", "ate_3_meses", "ate_6_meses", "pesquisando"]).optional(),
  possuiEntrada: z.string().max(100).optional(),
  valorEntrada: valorMonetario.optional(),
  jaTemAprovacao: z.boolean().optional(),
  observacoes: z.string().max(1000, "Observações muito longas.").optional(),
});

/** Prazo do consórcio: o formulário oferece faixas e envia o teto de cada uma (meses). */
export const PRAZOS_CONSORCIO = [60, 120, 180, 240] as const;

/** Segmentos da landing /consorcio/. O valor vai para `lead_consorcio.segmento` (texto livre). */
export const SEGMENTOS_CONSORCIO = ["imovel", "veiculo", "pesados"] as const;
export type SegmentoConsorcio = (typeof SEGMENTOS_CONSORCIO)[number];

export const ROTULOS_SEGMENTO_CONSORCIO: Record<SegmentoConsorcio, string> = {
  imovel: "Imóvel",
  veiculo: "Automóvel",
  pesados: "Veículo pesado",
};

/** Objetivos por segmento. O texto legível é o que fica gravado em `objetivo`. */
export const OBJETIVOS_POR_SEGMENTO: Record<SegmentoConsorcio, readonly string[]> = {
  imovel: ["Comprar imóvel", "Construir ou reformar", "Investimento"],
  veiculo: ["Comprar carro", "Trocar de carro"],
  pesados: ["Comprar caminhão ou ônibus", "Comprar máquina ou implemento", "Renovar frota"],
};

// Formulário da landing /consorcio/ (origem lp-consorcio). Sem CPF nem data de
// nascimento: é um primeiro contato, a administradora pede os documentos depois.
export const leadConsorcioSchema = z
  .object({
    ...camposComuns,
    segmento: z.enum(SEGMENTOS_CONSORCIO),
    valorCarta: valorMonetario.refine((v) => v > 0, "Informe o valor da carta."),
    prazoMeses: z.number().int().refine((v) => (PRAZOS_CONSORCIO as readonly number[]).includes(v), "Prazo inválido."),
    objetivo: z.string().max(100),
    jaPossuiConsorcio: z.boolean(),
  })
  .refine((d) => OBJETIVOS_POR_SEGMENTO[d.segmento].includes(d.objetivo), {
    path: ["objetivo"],
    message: "Objetivo inválido para o segmento escolhido.",
  });

export const schemaPorTipo = {
  financiamento: leadFinanciamentoSchema,
  "home-equity": leadHomeEquitySchema,
  consorcio: leadConsorcioSchema,
  imoveis: leadImovelSchema,
} as const;

export type LeadTipo = keyof typeof schemaPorTipo;
export type LeadFinanciamentoInput = z.infer<typeof leadFinanciamentoSchema>;
export type LeadHomeEquityInput = z.infer<typeof leadHomeEquitySchema>;
export type LeadConsorcioInput = z.infer<typeof leadConsorcioSchema>;
export type LeadImovelInput = z.infer<typeof leadImovelSchema>;
