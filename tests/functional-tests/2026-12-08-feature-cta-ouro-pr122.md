# Relatório de testes funcionais

- **Branch:** `feature/cta-ouro` (PR #122)
- **Commit (SHA):** `f81f88568726090323588e7972b92a216103ec56`
- **URL do deploy:** <https://site-capital-imobiliario-1p9yvj04c-rafitusramos-projects.vercel.app>
- **Data/hora (America/Sao_Paulo):** 2026-12-08 22:02
- **Executor:** subagente Sonnet 5.5 (skills `playwright-e2e` e `superpowers:test-driven-development`)
- **Comando:** `E2E_BASE_URL=https://site-capital-imobiliario-1p9yvj04c-rafitusramos-projects.vercel.app npm run e2e`
- **Usuário de QA configurado:** sim (`.env.e2e.local` tem `E2E_EMAIL`/`E2E_SENHA`; os specs de admin rodaram, todos somente leitura)

## Resumo

Totais da suíte completa (inclui o spec novo): **426 passaram, 0 falharam, 5 pularam, 0 flaky** (4,2 min).

| Projeto | Passou | Falhou | Pulou | Flaky |
| --- | ---: | ---: | ---: | ---: |
| setup (login QA) | 1 | 0 | 0 | 0 |
| desktop | 235 | 0 | 2 | 0 |
| mobile | 190 | 0 | 3 | 0 |
| **Total** | **426** | **0** | **5** | **0** |

Por spec (passou / falhou / pulou):

| Spec | desktop | mobile |
| --- | --- | --- |
| admin-acesso | 5 / 0 / 0 | n/a |
| admin-crm-simulacao | 7 / 0 / 1 | n/a |
| admin-crm | 11 / 0 / 0 | n/a |
| admin-editor | 5 / 0 / 0 | n/a |
| admin-listas | 10 / 0 / 1 | n/a |
| admin-parametros | 2 / 0 / 0 | n/a |
| admin-simulacao-rota | 3 / 0 / 0 | n/a |
| banco-endurecimento | 6 / 0 / 0 | 4 / 0 / 2 |
| blog-autor | 8 / 0 / 0 | 7 / 0 / 1 |
| blog-tabelas | 2 / 0 / 0 | 2 / 0 / 0 |
| consorcio | 11 / 0 / 0 | 11 / 0 / 0 |
| **cta-ouro (novo)** | **5 / 0 / 0** | **5 / 0 / 0** |
| desempenho-imagens | 10 / 0 / 0 | 10 / 0 / 0 |
| imoveis-listagem | 2 / 0 / 0 | 2 / 0 / 0 |
| imoveis-redirect | 2 / 0 / 0 | 2 / 0 / 0 |
| imovel-pagina | 5 / 0 / 0 | 5 / 0 / 0 |
| instagram-dm | 27 / 0 / 0 | 27 / 0 / 0 |
| landings | 24 / 0 / 0 | 24 / 0 / 0 |
| legal | 5 / 0 / 0 | 5 / 0 / 0 |
| redirects-legados | 44 / 0 / 0 | 44 / 0 / 0 |
| robos-ia | 13 / 0 / 0 | 13 / 0 / 0 |
| seo | 20 / 0 / 0 | 20 / 0 / 0 |
| whatsapp-config | 2 / 0 / 0 | 2 / 0 / 0 |
| whatsapp-consentimento | 6 / 0 / 0 | 6 / 0 / 0 |

### Spec novo: `tests/e2e/cta-ouro.spec.ts` (somente leitura)

Lê apenas estilos computados; não clica em nada, não aceita nem recusa o banner, não envia formulário.

- `/`, `/financiamento/`, `/home_equity/`, `/consorcio/`: o primeiro `.cta` fora do banner (hero) tem `background-color` rgb(184, 144, 74) e `color` rgb(10, 36, 28).
- Na home: `.consentimento-aceitar` tem `background-color` rgb(31, 107, 78) (o teste só roda se o banner estiver visível; ficou visível, não pulou).
- **TDD (vermelho):** contra produção (CSS antigo, `https://rtcapitalimobiliario.com.br`, só GET) os 4 testes de ouro falharam com `Expected: "rgb(184, 144, 74)"`, `Received: "rgb(31, 107, 78)"`, e o teste do banner passou (jade segue jade). Uma primeira versão do seletor pegava o botão do banner, que vem antes no DOM; corrigi com `:not(.consentimento-aceitar)` antes de dar o vermelho por válido.
- **Verde no preview:** 5/5 em desktop e 5/5 em mobile. Se o CSS fosse revertido o spec falharia.

## Falhas

_Nenhuma._

## Pulos e motivos

| Teste | Projeto | Motivo |
| --- | --- | --- |
| admin-crm-simulacao: lead de home equity não tem "Simulações" nem "Anexar simulação" | desktop | nenhum lead em home equity: bloco não verificável com dado real |
| admin-listas: cabeçalho ordenável alterna ascendente e descendente | desktop | lista vazia |
| banco-endurecimento: (e) `/admin/posts/` carrega a lista | mobile | admin só roda no projeto desktop |
| banco-endurecimento: (e) `/admin/imoveis/` lista e o editor mostra a galeria (sem salvar) | mobile | admin só roda no projeto desktop |
| blog-autor: editor de post tem o campo e o texto de ajuda | mobile | admin só roda no projeto desktop |

Nenhum pulo tem relação com o PR.

## Observações

- A premissa era "specs de admin pulados sem usuário de QA", mas `.env.e2e.local` tem credenciais, então o `auth.setup` fez login e os specs de admin rodaram. Todos obedecem à política somente leitura (a fixture `acoesServidor` aborta Server Actions nas telas de posts, imóveis e parâmetros).
- **Fora do escopo:** o check `qualidade-auditoria` do GitHub falha por um novo advisory do `ws` (GHSA-37g9-w4hg-h9qr) no `npm audit`. É problema de dependência, não tem relação com este PR só de CSS, e não entrou no veredito. Não foi corrigido aqui.
- Nenhum spec existente verificava a cor do botão, então a suíte antiga passaria com ou sem a mudança; a cobertura da cor vem só do `cta-ouro.spec.ts`. O hover (#C49A55) e o marcador `.sim-res .num .lote` não foram verificados (hover exigiria mover o mouse; o marcador fica no simulador). Lacuna menor.
- Arquivos alterados nesta rodada: apenas `tests/e2e/cta-ouro.spec.ts` (novo) e este relatório. Nada commitado.

## Confirmação da política de segurança

- [x] Nenhuma exclusão confirmada, lead movido, publicação/despublicação ou formulário enviado.
- [x] Nenhuma Server Action registrada pela fixture `acoesServidor` como disparada (0 falhas em todos os specs que a usam).

## Veredito

Veredito: APROVADO — suíte completa verde no deploy da branch (426 passaram, 0 falharam, 0 flaky, 5 pulos sem relação com o PR) e o spec novo confirma CTA ouro/abissal nas 4 landings e banner de consentimento ainda jade, em desktop e mobile.
