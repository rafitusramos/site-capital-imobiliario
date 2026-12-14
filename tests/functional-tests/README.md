# Testes funcionais (Playwright)

> ## POLÍTICA DE SEGURANÇA — leia antes de rodar ou editar qualquer teste
>
> **Todo deploy (branch, Preview e produção) usa o MESMO banco Supabase de produção.**
> Portanto a suíte é **somente leitura**. Nos testes é **proibido**:
>
> - confirmar exclusão (posts, imóveis, leads) — diálogos são abertos e **cancelados**;
> - mover lead no CRM (arrastar ou botões de etapa) — isso **envia e-mail a clientes reais**;
> - publicar ou despublicar post/imóvel;
> - salvar post, imóvel, taxas dos simuladores ou interruptores de e-mail;
> - enviar os formulários públicos de lead (criam lead real e avisam o dono por e-mail).
>
> Pode-se abrir diálogos e cancelar, digitar em campos e descartar, filtrar, ordenar e exportar
> (o CSV é gerado no navegador e lido ali mesmo, sem gravar em disco: tem dados pessoais).
>
> **Trava de escrita em TODO spec (público e admin).** Todo spec importa `test`/`expect` de
> `tests/e2e/apoio/trava.ts` (ou de `apoio/admin.ts`, que o estende); importar de `@playwright/test`
> direto ou criar contexto à mão é barrado por `tests/unidade/e2e-trava-regras.test.ts`. A trava:
>
> - **aborta toda Server Action** (POST com `Next-Action`), em qualquer página, e todo não-GET em
>   `/api/**` do site. O nome da ação é lido dos chunks do cliente (`createServerReference`); ação
>   desconhecida é abortada (falha fechada);
> - **embrulha o `request`** (e `page.request`/`context.request`): `post/put/patch/delete/fetch` não-GET
>   **lançam** erro, para qualquer host;
> - registra o que abortou em `bloqueios` e na annotation `trava-abortou` do relatório; `acoesServidor`
>   lista as Server Actions vistas (liberadas ou não).
>
> Um spec só libera **leituras nomeadas**, com `test.use({ permitir: [...] })`: `acao:carregarDetalheLead`,
> `acao:simulacaoPendenteDoLead`, `acao:urlDownloadSimulacao`, `acao:listarPublicacoes` (Server Actions que só
> leem); `simulacao-previa` (gera o PDF, não grava); `simulacao-recusada` (rota da simulação, só com lead
> inexistente ou corpo ilegível: o servidor tem de recusar); `api-recusa-sem-credencial` (webhook/disparador
> Meta sem credencial); `storage-list-anonimo` (listagem do storage, leitura). Nada de escrita é liberável
> por nome. Contexto extra: fixtures `novoContexto`/`novoRequest`; em `beforeAll`, `requestSoLeitura`.
> Beacons de terceiros (GA, Meta) feitos pelo navegador ficam fora (não tocam o nosso banco);
> `consentimento-analytics` os substitui por respostas vazias. A única exceção à trava é `auth.setup.ts`
> (o login do usuário de QA).

## Fluxo

1. **Opus 5.5 planeja** a melhoria.
2. **Sonnet 5.5 desenvolve** (subagente) numa branch `feature/*` ou `hot-fix/*`.
3. A branch é **publicada**: PR aberto e deploy de preview da Vercel verde.
4. **Um novo subagente Sonnet 5.5 testa**: roda `E2E_BASE_URL=<deploy> npm run e2e` contra o
   deploy da branch, com as skills `playwright-e2e` e `superpowers:test-driven-development`, e
   grava o relatório em `tests/functional-tests/`.
5. **Opus 5.5 valida** o relatório. Só com veredito **APROVADO** a branch entra em `Preview`.

Testes novos seguem TDD: escreva o teste, veja-o falhar pelo motivo certo, só então ajuste o código.
Convenções: Page Object Model em `tests/e2e/paginas/`, seletores `getByRole`/`getByLabel`, sem
`waitForTimeout`, testes isolados e específicos de um comportamento.

## Configuração

```bash
npm install
npm run e2e:instalar          # baixa o Chromium do Playwright (uma vez por máquina)
cp .env.e2e.local.example .env.e2e.local
```

`.env.e2e.local` (ignorado pelo git):

| Variável | Para quê |
| --- | --- |
| `E2E_BASE_URL` | URL do deploy a testar, sem barra final. Obrigatória; sem ela a suíte nem inicia. |
| `E2E_EMAIL`, `E2E_SENHA` | Usuário de QA para os specs de admin. |

O usuário de QA é **dedicado** e é **corretor** (`profiles.role = 'corretor'`), **não admin**: crie-o em
Supabase Auth (Authentication > Users). Desde a migration 043 o corretor só enxerga os leads atribuídos
a ele, então o dono atribui **um único lead de QA** (financiamento, com e-mail seguro) a esse usuário; os specs de CRM
trabalham só com ele e não presumem a existência de leads reais. **Nunca use a conta do dono.**
Sem credenciais, os specs de admin ficam *skipped* com o motivo "sem usuário de QA (.env.e2e.local)".
Specs que exigem admin (posts, imóveis, parâmetros, exclusão de lead, Exportar CSV) **pulam com motivo
claro** quando a conta é corretor (redirecionamento ou botão ausente), em vez de reprovar. Se a conta
voltar a ser admin eles voltam a rodar sozinhos (e, como admin vê leads reais, a suíte continua só lendo).

## Como rodar

```bash
E2E_BASE_URL=https://<deploy>.vercel.app npm run e2e              # tudo
E2E_BASE_URL=... npm run e2e -- --project=mobile                  # só o site público no Pixel 7
E2E_BASE_URL=... npm run e2e -- tests/e2e/seo.spec.ts             # um spec
npm run e2e:relatorio                                             # abre o HTML da última execução
```

Projetos: `setup` (login), `desktop` (todos os specs) e `mobile` (apenas os públicos).
Saídas descartáveis (ignoradas pelo git): `.ultimo-html/`, `.ultimo-resultado.json`, `.artefatos/`
(traces e screenshots de falhas) e `/.auth/`.

| Spec | Cobre |
| --- | --- |
| `imoveis-listagem` | listagem, links dos cards, filtro Lançamento / Pronto |
| `imovel-pagina` | meta, JSON-LD, hero, orçamento de imagens, carrossel, ordem das seções do pronto |
| `landings` | FAQ, JSON-LD, "Leia também", simulador SAC/PRICE |
| `seo` | title, description, canonical, console limpo, sitemap com imagens |
| `admin-listas` | busca, status, ordenação, aria-labels, diálogos de publicar, chips de modalidade |
| `admin-editor` | descarte de alterações, `/admin/imoveis/novo/` por modalidade |
| `admin-crm` | contagens, filtros na URL, Exportar CSV, modal do lead, diálogo de exclusão |
| `admin-parametros` | hidratação, taxas, interruptores de e-mail (só admin) |
| `admin-anonimo` | acesso anônimo a toda rota `/admin/*` redireciona ao login (roda sem usuário de QA) |
| `admin-acesso` | CRM carrega com o lead de QA |
| `trava-escrita` | prova que a trava aborta Server Action e não-GET em `/api/**`, no navegador e no `request` |
| `consentimento-analytics` | banner de consentimento; recusar para GA/Meta, aceitar carrega o GA4; `/admin` sem tags |
| `acessibilidade` | axe (`@axe-core/playwright`) nas páginas públicas principais, com linha de base documentada |

## Relatório de cada rodada

Arquivo: `tests/functional-tests/AAAA-MM-DD-<branch-sanitizada>.md`, copiado de
[`_modelo-relatorio.md`](./_modelo-relatorio.md). "Branch sanitizada" = minúsculas, `/` e qualquer
caractere fora de `a-z0-9-` trocado por `-` (ex.: `feature/testes-funcionais` vira
`feature-testes-funcionais`). Seções fixas: cabeçalho (branch, SHA do commit, URL do deploy, data/hora
em America/Sao_Paulo, executor), tabela-resumo (passou/falhou/pulou por spec e projeto), falhas (passos
+ caminho dos artefatos), pulos com motivo, observações e veredito (**APROVADO** ou **REPROVADO**).
O relatório é versionado; os artefatos não.
