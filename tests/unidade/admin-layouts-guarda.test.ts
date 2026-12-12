import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("@/lib/admin/auth", () => ({ garantirAdminOuRedirecionar: vi.fn() }));

import { garantirAdminOuRedirecionar } from "@/lib/admin/auth";
import LayoutPosts from "@/app/admin/(protected)/posts/layout";
import LayoutImoveis from "@/app/admin/(protected)/imoveis/layout";
import LayoutParametros from "@/app/admin/(protected)/parametros/layout";

afterEach(() => vi.clearAllMocks());

// Corretor não gerencia conteúdo nem taxas: a guarda de página é a primeira linha
// de defesa (a RLS e `exigirAdmin` nas actions são as outras duas).
const layouts: Array<[string, (p: { children: React.ReactNode }) => Promise<unknown>]> = [
  ["posts", LayoutPosts],
  ["imoveis", LayoutImoveis],
  ["parametros", LayoutParametros],
];

describe.each(layouts)("layout de /admin/%s", (_nome, Layout) => {
  test("chama garantirAdminOuRedirecionar e devolve os filhos quando é admin", async () => {
    vi.mocked(garantirAdminOuRedirecionar).mockResolvedValue(undefined);
    const filhos = "conteudo";
    expect(await Layout({ children: filhos })).toBe(filhos);
    expect(garantirAdminOuRedirecionar).toHaveBeenCalledTimes(1);
  });

  test("quando a guarda redireciona (lança), os filhos nunca são devolvidos", async () => {
    vi.mocked(garantirAdminOuRedirecionar).mockRejectedValue(new Error("REDIRECT:/admin/crm/"));
    await expect(Layout({ children: "conteudo" })).rejects.toThrow("REDIRECT:/admin/crm/");
  });
});
