/**
 * Redirects 308 de URLs que nunca existiram (ou foram renomeadas) mas aparecem em
 * links internos dos artigos e na auditoria OpenSEO de 28/11/2026. Os links nos
 * artigos também foram corrigidos na fonte (migration 040); estes redirects cobrem
 * o que sobrar e qualquer link externo antigo.
 *
 * Armadilha: o projeto usa `trailingSlash: true` e o Next aplica primeiro o redirect
 * interno que acrescenta a barra final. Por isso todo `source` termina em `/`:
 * um source sem barra nunca casaria.
 */
export type RedirectLegado = {
  source: string;
  destination: string;
  permanent: true;
};

const PARES: ReadonlyArray<readonly [string, string]> = [
  ["/home-equity/", "/home_equity/"],
  ["/home-equity/simulador/", "/home_equity/"],
  ["/simulador/home-equity/", "/home_equity/"],
  ["/simulador/financiamento/", "/financiamento/"],
  ["/financiamento/simulador/", "/financiamento/"],
  ["/fiananciamento/", "/financiamento/"],
  ["/blog/taxas-financiamento-imobiliario-2026/", "/blog/taxas-de-financiamento-imobiliario/"],
  [
    "/blog/como-usar-fgts-financiamento-2026/",
    "/blog/como-usar-o-fgts-no-financiamento-e-na-compra-do-imovel/",
  ],
  [
    "/blog/custos-compra-imovel-itbi-escritura-registro/",
    "/blog/quanto-custa-comprar-um-imovel-cartorio-itbi/",
  ],
  [
    "/blog/portabilidade-financiamento-imobiliario/",
    "/blog/portabilidade-de-financiamento-vale-a-pena/",
  ],
  ["/blog/quanto-meu-imovel-libera-credito/", "/blog/quanto-meu-imovel-libera-de-credito/"],
  [
    "/blog/sac-ou-price-qual-tabela-escolher/",
    "/blog/tabela-sac-ou-price-que-os-bancos-nao-mostram-no-balcao/",
  ],
  [
    "/blog/condominios-vinhedo-analise-mercado/",
    "/blog/os-condominios-de-vinhedo-analise-dos-precos/",
  ],
];

export const REDIRECTS_LEGADOS: RedirectLegado[] = PARES.map(([source, destination]) => ({
  source,
  destination,
  permanent: true,
}));
