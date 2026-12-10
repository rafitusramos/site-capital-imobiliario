# Relatório de testes funcionais (rodada 2)

- **Branch:** `feature/endurecimento-http` (PR #129)
- **Commit (SHA):** `23a1b553e25678b444f627fa3f7f26cd6a2bebda` (o spec e este relatório entram em commit posterior)
- **URL do deploy:** <https://site-capital-imobiliario-rod6xc38q-rafitusramos-projects.vercel.app>
- **Data/hora (America/Sao_Paulo):** 2026-12-10 (rodada executada pela manhã)
- **Executor:** Claude Sonnet 5.5 (testador funcional), skills `playwright-e2e` e `superpowers:test-driven-development`
- **Comando:** `E2E_BASE_URL=<url> npm run e2e` (após `npx playwright test --project=setup`)
- **Usuário de QA configurado:** sim

## Evidência de CI (`gh pr checks 129`, head 23a1b55)

| Check | Resultado |
| --- | --- |
| qualidade (typecheck, lint, testes unitários, audit) | pass (39s) |
| qualidade-auditoria | pass (8s) |
| Vercel (deploy de preview) | pass |
| Vercel Preview Comments | pass |
| Supabase Preview | skipping |

Vitest não roda nesta máquina (Smart App Control bloqueia o `rolldown`); os testes unitários valem pela evidência do CI. `npx eslint .`: zero erros e zero avisos.

## Resumo

Suíte completa, 1 execução, **sem nenhuma falha e sem retry**:

| Projeto | Passou | Falhou | Pulou |
| --- | ---: | ---: | ---: |
| setup | 1 | 0 | 0 |
| desktop | 279 | 0 | 1 |
| mobile | 223 | 0 | 11 |
| **Total** | **503** | **0** | **12** |

Spec do PR (`seguranca-http`): desktop 32 passaram; mobile 24 passaram e 8 pulados (blocos de admin, que só existem no desktop). Todos os specs que falharam na rodada 1 (seo, instagram-dm, whatsapp-config e `fotos-card-consorcio`) passam em desktop e mobile.

## Falhas

_Nenhuma._

## Pulos e motivos

| Teste | Projeto | Motivo |
| --- | --- | --- |
| admin-crm-simulacao (1) | desktop | pré-condição de dados: lead de home equity não tem "Simulações" nem "Anexar simulação" (pulo do próprio spec, igual à rodada 1) |
| banco-endurecimento: /admin/posts/, /admin/imoveis/ | mobile | admin só no desktop |
| blog-autor: editor de post | mobile | admin só no desktop |
| seguranca-http bloco admin (8) | mobile | admin só no desktop |

## Resultados do spec `tests/e2e/seguranca-http.spec.ts`

### a. Cabeçalhos: PASSOU (desktop e mobile)

Em `/`, `/financiamento/`, artigo, imóvel e `/admin/login/`: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`, sem `X-Powered-By`, `Content-Security-Policy-Report-Only` presente e `Content-Security-Policy` (enforcing) ausente.

Teste novo (rama de preview da lógica): o cabeçalho Report-Only do preview **contém `https://vercel.live`** e `https://analytics.google.com`, tem `img-src 'self' data: blob: https:` e **não** contém `upgrade-insecure-requests`. PASSOU.
Nota para o smoke pós-merge: em produção (`VERCEL_ENV=production`) o cabeçalho **não** pode conter `vercel.live`; não dá para conferir antes do merge.

### b. Violações de CSP Report-Only: **nenhuma**

Site público: `/`, `/home_equity/`, `/consorcio/`, `/blog/`, `/imoveis/`, `/sobre/`, `/politica-de-privacidade/` (aceitando cookies), `/financiamento/` (SAC/PRICE e passo 1 do formulário, sem enviar), "Recusar" cookies com recarga, um artigo e um imóvel (carrossel, mapa). Admin (usuário de QA): CRM com modal de lead aberto, editor de imóvel (aba Galeria), `/admin/posts/`, `/admin/parametros/`, `/admin/instagram/`, `/admin/whatsapp/`. Nesta rodada o filtro de `vercel.live` foi removido do spec: ele conta como violação como qualquer outra, e não apareceu nenhuma. O arquivo de log de violações (`E2E_CSP_LOG`) nem chegou a ser criado, ou seja, zero eventos `securitypolicyviolation` na suíte inteira. O teste "sem aviso de console `upgrade-insecure-requests` ignorada" passa (mantido).

### c. JSON-LD: PASSOU

Home, `/financiamento/`, artigo e imóvel: todo bloco `ld+json` é JSON válido, com `@context` e `@type`/`@graph`.

### d. Rota da simulação: PASSOU

- `fetch` do navegador (Origin real do preview) com `acao: "previa"`: **200**, `application/pdf`, começa com `%PDF-`.
- `POST` com `Origin: https://evil.example` (com sessão admin): **403**, "Origem não permitida".
- `POST` sem sessão e com `Origin` de outro site: **403**.
- Só `previa` foi usada; nenhum `anexar`/`enviar`.

### e. Limite do nome em `/financiamento/` (teste da rodada 1, mantido)

Agora `maxlength=120`; digitando 300 caracteres o campo fica com 120. PASSOU.

### f. `maxLength` nos formulários públicos: PASSOU (4 de 4, desktop e mobile)

Para cada formulário, o atributo `maxlength` confere com o valor esperado e 300 caracteres digitados no nome resultam em exatamente 120. Nada foi enviado.

| Formulário | Campos conferidos (atributo exato) | Digitação de 300 no nome |
| --- | --- | --- |
| `/financiamento/` | nome 120, cpf 20, telefone 30, email 254, cidade 80 | 120 |
| `/home_equity/` | nome 120, cpf 20, telefone 30, email 254, cep 12, número 20 | 120 |
| `/consórcio/` | nome 120, telefone 30, email 254 | 120 (nome fica no passo 3: avanço só com "Próximo" após selecionar valores válidos; o botão "Enviar solicitação" nunca é clicado) |
| modal do imóvel (`[data-abrir-lead]`) | nome 120, telefone 30, email 254 | 120 |

Observação: os campos dos passos seguintes de financiamento e home equity (cidade, cep, número etc.) já estão no DOM (passos ocultos), então foram checados pelo atributo, sem avançar o formulário. A digitação de 300 caracteres foi feita só no nome (passo 1).

## Comparação com a rodada 1 (REPROVADO)

| Falha da rodada 1 | Agora |
| --- | --- |
| F1: `upgrade-insecure-requests` virava `console.error` (seo 7, instagram-dm 4, whatsapp-config 1 por projeto) | Corrigida: seo, instagram-dm e whatsapp-config passam em desktop e mobile; o teste do aviso passa |
| `connect-src` bloqueava `https://analytics.google.com` | Corrigida: sem violação |
| `img-src` bloqueava `www.google.com.br` e o logo `concini.com.br` | Corrigida: `img-src ... https:`, sem violação |
| `script-src` `eval` em `/consorcio/` | Corrigida (zod `jitless`): sem violação em `/consorcio/` |
| `vercel.live` (ruído de preview, ignorado no spec) | Agora permitido no preview e contado como violação: nenhuma ocorrência |
| Nome com 300 caracteres aceito (sem `maxlength`) | Corrigido: 120 em todos os formulários |
| `fotos-card-consorcio` `/sobre/` timeout (cold start) | Não repetiu |

## Pendências antes de ativar a CSP

- Nenhuma violação restante nas rotas exercitadas.
- Cobertura que continua faltando: o imóvel usado no teste não tem vídeo do YouTube, então `frame-src`/`img-src` de YouTube não foram exercitados. Conferir manualmente com um imóvel com vídeo antes de ativar.
- Páginas e fluxos não visitados (pós-envio de formulário, telas de erro) não foram percorridos por política de somente leitura.
- Smoke pós-merge: confirmar que a CSP de produção **não** inclui `vercel.live`.
- Ao ativar o modo `enforce`, `upgrade-insecure-requests` entra junto; reexecutar a suíte nesse momento.

## Confirmação da política de segurança

- [x] Nenhuma exclusão confirmada, lead movido, publicação/despublicação ou formulário enviado.
- [x] Nenhuma Server Action registrada pela fixture `acoesServidor` como disparada.
- Nenhum SQL, migration ou upload; na rota da simulação só `previa`.

## Veredito

**APROVADO** — a regressão da rodada 1 (console limpo) foi corrigida, a suíte completa tem 503 passando e 0 falhas, a rota da simulação segue 200 com Origin de navegador e 403 com Origin estrangeiro, não há nenhuma violação de CSP Report-Only nas rotas testadas e os limites `maxLength` dos quatro formulários conferem.
