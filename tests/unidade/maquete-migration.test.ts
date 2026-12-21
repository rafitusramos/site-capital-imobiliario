import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

/**
 * Trava da 044: maquete 3D. Leitura pública só de publicada + imóvel ativo,
 * escrita só de admin, RPC de fotos com search_path fixo e sem acesso anônimo.
 */
const bruto = readFileSync(
  join(process.cwd(), "supabase", "migrations", "044_imovel_maquetes.sql"),
  "utf8",
);
const sql = bruto.replace(/--.*$/gm, "");

function policies(): string[] {
  return sql.split(/(?=create policy)/).filter((t) => t.startsWith("create policy")).map((t) => t.split(";")[0]);
}

describe("044: imovel_maquetes", () => {
  test("cria as duas tabelas com a FK única da tipologia", () => {
    expect(sql).toMatch(/create table public\.imovel_maquetes/);
    expect(sql).toMatch(/create table public\.imovel_maquete_fotos/);
    expect(sql).toMatch(
      /tipologia_id uuid not null unique references public\.imovel_tipologias\(id\) on delete cascade/,
    );
  });

  test("checks de status e origem", () => {
    expect(sql).toMatch(/check \(status in \('rascunho', ?'publicada'\)\)/);
    expect(sql).toMatch(/check \(origem in \('construtora', ?'ia'\)\)/);
  });

  test("RLS ligada nas duas tabelas", () => {
    expect(sql).toMatch(/alter table public\.imovel_maquetes enable row level security/);
    expect(sql).toMatch(/alter table public\.imovel_maquete_fotos enable row level security/);
  });

  test("escrita só para admin autenticado", () => {
    const escrita = policies().filter((p) => /for (all|insert|update|delete)/.test(p));
    expect(escrita).toHaveLength(2);
    for (const p of escrita) {
      expect(p).toMatch(/to authenticated/);
      expect(p).toMatch(/public\.eh_admin\(\)/);
    }
  });

  test("leitura pública exige publicada e imóvel ativo", () => {
    const leitura = policies().filter((p) => /for select/.test(p));
    expect(leitura).toHaveLength(2);
    for (const p of leitura) {
      expect(p).toMatch(/status = 'publicada'/);
      expect(p).toMatch(/status = 'ativo'/);
    }
  });

  test("anon só tem SELECT", () => {
    for (const t of ["imovel_maquetes", "imovel_maquete_fotos"]) {
      expect(sql).toMatch(
        new RegExp(`revoke all on public\\.${t} from anon;\\s*grant select on public\\.${t} to anon;`),
      );
    }
    expect(sql).not.toMatch(/grant (?!select )[a-z, ]+ on public\.imovel_maquete\w* to anon/);
  });

  test("RPC salvar_maquete_fotos: invoker, search_path fixo, só authenticated", () => {
    expect(sql).toMatch(/create or replace function public\.salvar_maquete_fotos\(/);
    expect(sql).toMatch(/security invoker/);
    expect(sql).not.toMatch(/security definer/);
    expect(sql).toMatch(/set search_path = public, pg_temp/);
    expect(sql).toMatch(
      /revoke execute on function public\.salvar_maquete_fotos\(uuid, jsonb\)\s*from public, anon;/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.salvar_maquete_fotos\(uuid, jsonb\)\s*to authenticated;/,
    );
    expect(sql).toMatch(/MAQUETE_NAO_ENCONTRADA/);
    expect(sql).toMatch(/ITEM_NAO_ENCONTRADO/);
  });

  test("sem begin/commit, drop table ou truncate", () => {
    expect(sql).not.toMatch(/\b(begin|commit)\s*;/i);
    expect(sql).not.toMatch(/drop\s+table|truncate/i);
  });

  test("delete from só no corpo da RPC, com a marca de aprovação do guarda de CI", () => {
    const ocorrencias = sql.match(/delete\s+from/gi) ?? [];
    expect(ocorrencias).toHaveLength(1);
    expect(sql.indexOf("delete from")).toBeGreaterThan(sql.indexOf("create or replace function"));
    expect(bruto).toMatch(/^-- destrutivo: aprovado\s*$/m);
    expect(bruto.indexOf("-- destrutivo: aprovado")).toBeLessThan(bruto.indexOf("create or replace function"));
  });
});
