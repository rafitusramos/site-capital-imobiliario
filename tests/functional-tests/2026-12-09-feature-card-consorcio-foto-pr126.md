# Relatório de testes funcionais

- **PR:** #126 (base `Preview`)
- **Branch:** `feature/card-consorcio-foto`
- **Commit (SHA):** `96de280c463cc5cc88da28735d27a2efe08cd533`
- **URL do deploy:** <https://site-capital-imobiliario-4u2a71tnt-rafitusramos-projects.vercel.app> (sem proteção da Vercel; nenhum 401)
- **Data (America/Sao_Paulo):** 2026-12-09
- **Executor:** subagente Sonnet 5.5 (etapa 4), skills `playwright-e2e` e `superpowers:test-driven-development`
- **Comando:** `E2E_BASE_URL=<deploy> npm run e2e`
- **Usuário de QA configurado:** sim (setup autenticou; specs de admin rodaram)

Mudança testada: foto no card "Consórcio" de `#solucoes` (`/images/card-consorcio.jpg`, `alt=""`) e troca da foto do Rafael (`rafael-teixeira.jpg` removida; `rafael-teixeira-2026.jpg`, 896x1200) em home, `/sobre/`, `lib/autor.ts` (CaixaAutor) e JSON-LD `#rafael`.

## Spec novo

`tests/e2e/fotos-card-consorcio.spec.ts` (somente leitura, só GET). Rodou em desktop e mobile: **20 de 20 passaram** (10 por projeto; mais o setup):

| Teste | Afirma |
| --- | --- |
| os 3 cards têm imagem carregada | 3 `img` em `#solucoes .card-img`, todas com naturalWidth > 0 |
| card Consórcio | src termina em `/images/card-consorcio.jpg`, `alt=""` |
| foto do Rafael em `/` e `/sobre/` | via `/_next/image?url=%2Fimages%2Frafael-teixeira-2026.jpg`, carrega, width=896, height=1200 |
| artigo `/blog/home-equity-o-que-e-como-funciona/` | caixa do autor mostra a foto nova e ela carrega |
| `/`, `/sobre/` e o artigo | nenhuma requisição a `rafael-teixeira.jpg`; nenhuma imagem com status >= 400 |
| JSON-LD da home | nó `#rafael` com `image` terminando em `/images/rafael-teixeira-2026.jpg` |
| estáticos | `/images/card-consorcio.jpg` e `/images/rafael-teixeira-2026.jpg` respondem 200 `image/*` |

Verificação "vermelho" (TDD, teste escrito sobre código já pronto): o mesmo spec contra produção (`rtcapitalimobiliario.com.br`, ainda sem o PR) falhou nos 10 testes do desktop, como esperado (arquivo novo inexistente, foto antiga em uso, card sem imagem). Prova que o spec detecta a ausência da mudança.

## Suíte completa (contra o deploy do PR)

| Projeto | Passou | Falhou | Pulou | Flaky |
| --- | ---: | ---: | ---: | ---: |
| setup | 1 | 0 | 0 | 0 |
| desktop | 243 | 0 | 5 | 0 |
| mobile | 199 | 0 | 3 | 0 |
| **Total** | **443** | **0** | **8** | **0** |

Duração: 3,5 min.

## Falhas

_Nenhuma._

## Pulos e motivos

| Teste | Projeto | Motivo |
| --- | --- | --- |
| admin-crm-simulacao › lead de home equity... | desktop | "nenhum lead em home equity" (igual ao PR #124) |
| admin-editor › alteração não salva dispara o diálogo de descarte | desktop | "nenhum artigo cadastrado" (transitório, ver abaixo) |
| admin-listas › busca filtra / filtro de status / botões aria-label (/admin/posts/) | desktop | "lista vazia" (transitório, ver abaixo) |
| banco-endurecimento (2) e blog-autor (1), admin | mobile | "admin só roda no projeto desktop" (igual ao PR #124) |

Os 4 pulos "lista vazia / nenhum artigo" são **novos em relação ao PR #124** e não têm relação com o PR (não toca em admin, posts nem banco): durante a rodada completa a lista de posts do admin veio vazia para o usuário de QA (leitura transitória do Supabase sob carga paralela). Reexecutando `admin-listas` e `admin-editor` no desktop contra o mesmo deploy: **17 de 17 passaram, 0 pulos**. Classificação: flakiness de ambiente, não regressão.

## Observações

- A pasta `test-results/` segue não rastreada na raiz (artefato de rodadas anteriores); não foi commitada.
- O JSON-LD usa o domínio de produção; no preview foi verificado apenas o valor do campo, conforme combinado. Após o merge, vale conferir que `https://rtcapitalimobiliario.com.br/images/rafael-teixeira-2026.jpg` responde 200 (o spec "estáticos" cobre isso quando rodado contra produção).

## Confirmação da política de segurança

- [x] Nenhuma exclusão confirmada, lead movido, publicação/despublicação ou formulário enviado.
- [x] O spec novo só faz GET de páginas e imagens públicas.

## Veredito

Veredito: APROVADO — o spec novo passou em desktop e mobile (20/20), a suíte completa teve 443 passes, 0 falhas e 0 flaky; os pulos novos de lista de admin vazia foram transitórios e passaram ao reexecutar, sem relação com o PR.
