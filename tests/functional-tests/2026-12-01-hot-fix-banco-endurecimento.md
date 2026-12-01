# Relatório de testes funcionais

- **Branch:** `hot-fix/banco-endurecimento` (PR #113)
- **Commit (SHA):** `8f728f2` (head do PR; o spec novo e este relatório entram no commit seguinte)
- **URL do deploy:** <https://site-capital-imobiliario-kda66ropf-rafitusramos-projects.vercel.app>
- **Data/hora (America/Sao_Paulo):** 2026-12-01
- **Executor:** Claude Opus 5.5 (skills `playwright-e2e` e `superpowers:test-driven-development`)
- **Comando:** `E2E_BASE_URL=<url> npm run e2e`
- **Usuário de QA configurado:** sim

## Evidência de CI (head 8f728f2)

- `dry-run`: pass. O dry-run lista **somente** `042_banco_endurecimento.sql`.
- Guarda de SQL destrutivo: pass, aviso "SQL destrutivo aprovado pela marca `-- destrutivo: aprovado`".
- `qualidade` e `qualidade-auditoria`: pass. `Vercel`: pass (deploy concluído).
- `aplicar`: skipping (só roda no merge em `Preview`). A migration **ainda não está aplicada**.
- `npx eslint .`: zero erros e zero avisos.

## Resumo

Rodada completa (`npm run e2e`, 421 testes: 411 passaram, 6 falharam, 4 pularam). Os números abaixo já incluem o ajuste do check (b) descrito
adiante (o spec foi corrigido e o check reexecutado em desktop e mobile: passou, então 2 das 6 falhas viraram passes). Os specs de admin e do site passaram integralmente; as únicas falhas estão em `banco-endurecimento` (c).

| Projeto | Passou | Falhou | Pulou |
| --- | ---: | ---: | ---: |
| **Total (setup + desktop + mobile)** | **413** | **4** | **4** |

As 4 falhas são **todas** o check (c) do spec novo (2 buckets x 2 projetos), vermelho esperado antes do merge.
Todos os demais specs passaram: admin-acesso, admin-crm, admin-crm-simulacao, admin-editor, admin-listas,
admin-parametros, admin-simulacao-pdf, admin-simulacao-rota, blog-autor, blog-tabelas, consorcio,
desempenho-imagens, imoveis-listagem, imoveis-redirect, imovel-pagina, instagram-dm, landings, legal,
redirects-legados, robos-ia, seo, whatsapp-config, whatsapp-consentimento.

## Spec novo: `tests/e2e/banco-endurecimento.spec.ts` (somente leitura)

| Check | Resultado hoje (pré-merge) | Esperado pós-merge |
| --- | --- | --- |
| (a) imóvel publicado: original `imovel-images` (og:image/JSON-LD) 200 com `image/*`; `/_next/image` 200 | PASSOU (desktop e mobile) | passa |
| (b) capa de artigo `blog-images` 200 | PASSOU (após correção do spec) | passa |
| (c) anon `POST /storage/v1/object/list/imovel-images` | **FALHOU, esperado**: HTTP 200 com 5 objetos | `[]` ou 4xx |
| (c) anon `POST /storage/v1/object/list/blog-images` | **FALHOU, esperado**: HTTP 200 com 5 objetos | `[]` ou 4xx |
| (d/e) admin: `/admin/posts/` lista; `/admin/imoveis/` abre editor, aba Galeria com miniaturas decodificadas (sem salvar) | PASSOU (desktop; mobile pulado, admin só roda em desktop) | passa |

O (c) é o vermelho do TDD: hoje o anônimo lista os buckets (policies de SELECT amplas); a 042 as troca por
SELECT só de admin. A asserção não foi enfraquecida.

### Alterações no spec (revisão crítica)

- Bug no check (b): a regex capturava a URL com a barra invertida final (`...jpg\`) porque o HTML do RSC traz
  a URL em string JSON escapada, e o GET devolvia 400. A regex agora exclui `\`. Corrigido e reexecutado: passa.
- Comentários e rótulos citavam a migration 040; trocados para 042.
- Revisado e mantido: somente leitura (GET e POST de listagem do storage, sem RPC de escrita; o admin não salva
  e a fixture `acoesServidor` aborta Server Actions), seletores por role/label, sem `waitForTimeout`, `test.skip`
  com motivo quando falta imóvel/artigo/chaves, e polling com `expect.poll` para a galeria.

## Falhas

| Spec | Projeto | Causa |
| --- | --- | --- |
| banco-endurecimento (c) imovel-images | desktop, mobile | esperado: migration 042 não aplicada |
| banco-endurecimento (c) blog-images | desktop, mobile | esperado: migration 042 não aplicada |

Defeito do código: nenhum. (O bug do (b) era do teste e foi corrigido.)

## Pulos e motivos

| Teste | Projeto | Motivo |
| --- | --- | --- |
| banco-endurecimento (e) x2 | mobile | admin só roda no projeto desktop |
| admin-crm-simulacao (1 teste) | desktop | pré-condição de dados (sem lead elegível), pulo previsto no próprio spec |
| blog-autor (1 teste de admin) | mobile | admin só roda no projeto desktop |

## Smoke pós-merge

Depois do merge em `Preview` (a migration é aplicada) e do deploy de `Preview`:

```
E2E_BASE_URL=<preview-do-Preview> npx playwright test banco-endurecimento admin-acesso admin-crm admin-simulacao-pdf --project=setup --project=desktop
```

- `banco-endurecimento` (a)(b): revogar grants e trocar as policies de storage não quebrou imagem pública (original e otimizada).
- `banco-endurecimento` (c): o anônimo não lista mais `imovel-images` nem `blog-images` (deve ficar verde; é o sinal de que a 042 aplicou).
- `banco-endurecimento` (e): o admin continua vendo posts e a galeria do imóvel (nova policy admin-only de SELECT).
- `admin-acesso`: login, middleware e `eh_membro_crm`/`eh_admin` seguem corretos após mudar privilégios e `search_path`.
- `admin-crm`: leitura do quadro, contagens (RPC), filtros e modal intactos após revogar EXECUTE e privilégios de tabela.
- `admin-simulacao-pdf`: bucket privado `crm-simulacoes` e fluxo do PDF intactos.

Se (c) continuar vermelho depois do merge, a 042 não foi aplicada (ver job `aplicar` e `schema_migrations`).

## Vitest

Vitest não pôde rodar nesta máquina: o Smart App Control do Windows bloqueia o binário nativo do `rolldown`
("Uma política de Controle de Aplicativo bloqueou este arquivo"). Não se tentou contornar. Os testes
unitários passaram na CI (`qualidade`, head 8f728f2).

## Confirmação da política de segurança

- [x] Nenhuma exclusão confirmada, lead movido, publicação/despublicação ou formulário enviado.
- [x] Nenhuma Server Action registrada pela fixture `acoesServidor` como disparada.
- Nenhuma migration aplicada, nenhum SQL executado, nenhum RPC de escrita chamado. O único POST contra o
  Supabase foi a listagem anônima de storage (leitura).

## Veredito

**APROVADO** — nada regrediu no deploy da branch (todos os specs existentes passaram em desktop e mobile) e o
único vermelho é o check (c) do spec novo, esperado antes de a 042 ser aplicada; ele deve virar verde no smoke pós-merge.
