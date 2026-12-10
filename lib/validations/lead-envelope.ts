import { SITE_URL } from "@/lib/site";
import { schemaPorTipo, type LeadTipo } from "@/lib/validations/lead";

/**
 * Envelope do lead público (`tipo`, `paginaUrl`, `utm`): o que vem fora do
 * formulário e que o cliente controla por inteiro. Nada daqui derruba um lead
 * legítimo: `paginaUrl` e `utm` ruins são normalizados em silêncio; só `tipo`
 * desconhecido é recusado (o servidor não saberia qual schema aplicar).
 */

export function tipoDeLeadValido(tipo: unknown): tipo is LeadTipo {
  return typeof tipo === "string" && Object.prototype.hasOwnProperty.call(schemaPorTipo, tipo);
}

const LIMITE_PAGINA_URL = 500;
const LIMITE_VALOR_UTM = 200;

// Mesmas chaves que lib/utm.ts captura (UTMs, click IDs pagos e referrer externo).
export const CHAVES_UTM = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "fbclid",
  "wbraid",
  "gbraid",
  "referrer",
] as const;

function hostPermitido(host: string): boolean {
  const apex = new URL(SITE_URL).hostname;
  return (
    host === apex ||
    host === `www.${apex}` ||
    host === "localhost" ||
    host.endsWith(".vercel.app")
  );
}

/**
 * Guarda só caminho + query (até 500 caracteres) de uma URL do próprio site (produção,
 * preview da Vercel ou localhost). Qualquer outra coisa vira "" — nunca recusa o lead.
 */
export function normalizarPaginaUrl(valor: unknown): string {
  if (typeof valor !== "string" || !valor) return "";
  try {
    const url = new URL(valor, SITE_URL);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (!hostPermitido(url.hostname)) return "";
    return `${url.pathname}${url.search}`.slice(0, LIMITE_PAGINA_URL);
  } catch {
    return "";
  }
}

/** Mantém só as chaves de atribuição conhecidas, com valor texto de até 200 caracteres. */
export function filtrarUtm(valor: unknown): Record<string, string> {
  const saida: Record<string, string> = {};
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return saida;
  const origem = valor as Record<string, unknown>;
  for (const chave of CHAVES_UTM) {
    const v = Object.prototype.hasOwnProperty.call(origem, chave) ? origem[chave] : undefined;
    if (typeof v === "string" && v) saida[chave] = v.slice(0, LIMITE_VALOR_UTM);
  }
  return saida;
}
