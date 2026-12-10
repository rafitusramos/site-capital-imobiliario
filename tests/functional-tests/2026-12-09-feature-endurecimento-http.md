# Relatório de testes funcionais

- **Branch:** `feature/endurecimento-http` (PR #129)
- **Commit (SHA):** `82ded0eff594dbb05100cf012d33290864c03e3e`
- **URL do deploy:** <https://site-capital-imobiliario-2i595ogkt-rafitusramos-projects.vercel.app>
- **Data/hora (America/Sao_Paulo):** 2026-12-09 22:30
- **Executor:** Claude Opus 5.5 (testador funcional), skills `playwright-e2e` e `superpowers:test-driven-development`
- **Comando:** `E2E_BASE_URL=<url> npm run e2e` (após `npx playwright test --project=setup`)
- **Usuário de QA configurado:** sim

## Evidência de CI (`gh pr checks 129`)

| Check | Resultado |
| --- | --- |
| qualidade (typecheck, lint, testes unitários, audit) | pass (50s) |
| qualidade-auditoria | pass (7s) |
| Vercel (deploy de preview do head 82ded0e) | pass |
| Vercel Preview Comments | pass |
| Supabase Preview | skipping |

Vitest não roda nesta máquina (Smart App Control bloqueia o `rolldown`); os testes unitários valem pela evidência do CI acima. `npx eslint .`: zero erros e zero avisos.

## Resumo

Suíte completa (inclui o spec novo `seguranca-http`), 1 execução, sem retry:

| Projeto | Passou | Falhou | Pulou |
| --- | ---: | ---: | ---: |
| setup | 1 | 0 | 0 |
| desktop | 248 | 24 | 2 |
| mobile | 194 | 23 | 11 |
| **Total** | **443** | **47** | **13** |

Falhas por spec (as 47 explicadas na seção seguinte):

| Spec | desktop | mobile | Causa |
| --- | ---: | ---: | --- |
| seo (console limpo) | 7 | 7 | CSP Report-Only: aviso `upgrade-insecure-requests` (regressão do PR) |
| instagram-dm (admin sem erro de console) | 4 | 4 | idem |
| whatsapp-config (admin sem erro de console) | 1 | 1 | idem |
| seguranca-http, bloco b (CSP, site público) | 11 | 11 | violações reais de CSP Report-Only (lista abaixo) |
| fotos-card-consorcio `/sobre/` | 1 | 0 | timeout de 30 s (cold start); passa ao rodar de novo, não é do PR |

Os 13 pulos: 2 do desktop (admin-crm-simulacao) e 11 do mobile (specs de admin que só existem no desktop, incluindo os 8 do bloco admin do spec novo). Todos os demais specs passam em desktop e mobile, inclusive landings, imóvel, consórcio, redirects, robôs de IA, banco-endurecimento, admin-crm, admin-listas, admin-editor, admin-parametros, admin-simulacao-pdf e admin-simulacao-rota.

## Falhas

### F1. REGRESSÃO: `upgrade-insecure-requests` na política Report-Only vira `console.error` em todas as páginas

- **Specs:** seo (7 por projeto), instagram-dm (4), whatsapp-config (1) e o teste novo "sem aviso de console 'upgrade-insecure-requests ignorada'". 12 falhas por projeto nos specs antigos, em desktop e mobile.
- **Passos:** abrir qualquer página (site ou admin) do deploy com o console aberto.
- **Esperado:** console limpo (os specs existentes exigem zero erro próprio).
- **Obtido:** `console.error: The Content Security Policy directive 'upgrade-insecure-requests' is ignored when delivered in a report-only policy.`
- **Causa:** `lib/seguranca/csp.ts` inclui `"upgrade-insecure-requests": []` na política enviada como `Content-Security-Policy-Report-Only`. O navegador ignora a diretiva nesse modo e registra erro de console em toda carga.
- **Defeito do código** (não do teste). Correção sugerida (não aplicada aqui): tirar `upgrade-insecure-requests` da política enquanto ela for Report-Only e acrescentá-la só no momento de ativar (`NOME_CABECALHO_CSP = "Content-Security-Policy"`).
- Evidência: screenshots/traces em `tests/functional-tests/.artefatos/` (ignorados pelo git).

### F2. Violações reais de CSP Report-Only (spec novo, bloco b)

Ver "Pendências antes de ativar a CSP". Não são quebra funcional, mas todas as 11 páginas públicas do bloco b reprovam por causa delas e das do F1.

### F3. `fotos-card-consorcio` `/sobre/` (desktop): timeout de 30 s

Passou na repetição isolada (1,6 s). Cold start, não é do PR.

## Resultados do spec novo `tests/e2e/seguranca-http.spec.ts`

### a. Cabeçalhos: PASSOU (desktop e mobile)

Conferido em `/`, `/financiamento/`, artigo (`/blog/investir-em-imovel-em-2026-a-conta-inteira-contra-a-selic-a-14/`), imóvel (`/imoveis/villagio-santanna-vinhedo/`) e `/admin/login/`.

| Cabeçalho | Valor obtido (igual nas 5 rotas) |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` | `DENY` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` |
| `X-Powered-By` | ausente |
| `Content-Security-Policy-Report-Only` | presente |
| `Content-Security-Policy` (enforcing) | ausente |

### b. Violações de CSP Report-Only: 11 de 11 páginas públicas reprovam; admin sem violação

Páginas visitadas: `/`, `/financiamento/` (alternando SAC/PRICE e abrindo o passo 1 do formulário, sem enviar), `/home_equity/`, `/consorcio/`, `/blog/`, um artigo, `/imoveis/`, um imóvel (rolando carrossel e mapa), `/sobre/`, `/politica-de-privacidade/`, mais o caminho "Recusar" cookies e "Aceitar" cookies. Admin como usuário de QA: `/admin/crm/financiamento/` (modal de lead aberto), `/admin/imoveis/` (editor, aba Galeria, sem salvar), `/admin/posts/`, `/admin/parametros/`, `/admin/instagram/`, `/admin/whatsapp/`: **nenhuma violação** (6 de 6 passam).

Violações coletadas por `securitypolicyviolation` (diretiva violada, origem bloqueada, onde):

| Diretiva | Origem / alvo bloqueado | Onde | Origem do pedido |
| --- | --- | --- | --- |
| `connect-src` | `https://analytics.google.com` (`/g/collect`) | todas as páginas públicas | `gtag/js` do GTM |
| `img-src` | `https://www.google.com.br` (`/ads/ga-audiences`) | todas as páginas públicas | tags Google |
| `img-src` | `https://www.concini.com.br` (logo em `wp-content/uploads/2023/10/LOGO-CONCINI.png`) | `/imoveis/villagio-santanna-vinhedo/` (seção Realização) | `<img>` do cadastro do imóvel |
| `script-src` | `eval` (`unsafe-eval`) | `/consorcio/` | chunk `_next/static/chunks/9191-*.js` |

Ruído exclusivo de preview (não existe em produção, fica fora da asserção do spec e só registrado): `script-src-elem` e `frame-src` para `https://vercel.live` (barra de feedback que a Vercel injeta em deploy de preview).

Aviso de console (não é evento de violação): `upgrade-insecure-requests` ignorada em Report-Only (F1).

Observações de cobertura: o imóvel testado não tem vídeo do YouTube, então `youtube-nocookie.com`/`img.youtube.com` não foram exercitados. O banner foi percorrido nos dois caminhos (Aceitar nas páginas, Recusar com recarga em `/`).

### c. JSON-LD: PASSOU

Home, `/financiamento/`, artigo e imóvel: todo `script[type="application/ld+json"]` faz `JSON.parse` e tem `@context` e `@type` (ou `@graph`).

### d. Rota da simulação com Origin de navegador: PASSOU (ponto crítico)

- `fetch('/api/admin/crm/simulacao/', { method: 'POST', ... acao: 'previa' })` dentro da página `/admin/crm/financiamento/` (modal do lead aberto, `leadId` lido da Server Action de leitura). O navegador enviou `Origin: https://site-capital-imobiliario-2i595ogkt-rafitusramos-projects.vercel.app`. Resposta: **200**, `Content-Type: application/pdf`, 223.417 bytes, começando em `%PDF-`. A checagem de Origin **não** quebra na Vercel.
- `POST` com `Origin: https://evil.example` (com cookies do admin): **403**, corpo `Origem não permitida.`
- `POST` sem sessão e com `Origin: https://evil.example`: **403** (a checagem de Origin vem antes da de sessão).
- Contra-prova da suíte antiga: admin-simulacao-pdf (sem `Origin`, via `page.request`) continua 200, e admin-simulacao-rota (sem login) continua 401.
- Só a ação `previa` foi usada; nenhum `anexar`/`enviar`.

### e. Limites do formulário: apenas observação

No passo 1 de `/financiamento/`, o campo nome aceitou 300 caracteres (`maxlength` ausente). O cliente não limita nem rejeita; os limites ficam no servidor (cobertos pelos testes unitários do CI). Nada foi enviado.

## Pendências antes de ativar a CSP

1. Remover `upgrade-insecure-requests` da política Report-Only (F1) e reintroduzi-la só ao ativar.
2. `connect-src`: acrescentar `https://analytics.google.com` (o curinga `https://*.analytics.google.com` não cobre o host sem subdomínio).
3. `img-src`: acrescentar `https://www.google.com.br` (domínios regionais do Google, `ga-audiences`); avaliar também `https://www.google.com`-equivalentes por país.
4. `img-src`: `https://www.concini.com.br` (logo hospedado externamente no cadastro do imóvel); ou hospedar o logo no Supabase, ou liberar a origem.
5. `script-src`: `eval` em `/consorcio/` (chunk `9191-*.js`). Identificar a biblioteca; `unsafe-eval` só se não houver alternativa.
6. Reexecutar com um imóvel que tenha vídeo do YouTube para validar `frame-src` e `img-src` do YouTube.
7. Ruído de `vercel.live` só em preview: não acrescentar à política de produção.

## Pulos e motivos

| Teste | Projeto | Motivo |
| --- | --- | --- |
| admin-crm-simulacao (2 testes) | desktop | pulo do próprio spec (pré-condição de dados ausente; motivo não inspecionado) |
| banco-endurecimento (2), blog-autor (1) e bloco admin do seguranca-http (8) | mobile | specs de admin existem só no desktop |

## Observações

- Rodadas anteriores do spec novo (antes de classificar o ruído de preview) reportavam também `vercel.live`; a versão final o registra mas não o conta.
- O spec novo grava, se `E2E_CSP_LOG` estiver definido, um arquivo NDJSON com cada violação; o relatório acima agrega esse arquivo da rodada completa.
- Nenhum servidor local, migration ou SQL foi usado.

## Confirmação da política de segurança

- [x] Nenhuma exclusão confirmada, lead movido, publicação/despublicação ou formulário enviado.
- [x] Nenhuma Server Action registrada pela fixture `acoesServidor` como disparada (nas telas de posts, imóveis e parâmetros as ações são abortadas; no CRM só abrimos modal e chamamos `previa`).

## Veredito

**REPROVADO** — a ação (d) passa e os cabeçalhos estão corretos, mas há regressão: a diretiva `upgrade-insecure-requests` na política Report-Only gera `console.error` em todas as páginas e quebra 12 testes existentes por projeto (seo, instagram-dm, whatsapp-config). Corrija F1 (e, de preferência, as pendências 2 a 5) e rode de novo.

