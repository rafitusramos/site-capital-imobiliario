import { describe, expect, test } from "vitest";
import nextConfig from "@/next.config";
import { NOME_CABECALHO_CSP } from "@/lib/seguranca/csp";

async function cabecalhos(): Promise<Record<string, string>> {
  const regras = await nextConfig.headers!();
  const regra = regras.find((r) => r.source === "/:path*");
  expect(regra).toBeDefined();
  return Object.fromEntries(regra!.headers.map((h) => [h.key, h.value]));
}

describe("next.config headers()", () => {
  test("cabeçalhos de segurança em todas as rotas", async () => {
    const h = await cabecalhos();
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Permissions-Policy"]).toBe("camera=(), microphone=(), geolocation=(), payment=(), usb=()");
    expect(h["Strict-Transport-Security"]).toBe("max-age=63072000; includeSubDomains");
    expect(h["Strict-Transport-Security"]).not.toContain("preload");
  });

  test("CSP vai só como Report-Only e traz frame-ancestors none", async () => {
    const h = await cabecalhos();
    expect(h[NOME_CABECALHO_CSP]).toContain("frame-ancestors 'none'");
    expect(h["Content-Security-Policy"]).toBeUndefined();
  });

  test("não anuncia X-Powered-By", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
