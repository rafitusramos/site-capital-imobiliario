"use server";

import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";
import {
  schemaPorTipo,
  type LeadTipo,
  type LeadFinanciamentoInput,
  type LeadHomeEquityInput,
  type LeadConsorcioInput,
  type LeadImovelInput,
} from "@/lib/validations/lead";
import { filtrarUtm, normalizarPaginaUrl, tipoDeLeadValido } from "@/lib/validations/lead-envelope";
import { after } from "next/server";
import { dispararAvisosNovoLead } from "@/lib/email/notificar";
import { camposDoFormulario } from "@/lib/email/campos-lead";
import { dispararWhatsAppNovoLead } from "@/lib/whatsapp/notificar";

export interface CriarLeadInput {
  tipo: LeadTipo;
  dados: Record<string, unknown>;
  paginaUrl: string;
  utm?: Record<string, string>;
  /** Campo honeypot — se vier preenchido, o envio é descartado silenciosamente. */
  honeypot?: string;
  /** Autorização LGPD marcada no formulário. Validado no servidor — nunca confiar no cliente. */
  consentimentoLgpd: boolean;
}

export interface CriarLeadResultado {
  sucesso: boolean;
  protocolo?: string;
  erro?: string;
}

async function obterIp(): Promise<string> {
  const h = await headers();
  const forwardedFor = h.get("x-forwarded-for");
  if (forwardedFor) return forwardedFor.split(",")[0].trim();
  return h.get("x-real-ip") ?? "desconhecido";
}

function parametrosFinanciamento(
  dados: LeadFinanciamentoInput,
  origem: string,
  paginaUrl: string,
  utm: Record<string, string>,
) {
  return {
    p_nome: dados.nome,
    p_email: dados.email,
    p_telefone: dados.telefone,
    p_cpf: dados.cpf ?? null,
    p_origem: origem,
    p_pagina_url: paginaUrl,
    p_utm: utm,
    p_valor_imovel: dados.valorImovel,
    p_percentual_entrada: dados.percentualEntrada,
    p_valor_entrada: dados.entradaDisponivel,
    p_valor_credito: dados.valorCredito,
    p_prazo_meses: dados.prazoMeses,
    p_parcela_estimada: dados.parcelaEstimada,
    p_renda_mensal: dados.renda,
    p_usa_fgts: dados.usaFgts,
    p_tipo_imovel: dados.tipoImovel,
    p_tipo_remuneracao: dados.tipoRemuneracao,
    p_momento_compra: dados.momentoCompra,
    p_cidade: dados.cidade,
    p_estado: dados.estado,
    p_consentimento_lgpd: true,
    p_data_nascimento: dados.dataNascimento,
  };
}

function parametrosHomeEquity(
  dados: LeadHomeEquityInput,
  origem: string,
  paginaUrl: string,
  utm: Record<string, string>,
) {
  return {
    p_nome: dados.nome,
    p_email: dados.email,
    p_telefone: dados.telefone,
    p_cpf: dados.cpf ?? null,
    p_origem: origem,
    p_pagina_url: paginaUrl,
    p_utm: utm,
    p_valor_imovel_garantia: dados.valorImovel,
    p_imovel_quitado: dados.imovelQuitado,
    p_saldo_devedor: dados.saldoDevedor ?? null,
    p_valor_credito_estimado: dados.valorCreditoEstimado,
    p_prazo_meses: dados.prazoMeses,
    p_parcela_estimada: dados.parcelaEstimada,
    p_finalidade: dados.objetivoCredito,
    p_tipo_imovel: dados.tipoImovel,
    p_renda_mensal: dados.renda,
    p_tipo_remuneracao: dados.tipoRemuneracao,
    p_cep: dados.cep,
    p_numero: dados.numero,
    p_area_m2: dados.areaM2,
    p_consentimento_lgpd: true,
    p_data_nascimento: dados.dataNascimento,
  };
}

function parametrosConsorcio(
  dados: LeadConsorcioInput,
  origem: string,
  paginaUrl: string,
  utm: Record<string, string>,
) {
  return {
    p_nome: dados.nome,
    p_email: dados.email,
    p_telefone: dados.telefone,
    p_cpf: dados.cpf ?? null,
    p_origem: origem,
    p_pagina_url: paginaUrl,
    p_utm: utm,
    p_valor_carta: dados.valorCarta,
    p_prazo_meses: dados.prazoMeses,
    p_objetivo: dados.objetivo,
    p_ja_possui_consorcio: dados.jaPossuiConsorcio,
    p_segmento: dados.segmento,
    p_consentimento_lgpd: true,
  };
}

function parametrosImovel(
  dados: LeadImovelInput,
  origem: string,
  paginaUrl: string,
  utm: Record<string, string>,
) {
  return {
    p_nome: dados.nome,
    p_email: dados.email,
    p_telefone: dados.telefone,
    p_cpf: dados.cpf ?? null,
    p_origem: origem,
    p_pagina_url: paginaUrl,
    p_utm: utm,
    p_imovel_id: dados.imovelId ?? null,
    p_forma_pagamento: dados.formaPagamento ?? null,
    p_prazo_compra: dados.prazoCompra ?? null,
    p_possui_entrada: dados.possuiEntrada ?? null,
    p_valor_entrada: dados.valorEntrada ?? null,
    p_ja_tem_aprovacao: dados.jaTemAprovacao ?? null,
    p_observacoes: dados.observacoes ?? null,
    p_consentimento_lgpd: true,
  };
}

const ORIGEM_POR_TIPO: Record<LeadTipo, string> = {
  financiamento: "lp-financiamento-sbpe",
  "home-equity": "lp-home-equity",
  consorcio: "lp-consorcio",
  imoveis: "lp-imovel",
};

export async function criarLead(input: CriarLeadInput): Promise<CriarLeadResultado> {
  // Honeypot: bot preencheu um campo que humano nenhum vê. Finge sucesso, não grava nada.
  if (input.honeypot) {
    return { sucesso: true, protocolo: "" };
  }

  // Consentimento LGPD é obrigatório para prosseguir — o cliente já bloqueia o
  // envio sem o checkbox marcado, mas o servidor nunca confia nisso sozinho.
  if (input.consentimentoLgpd !== true) {
    return {
      sucesso: false,
      erro: "É necessário autorizar o uso dos dados para enviar a solicitação.",
    };
  }

  // `tipo` vem do cliente: desconhecido não pode virar `schema undefined` (500).
  if (!tipoDeLeadValido(input.tipo)) {
    return { sucesso: false, erro: "Dados inválidos. Revise o formulário." };
  }

  const schema = schemaPorTipo[input.tipo];
  const parsed = schema.safeParse(input.dados);
  if (!parsed.success) {
    return { sucesso: false, erro: "Dados inválidos. Revise o formulário." };
  }

  const ip = await obterIp();
  const admin = createAdminClient();

  const { data: permitido, error: erroRateLimit } = await admin.rpc("registrar_tentativa_lead", {
    p_ip: ip,
  });
  if (erroRateLimit) throw erroRateLimit;
  if (!permitido) {
    return { sucesso: false, erro: "Muitas tentativas. Tente novamente em instantes." };
  }

  const origem = ORIGEM_POR_TIPO[input.tipo];
  const utm = filtrarUtm(input.utm);
  const paginaUrl = normalizarPaginaUrl(input.paginaUrl);

  let resultado: { data: Database["public"]["Tables"]["leads"]["Row"] | null; error: unknown };
  switch (input.tipo) {
    case "financiamento":
      resultado = await admin.rpc(
        "criar_lead_financiamento",
        parametrosFinanciamento(parsed.data as LeadFinanciamentoInput, origem, paginaUrl, utm),
      );
      break;
    case "home-equity":
      resultado = await admin.rpc(
        "criar_lead_home_equity",
        parametrosHomeEquity(parsed.data as LeadHomeEquityInput, origem, paginaUrl, utm),
      );
      break;
    case "consorcio":
      resultado = await admin.rpc(
        "criar_lead_consorcio",
        parametrosConsorcio(parsed.data as LeadConsorcioInput, origem, paginaUrl, utm),
      );
      break;
    case "imoveis":
      resultado = await admin.rpc(
        "criar_lead_imovel",
        parametrosImovel(parsed.data as LeadImovelInput, origem, paginaUrl, utm),
      );
      break;
  }

  const { data: lead, error } = resultado;
  if (error) throw error;
  if (!lead) throw new Error("RPC de criação de lead não retornou dados.");

  // E-mails (dono + confirmação ao lead) depois da resposta: o formulário não
  // espera o Resend, e nenhuma falha aqui afeta o lead já criado.
  try {
    const dados = parsed.data as Record<string, unknown>;
    const paraEmail = {
      id: lead.id,
      tipo: input.tipo,
      nome: lead.nome,
      email: String(dados.email ?? ""),
      telefone: lead.telefone,
      protocolo: lead.protocolo,
    };
    const campos = camposDoFormulario(input.tipo, dados);
    after(() => dispararAvisosNovoLead(paraEmail, campos));
  } catch (e) {
    console.error("[criarLead] não foi possível agendar os e-mails:", e);
  }

  // WhatsApp: o consentimento do formulário (a mesma caixa LGPD) vira o carimbo que o motor
  // exige. Se o carimbo falhar, o lead segue sem WhatsApp, nunca sem ser criado.
  try {
    const { data: carimbado, error: erroCarimbo } = await admin
      .from("leads")
      .update({ consentimento_whatsapp_em: new Date().toISOString() })
      .eq("id", lead.id)
      .select("id");
    if (erroCarimbo || !carimbado || carimbado.length === 0) {
      console.error("[criarLead] consentimento do WhatsApp não gravado:", erroCarimbo ?? "nenhuma linha atualizada");
    } else {
      after(() => dispararWhatsAppNovoLead(lead.id));
    }
  } catch (e) {
    console.error("[criarLead] não foi possível agendar o WhatsApp:", e);
  }

  return { sucesso: true, protocolo: lead.protocolo };
}
