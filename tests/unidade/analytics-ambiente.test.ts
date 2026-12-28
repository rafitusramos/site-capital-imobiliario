import { describe, expect, it } from "vitest";
import { ehHostDeProducao } from "@/lib/analytics/ambiente";

describe("ehHostDeProducao", () => {
  it("aceita só o domínio canônico", () => {
    expect(ehHostDeProducao("rtcapitalimobiliario.com.br")).toBe(true);
  });

  it.each([
    "site-capital-imobiliario-git-preview-rafitusramos-projects.vercel.app",
    "site-capital-imobiliario.vercel.app",
    "localhost",
    "127.0.0.1",
    "rtcapitalimobiliario.com.br.exemplo.com",
    "",
  ])("recusa %s", (host) => {
    expect(ehHostDeProducao(host)).toBe(false);
  });
});
