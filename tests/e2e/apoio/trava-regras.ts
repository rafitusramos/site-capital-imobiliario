/**
 * Regras PURAS da trava de escrita da suíte E2E (sem Playwright, testáveis no Vitest).
 *
 * POLÍTICA (tests/functional-tests/README.md): todo deploy usa o MESMO banco de
 * produção, então a suíte é somente leitura. Esta trava recusa, em TODO spec:
 *   - toda Server Action (POST com o header `next-action`), salvo as LEITURAS
 *     nomeadas abaixo, que o spec precisa pedir com `test.use({ permitir: [...] })`;
 *   - toda chamada não-GET a `/api/**` do site, salvo as permissões nomeadas;
 *   - no `request` (APIRequestContext), qualquer não-GET para qualquer host.
 * Beacons de terceiros (GA, Meta) feitos pelo navegador não passam por aqui: não
 * tocam o nosso banco.
 */

/** Server Actions que só LEEM. Fora desta lista nenhuma ação pode ser liberada. */
export const LEITURAS_DE_ACAO = [
  "carregarDetalheLead",
  "simulacaoPendenteDoLead",
  "urlDownloadSimulacao",
  "listarPublicacoes",
] as const;

/** Permissões de rota/API, cada uma com a regra que a torna inofensiva. */
export const PERMISSOES_API = [
  // POST /api/admin/crm/simulacao/ com acao "previa": gera o PDF, não grava nem envia (crm-spec §3.7).
  "simulacao-previa",
  // POST na rota da simulação que o servidor DEVE recusar: só passa com lead inexistente
  // (UUID zerado ou inválido) ou corpo ilegível, então não há o que gravar ou enviar.
  "simulacao-recusada",
  // POST em /api/meta/webhook/ ou /api/meta/disparar/ SEM credencial válida: o servidor recusa.
  "api-recusa-sem-credencial",
  // POST em /storage/v1/object/list/<bucket> do Supabase (listagem, só leitura).
  "storage-list-anonimo",
] as const;

export type LeituraDeAcao = (typeof LEITURAS_DE_ACAO)[number];
export type PermissaoApi = (typeof PERMISSOES_API)[number];
export type Permissao = `acao:${LeituraDeAcao}` | PermissaoApi;

export const TODAS_PERMISSOES: readonly string[] = [
  ...LEITURAS_DE_ACAO.map((a) => `acao:${a}`),
  ...PERMISSOES_API,
];

/** Falha cedo em permissão inexistente (erro de digitação não pode virar brecha silenciosa). */
export function validarPermissoes(permitir: readonly string[]): void {
  for (const p of permitir) {
    if (!TODAS_PERMISSOES.includes(p)) {
      throw new Error(`permissão de trava desconhecida: "${p}". Válidas: ${TODAS_PERMISSOES.join(", ")}`);
    }
  }
}

export type RequisicaoVista = {
  metodo: string;
  url: string;
  cabecalhos: Record<string, string>;
  corpo: string | null;
};

export type Decisao = { bloquear: boolean; rotulo: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_ZERADO = "00000000-0000-4000-8000-000000000000";
const METODOS_DE_LEITURA = new Set(["GET", "HEAD", "OPTIONS"]);

function lerJson(corpo: string | null): Record<string, unknown> | null {
  if (!corpo) return null;
  try {
    const v: unknown = JSON.parse(corpo);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function leadInexistente(corpo: string | null): boolean {
  const json = lerJson(corpo);
  if (json === null) return true; // ilegível: a rota responde 400 antes de qualquer efeito
  const id = json.leadId;
  return typeof id !== "string" || !UUID.test(id) || id === UUID_ZERADO;
}

export type ContextoDaTrava = {
  /** Origem do site sob teste, p.ex. "https://x.vercel.app". */
  origemSite: string;
  permitir: readonly string[];
  /** Nome da Server Action a partir do id do header `next-action` (aprendido nos chunks JS). */
  nomeDaAcao?: (id: string) => string | undefined;
  /** `true` no APIRequestContext: qualquer não-GET para qualquer host é avaliado. */
  estrito?: boolean;
};

export function decidir(req: RequisicaoVista, ctx: ContextoDaTrava): Decisao {
  const metodo = req.metodo.toUpperCase();
  if (METODOS_DE_LEITURA.has(metodo)) return { bloquear: false, rotulo: "leitura" };

  let alvo: URL;
  try {
    alvo = new URL(req.url, ctx.origemSite);
  } catch {
    return { bloquear: true, rotulo: `url-invalida:${req.url}` };
  }
  const mesmaOrigem = alvo.origin === new URL(ctx.origemSite).origin;

  // 1. Server Action: identificada pelo header, em qualquer rota.
  const idAcao = req.cabecalhos["next-action"];
  if (idAcao !== undefined) {
    const nome = ctx.nomeDaAcao?.(idAcao);
    const rotulo = `acao:${nome ?? `desconhecida(${idAcao.slice(0, 10)})`}`;
    const liberada =
      nome !== undefined &&
      (LEITURAS_DE_ACAO as readonly string[]).includes(nome) &&
      ctx.permitir.includes(`acao:${nome}`);
    return { bloquear: !liberada, rotulo };
  }

  // 2. Rotas de API do próprio site.
  if (mesmaOrigem && alvo.pathname.startsWith("/api/")) {
    const rotulo = `api:${metodo} ${alvo.pathname}`;
    const rota = alvo.pathname.replace(/\/+$/, "");
    if (rota === "/api/admin/crm/simulacao") {
      const acao = lerJson(req.corpo)?.acao;
      if (acao === "previa" && ctx.permitir.includes("simulacao-previa")) return { bloquear: false, rotulo };
      if (ctx.permitir.includes("simulacao-recusada") && leadInexistente(req.corpo)) return { bloquear: false, rotulo };
    }
    if (
      (rota === "/api/meta/webhook" || rota === "/api/meta/disparar") &&
      ctx.permitir.includes("api-recusa-sem-credencial")
    ) {
      return { bloquear: false, rotulo };
    }
    return { bloquear: true, rotulo };
  }

  // 3. Resto: no navegador é terceiro/Supabase e fica de fora; no APIRequestContext tudo é avaliado.
  if (ctx.estrito) {
    const rotulo = `${metodo} ${alvo.origin}${alvo.pathname}`;
    if (alvo.pathname.startsWith("/storage/v1/object/list/") && ctx.permitir.includes("storage-list-anonimo")) {
      return { bloquear: false, rotulo };
    }
    return { bloquear: true, rotulo };
  }
  return { bloquear: false, rotulo: "terceiro" };
}

/** Extrai pares id -> nome de `createServerReference("<id>", ..., "<nome>")` num chunk do cliente. */
export function lerReferenciasDeAcao(js: string): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const m of js.matchAll(/createServerReference\)?\("([0-9a-f]{16,})",[^"]*?"([A-Za-z0-9_$]+)"\)/g)) {
    mapa.set(m[1], m[2]);
  }
  return mapa;
}
