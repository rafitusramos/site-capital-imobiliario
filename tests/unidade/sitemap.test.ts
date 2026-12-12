import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("@/lib/queries/posts", () => ({ getPublishedPosts: vi.fn() }));
vi.mock("@/lib/queries/imoveis", () => ({ getImoveisParaSitemap: vi.fn() }));

import { getPublishedPosts } from "@/lib/queries/posts";
import { getImoveisParaSitemap } from "@/lib/queries/imoveis";
import sitemap from "@/app/sitemap";
import { SITE_URL } from "@/lib/site";

afterEach(() => vi.clearAllMocks());

const post = (sobre: Record<string, unknown> = {}) =>
  ({
    slug: "post-a",
    cover_image: "https://x.supabase.co/storage/v1/object/public/blog-images/a.webp",
    published_at: "2026-10-01T12:00:00+00:00",
    updated_at: "2026-11-20T12:00:00+00:00",
    revisado_em: null,
    ...sobre,
  }) as never;

function dados(posts: unknown[] = [], imoveis: unknown[] = []) {
  vi.mocked(getPublishedPosts).mockResolvedValue(posts as never);
  vi.mocked(getImoveisParaSitemap).mockResolvedValue(imoveis as never);
}

describe("app/sitemap.ts", () => {
  test("inclui as URLs que não podem sumir (herança do site antigo e legais)", async () => {
    dados();
    const urls = (await sitemap()).map((e) => e.url);
    for (const caminho of ["/", "/financiamento/", "/home_equity/", "/blog/", "/sobre/", "/imoveis/", "/consorcio/", "/politica-de-privacidade/", "/termos-de-uso/"]) {
      expect(urls).toContain(`${SITE_URL}${caminho}`);
    }
  });

  test("toda URL é absoluta, no domínio canônico e com barra final", async () => {
    dados([post()], [{ slug: "imovel-a", updated_at: "2026-11-01T00:00:00+00:00", imagens: [] }]);
    for (const { url } of await sitemap()) {
      expect(url.startsWith(`${SITE_URL}/`)).toBe(true);
      expect(url.endsWith("/")).toBe(true);
    }
  });

  test("lastModified das páginas fixas é a data escrita à mão, nunca a de hoje", async () => {
    dados();
    const fixas = await sitemap();
    const inicio = fixas.find((e) => e.url === `${SITE_URL}/`);
    expect(inicio?.lastModified).toBe("2026-07-28");
    for (const e of fixas) expect(String(e.lastModified)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const hoje = new Date().toISOString().slice(0, 10);
    expect(fixas.some((e) => e.lastModified === hoje)).toBe(false);
  });

  test("post usa dataDeModificacao (revisão real, senão publicação) e leva a capa em images", async () => {
    dados([post({ slug: "revisado", revisado_em: "2026-11-10" }), post({ slug: "so-publicado" })]);
    const entradas = await sitemap();
    const revisado = entradas.find((e) => e.url === `${SITE_URL}/blog/revisado/`);
    const publicado = entradas.find((e) => e.url === `${SITE_URL}/blog/so-publicado/`);
    expect(revisado?.lastModified).toBe("2026-11-10");
    // updated_at (muda a cada salvamento) não pode virar lastmod quando há publicação.
    expect(publicado?.lastModified).toBe("2026-10-01T12:00:00+00:00");
    expect(revisado?.images).toEqual(["https://x.supabase.co/storage/v1/object/public/blog-images/a.webp"]);
  });

  test("post sem capa sai com images vazio", async () => {
    dados([post({ cover_image: null })]);
    const e = (await sitemap()).find((x) => x.url === `${SITE_URL}/blog/post-a/`);
    expect(e?.images).toEqual([]);
  });

  test("imóvel usa updated_at e as imagens de todas as galerias, sem repetir", async () => {
    dados([], [
      {
        slug: "jabo",
        updated_at: "2026-11-01T00:00:00+00:00",
        imagens: [{ url: "https://x/1.webp" }, { url: "https://x/1.webp" }, { url: "/img/2.webp" }],
      },
    ]);
    const e = (await sitemap()).find((x) => x.url === `${SITE_URL}/imoveis/jabo/`);
    expect(e?.lastModified).toBe("2026-11-01T00:00:00+00:00");
    expect(e?.images).toEqual(["https://x/1.webp", `${SITE_URL}/img/2.webp`]);
  });

  test("falha ao ler posts propaga (a Vercel mantém o sitemap anterior em vez de publicar um incompleto)", async () => {
    vi.mocked(getPublishedPosts).mockRejectedValue(new Error("supabase fora"));
    vi.mocked(getImoveisParaSitemap).mockResolvedValue([]);
    await expect(sitemap()).rejects.toThrow("supabase fora");
  });
});
