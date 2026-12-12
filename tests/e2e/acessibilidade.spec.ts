import AxeBuilder from "@axe-core/playwright";
import { aguardarHidratacao } from "./apoio/pagina";
import { expect, test } from "./apoio/trava";

/*
 * SOMENTE LEITURA. Varredura axe-core (WCAG 2.0/2.1 A e AA) nas páginas públicas principais.
 * Só violações `serious` e `critical` entram. Violação existente em produção NÃO é escondida (achados de 2026-12-12 no PR #133):
 * fica listada em LINHA_DE_BASE abaixo (por página e regra), com o motivo, e o teste
 *  - REPROVA se aparecer regra fora da linha de base (regressão), e
 *  - REPROVA se uma regra da linha de base deixar de ocorrer (corrigida: remova-a da lista).
 * Ao corrigir o site, a linha de base só pode encolher.
 */
type Linha = Record<string, string>; // regra axe -> motivo/observação
const LINHA_DE_BASE: Record<string, Linha> = {
  "/": {},
  "/financiamento/": {},
  "/home_equity/": {},
  "/consorcio/": {},
  "/sobre/": {},
  "/blog/": {
    "color-contrast": "1 nó: data do post em destaque (.post-destaque .post-data); medido em 2026-12-12",
  },
  "/imoveis/": {},
  "/politica-de-privacidade/": {
    "color-contrast": "16 nós: numeração das seções (h2 .num), #8a6c48 sobre #f2efe7 = 4,23:1 (mínimo 4,5:1); medido em 2026-12-12",
    "link-in-text-block": "6 links dentro de parágrafo distinguidos só pela cor (sem sublinhado); medido em 2026-12-12",
  },
};

const PAGINAS = Object.keys(LINHA_DE_BASE);

for (const caminho of PAGINAS) {
  test(`axe ${caminho}: sem violação serious/critical fora da linha de base`, async ({ page }) => {
    const resposta = await page.goto(caminho);
    expect(resposta?.status()).toBe(200);
    await aguardarHidratacao(page);

    const resultado = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const graves = resultado.violations.filter((v) => v.impact === "serious" || v.impact === "critical");

    const detalhe = graves
      .map((v) => `${v.id} (${v.impact}, ${v.nodes.length} nó(s)): ${v.help}\n   ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join("\n   ")}`)
      .join("\n");
    test.info().annotations.push({ type: "axe", description: graves.map((v) => `${v.id}:${v.nodes.length}`).join(",") || "nenhuma" });

    const base = LINHA_DE_BASE[caminho];
    const novas = graves.filter((v) => !(v.id in base));
    expect(novas.map((v) => v.id), `Violações novas em ${caminho}:\n${detalhe}`).toEqual([]);

    const ocorridas = new Set(graves.map((v) => v.id));
    const corrigidas = Object.keys(base).filter((id) => !ocorridas.has(id));
    expect(corrigidas, `Regras da linha de base que não ocorrem mais em ${caminho}: remova-as da LINHA_DE_BASE`).toEqual([]);
  });
}
