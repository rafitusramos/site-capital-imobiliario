/**
 * Origem do lead em português simples, a partir do jsonb `leads.utm`
 * (capturado por lib/utm.ts). Camada pura. Os valores vêm da URL que o
 * visitante abriu: são texto livre, nunca confiáveis além de exibição.
 *
 * O hub de publicações monta os links dos anúncios com utm_source=meta,
 * utm_medium=paid e utm_content=<código de 6 caracteres>, o mesmo código
 * exibido no painel dele.
 */

type Utm = Record<string, unknown> | null | undefined;

const FONTES_META: ReadonlySet<string> = new Set(["meta", "facebook", "fb", "instagram", "ig"]);
const MEIOS_PAGOS: ReadonlySet<string> = new Set(["paid", "cpc", "ppc", "paid_social", "paidsocial"]);

function texto(utm: Utm, chave: string): string {
  const valor = utm?.[chave];
  return typeof valor === "string" ? valor.trim() : "";
}

/** Código em maiúsculas, ou `null` se não tiver o formato do hub (6 letras/números). */
export function normalizarCodigoAnuncio(valor: string | null | undefined): string | null {
  const codigo = (valor ?? "").trim().toUpperCase();
  return /^[A-Z0-9]{6}$/.test(codigo) ? codigo : null;
}

function anuncioDaMeta(utm: Utm): boolean {
  return (
    FONTES_META.has(texto(utm, "utm_source").toLowerCase()) && MEIOS_PAGOS.has(texto(utm, "utm_medium").toLowerCase())
  );
}

/** Código do anúncio da Meta que trouxe o lead; `null` se não veio de um. */
export function codigoDoAnuncio(utm: Utm): string | null {
  return anuncioDaMeta(utm) ? normalizarCodigoAnuncio(texto(utm, "utm_content")) : null;
}

/** Texto para a tela, ou `null` quando não há nada a dizer (sem utm, ou só o referrer). */
export function descreverOrigem(utm: Utm): string | null {
  if (anuncioDaMeta(utm)) {
    const codigo = codigoDoAnuncio(utm);
    return codigo ? `Anúncio da Meta · código ${codigo}` : "Anúncio da Meta";
  }

  const fonte = texto(utm, "utm_source");
  const fonteMinuscula = fonte.toLowerCase();
  const meio = texto(utm, "utm_medium").toLowerCase();

  if (
    texto(utm, "gclid") ||
    texto(utm, "gbraid") ||
    texto(utm, "wbraid") ||
    (fonteMinuscula === "google" && MEIOS_PAGOS.has(meio))
  ) {
    return "Anúncio do Google";
  }
  // Link enviado pela automação de comentário → DM (lib/instagram/link.ts).
  if (fonteMinuscula === "instagram" && meio === "dm") return "Mensagem automática do Instagram";
  if (FONTES_META.has(fonteMinuscula)) return "Facebook ou Instagram";
  if (fonte) return `Link de campanha · ${fonte}`;
  // A Meta põe fbclid também em link de post comum: sozinho, não prova anúncio.
  if (texto(utm, "fbclid")) return "Facebook ou Instagram";
  if (meio || texto(utm, "utm_campaign") || texto(utm, "utm_content") || texto(utm, "utm_term")) return "Link de campanha";
  return null;
}
