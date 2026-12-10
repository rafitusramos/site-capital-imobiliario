/**
 * Content-Security-Policy do site e do admin, montada num lugar só.
 *
 * Hoje sai como `Content-Security-Policy-Report-Only` (next.config.ts): o navegador
 * registra o que ela bloquearia, mas não bloqueia nada. Para virar política de verdade,
 * depois de preview e produção sem violações: troque `MODO_CSP` para "enforce". Isso muda
 * o nome do cabeçalho e acrescenta `upgrade-insecure-requests`, que só existe no modo
 * enforce (em Report-Only o navegador a ignora e loga erro de console em toda página).
 *
 * Este módulo é importado por `next.config.ts`, que não resolve o alias `@/`:
 * mantenha os imports relativos (hoje não há nenhum) e sem dependências.
 *
 * 'unsafe-inline' em script-src: o App Router injeta scripts inline (hidratação,
 * JSON-LD, init do gtag/Pixel). Trocar por nonce obrigaria toda página a ser
 * renderizada por requisição (nonce vem de cabeçalho dinâmico), matando ISR e as
 * páginas estáticas. Fica 'unsafe-inline' até haver motivo para pagar esse custo;
 * mesmo assim a política fecha objetos, base, formulários, frames e origens.
 *
 * Origem nova de terceiros (tag, embed, CDN): acrescente AQUI, na diretiva certa,
 * senão a violação aparece no console (hoje) ou quebra a página (depois de ativar).
 *
 * Sem `report-uri`/`report-to`: coletar relatórios exigiria rota nova de API.
 */

export type ModoCsp = "report-only" | "enforce";

/** Chave única para ativar a política: troque para "enforce". */
export const MODO_CSP: ModoCsp = "report-only";

export function nomeDoCabecalhoCsp(modo: ModoCsp): string {
  return modo === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
}

export const NOME_CABECALHO_CSP = nomeDoCabecalhoCsp(MODO_CSP);

// O curinga *.analytics.google.com não cobre o host nu analytics.google.com (/g/collect).
const GOOGLE_MEDICAO = [
  "https://analytics.google.com",
  "https://www.googletagmanager.com",
  "https://www.google-analytics.com",
  "https://*.google-analytics.com",
  "https://*.analytics.google.com",
  "https://*.g.doubleclick.net",
  "https://stats.g.doubleclick.net",
  "https://www.googleadservices.com",
  "https://googleads.g.doubleclick.net",
  "https://www.google.com",
];

const META_PIXEL = ["https://connect.facebook.net", "https://www.facebook.com"];

/** Origem (https://host) de uma URL do Supabase; nada se não for URL válida. */
function origemSupabase(url: string | undefined): string[] {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" ? [u.origin] : [];
  } catch {
    return [];
  }
}

export function montarCsp(
  opcoes: { supabaseUrl?: string; modo?: ModoCsp; preview?: boolean } = {},
): string {
  const supabase = origemSupabase(opcoes.supabaseUrl);
  // A barra de feedback que a Vercel injeta SÓ em deploy de preview (script, iframe e
  // conexões). Nunca em produção.
  const vercelLive = opcoes.preview ? ["https://vercel.live"] : [];

  const diretivas: Record<string, string[]> = {
    "default-src": ["'self'"],
    // gtag/js e fbevents.js (components/analytics/Tags.tsx). O Vercel Analytics é servido
    // de /_vercel/insights na própria origem.
    "script-src": ["'self'", "'unsafe-inline'", "https://www.googletagmanager.com", "https://connect.facebook.net", "https://www.googleadservices.com", "https://googleads.g.doubleclick.net", ...vercelLive],
    // Estilos inline: next/font, style={{}} e o CSS crítico do Next.
    "style-src": ["'self'", "'unsafe-inline'"],
    // Fotos: qualquer https. O cadastro do admin aceita URL externa (ex.: logo da construtora
    // em outro domínio) e os pixels do Google usam domínios regionais (google.com.br); não dá
    // para enumerar. Imagem não executa código, o risco é baixo. data:/blob: são as prévias.
    "img-src": ["'self'", "data:", "blob:", "https:"],
    // Fontes são locais (app/fonts), nada de fonts.googleapis.com.
    "font-src": ["'self'", "data:"],
    // fetch/XHR do navegador: Supabase (auth, REST, storage) e beacons de medição.
    "connect-src": ["'self'", ...supabase, ...GOOGLE_MEDICAO, ...META_PIXEL, ...vercelLive],
    // YouTube sem cookie e mapa embutido da página de imóvel; blob: é a prévia do PDF no admin.
    "frame-src": [
      "https://www.youtube-nocookie.com",
      "https://www.youtube.com",
      "https://maps.google.com",
      "https://www.google.com",
      "https://td.doubleclick.net",
      "blob:",
      ...vercelLive,
    ],
    "media-src": ["'self'", "blob:", "data:", ...supabase],
    // pdfjs-dist cria o worker a partir de um arquivo próprio; blob: cobre o fallback.
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  // Só vale em política que bloqueia: em Report-Only o navegador a ignora e loga erro.
  if (opcoes.modo === "enforce") diretivas["upgrade-insecure-requests"] = [];

  return Object.entries(diretivas)
    .map(([nome, valores]) => [nome, ...valores].join(" "))
    .join("; ");
}
