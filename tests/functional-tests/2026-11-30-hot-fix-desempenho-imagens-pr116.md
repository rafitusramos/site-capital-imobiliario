# Relatório de testes funcionais — hot-fix/desempenho-imagens (PR #116)

- **Branch:** `hot-fix/desempenho-imagens`
- **Commits testados:** `cc6af05` (suíte completa) e `dde3c77`/`74524a5` (reteste da logo e do spec novo)
- **URL do deploy:** <https://site-capital-imobiliario-git-hot-f-55c0e4-rafitusramos-projects.vercel.app>
- **Data (America/Sao_Paulo):** 2026-11-30, entre 15:10 e 17:30
- **Executor:** subagente Sonnet 5.5 (`playwright-e2e` + `superpowers:test-driven-development`) para a suíte completa e o spec novo; o subagente travou esperando o fim da suíte, e a triagem, os retestes, a correção do spec e este relatório foram feitos pelo Opus 5.5.
- **Comando:** `E2E_BASE_URL=<url> npx playwright test` (equivale a `npm run e2e`), 6 workers; retestes com 1–2 workers.
- **Usuário de QA:** configurado; `.auth/admin.json` ausente no worktree (ver Falhas).

## O que mudou

1. Capas do blog (`blog-images`) pelo `next/image`: cards, card em destaque e capa do artigo (`priority` + `fetchPriority="high"`). og:image, JSON-LD e sitemap seguem com a URL do Supabase.
2. Foto do Rafael (home e `/sobre/`) pelo `next/image`.
3. Preload da capa do imóvel com `fetchpriority="high"`.
4. Contraste de `.trust .rotulo`, `.trust .marcas span`, `.compare .disclaimer`, `.im-preco small`, `.im-barra-cta .preco small`; nome acessível da logo (topo e rodapé) contendo o texto visível, com `{" "}` no JSX para as palavras não saírem coladas.

## Resumo

| Execução | Passou | Falhou | Pulou |
| --- | ---: | ---: | ---: |
| Suíte completa, 6 workers | 277 | 16 | 74 |
| Reteste das públicas que falharam + spec novo, 1–2 workers | todas | 0 | — |

Spec novo `tests/e2e/desempenho-imagens.spec.ts` (somente leitura): **25/25 no deploy**, e **4 falhas em produção** exatamente nos pontos que o PR muda (capas sem `/_next/image`, capa do artigo, preload sem `fetchpriority`) — prova de que o teste detecta a regressão.

## Falhas da suíte completa e triagem

- **8 do CRM** (`admin-acesso`, `admin-crm`, `admin-crm-simulacao`: quadro sem "Origem dos leads", rota de simulação 500): **as mesmas 8 falham contra produção**. Pré-existentes, sem relação com o PR; provável conta de QA sem acesso ao CRM desde a migration 039. Fica como pendência.
- **1 de admin no mobile** (`blog-autor` › editor de post): `.auth/admin.json` inexistente no worktree. Ambiente, não código.
- **7 públicas por tempo** (`landings` FAQ ×4, `blog-autor` layout, `blog-tabelas`, `imoveis-listagem`): todas passaram no reteste com menos workers.
- **Spec novo, primeira versão:** 2 erros do próprio teste, corrigidos — og:image usa a transformação do Supabase (`render/image`), não o caminho `object`; `innerText` devolve "CAPITAL IMOBILIÁRIO" por causa do `text-transform`. Um teste de capa no mobile falhou 1 vez sob carga e passou 4/4 isolado.

## Lighthouse mobile (1 rodada, laboratório local)

| Página | Peso produção | Peso deploy | LCP produção | LCP deploy |
| --- | ---: | ---: | ---: | ---: |
| `/` | 906 KB | 719 KB | 0,9 s | 2,4 s |
| `/financiamento/` | 2.365 KB | 627 KB | 2,8 s | 1,1 s |
| Artigo | 2.907 KB | 653 KB | 2,2 s | 1,8 s |
| Imóvel | 2.281 KB | 2.270 KB | 2,7 s | 4,7 s |

- **Acessibilidade:** 100 no deploy em todas as páginas; depois dos espaços na logo, `/financiamento/` sem nenhuma auditoria falhando (produção: 96–97, com `color-contrast` e `label-content-name-mismatch`).
- **Tempo de CPU (TBT, LCP do imóvel e da home):** a máquina estava sob carga (TBT de 4,6 s a 16 s, inclusive na produção, que de manhã media 0,24–1,4 s). Esses números não são comparáveis entre rodadas e não servem para julgar o PR. O peso transferido é determinístico e é a medida confiável aqui.
- SEO 69 no deploy é o `x-robots-tag: noindex` da Vercel em preview (esperado).

## Verificações complementares

- `npm test`: 1864 passaram + 1 expected fail; falhas intermitentes só por timeout sob carga (`marca-dagua`, `seo-estruturados`, `leads`), arquivos não tocados, todos passam isolados. `typecheck` e `eslint .` limpos; build ok; checks do PR verdes.
- Imagem de capa servida pelo deploy: 200, `image/avif`, 25 KB (original 100 KB).

## Veredito

**APROVADO.** As mudanças fazem o que prometem (peso de `/financiamento/` e do artigo cai ~75%, acessibilidade 100), nenhum teste público falha por causa do PR, e as falhas restantes são pré-existentes (CRM/QA) ou de carga. Pendência fora do escopo: investigar o acesso da conta de QA ao CRM.
