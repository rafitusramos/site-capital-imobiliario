/**
 * Defesa em profundidade contra CSRF: a sessão é cookie, então um site de terceiros poderia
 * disparar um POST com o navegador do admin logado. Navegador sempre manda `Origin` em POST
 * cross-origin; presente e diferente da própria origem = recusa. Ausente (cliente que não é
 * navegador, ex.: teste) segue para a checagem de sessão normal.
 */
export function origemDeOutroSite(req: Request): boolean {
  const origem = req.headers.get("origin");
  if (!origem) return false;
  try {
    return new URL(origem).origin !== new URL(req.url).origin;
  } catch {
    return true;
  }
}
