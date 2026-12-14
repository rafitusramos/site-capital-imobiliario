import { type Locator, type Page } from "@playwright/test";
import { aguardarHidratacao } from "./pagina";
import { expect, test as base } from "./trava";

/**
 * Specs de admin: `test` da trava de escrita (./trava) mais o pulo automático
 * quando não há usuário de QA. A trava vale para TODO spec e está em ./trava.ts;
 * a política (somente leitura, mesmo banco de produção) está em
 * tests/functional-tests/README.md.
 *
 * O usuário de QA é CORRETOR (não admin) e só enxerga o lead de QA que lhe foi
 * atribuído. Specs que exigem admin (posts, imóveis, parâmetros, exclusão,
 * exportação) se pulam com motivo claro via `abrirAdmin`/`exigirAdmin`.
 */

export const ESTADO_ADMIN = ".auth/admin.json";
export const MOTIVO_SEM_QA = "sem usuário de QA (.env.e2e.local)";
export const MOTIVO_SO_ADMIN = "exige admin; o usuário de QA é corretor";

export const test = base.extend<{ qaDisponivel: void }>({
  qaDisponivel: [
    async ({}, use, testInfo) => {
      if (!process.env.E2E_EMAIL || !process.env.E2E_SENHA) {
        testInfo.skip(true, MOTIVO_SEM_QA);
      }
      await use();
    },
    { auto: true },
  ],
});

export { expect };

/**
 * Clica em "Editar lead" até o modal abrir: antes da hidratação o clique se perde.
 * Só clica de novo se o modal NÃO está aberto (com ele aberto o overlay interceptaria).
 */
export async function abrirModalDoLead(page: Page, editar: Locator): Promise<Locator> {
  const modal = page.getByRole("dialog", { name: /^Lead / });
  await expect(async () => {
    if (!(await modal.isVisible())) await editar.click();
    await expect(modal).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  return modal;
}

/**
 * Abre uma rota de admin. Pula o teste (com motivo) se a sessão não vale ou se
 * o usuário de QA não é admin — em vez de reprovar por problema de ambiente.
 */
export async function abrirAdmin(page: Page, caminho: string): Promise<void> {
  await page.goto(caminho);
  const atual = new URL(page.url()).pathname;
  if (atual.startsWith("/admin/login")) {
    test.skip(true, "sessão do usuário de QA não autenticou (credenciais inválidas?)");
  }
  const alvo = caminho.split("?")[0].replace(/\/$/, "");
  if (!atual.startsWith(alvo)) {
    test.skip(true, `usuário de QA sem acesso a ${alvo} (não é admin?) — redirecionado para ${atual}`);
  }
  // Decisões de skip por contagem (leads, linhas) só valem depois da hidratação.
  await aguardarHidratacao(page);
}

/** Pula o teste quando o usuário de QA (corretor) não é admin. Chame depois de `abrirAdmin`. */
export function exigirAdmin(temRecursoDeAdmin: boolean, recurso: string): void {
  test.skip(!temRecursoDeAdmin, `${MOTIVO_SO_ADMIN}: ${recurso}`);
}
