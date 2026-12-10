import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { jsonLdSeguro } from "@/lib/seo/json-ld-seguro";

describe("jsonLdSeguro", () => {
  const perigoso = {
    "@type": "Product",
    name: "</script><script>alert(1)</script>",
    description: "a <!-- b --> & c > d",
    sep: "linha\u2028outra\u2029fim",
    aninhado: { lista: ["</SCRIPT>", 1, null, true] },
  };

  test("volta idêntico depois do JSON.parse", () => {
    expect(JSON.parse(jsonLdSeguro(perigoso))).toEqual(perigoso);
  });

  test("não deixa </script nem <!-- literais na saída", () => {
    const saida = jsonLdSeguro(perigoso);
    expect(saida.toLowerCase()).not.toContain("</script");
    expect(saida).not.toContain("<!--");
    expect(saida).not.toContain("<");
    expect(saida).not.toContain(">");
    expect(saida).not.toContain("&");
  });

  test("escapa os separadores de linha U+2028 e U+2029", () => {
    const saida = jsonLdSeguro(perigoso);
    expect(saida).not.toContain("\u2028");
    expect(saida).not.toContain("\u2029");
    expect(saida).toContain("\\u2028");
    expect(saida).toContain("\\u2029");
  });

  test("valor simples sem caracteres especiais fica igual ao JSON.stringify", () => {
    const v = { a: 1, b: "texto", c: [1, 2] };
    expect(jsonLdSeguro(v)).toBe(JSON.stringify(v));
  });
});

// Teste deliberado de varredura de código-fonte: um novo <script type="application/ld+json">
// escrito com JSON.stringify cru reabriria a falha e nenhum teste de comportamento
// perceberia (a página renderiza normalmente). Aqui falha na hora.
describe("todo JSON-LD em dangerouslySetInnerHTML usa jsonLdSeguro", () => {
  const arquivos = [
    "app/(site)/layout.tsx",
    "app/(site)/blog/page.tsx",
    "app/(site)/blog/[slug]/page.tsx",
    "app/(site)/consorcio/page.tsx",
    "app/(site)/financiamento/page.tsx",
    "app/(site)/home_equity/page.tsx",
    "app/(site)/imoveis/page.tsx",
    "app/(site)/imoveis/[slug]/page.tsx",
    "app/(site)/sobre/page.tsx",
  ];

  test.each(arquivos)("%s", (arquivo) => {
    const fonte = readFileSync(arquivo, "utf8");
    expect(fonte).toContain("jsonLdSeguro(");
    expect(fonte).not.toMatch(/__html:\s*JSON\.stringify\(/);
    expect(fonte).not.toMatch(/JSON\.stringify\(/);
  });
});
