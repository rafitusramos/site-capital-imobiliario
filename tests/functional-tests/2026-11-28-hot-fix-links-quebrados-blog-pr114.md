# Relatório de testes funcionais

- **Branch:** `hot-fix/links-quebrados-blog` (PR #114, base `Preview`)
- **Commit (SHA):** `85a286addd957a3c7b1f3fb6543375be5e43cf70` (head do PR; relatório e spec novo entram num commit seguinte)
- **URL do deploy:** <https://site-capital-imobiliario-git-hot-f-787173-rafitusramos-projects.vercel.app> (sem proteção de deploy)
- **Data/hora (America/Sao_Paulo):** 2026-11-28 22:10
- **Executor:** subagente Sonnet 5.5, skills `playwright-e2e` e `superpowers:test-driven-development`
- **Comando:** `E2E_BASE_URL=<url> npm run e2e`
- **Usuário de QA configurado:** sim

## Resumo

Rodada completa: **363 passaram, 2 falharam (flaky, ver abaixo), 2 pularam** (367 testes, 7,6 min).
Reexecução isolada dos dois specs que falharam (`blog-tabelas`, `landings`, projeto mobile): **26/26 passaram**.
Spec novo `tests/e2e/redirects-legados.spec.ts`: **88/88 passaram** (44 desktop + 44 mobile).

| Spec | Projeto | Passou | Falhou | Pulou |
| --- | --- | ---: | ---: | ---: |
| auth.setup | setup | 1 | 0 | 0 |
| redirects-legados (novo) | desktop / mobile | 44 / 44 | 0 / 0 | 0 |
| admin-acesso, admin-crm, admin-editor, admin-listas, admin-parametros, admin-simulacao-pdf, admin-simulacao-rota | desktop | 5/11/5/11/2/1/3 | 0 | 0 |
| admin-crm-simulacao | desktop | 7 | 0 | 1 |
| blog-autor | desktop / mobile | 8 / 7 | 0 | 0 / 1 |
| blog-tabelas | desktop / mobile | 2 / 1 | 0 / 1* | 0 |
| landings | desktop / mobile | 24 / 23 | 0 / 1* | 0 |
| imoveis-listagem, imoveis-redirect, imovel-pagina, legal | desktop e mobile | todos | 0 | 0 |
| instagram-dm, robos-ia, seo | desktop e mobile | todos | 0 | 0 |
| whatsapp-config, whatsapp-consentimento | desktop e mobile | todos | 0 | 0 |

\* Falhas na rodada completa, mobile: `blog-tabelas › nenhum artigo tem rolagem horizontal...` e `landings › /home_equity/ FAQ tem 9 perguntas...`. Páginas que este PR não toca; passaram ao reexecutar sozinhas (26/26), então são intermitência por carga (6 workers, preview serverless). Não são regressão do PR.

## Verificações direcionadas (spec novo)

### 1. Os 13 redirects (por source, desktop e mobile)

Para cada source: com barra final, o primeiro salto é **308 direto** ao destino e o destino responde **200** (cadeia de exatamente 2 respostas, sem encadeamento). Sem barra final, a navegação termina em 200 na URL de destino esperada (o salto extra 308 é o `trailingSlash`, esperado).

| Source | Destino | 308 direto + 200 | Sem barra termina em 200 |
| --- | --- | :-: | :-: |
| /home-equity/ | /home_equity/ | ok | ok |
| /home-equity/simulador/ | /home_equity/ | ok | ok |
| /simulador/home-equity/ | /home_equity/ | ok | ok |
| /simulador/financiamento/ | /financiamento/ | ok | ok |
| /financiamento/simulador/ | /financiamento/ | ok | ok |
| /fiananciamento/ | /financiamento/ | ok | ok |
| /blog/taxas-financiamento-imobiliario-2026/ | /blog/taxas-de-financiamento-imobiliario/ | ok | ok |
| /blog/como-usar-fgts-financiamento-2026/ | /financiamento/ | ok | ok |
| /blog/custos-compra-imovel-itbi-escritura-registro/ | /blog/quanto-custa-comprar-um-imovel-cartorio-itbi/ | ok | ok |
| /blog/portabilidade-financiamento-imobiliario/ | /blog/portabilidade-de-financiamento-vale-a-pena/ | ok | ok |
| /blog/quanto-meu-imovel-libera-credito/ | /blog/quanto-meu-imovel-libera-de-credito/ | ok | ok |
| /blog/sac-ou-price-qual-tabela-escolher/ | /blog/tabela-sac-ou-price-que-os-bancos-nao-mostram-no-balcao/ | ok | ok |
| /blog/condominios-vinhedo-analise-mercado/ | /blog/os-condominios-de-vinhedo-analise-dos-precos/ | ok | ok |

### 2. URLs protegidas

As 11 URLs (/, /financiamento/, /home_equity/, /blog/, /sobre/, /imoveis/, /politica-de-privacidade/, /termos-de-uso/ e os 3 artigos herdados): **200 sem redirect**. `/sobre.html`: **308 -> /sobre/**.

### 3. Rastreamento de links internos dos artigos

- Artigos no sitemap: **15**. Links internos únicos coletados (inclui nav, rodapé e CTA do artigo): **37**.
- Resultado: **37/37 terminam em 200, 0 404**.
- Links que passam por redirect (esperado: a migration 040 só roda no merge em Preview, então os artigos ainda carregam os links antigos): 6 dos 13 links legados são ainda referenciados pelos artigos (`/blog/taxas-financiamento-imobiliario-2026`, `/blog/como-usar-fgts-financiamento-2026`, `/blog/custos-compra-imovel-itbi-escritura-registro`, `/blog/portabilidade-financiamento-imobiliario`, `/blog/quanto-meu-imovel-libera-credito`, `/blog/sac-ou-price-qual-tabela-escolher`, `/blog/condominios-vinhedo-analise-mercado`, `/simulador/financiamento`, `/simulador/home-equity`, `/home-equity/simulador`, `/financiamento/simulador`, `/fiananciamento`, `/home-equity/`), todos resolvendo por 308 -> 200 (alguns sem barra final: 308 de barra + 308 do mapa + 200). Os demais links com apenas barra faltando também terminam em 200.
- Pós-merge, sugere-se repetir o rastreamento: após a 040, o esperado é nenhum link legado restante.

### 4. `/imoveis/` headings

- Preview: ordem **h1 -> h2 "Imóveis disponíveis" -> h3...** sem pulo (spec valida a sequência). h2 existe uma vez e tem caixa de 1x1 px ou menos (sr-only, não visível). Passou em desktop e mobile.
- Produção (somente leitura, comparação): h1 -> **h3** (pulo), sem o h2: confirma que o PR corrige o problema.
- Layout visível inalterado: altura total da página idêntica à produção (desktop 2033 px; mobile 3383 px, viewports 1280x800 e 390x844).

### 5. Sanidade de title e canonical

`/financiamento/`, `/home_equity/` e 2 artigos: title presente e canonical auto-referenciada com barra final. Passou.

## Pulos e motivos

| Teste | Projeto | Motivo |
| --- | --- | --- |
| admin-crm-simulacao: lead de home equity não tem 'Simulações' | desktop | nenhum lead em home equity (dado real ausente) |
| blog-autor: editor de post tem o campo e o texto de ajuda | mobile | admin só roda no projeto desktop |

## Observações

- A migration 040 **não foi exercitada** (só roda no merge em `Preview`). Recomenda-se smoke pós-merge: reexecutar `redirects-legados.spec.ts` e conferir que os artigos não apontam mais para os sources legados.
- Método: o spec novo foi escrito contra código já implantado (relatório de teste, não de desenvolvimento), sem ciclo vermelho. Um erro inicial no próprio spec (seletor `main h1`, pois a página não usa `<main>`) foi corrigido para `h1, h2, h3, h4`.
- Os testes são somente GET: nenhum formulário enviado, nenhuma Server Action disparada.

## Confirmação da política de segurança

- [x] Nenhuma exclusão confirmada, lead movido, publicação/despublicação ou formulário enviado.
- [x] Nenhuma Server Action de escrita disparada.

## Veredito: **APROVADO**
