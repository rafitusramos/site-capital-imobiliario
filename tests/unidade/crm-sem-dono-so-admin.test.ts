import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

/**
 * Trava da 043: lead sem responsável (`corretor_id is null`) é só de admin.
 * Vale a definição VIGENTE de cada policy: a última migration que a recria vence.
 */
const PASTA = join(process.cwd(), "supabase", "migrations");
const arquivos = readdirSync(PASTA).filter((f) => f.endsWith(".sql")).sort();
const semComentario = (f: string) => readFileSync(join(PASTA, f), "utf8").replace(/--.*$/gm, "");
const sql043 = semComentario("043_crm_sem_dono_so_admin.sql");

/** Definição vigente de uma policy: o último `create policy "nome"` entre todas as migrations. */
function vigente(nome: string): string {
  let ultima = "";
  for (const f of arquivos) {
    const m = [...semComentario(f).matchAll(new RegExp(String.raw`create policy "${nome}"[\s\S]*?;`, "gi"))];
    if (m.length) ultima = m[m.length - 1][0];
  }
  return ultima;
}

const POLICIES_POR_DONO = [
  "leads_membros_select",
  "leads_membros_insert",
  "leads_membros_update",
  "lead_financiamento_crud",
  "lead_home_equity_crud",
  "lead_imovel_crud",
  "lead_consorcio_crud",
  "lead_status_historico_select",
  "lead_interacoes_select",
  "lead_interacoes_insert",
  "lead_interacoes_update_autor_ou_admin",
  "lead_interacoes_delete_autor_ou_admin",
  "crm_lembretes_crud",
  "lead_tags_crud",
];

describe("043: lead sem dono é só de admin", () => {
  test("a 043 não contém `corretor_id is null`", () => {
    expect(sql043).not.toMatch(/corretor_id\s+is\s+null/i);
  });

  test.each(POLICIES_POR_DONO)("%s vigente: sem `corretor_id is null`, com admin ou dono", (nome) => {
    const p = vigente(nome);
    expect(p, `policy ${nome} não encontrada`).not.toBe("");
    expect(p).not.toMatch(/corretor_id\s+is\s+null/i);
    expect(p).toMatch(/to authenticated/);
    expect(p).toMatch(/public\.eh_membro_crm\(\)/);
    if (/corretor_id/.test(p)) {
      expect(p).toMatch(/public\.eh_admin\(\) or (l\.)?corretor_id = \(select auth\.uid\(\)\)/);
    }
  });

  test("a 043 recria todas as policies por dono, cada uma com drop policy if exists", () => {
    for (const nome of POLICIES_POR_DONO) {
      expect(sql043, nome).toMatch(new RegExp(`drop policy if exists "${nome}"`));
      expect(sql043, nome).toMatch(new RegExp(`create policy "${nome}"`));
    }
  });

  test("sem begin/commit nem comando destrutivo", () => {
    expect(sql043).not.toMatch(/^\s*(begin|commit);/im);
    expect(sql043).not.toMatch(/drop\s+table|truncate|delete\s+from/i);
  });

  test("DELETE em leads segue só de admin (a 043 não toca)", () => {
    expect(vigente("leads_admin_delete")).toMatch(/using \(public\.eh_admin\(\)\)/);
  });
});
