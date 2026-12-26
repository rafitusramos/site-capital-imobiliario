# Relatório de testes funcionais — feature/maquete-fotos-ia (PR #147)

- **Branch:** `feature/maquete-fotos-ia`
- **Commit (SHA):** `7a5bbe1`
- **URL do deploy:** <https://site-capital-imobiliario-cl9irfj3k-rafitusramos-projects.vercel.app>
- **Data:** 2026-12-26
- **Executor:** Sonnet 5.5 (subagente), skills `playwright-e2e` e `superpowers:test-driven-development`
- **Comando:** `E2E_BASE_URL=<url> npm run e2e` (PowerShell, `C:` maiúsculo)
- **Usuário de QA configurado:** sim (corretor, não admin). `.env.e2e.local` não foi aberto.

## Resumo

Suíte inteira (9,9 min): **478 passou, 5 falhou, 95 pulou.** (O spec novo foi criado durante a rodada e não entrou nela.)

Re-execução focada (`maquete`, `maquete-fotos-ia`, `blog-tabelas`, `consentimento-analytics`, `admin-maquete`): **23 passou, 0 falhou, 1 pulou.**

| Spec | Projeto | Resultado final |
| --- | --- | --- |
| admin-acesso › CRM carrega quadro | desktop | **falhou** (pré-existente, dados do QA) |
| maquete (pública) | desktop, mobile | passou na re-execução (falhou 1x desktop na suíte cheia: timeout/carga) |
| maquete-fotos-ia (novo) › visualizador abre e rota pública 200 | desktop, mobile | passou |
| maquete-fotos-ia (novo) › GET nas 2 rotas novas do admin = 405 | desktop, mobile | passou (4/4) |
| blog-tabelas › sem rolagem horizontal | desktop, mobile | falhou na suíte cheia, passou na re-execução (30,8 s e 34,1 s: perto do timeout) |
| consentimento-analytics › 'recusado' guardada | mobile | falhou na suíte cheia, passou na re-execução (flaky) |
| admin-maquete | desktop | pulou (exige admin) |
| demais specs | desktop/mobile | passaram |

## Falhas e classificação

1. `admin-acesso.spec.ts:21` — **pré-existente** (lead de QA não atribuído ao corretor de QA; mesmo comportamento do relatório de 2026-12-22). Sem relação com a PR.
2. `maquete.spec.ts:19` (desktop) — **ambiente/flaky**: falhou sob a carga da suíte cheia; passou nas duas re-execuções (desktop 20,4 s; mobile 23,7 s, limite 30 s). Sem sinal de regressão: visualizador, canvas e Esc ok.
3. `blog-tabelas.spec.ts:13` (desktop e mobile) — **ambiente/flaky**: varre vários artigos, ~31–34 s contra limite de 30 s; passou na re-execução. PR não toca blog.
4. `consentimento-analytics.spec.ts:30` (mobile) — **ambiente/flaky**: passou na re-execução (4,4 s).

Nenhuma regressão atribuível à PR. Artefatos de falha (não versionados): `tests/functional-tests/.artefatos/`.

## Pulos e motivos

- `admin-maquete.spec.ts` (editor 2D+3D): exige admin; o QA é corretor. **O bloco "Planta humanizada", o botão "Escolher ponto de vista" e "Gerar imagem por IA" NÃO foram exercitados.**
- Demais 94 pulos: specs que exigem admin (README).

## Cobertura nova (somente leitura)

`tests/e2e/maquete-fotos-ia.spec.ts`:
- `/imoveis/gran-vic-niagara-vinhedo/`: clicar "Ver em 3D" dispara `GET /api/imoveis/maquete/<id>/` com **200** e corpo com dados, canvas visível — a rota pública continua funcionando mesmo com as colunas novas da migration 045.
- `GET` em `/api/admin/maquete/planta-humanizada/` e `/api/admin/maquete/foto-ia/` → **405**, sem conteúdo de imagem.
- **Não** foi feito POST sem credencial nas rotas novas: a trava de escrita não tem permissão nomeada para elas e criar uma alteraria a infraestrutura de segurança; o 401/403 (origem + `exigirAdmin`) fica coberto por leitura de código (`origemDeOutroSite` e `exigirAdmin` antes de qualquer chamada ao Gemini), não por teste.

## Confirmação da política de segurança

- [x] Nenhuma exclusão, lead movido, publicação, salvamento ou formulário enviado.
- [x] Nenhuma geração por IA disparada; nenhum Aceitar/Salvar/Publicar.
- [x] Trava de escrita ativa em todos os specs; nada commitado em `main`/`Preview`, sem push.

## Veredito

**APROVADO COM RESSALVAS.** Site público e rotas novas sem regressão; falhas restantes são pré-existente (CRM do QA) ou flaky por tempo. Ressalva principal: a UI nova do editor (planta humanizada, ponto de vista por clique-e-arraste, foto por IA) só é acessível a admin e **não foi testada**; o dono deve conferi-la manualmente no deploy. Sugestão: subir o timeout de `maquete`/`blog-tabelas` (varredura lenta).
