import { describe, expect, test } from "vitest";
import { z } from "zod";
import "@/lib/validations/lead";

describe("zod sem JIT (evita a sonda new Function bloqueada pela CSP)", () => {
  test("importar os schemas de lead liga jitless", () => {
    expect(z.config().jitless).toBe(true);
  });
});
