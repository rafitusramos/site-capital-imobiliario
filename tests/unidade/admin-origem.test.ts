import { describe, expect, test } from "vitest";
import { origemDeOutroSite } from "@/lib/admin/origem";

const req = (origin?: string) =>
  new Request("https://site.test/api/x/", { method: "POST", headers: origin ? { origin } : {} });

describe("origemDeOutroSite", () => {
  test("sem Origin segue", () => expect(origemDeOutroSite(req())).toBe(false));
  test("mesma origem segue", () => expect(origemDeOutroSite(req("https://site.test"))).toBe(false));
  test("outra origem recusa", () => expect(origemDeOutroSite(req("https://evil.test"))).toBe(true));
  test("Origin malformado recusa", () => expect(origemDeOutroSite(req("não é url"))).toBe(true));
});
