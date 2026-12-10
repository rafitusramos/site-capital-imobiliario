import { describe, expect, test } from "vitest";
import { MODO_CSP, NOME_CABECALHO_CSP, montarCsp, nomeDoCabecalhoCsp } from "@/lib/seguranca/csp";

const SUPABASE = "https://abc123.supabase.co";

function diretivas(csp: string): Record<string, string[]> {
  const mapa: Record<string, string[]> = {};
  for (const parte of csp.split(";")) {
    const [nome, ...valores] = parte.trim().split(/\s+/);
    if (nome) mapa[nome] = valores;
  }
  return mapa;
}

describe("montarCsp", () => {
  const csp = montarCsp({ supabaseUrl: SUPABASE });
  const d = diretivas(csp);

  test("o cabeçalho é o Report-Only (ainda não bloqueia nada)", () => {
    expect(MODO_CSP).toBe("report-only");
    expect(NOME_CABECALHO_CSP).toBe("Content-Security-Policy-Report-Only");
    expect(nomeDoCabecalhoCsp("enforce")).toBe("Content-Security-Policy");
  });

  test("report-only NÃO leva upgrade-insecure-requests (o navegador loga erro de console)", () => {
    expect(d).not.toHaveProperty("upgrade-insecure-requests");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  test("enforce leva upgrade-insecure-requests", () => {
    const enforce = diretivas(montarCsp({ supabaseUrl: SUPABASE, modo: "enforce" }));
    expect(enforce).toHaveProperty("upgrade-insecure-requests");
  });

  test("diretivas de endurecimento obrigatórias", () => {
    expect(d["default-src"]).toEqual(["'self'"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    expect(d["base-uri"]).toEqual(["'self'"]);
    expect(d["form-action"]).toEqual(["'self'"]);
    expect(d["frame-ancestors"]).toEqual(["'none'"]);
  });

  test("nunca usa unsafe-eval", () => {
    expect(csp).not.toContain("'unsafe-eval'");
  });

  test("scripts: inline liberado (Next sem nonce) e as tags de medição", () => {
    expect(d["script-src"]).toContain("'self'");
    expect(d["script-src"]).toContain("'unsafe-inline'");
    expect(d["script-src"]).toContain("https://www.googletagmanager.com");
    expect(d["script-src"]).toContain("https://connect.facebook.net");
  });

  test("inclui o host do Supabase vindo do ambiente em imagens e conexões", () => {
    expect(d["img-src"]).toContain("https:");
    expect(d["connect-src"]).toContain(SUPABASE);
  });

  test("connect-src cobre o host nu analytics.google.com", () => {
    expect(d["connect-src"]).toContain("https://analytics.google.com");
  });

  test("img-src: qualquer imagem https (logos externos do cadastro), sem lista por origem", () => {
    expect(d["img-src"]).toEqual(["'self'", "data:", "blob:", "https:"]);
  });

  test("vercel.live só entra em preview", () => {
    const prod = diretivas(montarCsp({ supabaseUrl: SUPABASE }));
    const prev = diretivas(montarCsp({ supabaseUrl: SUPABASE, preview: true }));
    for (const dir of ["script-src", "frame-src", "connect-src"]) {
      expect(prod[dir], dir).not.toContain("https://vercel.live");
      expect(prev[dir], dir).toContain("https://vercel.live");
    }
    expect(montarCsp({ supabaseUrl: SUPABASE })).not.toContain("vercel.live");
  });

  test("sem URL do Supabase válida, não deixa vazar valor lixo", () => {
    const sem = montarCsp({ supabaseUrl: "isto não é url" });
    expect(sem).not.toContain("isto");
    expect(diretivas(sem)["connect-src"]).toContain("'self'");
  });

  test("embeds: YouTube sem cookie, Google Maps e blob da prévia do PDF", () => {
    expect(d["frame-src"]).toContain("https://www.youtube-nocookie.com");
    expect(d["frame-src"]).toContain("https://maps.google.com");
    expect(d["frame-src"]).toContain("blob:");
  });

  test("worker do pdfjs (admin) e imagens data:/blob:", () => {
    expect(d["worker-src"]).toEqual(["'self'", "blob:"]);
    expect(d["img-src"]).toContain("data:");
    expect(d["img-src"]).toContain("blob:");
  });

  test("fontes são locais: sem fonts.googleapis.com", () => {
    expect(csp).not.toContain("fonts.googleapis.com");
    expect(d["font-src"]).toEqual(["'self'", "data:"]);
  });

  test("sem ponto-e-vírgula sobrando nem report-uri", () => {
    expect(csp).not.toMatch(/;\s*;/);
    expect(csp).not.toContain("report-uri");
    expect(csp).not.toContain("report-to");
  });
});
