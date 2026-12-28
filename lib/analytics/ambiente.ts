import { SITE_URL } from "@/lib/site";

const HOST_DE_PRODUCAO = new URL(SITE_URL).hostname;

/**
 * GA4, Google Ads e Meta Pixel só carregam no domínio público. Os deploys da
 * Vercel recebem a mesma env var do GA4, e a suíte E2E roda contra eles: em
 * dezembro de 2026, ~95% das visualizações do GA4 vinham de `*.vercel.app`.
 * A checagem é pelo host, e não por VERCEL_ENV, porque o deploy de produção
 * também responde num endereço `*.vercel.app`.
 */
export function ehHostDeProducao(hostname: string): boolean {
  return hostname === HOST_DE_PRODUCAO;
}
