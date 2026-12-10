import { describe, expect, test } from "vitest";
import { NOME_CABECALHO_CSP, montarCsp } from "@/lib/seguranca/csp";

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
    expect(NOME_CABECALHO_CSP).toBe("Content-Security-Policy-Report-Only");
  });

  test("diretivas de endurecimento obrigatórias", () => {
    expect(d["default-src"]).toEqual(["'self'"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    expect(d["base-uri"]).toEqual(["'self'"]);
    expect(d["form-action"]).toEqual(["'self'"]);
    expect(d["frame-ancestors"]).toEqual(["'none'"]);
    expect(d).toHaveProperty("upgrade-insecure-requests");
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
    expect(d["img-src"]).toContain(SUPABASE);
    expect(d["connect-src"]).toContain(SUPABASE);
  });

  test("sem URL do Supabase válida, não deixa vazar valor lixo", () => {
    const sem = montarCsp({ supabaseUrl: "isto não é url" });
    expect(sem).not.toContain("isto");
    expect(diretivas(sem)["img-src"]).toContain("'self'");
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
    expect(d["img-src"]).toContain("https://img.youtube.com");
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
