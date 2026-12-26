import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

/** Trava da 045: três colunas da planta humanizada; a RLS e os grants são os da 044. */
const bruto = readFileSync(join(process.cwd(), "supabase", "migrations", "045_maquete_planta_humanizada.sql"), "utf8");
const sql = bruto.replace(/--.*$/gm, "");

describe("045: planta humanizada", () => {
  test("acrescenta as três colunas em imovel_maquetes, idempotente", () => {
    expect(sql).toMatch(/alter table public\.imovel_maquetes/);
    expect(sql).toMatch(/add column if not exists planta_humanizada_url text/);
    expect(sql).toMatch(/add column if not exists planta_humanizada_original text/);
    expect(sql).toMatch(/add column if not exists planta_humanizada_em timestamptz/);
  });
  test("sem begin/commit (a CLI já abre a transação)", () => {
    expect(sql).not.toMatch(/\bbegin;|\bcommit;/);
  });
  test("sem policy nem grant: herda a RLS da 044", () => {
    expect(sql).not.toMatch(/create policy|grant /);
  });
});
