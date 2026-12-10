/**
 * Serializa um objeto JSON-LD para ir dentro de `<script type="application/ld+json">`
 * via `dangerouslySetInnerHTML`.
 *
 * `JSON.stringify` cru não escapa `<`: um título ou FAQ vindo do banco com
 * `</script>` fecharia a tag e o resto viraria HTML executável. Aqui `<`, `>`, `&`
 * e os separadores U+2028/U+2029 viram escapes `\uXXXX`, que continuam JSON válido
 * e voltam idênticos no `JSON.parse`. Todo JSON-LD do site passa por esta função
 * (travado em tests/unidade/json-ld-seguro.test.ts).
 */
export function jsonLdSeguro(valor: unknown): string {
  return JSON.stringify(valor)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
