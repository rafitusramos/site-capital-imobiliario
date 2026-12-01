import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

/**
 * Trava da 041: o RPC de lead de consórcio só pode ser chamado pela service_role,
 * com search_path fixo, e não pode apagar dados nem abrir transação própria.
 */
const sql = readFileSync(
  join(process.cwd(), "supabase", "migrations", "041_lead_consorcio_rpc.sql"),
  "utf8",
).replace(/--.*$/gm, "");

describe("041: criar_lead_consorcio", () => {
  // Como as RPCs de lead da 033: roda com o papel de quem chama (só a service_role
  // pode chamar), então security definer não acrescentaria nada além de risco.
  test("sem security definer, com search_path fixo", () => {
    expect(sql).toMatch(/create or replace function public\.criar_lead_consorcio\(/);
    expect(sql).not.toMatch(/security definer/);
    expect(sql).toMatch(/set search_path = public, pg_temp/);
  });

  test("revoga de public/anon/authenticated e concede só à service_role", () => {
    expect(sql).toMatch(
      /revoke execute on function public\.criar_lead_consorcio\([^)]*\)\s*from public, anon, authenticated;/,
    );
    expect(sql).toMatch(/grant execute on function public\.criar_lead_consorcio\([^)]*\)\s*to service_role;/);
    expect(sql).not.toMatch(/\bto (anon|authenticated|public)\b/);
  });

  test("parâmetros além do contato são default null", () => {
    for (const p of ["p_valor_carta", "p_prazo_meses", "p_objetivo", "p_ja_possui_consorcio", "p_segmento"]) {
      expect(sql).toMatch(new RegExp(`${p} [a-z]+ default null`));
    }
  });

  test("sem begin/commit nem comandos destrutivos", () => {
    expect(sql).not.toMatch(/\b(begin|commit)\s*;/i);
    expect(sql).not.toMatch(/drop\s+table|truncate|delete\s+from/i);
  });
});
