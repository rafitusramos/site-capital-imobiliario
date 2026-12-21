# Maquete 3D das plantas de lançamento — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada tipologia de um lançamento ganha uma maquete 3D "casa de bonecas com entrar no cômodo". O rascunho é gerado pelo Gemini a partir da planta, com escala calibrada pela área da tipologia, e é revisado num editor 2D+3D do admin antes de aparecer no site.

**Architecture:** A maquete é um documento JSON em metros (`imovel_maquetes.dados`), validado por zod e produzido por módulos puros em `lib/maquete/`: conversão da resposta do Gemini, calibração, geometria e navegação. A cena é montada no navegador com React Three Fiber; o mesmo componente `<CenaMaquete>` serve o site e a prévia do admin. O site carrega a maquete só quando o visitante clica: `next/dynamic` com `ssr:false` e um JSON servido por uma rota pública. A geração chama a API REST do Gemini numa rota de admin com `maxDuration = 120`.

**Tech Stack:** Next.js 15 App Router, Supabase (migration 044, RLS, RPC), zod 4, three + @react-three/fiber 9 + @react-three/drei 10, sharp (dimensões da planta), Gemini REST `generateContent`, Vitest, pgTAP, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-maquete-3d-lancamento-design.md`

## Global Constraints

- Branch `feature/maquete-3d` (já criada a partir de `main`); PR → `Preview` → `main`.
- Migration nova: `supabase/migrations/044_imovel_maquetes.sql`, **sem `begin;`/`commit;`**, sem `drop table`/`truncate`/`delete from`. Preview e produção usam o mesmo banco.
- Funções em `public` levam `set search_path = public, pg_temp`. RPC do admin: `grant execute ... to authenticated` e `revoke execute ... from public, anon`.
- Escrita só para admin, nas duas camadas: policies com `public.eh_admin()` e `to authenticated`; toda action e rota de admin começa por `exigirAdmin()` (`lib/admin/auth.ts`). `anon` só tem SELECT.
- Leitura pública só de maquete com `status = 'publicada'` de imóvel com `imoveis.status = 'ativo'`.
- `GEMINI_API_KEY` e `GEMINI_MODELO` (padrão `gemini-pro-latest`) só no servidor. Nunca usar `NEXT_PUBLIC_`. Módulos que as leem importam `"server-only"`. O valor da chave nunca aparece em log nem em mensagem.
- Unidades de `dados`: **metros**. Origem no canto superior esquerdo da imagem da planta; Y cresce para baixo. Na cena, `x → X` e `y → Z`.
- Pé-direito padrão `2.60`; parede externa `0.15`, interna `0.10`; verga de porta `2.10`; janela de `1.10` a `2.10`.
- Textos fixos: selo do visualizador "Maquete ilustrativa — medidas aproximadas"; selo de foto de origem `ia` "Imagem ilustrativa"; recusa de pavimento "Esta planta mostra o pavimento inteiro. Envie a planta de uma unidade."; CTA "Agendar visita ao decorado".
- Nada de 3D no HTML servido: o visualizador entra por `next/dynamic({ ssr: false })` depois do clique. JSON-LD, metadata, canonical e sitemap não mudam.
- CSP (`lib/seguranca/csp.ts`) sem origem nova. Proibido usar `<Environment preset>`, `<Text>`/`<Text3D>` do drei ou qualquer loader de CDN, porque buscam fora. Rótulos vão por `<Html>` do drei ou por DOM sobreposto.
- Fotos novas sobem por `enviarImagem` (`app/actions/admin-imoveis.ts`), com selo; o `alt` usa `altDaImagem` (`lib/imoveis/seo.ts`).
- Todo `catch` faz `console.error` antes da mensagem amigável.
- `npm run typecheck`, `npm run lint` (zero erro, zero aviso) e `npm test` verdes; a cobertura de `lib/` não cai abaixo do piso de `vitest.config.ts`. Vitest roda a partir de `C:\` maiúsculo.
- Design "Minimalismo Exagerado", paleta `--abissal`/`--bronze`/`--marfim`/`--areia`; `.cta` em `--ouro` com texto `--abissal`. Nas tarefas visuais, carregar as skills `frontend-design` e `ui-ux-pro-max`.

## Review Focus

1. **Deploy da branch antes da migration.** O preview roda sem a tabela `imovel_maquetes`. A página do imóvel e o editor do admin precisam continuar funcionando sem botões de maquete. As consultas de maquete devolvem `[]` com `console.error`, nunca lançam. Teste na Task 6.
2. **Tipologia sem área cadastrada.** A calibração cai para a escala estimada pelo Gemini com `fonte: 'ia'`, e o editor mostra um aviso. Nada quebra. Teste na Task 2.
3. **Aparelho sem WebGL ou contexto perdido.** O visualizador mostra a galeria de plantas atual em vez de tela preta. Teste na Task 5.
4. **"Gerar de novo" com fotos já ligadas.** As fotos voltam aos cômodos equivalentes; as que não casam ficam com `comodo_id = null` na bandeja. Nenhuma foto é apagada. Teste na Task 4.
5. **Maquete publicada cuja tipologia, imóvel ou publicação some.** A rota pública responde 404 e a página não mostra botão. Imóvel inativo também não expõe a maquete. Testes na Task 1 (pgTAP) e na Task 6.

---

### Task 1: Migration 044 — tabelas, RLS e RPC das fotos

**Files:**
- Create: `supabase/migrations/044_imovel_maquetes.sql`
- Modify: `types/database.ts` (entradas `imovel_maquetes`, `imovel_maquete_fotos`, função `salvar_maquete_fotos`)
- Test: `tests/unidade/maquete-migration.test.ts`, `supabase/tests/10_maquetes.sql`

**Interfaces:**
- Produces:
  - Tabela `imovel_maquetes` com as colunas:
    - `id uuid pk default gen_random_uuid()`
    - `imovel_id uuid not null fk imoveis on delete cascade`
    - `tipologia_id uuid not null unique fk imovel_tipologias on delete cascade`
    - `planta_origem_url text not null`
    - `dados jsonb not null`
    - `rascunho_ia jsonb`
    - `status text not null default 'rascunho' check in ('rascunho','publicada')`
    - `modelo_ia text`
    - `gerado_em`, `revisado_em`, `publicado_em timestamptz`
    - `updated_at timestamptz not null default now()`
  - Tabela `imovel_maquete_fotos` com as colunas:
    - `id uuid pk`
    - `maquete_id uuid not null fk imovel_maquetes on delete cascade`
    - `comodo_id text` (nulável: nulo = bandeja "fotos sem cômodo")
    - `url text not null`
    - `origem text not null default 'construtora' check in ('construtora','ia')`
    - `ordem int not null default 0`
  - RPC `public.salvar_maquete_fotos(p_maquete_id uuid, p_itens jsonb) returns void`, `security invoker`, no mesmo formato de `salvar_imovel_tipologias` da 021: apaga o que saiu da lista, atualiza o que tem `id` e insere o que não tem. Erros: `MAQUETE_NAO_ENCONTRADA` e `ITEM_NAO_ENCONTRADO`.
  - Tipos `ImovelMaqueteRow` e `ImovelMaqueteFotoRow` via `Database["public"]["Tables"][...]["Row"]`.

- [ ] **Step 1: Write the failing test** `tests/unidade/maquete-migration.test.ts`. Seguir o padrão de leitura do `.sql` de `lead-consorcio-migration.test.ts`. Asserções:
  - `/create table public\.imovel_maquetes/` e `/create table public\.imovel_maquete_fotos/`;
  - `tipologia_id uuid not null unique references public.imovel_tipologias(id) on delete cascade`;
  - `/check \(status in \('rascunho', ?'publicada'\)\)/` e `/check \(origem in \('construtora', ?'ia'\)\)/`;
  - `enable row level security` nas duas tabelas;
  - toda `create policy` de escrita contém `to authenticated` e `public.eh_admin()`;
  - as policies de leitura pública exigem `status = 'publicada'` e `imoveis.status = 'ativo'`;
  - `revoke all on public.imovel_maquetes from anon` seguido de `grant select ... to anon` (o mesmo para fotos);
  - na RPC: `set search_path = public, pg_temp`, `security invoker`, `revoke execute ... from public, anon` e `grant execute ... to authenticated`;
  - sem `begin;`/`commit;` e sem `drop table|truncate`. O `delete from` existe só no corpo da RPC (apaga as fotos que saíram da lista). A guarda `.github/scripts/guarda-sql-destrutivo.sh` reprova `delete from` em migration nova, então o arquivo leva a linha `-- destrutivo: aprovado` logo acima da RPC, com um comentário dizendo que é o delete da coleção de fotos (precedente: `042_banco_endurecimento.sql:173`). O teste confere a presença dessa linha.
- [ ] **Step 2: Run** `npm test -- tests/unidade/maquete-migration.test.ts`. Expected: FAIL (arquivo não existe).
- [ ] **Step 3: Write `044_imovel_maquetes.sql`** conforme o Interfaces e o padrão de policy pública de `imovel_tipologias_public_read` (007), mais a condição `status = 'publicada'`. Escrita: `for all to authenticated using (public.eh_admin()) with check (public.eh_admin())`. Índices: `(imovel_id)` e `(maquete_id, ordem)`. Trigger de `updated_at`, se a casa tiver um; senão, a action grava o campo.
- [ ] **Step 4: Write pgTAP** `supabase/tests/10_maquetes.sql` (`begin; ... rollback;`, padrão de `09_grants_endurecimento.sql`):
  - `anon` lê maquete publicada de imóvel ativo;
  - `anon` não lê rascunho;
  - `anon` não lê maquete publicada de imóvel inativo;
  - `anon` não tem INSERT/UPDATE/DELETE;
  - corretor autenticado (não admin) não escreve;
  - admin escreve;
  - apagar a tipologia apaga a maquete e as fotos;
  - `salvar_maquete_fotos` com item de outra maquete levanta `ITEM_NAO_ENCONTRADO`.
- [ ] **Step 5: Add types** em `types/database.ts`, seguindo o formato das tabelas vizinhas.
- [ ] **Step 6: Run** `npm test -- tests/unidade/maquete-migration.test.ts` e `npm run typecheck`. Expected: PASS. O pgTAP roda no job `qualidade-banco` do CI; localmente só com Docker.
- [ ] **Step 7: Commit** `feat(maquete): migration 044 com tabelas, RLS e RPC das fotos`

---

### Task 2: Modelo de dados, conversão do Gemini e calibração (puros)

**Files:**
- Create: `lib/maquete/tipos.ts`, `lib/maquete/schema.ts`, `lib/maquete/converter.ts`, `lib/maquete/calibrar.ts`, `lib/maquete/catalogo-moveis.ts`
- Test: `tests/unidade/maquete-schema.test.ts`, `tests/unidade/maquete-converter.test.ts`, `tests/unidade/maquete-calibrar.test.ts`

**Interfaces:**
- Produces:
  - `type TipoComodo = 'sala'|'dormitorio'|'suite'|'banheiro'|'cozinha'|'servico'|'varanda'|'circulacao'|'closet'|'garagem'|'externo'|'outro'`
  - `type TipoAbertura = 'porta'|'porta_correr'|'janela'|'porta_janela'`
  - `TIPOS_MOVEL` (em `catalogo-moveis.ts`): lista fixa com estes itens:
    - quarto e sala: `cama_casal`, `cama_solteiro`, `sofa`, `poltrona`, `mesa_jantar`, `cadeira`, `mesa_centro`, `rack`, `armario`, `escrivaninha`;
    - cozinha e serviço: `bancada`, `pia`, `fogao`, `geladeira`, `maquina_lavar`;
    - banheiro: `vaso_sanitario`, `lavatorio`, `chuveiro`, `banheira`;
    - outros: `planta`, `outro`.

    Cada item traz `{ altura: number; cor: string }`, com alturas em metros (cama 0.5, sofá 0.8, armário 2.1, bancada 0.9 etc.).
  - `type Ponto = [number, number]`
  - `interface DadosMaquete`:
    - `versao: 1`
    - `imagem: { largura_px: number; altura_px: number }`
    - `escala: { metros_por_px: number; fonte: 'area_tipologia'|'manual'|'ia' }`
    - `pavimentos: { id: string; nome: string; nivel: number; pe_direito: number }[]`
    - `comodos: { id: string; pavimento_id: string; nome: string; tipo: TipoComodo; poligono: Ponto[] }[]`
    - `paredes: { id: string; pavimento_id: string; a: Ponto; b: Ponto; espessura: number; externa: boolean }[]`
    - `aberturas: { id: string; pavimento_id: string; tipo: TipoAbertura; a: Ponto; b: Ponto }[]`
    - `moveis: { id: string; pavimento_id: string; tipo: TipoMovel; centro: Ponto; largura: number; profundidade: number; rotacao_graus: number }[]`

    Todas as coordenadas em metros.
  - `dadosMaqueteSchema` (zod) com as regras: polígono com ≥3 pontos; ids únicos por coleção; todo `pavimento_id` existe; números finitos; coordenadas entre `0` e `max(largura_px, altura_px) * metros_por_px * 1.05`.
  - `type RespostaGemini`: o schema de saída do spike, com `tipo_de_imagem`, `escala`, `pavimentos[]{nome, comodos, paredes, aberturas, moveis}` em grade 0–1000.
  - `converterRespostaGemini(r: RespostaGemini, imagem: {largura_px, altura_px}): { dados: DadosMaquete } | { erro: 'PLANTA_DE_PAVIMENTO' | 'SEM_GEOMETRIA' }`
  - `areaPoligono(p: Ponto[]): number` (fórmula do laço, valor absoluto)
  - `TIPOS_FORA_DA_CALIBRACAO: TipoComodo[] = ['externo', 'garagem']`
  - `FATOR_PAREDES = 0.90`: a soma da área dos cômodos ≈ 90% da área privativa, porque as paredes ocupam o resto.
  - `calibrarEscala(dados: DadosMaquete, areaTipologia: number | null): { dados: DadosMaquete; aviso: string | null }`
  - `areaTotalComodos(dados): number` (já exclui `TIPOS_FORA_DA_CALIBRACAO`)

- [ ] **Step 1: Write failing tests.**
  - `maquete-schema.test.ts`:
    - aceita um fixture mínimo válido (1 pavimento, 2 cômodos, 4 paredes);
    - rejeita polígono de 2 pontos;
    - rejeita id de cômodo duplicado;
    - rejeita `pavimento_id` inexistente;
    - rejeita `NaN`.
  - `maquete-converter.test.ts`:
    - `tipo_de_imagem: 'pavimento_com_varias_unidades'` → `{ erro: 'PLANTA_DE_PAVIMENTO' }`;
    - resposta sem cômodos → `{ erro: 'SEM_GEOMETRIA' }`;
    - ponto `[500, 500]` numa imagem 1600×900 com `metros_por_px = 0.01` vira `[8, 4.5]`: a grade se converte em px pelas dimensões reais e px em metros pela escala inicial (`escala.metros_por_unidade` do Gemini convertido para por-px, com `fonte: 'ia'`);
    - ids gerados em sequência estável por coleção (`c1, c2…`, `p1…`, `a1…`, `m1…`);
    - móvel de tipo desconhecido vira `'outro'`;
    - caixa `[xmin,ymin,xmax,ymax]` vira centro + largura/profundidade;
    - dois pavimentos (fixture do Villagio, reduzido) geram `nivel` 0 e 1.
  - `maquete-calibrar.test.ts`:
    - `areaPoligono` de um quadrado 3×4 = 12;
    - dados cuja soma dá 20 m² com `areaTipologia = 54` → depois de calibrar, `areaTotalComodos ≈ 54 * 0.90` (tolerância 0.01), `fonte = 'area_tipologia'` e coordenadas escaladas por `sqrt(48.6/20)`;
    - varanda entra na soma e `externo`/`garagem` não;
    - `areaTipologia = null` → dados iguais, `fonte = 'ia'`, aviso "Sem área cadastrada na tipologia: escala estimada pela IA.";
    - fator de correção fora de `[0.65, 1.5]` → aviso "A escala da IA divergiu muito da área cadastrada. Confira as medidas."
- [ ] **Step 2: Run** `npm test -- tests/unidade/maquete-`. Expected: FAIL.
- [ ] **Step 3: Implement** os cinco arquivos com as assinaturas acima. `calibrarEscala` multiplica todas as coordenadas e os tamanhos de móvel por `k = sqrt(alvo/atual)` e também `metros_por_px` por `k`. Pé-direito e espessuras não mudam.
- [ ] **Step 4: Run** os testes. Expected: PASS.
- [ ] **Step 5: Commit** `feat(maquete): modelo de dados, conversão do Gemini e calibração`

---

### Task 3: Cliente do Gemini e rota de geração

**Files:**
- Create: `lib/maquete/config.ts`, `lib/maquete/gemini.ts`, `lib/maquete/prompt.ts`, `app/api/admin/maquete/gerar/route.ts`
- Modify: `.env.local.example` (bloco "Maquete 3D": `GEMINI_API_KEY`, `GEMINI_MODELO`)
- Test: `tests/unidade/maquete-gemini.test.ts`, `tests/acoes/admin-maquete-gerar.test.ts`

**Interfaces:**
- Consumes: `converterRespostaGemini`, `calibrarEscala`, `dadosMaqueteSchema` (Task 2); tabela `imovel_maquetes` (Task 1).
- Produces:
  - `configGemini(): { chave: string; modelo: string } | null` (`server-only`)
  - `PROMPT_PLANTA: string` e `SCHEMA_RESPOSTA` (em `prompt.ts`): o prompt e o `responseSchema` do spike `C:/Users/rafae/AppData/Local/Temp/claude/s/735437531412/scratchpad/teste-plantas/extrair.py`. Copiar e trocar a lista livre de móveis pelo enum `TIPOS_MOVEL`.
  - `reconhecerPlanta(imagem: Uint8Array, mime: string, cfg): Promise<{ resposta: RespostaGemini } | { erro: 'GEMINI_FALHOU' | 'GEMINI_TEMPO' }>`. Faz `POST https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, com a chave **no header `x-goog-api-key`**, `responseMimeType: application/json`, `temperature: 0.2` e `AbortSignal.timeout(110_000)`.
  - `POST /api/admin/maquete/gerar/` com body `{ tipologiaId: string, substituir?: boolean }`. Respostas:
    - `200 { maqueteId, aviso }`
    - `400` para id inválido
    - `403` sem admin
    - `404` tipologia sem `planta_url`
    - `409 { erro: 'JA_EXISTE' }` quando há maquete e `substituir` não é `true`
    - `422` com a mensagem de recusa de pavimento ou "Não foi possível reconhecer a planta."
    - `503 { erro: 'Configure GEMINI_API_KEY na Vercel para gerar maquetes.' }` sem config
    - `504` por tempo esgotado

    `export const maxDuration = 120`.
  - Fluxo da rota:
    1. `exigirAdmin()`.
    2. Ler a tipologia (`area`, `planta_url`, `imovel_id`).
    3. Baixar `planta_url` com `fetch`.
    4. Obter as dimensões com `sharp(buffer).metadata()`.
    5. Chamar `reconhecerPlanta`, depois `converterRespostaGemini` e `calibrarEscala`.
    6. Fazer upsert por `tipologia_id` com `status='rascunho'`, `rascunho_ia`, `modelo_ia`, `gerado_em`.
    7. Se substituiu, religar as fotos (Task 4 fornece `religarFotos`; até lá, esta task deixa as fotos intactas e a Task 4 conecta).

- [ ] **Step 0: Verificar a duração máxima na Vercel.** No painel do projeto `site-capital-imobiliario`, abrir Settings → Functions e conferir se o Fluid Compute está ligado e qual o teto. Se o teto for ≥ 120 s, seguir. Se não for, parar e reportar: a geração vira assíncrona (status `gerando` e polling), o que muda as Tasks 3 e 7.
- [ ] **Step 1: Write failing tests.**
  - `maquete-gemini.test.ts` (com `fetch` mockado):
    - envia a chave no header e nunca na URL (`expect(url).not.toContain(chave)`);
    - envia `responseSchema` e `inline_data` em base64;
    - resposta 500 → `GEMINI_FALHOU`;
    - `AbortError` → `GEMINI_TEMPO`;
    - JSON inválido → `GEMINI_FALHOU`, com `console.error` chamado e sem a chave nos argumentos.
  - `configGemini()`: `null` sem a variável; `modelo` padrão `gemini-pro-latest`.
  - `admin-maquete-gerar.test.ts`, com o Supabase falso (`tests/apoio/supabase-falso.ts`) e `reconhecerPlanta` mockado:
    - 403 para não admin;
    - 503 sem chave;
    - 409 sem `substituir`;
    - 422 na recusa de pavimento, com a mensagem exata;
    - 200 grava `status: 'rascunho'` e `escala.fonte: 'area_tipologia'`.
- [ ] **Step 2: Run** `npm test -- tests/unidade/maquete-gemini.test.ts tests/acoes/admin-maquete-gerar.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** os quatro arquivos e a entrada no `.env.local.example`.
- [ ] **Step 4: Run** os testes. Expected: PASS.
- [ ] **Step 5: Commit** `feat(maquete): geração do rascunho pelo Gemini`

---

### Task 4: Actions de salvar, publicar e fotos, com religação das fotos

**Files:**
- Create: `app/actions/admin-maquetes.ts`, `lib/maquete/religar.ts`, `lib/queries/maquetes.ts`
- Modify: `app/api/admin/maquete/gerar/route.ts` (chamar `religarFotos` ao substituir)
- Test: `tests/unidade/maquete-religar.test.ts`, `tests/acoes/admin-maquetes.test.ts`

**Interfaces:**
- Consumes: `dadosMaqueteSchema`, `DadosMaquete` (Task 2); RPC `salvar_maquete_fotos` (Task 1).
- Produces:
  - `religarFotos(fotos: {id: string; comodo_id: string | null}[], antigos: DadosMaquete['comodos'], novos: DadosMaquete['comodos']): {id: string; comodo_id: string | null}[]`. Regra, em ordem: mesmo `tipo` e mesmo `nome` normalizado (sem acento, minúsculo) → maior interseção de caixas delimitadoras com o mesmo `tipo` → `null`. Um cômodo novo pode receber fotos de mais de um antigo.
  - `salvarMaquete(maqueteId: string, dados: unknown): Promise<AcaoResultado>`: valida com o schema e grava `dados` e `revisado_em`. Confere o retorno com `.select()`, porque UPDATE sem linha também é "sucesso" no Postgres.
  - `publicarMaquete(maqueteId: string): Promise<AcaoResultado>` e `despublicarMaquete(maqueteId: string): Promise<AcaoResultado>`. Publicar grava `publicado_em` e revalida `/imoveis/<slug>/` e `/api/imoveis/maquete/<id>/`.
  - `salvarFotosMaquete(maqueteId: string, itens: {id?: string; comodo_id: string | null; url: string; origem: 'construtora'|'ia'; ordem: number}[]): Promise<AcaoResultado>`, via RPC.
  - `excluirMaquete(maqueteId: string): Promise<AcaoResultado>`.
  - Em `lib/queries/maquetes.ts`:
    - `getMaquetesDoImovelAdmin(imovelId: string): Promise<{id: string; tipologia_id: string; status: string}[]>`
    - `getMaqueteAdmin(maqueteId: string)`, que devolve linha + fotos + tipologia (nome, área) + imóvel (id, slug, título, cidade)
    - `getMaquetesPublicadas(imovelId: string): Promise<{id: string; tipologia_id: string}[]>`, com `createStaticClient`

    **As três devolvem `[]`/`null` com `console.error` em caso de erro**, nunca lançam (Review Focus 1).
  - Todas as actions começam por `exigirAdmin()` e validam ids com `idSchema`.

- [ ] **Step 1: Write failing tests.**
  - `maquete-religar.test.ts`:
    - "Suíte" → "suite" (mesmo tipo, nome com acento) religa;
    - nome mudou, mas mesmo tipo e caixas sobrepostas → religa no de maior interseção;
    - nenhum cômodo do mesmo tipo → `null`;
    - foto já `null` continua `null`;
    - nenhuma foto some do resultado.
  - `admin-maquetes.test.ts`:
    - não admin recebe `ERRO_APENAS_ADMIN`;
    - `salvarMaquete` com dados inválidos devolve a primeira mensagem do zod e não chama o banco;
    - UPDATE com 0 linhas → erro "Maquete não encontrada.";
    - `publicarMaquete` grava `status: 'publicada'`;
    - `getMaquetesPublicadas` com erro do banco → `[]`, com `console.error` chamado.
- [ ] **Step 2: Run** `npm test -- tests/unidade/maquete-religar.test.ts tests/acoes/admin-maquetes.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** os arquivos. Na rota de geração, com `substituir: true`: ler as fotos e os `dados` antigos antes do upsert, depois gravar `religarFotos(...)` via `salvarFotosMaquete`.
- [ ] **Step 4: Run** os testes. Expected: PASS. Adicionar ao teste da rota (Task 3) o caso "substituir religa fotos" e rodá-lo.
- [ ] **Step 5: Commit** `feat(maquete): actions de salvar, publicar e fotos com religação`

---

### Task 5: Geometria, navegação e a cena 3D

**Files:**
- Create: `lib/maquete/geometria.ts`, `lib/maquete/navegacao.ts`, `components/maquete/CenaMaquete.tsx`, `components/maquete/Paredes.tsx`, `components/maquete/Pisos.tsx`, `components/maquete/Moveis.tsx`, `components/maquete/camera.ts`
- Modify: `package.json` (deps `three`, `@react-three/fiber@^9`, `@react-three/drei@^10`; dev `@types/three`)
- Test: `tests/unidade/maquete-geometria.test.ts`, `tests/unidade/maquete-navegacao.test.ts`

**Interfaces:**
- Consumes: `DadosMaquete`, `TIPOS_MOVEL` (Task 2).
- Produces:
  - `interface Bloco { centro: [number, number, number]; tamanho: [number, number, number]; rotacaoY: number }`
  - `blocosDeParede(dados: DadosMaquete, pavimentoId: string): Bloco[]`. Associa cada abertura à parede paralela mais próxima (distância ≤ 0.30 m, ângulo ≤ 10°) e projeta a abertura no segmento. A parede é recortada em trechos sólidos de piso a teto; nos trechos de abertura entram só os blocos acima da verga (porta) ou acima e abaixo da janela. Abertura sem parede compatível é ignorada.
  - `alturaBasePavimento(dados, pavimentoId): number`: soma dos pés-direitos dos níveis abaixo.
  - `centroDoComodo(poligono: Ponto[]): Ponto` (centroide de área).
  - Em `navegacao.ts`:
    - `type EstadoNavegacao = { modo: 'visao_geral'; pavimentoId: string } | { modo: 'comodo'; comodoId: string }`
    - `navegar(estado, acao: {tipo: 'entrar'; comodoId} | {tipo: 'proximo'} | {tipo: 'anterior'} | {tipo: 'voltar'} | {tipo: 'pavimento'; pavimentoId}, dados): EstadoNavegacao`. "Próximo" e "anterior" seguem a ordem do array `comodos`, dão a volta no fim e no início e atravessam pavimentos. "Voltar" retorna à visão geral do pavimento do cômodo.
  - `<CenaMaquete dados={DadosMaquete} estado={EstadoNavegacao} destacadoId={string|null} onSelecionar={(comodoId) => void} onSemWebGL={() => void} />`. Comportamento:
    - visão geral orbitando por `OrbitControls` do drei, com `maxPolarAngle` ≈ 1.25 rad (nunca abaixo do piso) e `minDistance`/`maxDistance` derivados do tamanho da planta;
    - o pavimento acima do selecionado fica com opacidade 0.15;
    - cômodo destacado com piso em `--bronze`;
    - no modo `comodo`, a câmera anima em ~600 ms (`camera.ts`, `lerp`) até um ponto acima do centro do cômodo, olhando para ele;
    - `prefers-reduced-motion` → transição instantânea;
    - `onCreated` testa o WebGL; erro de contexto ou `webglcontextlost` → `onSemWebGL()`.
  - Móveis: `boxGeometry` com altura e cor do catálogo, sem modelos externos. Luz `ambientLight` + `directionalLight` com sombra suave. Sem `Environment preset`.

- [ ] **Step 1: Write failing tests.**
  - `maquete-geometria.test.ts`:
    - parede de 4 m sem abertura → 1 bloco de 4 × 2.60 × espessura;
    - parede de 4 m com porta de 0.80 m no meio → 2 trechos sólidos (1.60 m cada) + 1 verga de altura `2.60 - 2.10`;
    - janela → 2 trechos + 1 peitoril (`1.10`) + 1 verga (`0.50`);
    - abertura a 0.5 m de qualquer parede → ignorada;
    - `alturaBasePavimento` do nível 1 = 2.60;
    - centroide de um retângulo 2×4 na origem = `[1, 2]`.
  - `maquete-navegacao.test.ts`:
    - entrar → `modo: 'comodo'`;
    - próximo no último cômodo volta ao primeiro;
    - anterior no primeiro vai ao último;
    - voltar → visão geral do pavimento do cômodo;
    - próximo que cruza para o cômodo do outro pavimento mantém `modo: 'comodo'`.
- [ ] **Step 2: Run** `npm test -- tests/unidade/maquete-geometria.test.ts tests/unidade/maquete-navegacao.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `geometria.ts` e `navegacao.ts`.
- [ ] **Step 4: Run** os testes. Expected: PASS.
- [ ] **Step 5: Install deps** com `npm install three @react-three/fiber@^9 @react-three/drei@^10` e `npm install -D @types/three`; depois `npm audit --omit=dev`. Expected: sem vulnerabilidade alta ou crítica nova.
- [ ] **Step 6: Implement os componentes da cena**, com `"use client"`, carregando `frontend-design` e `ui-ux-pro-max`.
- [ ] **Step 7: Run** `npm run typecheck` e `npm run lint`. Expected: limpos.
- [ ] **Step 8: Commit** `feat(maquete): geometria, navegação e cena 3D`

---

### Task 6: Visualizador público e integração na página do imóvel

**Files:**
- Create: `app/api/imoveis/maquete/[id]/route.ts`, `components/maquete/VisualizadorMaquete.tsx`, `components/maquete/BotaoMaquete.tsx`, `components/maquete/FotosDoComodo.tsx`
- Modify: `app/(site)/imoveis/[slug]/page.tsx` (seção "8. Plantas e quadro de áreas", ~linhas 734–800), `lib/analytics/eventos.ts`, CSS do site (`lp.css` ou equivalente da página)
- Test: `tests/unidade/maquete-rota-publica.test.ts`, `tests/unidade/eventos.test.ts` (estender), `tests/e2e/maquete.spec.ts`

**Interfaces:**
- Consumes: `getMaquetesPublicadas` (Task 4); `<CenaMaquete>`, `navegar` (Task 5); `altDaImagem`, `contextoDoImovel` (`lib/imoveis/seo.ts`).
- Produces:
  - `GET /api/imoveis/maquete/<id>/`, com `createStaticClient` (anon, a RLS filtra) e `export const revalidate = 300`. Devolve `200 { dados, fotos: {comodo_id, url, origem, ordem}[], tipologia: {nome}, imovel: {titulo, cidade, bairro, tipo} }`, ou `404 { erro: 'Maquete não encontrada.' }` para rascunho, imóvel inativo, id inválido ou erro do banco (com `console.error`). Fotos com `comodo_id` nulo não são enviadas.
  - `EventoAnalytics` ganha:
    - `{ nome: 'maquete_aberta'; imovel: string }`
    - `{ nome: 'maquete_comodo'; imovel: string; comodo: string }`
    - `{ nome: 'maquete_cta'; imovel: string }`

    Traduzidos em `rastrear()` como os demais.
  - `<BotaoMaquete maqueteId imovelSlug rotulo>`: client; carrega `VisualizadorMaquete` por `next/dynamic({ ssr: false })` no clique.
  - `<VisualizadorMaquete maqueteId onFechar>`:
    - diálogo de tela cheia (`role="dialog"`, `aria-modal`, foco preso, Esc fecha, foco volta ao botão);
    - busca o JSON da rota;
    - mostra o selo fixo "Maquete ilustrativa — medidas aproximadas";
    - seletor de pavimento só quando há mais de um;
    - ao tocar um cômodo, mostra o nome, até 3 miniaturas e o botão "Entrar";
    - no modo cômodo, `<FotosDoComodo>` em tela cheia (Embla, conforme `docs/carousel-spec.md`), com "Anterior", "Próximo" e "Voltar à maquete"; foto `origem: 'ia'` com o selo "Imagem ilustrativa"; `alt = altDaImagem(...)` com o nome do cômodo;
    - cômodo sem foto mostra só a cena aproximada, com o texto "Sem fotos deste ambiente.";
    - CTA "Agendar visita ao decorado" com `data-abrir-lead`, que fecha o visualizador antes de o modal de lead abrir;
    - `onSemWebGL` mostra "Seu aparelho não exibe a maquete 3D." e um link "Ver plantas", que fecha e rola até `#plantas`.
  - Página: `getMaquetesPublicadas(imovel.id)` roda em paralelo com o que já existe, só para `modalidade === 'lancamento'`. Cada linha do quadro de áreas com maquete ganha `<BotaoMaquete rotulo="Ver em 3D">` dentro da célula "Tipologia". Acima da galeria entra um botão "Maquete 3D": com uma maquete, abre direto; com mais de uma, mostra uma lista simples de tipologias. Sem maquetes, o HTML da seção fica idêntico ao atual.

- [ ] **Step 1: Write failing tests.**
  - `maquete-rota-publica.test.ts` (Supabase falso):
    - id inválido → 404;
    - erro do banco → 404 com `console.error`;
    - linha encontrada → 200 sem as fotos de `comodo_id` nulo;
    - a resposta não contém `rascunho_ia` nem `planta_origem_url`.
  - `eventos.test.ts`: os três eventos novos viram `gtag('event', ...)` com os parâmetros.
- [ ] **Step 2: Run** `npm test -- tests/unidade/maquete-rota-publica.test.ts tests/unidade/eventos.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** a rota, os componentes, a integração na página e os eventos (com `frontend-design` + `ui-ux-pro-max`).
- [ ] **Step 4: Run** `npm test`, `npm run typecheck` e `npm run lint`. Expected: tudo verde.
- [ ] **Step 5: Write e2e (somente leitura)** `tests/e2e/maquete.spec.ts`:
  - descobrir uma maquete publicada abrindo `/imoveis/` e as páginas de lançamento, procurando o botão "Ver em 3D"; sem nenhuma, `test.skip` com motivo;
  - clicar abre o diálogo e mostra o selo;
  - Esc fecha;
  - a página sem clique não baixou nenhum chunk com `three` (conferir as requisições de rede).

  Seguir `tests/functional-tests/README.md`: o spec não envia formulário nem clica no CTA.
- [ ] **Step 6: Commit** `feat(maquete): visualizador público na página do lançamento`

---

### Task 7: Editor da maquete no admin

**Files:**
- Create:
  - `app/admin/(protected)/imoveis/[id]/maquete/[tipologiaId]/page.tsx`
  - `components/admin/maquete/EditorMaquete.tsx`
  - `components/admin/maquete/Planta2D.tsx`
  - `components/admin/maquete/PainelComodo.tsx`
  - `components/admin/maquete/BandejaFotos.tsx`
  - `components/admin/maquete/edicao.ts`
- Modify: `components/admin/ImovelEditor.tsx` (aba Tipologias)
- Test: `tests/unidade/maquete-edicao.test.ts`, `tests/e2e/admin-maquete.spec.ts`

**Interfaces:**
- Consumes:
  - `getMaqueteAdmin` e `getMaquetesDoImovelAdmin`;
  - as actions `salvarMaquete`, `publicarMaquete`, `despublicarMaquete`, `salvarFotosMaquete`, `excluirMaquete` (Task 4);
  - a rota `POST /api/admin/maquete/gerar/` (Task 3);
  - `calibrarEscala`, `areaPoligono`, `areaTotalComodos` (Task 2);
  - `<CenaMaquete>` (Task 5);
  - `uploadImagemImovel` (`app/actions/admin-imoveis.ts`).
- Produces:
  - funções puras de edição em `edicao.ts`, cada uma devolvendo novos `DadosMaquete` (imutável) e já cobertas pelo schema:
    - `moverVertice(d, comodoId, indice, p)`
    - `inserirVertice(d, comodoId, indiceAposDe)`
    - `removerVertice(d, comodoId, indice)` (mínimo 3)
    - `moverParede(d, paredeId, a, b)`
    - `adicionarItem(d, colecao, item)`
    - `removerItem(d, colecao, id)`: remover cômodo devolve também os ids das fotos que vão para a bandeja
    - `renomearComodo(d, id, nome, tipo)`
    - `reordenarComodos(d, ids)`
  - Página do editor: guardada pelo layout de `imoveis/` (que já usa `garantirAdminOuRedirecionar()`). `metadata.title = "Maquete 3D · Admin"`. `robots` noindex já vem do admin; conferir. Sem maquete, mostra o estado vazio com "Gerar maquete com IA" (POST na rota de geração, com estado "Reconhecendo a planta… (até 1 minuto)").
  - Layout em duas colunas no desktop: à esquerda, `Planta2D` (SVG com `viewBox` em px da imagem e coordenadas `metros / metros_por_px`, com a planta de fundo); à direita, `CenaMaquete` com `estado` de visão geral. No celular, uma coluna.

    A barra superior tem:
    - nome da tipologia;
    - área calculada vs. área cadastrada;
    - aviso da calibração (quando houver);
    - "Recalibrar pela área";
    - "Gerar de novo" (com confirmação "Os ajustes de forma serão perdidos; as fotos serão religadas aos cômodos.");
    - "Salvar rascunho";
    - "Publicar" / "Despublicar";
    - "Excluir maquete" (com confirmação).

    "Publicar" fica desabilitado enquanto houver alteração não salva.
  - `PainelComodo` (cômodo selecionado):
    - nome, tipo e área;
    - fotos (escolher entre `imovel_imagens` do imóvel, mostradas por grupo, ou "Enviar nova" via `uploadImagemImovel`);
    - reordenar, remover e marcar a origem `construtora`/`ia`.
  - `BandejaFotos` lista as fotos com `comodo_id` nulo e permite reatribuí-las.
  - `ImovelEditor`, aba Tipologias: cada tipologia **salva** com `planta_url` ganha o link "Criar maquete 3D" ou "Editar maquete 3D" (com o selo do status) para a rota do editor. Remover uma tipologia que tem maquete pede confirmação: "Esta tipologia tem uma maquete 3D. Removê-la apaga a maquete e as fotos ligadas a ela."

- [ ] **Step 1: Write failing tests** em `maquete-edicao.test.ts`:
  - `moverVertice` muda só aquele ponto;
  - `removerVertice` num triângulo devolve os dados inalterados;
  - `removerItem('comodos', id)` devolve os ids das fotos ligadas;
  - toda operação resulta em dados que passam em `dadosMaqueteSchema`;
  - `reordenarComodos` com id faltando lança `Error`.
- [ ] **Step 2: Run** `npm test -- tests/unidade/maquete-edicao.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `edicao.ts`. Run: PASS.
- [ ] **Step 4: Implement** a página, os componentes e a mudança no `ImovelEditor` (com `frontend-design` + `ui-ux-pro-max`). Arrastar no SVG usa pointer events com `setPointerCapture`, e o teclado move o vértice selecionado com as setas (0.05 m; 0.5 m com Shift).
- [ ] **Step 5: Run** `npm test`, `npm run typecheck` e `npm run lint`. Expected: verdes.
- [ ] **Step 6: Write e2e (somente leitura)** `tests/e2e/admin-maquete.spec.ts`, pulado sem o usuário de QA:
  - abrir a edição de um lançamento, aba Tipologias, e ver o link de maquete;
  - abrir o editor e ver a planta e o canvas;
  - **não** clicar em gerar, salvar, publicar nem excluir.
- [ ] **Step 7: Commit** `feat(maquete): editor 2D+3D no admin`

---

### Task 8: Fechamento — CSP, documentação e verificação final

**Files:**
- Modify: `CLAUDE.md` (nova seção "Maquete 3D"; "a última é a **044**"; contagem de testes), `tests/unidade/csp.test.ts` (só se a CSP mudar)

- [ ] **Step 1:** `npm run build`, depois `npm start`, abrir uma página de lançamento e conferir no console que não há violação de CSP ao abrir o visualizador em Report-Only. Se aparecer violação (ex.: `blob:` em `worker-src` ou `connect-src`), ajustar `lib/seguranca/csp.ts` e o teste. Nenhuma origem externa deve ser necessária.
- [ ] **Step 2:** Escrever a seção "Maquete 3D" no `CLAUDE.md`, curta, no estilo das outras. Itens:
  - tabelas 044 e regra de leitura pública;
  - `dados` em metros e o contrato em `lib/maquete/tipos.ts`;
  - calibração (`FATOR_PAREDES = 0.90`, `externo`/`garagem` fora);
  - Gemini só no servidor (`GEMINI_API_KEY`, `GEMINI_MODELO`, header `x-goog-api-key`);
  - rota de geração com `maxDuration = 120`;
  - consultas de maquete nunca lançam (deploy antes da migration);
  - proibição de `Environment preset`/`Text` do drei (CSP);
  - religação de fotos;
  - fase 2 (fotos por IA) pendente.

  Atualizar a contagem de testes e a última migration.
- [ ] **Step 3:** `npm run test:cobertura`. Expected: acima do piso. Se a cobertura subir, subir o piso junto.
- [ ] **Step 4: Commit** `docs(maquete): CLAUDE.md e ajustes finais`
- [ ] **Step 5:** Abrir o PR para `Preview` e esperar o preview da Vercel ficar verde. Depois seguir as etapas 4–5 do fluxo do CLAUDE.md: e2e por um subagente Sonnet contra o deploy, relatório em `tests/functional-tests/`, validação Opus. **Antes do merge**, cadastrar `GEMINI_API_KEY` no ambiente Production da Vercel, pelo painel e nunca pelo chat, e lembrar o dono de que o merge em `Preview` aplica a 044 em produção.
