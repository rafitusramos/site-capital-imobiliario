# Planta humanizada e foto do cômodo com ponto de vista — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a entrada da foto por IA da maquete: planta humanizada por tipologia (revisada pelo admin) + ponto de vista escolhido na planta 2D, gerando com o Nano Banana 3 pela Interactions API.

**Architecture:** Funções puras em `lib/maquete/*` (prompt, descrição da planta, ponto de vista, leitura da resposta), composição de imagem com `sharp` num módulo `server-only`, duas rotas síncronas de admin que nunca gravam (`planta-humanizada`, `foto-ia`) e uma action que grava a planta aceita (migration 045). O editor ganha o diálogo da planta humanizada e o modo "ponto de vista" na `Planta2D`; a captura 3D sai.

**Tech Stack:** Next.js 15 App Router, TypeScript, zod, Supabase (Postgres + Storage), sharp, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-maquete-planta-humanizada-design.md` (e, para o que segue valendo, `docs/superpowers/specs/2026-12-22-maquete-fotos-ia-design.md`).

## Global Constraints

- Branch `feature/maquete-fotos-ia` (já existe; não mergear nada).
- Modelo padrão `gemini-nano-banana-3`; `GEMINI_MODELO_IMAGEM` troca o modelo.
- Endpoint `POST https://generativelanguage.googleapis.com/v1beta/interactions`; headers `x-goog-api-key`, `Content-Type: application/json`, `Api-Revision: 2026-05-20`. Corpo: `{ model, input: [{type:"text",text}, {type:"image",mime_type,data}...], response_format: { type:"image", mime_type:"image/jpeg", aspect_ratio, image_size:"2K" } }`.
- Chave só no servidor: nunca `NEXT_PUBLIC_`, nunca na URL, nunca em log (nem o corpo da requisição).
- `maxDuration = 300` nas rotas `planta-humanizada` e `foto-ia`; timeout do Gemini 240 000 ms.
- Saída devolvida ao editor sempre recomprimida para JPEG, lado maior ≤ 2048 px, qualidade 85.
- Rotas de admin: `origemDeOutroSite` → 403; `exigirAdmin`; zod; `console.error` antes de toda mensagem amigável; `Cache-Control: no-store`; **não gravam** banco nem storage.
- Migration nova `supabase/migrations/045_maquete_planta_humanizada.sql`, sem `begin;/commit;`.
- Consultas e UI toleram a coluna ausente (deploy da branch roda antes da migration): editor esconde o botão.
- Proporção da foto do cômodo `"4:3"`; câmera do ponto de vista dentro do cômodo da foto; alvo em qualquer ponto da planta.
- Copy (exata): botão `Gerar planta humanizada`; campo `O que corrigir`; botões `Gerar de novo`, `Descartar`, `Aceitar`; motivo `Gere e aceite a planta humanizada primeiro.`; motivo existente `Salve a maquete antes de gerar.`; botão do modo `Escolher ponto de vista`.
- Vitest roda do PowerShell com `Set-Location C:\Repos-GIT\site-capital-imobiliario; npx vitest run <arquivo>`. Suíte inteira verde (hoje 2503 + 1 expected fail), `npm run typecheck` limpo, `npx eslint .` zero erro e zero aviso, cobertura ≥ piso de `vitest.config.ts`.
- Supabase falso dos testes é estrito (toda chamada precisa de resposta programada).

## Review Focus

1. Resposta da Interactions só com imagens de pensamento (`type:"thought"`) ou sem imagem → `SEM_IMAGEM` (422); imagem de pensamento nunca vira a final. (teste na Task 1)
2. Ponto de vista inválido (câmera fora do cômodo, alvo fora da planta, câmera = alvo, NaN) → 400 com mensagem, nunca 500 nem chamada ao Gemini. (teste na Task 4)
3. Maquete sem planta humanizada, ou original sumido do bucket privado → 409 claro, sem chamar o Gemini. (teste na Task 4)
4. `correcao` com aspas, quebras de linha e 500+ caracteres; `anterior` com data URL inválida → 400 sem chamar o Gemini; correção válida vai normalizada (trim, até 500) ao prompt. (teste na Task 2)
5. Coluna `planta_humanizada_url` ausente (antes da 045) → editor sem o botão e sem quebrar; `foto-ia` responde 409. (testes nas Tasks 3 e 4)

---

### Task 1: Cliente Interactions e funções puras da planta humanizada

**Files:**
- Modify: `lib/maquete/config.ts` (só `MODELO_IMAGEM_PADRAO` e o comentário)
- Modify: `lib/maquete/gemini.ts` (substituir `gerarFotoComodo` por `gerarImagemGemini`)
- Modify: `lib/maquete/fotos-ia.ts` (trocar `lerImagemDaResposta` por `lerImagemDaInteracao`; novas puras)
- Create: `lib/maquete/imagem-ia.ts` (`import "server-only"`, sharp)
- Test: `tests/unidade/maquete-gemini.test.ts`, `tests/unidade/maquete-fotos-ia.test.ts`, `tests/unidade/maquete-imagem-ia.test.ts`

**Interfaces:**
- Produces:
  - `MODELO_IMAGEM_PADRAO = "gemini-nano-banana-3"`
  - `gerarImagemGemini(entradas: { mime: string; dados: Uint8Array }[], prompt: string, cfg: { chave: string; modelo: string }, opcoes: { proporcao: string }): Promise<{ imagem: { mime: string; base64: string } } | { erro: "GEMINI_FALHOU" | "GEMINI_TEMPO" | "SEM_IMAGEM" }>`
  - `lerImagemDaInteracao(json: unknown): { mime: string; base64: string } | null`
  - `proporcaoMaisProxima(largura: number, altura: number): string`
  - `aberturasDoComodo(dados: DadosMaquete, comodo: Comodo): { tipo: TipoAbertura; levaA: string | null }[]` (`levaA` = nome do cômodo vizinho, `null` = exterior)
  - `descreverPlanta(dados: DadosMaquete): string`
  - `montarPromptPlantaHumanizada(a: { descricao: string; correcao?: string; comAnterior: boolean }): string`
  - `normalizarJpeg(base64: string): Promise<{ mime: "image/jpeg"; base64: string }>` (em `imagem-ia.ts`)
  - `ROTULO_TIPO` e `ROTULO_ABERTURA: Record<TipoAbertura, string>` exportados de `fotos-ia.ts` (`porta`→"porta", `porta_correr`→"porta de correr", `janela`→"janela", `porta_janela`→"porta-janela").

- [ ] **Step 1: Testes que falham**

`tests/unidade/maquete-gemini.test.ts` (mock de `fetch` com `vi.stubGlobal`):
```ts
test("chama a Interactions API com chave no header e response_format de imagem", async () => {
  // fetch devolve { steps: [{ type: "model_output", content: [{ type: "image", mime_type: "image/jpeg", data: "QUJD" }] }] }
  const r = await gerarImagemGemini([{ mime: "image/png", dados: new Uint8Array([1, 2]) }], "p", { chave: "k", modelo: "gemini-nano-banana-3" }, { proporcao: "4:3" });
  expect(r).toEqual({ imagem: { mime: "image/jpeg", base64: "QUJD" } });
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
  expect(String(url)).not.toContain("k");
  expect(init.headers).toMatchObject({ "x-goog-api-key": "k", "Api-Revision": "2026-05-20" });
  const corpo = JSON.parse(init.body);
  expect(corpo.model).toBe("gemini-nano-banana-3");
  expect(corpo.input[0]).toEqual({ type: "text", text: "p" });
  expect(corpo.input[1]).toEqual({ type: "image", mime_type: "image/png", data: "AQI=" });
  expect(corpo.response_format).toEqual({ type: "image", mime_type: "image/jpeg", aspect_ratio: "4:3", image_size: "2K" });
});
test("status não-ok → GEMINI_FALHOU; timeout → GEMINI_TEMPO; sem imagem → SEM_IMAGEM", ...);
test("nunca loga a chave", ...); // console.error espionado: nenhum argumento contém "k-secreta"
```
`tests/unidade/maquete-fotos-ia.test.ts`:
```ts
test("lerImagemDaInteracao pega a última imagem de model_output e ignora thought", () => {
  const json = { steps: [
    { type: "thought", content: [{ type: "image", mime_type: "image/png", data: "PENSA" }] },
    { type: "model_output", content: [{ type: "text", text: "ok" }, { type: "image", mime_type: "image/png", data: "A1" }, { type: "image", data: "A2" }] },
  ] };
  expect(lerImagemDaInteracao(json)).toEqual({ mime: "image/jpeg", base64: "A2" }); // sem mime_type → image/jpeg
});
test("lerImagemDaInteracao: só thought, vazio, null ou formato estranho → null", ...);
test("lerImagemDaInteracao aceita também outputs[] com type image", () => {
  expect(lerImagemDaInteracao({ outputs: [{ type: "image", mime_type: "image/png", data: "B" }] })).toEqual({ mime: "image/png", base64: "B" });
});
test("proporcaoMaisProxima", () => {
  expect(proporcaoMaisProxima(1920, 1700)).toBe("5:4");
  expect(proporcaoMaisProxima(1000, 1000)).toBe("1:1");
  expect(proporcaoMaisProxima(1600, 900)).toBe("16:9");
  expect(proporcaoMaisProxima(900, 1600)).toBe("9:16");
});
test("aberturasDoComodo identifica o vizinho de cada lado da abertura", () => {
  // sala [0,0]-[4,3], quintal [0,3]-[4,6]; porta_correr de [1,3] a [3,3]; janela na parede externa [0,1]-[0,2] da sala
  expect(aberturasDoComodo(dados, quintal)).toEqual([{ tipo: "porta_correr", levaA: "Sala" }]);
  expect(aberturasDoComodo(dados, sala)).toEqual(expect.arrayContaining([{ tipo: "porta_correr", levaA: "Quintal" }, { tipo: "janela", levaA: null }]));
});
test("descreverPlanta lista cada cômodo com tipo, piso, móveis e aberturas", () => {
  const d = descreverPlanta(dados);
  expect(d).toContain('- "Quintal" (área externa): piso gramado');
  expect(d).toContain("porta de correr para \"Sala\"");
  expect(d).toContain("janela para o exterior");
});
test("montarPromptPlantaHumanizada", () => {
  const p = montarPromptPlantaHumanizada({ descricao: "DESC", comAnterior: false });
  expect(p).toContain("axonométrica");
  expect(p).toContain("DESC");
  expect(p).toMatch(/sem textos?/i);
  const c = montarPromptPlantaHumanizada({ descricao: "DESC", comAnterior: true, correcao: "a suíte vai até o muro" });
  expect(c).toContain("a suíte vai até o muro");
  expect(c).toMatch(/imagem 2/i); // a anterior é a imagem 2
});
```
(O rótulo do piso vem de `ROTULOS_ACABAMENTO[acabamentoDoComodo(c)]` em minúsculas; ajuste a string esperada ao rótulo real de `grama`.)

`tests/unidade/maquete-imagem-ia.test.ts`: gera com sharp um PNG 3000×2000, chama `normalizarJpeg`, confere `mime === "image/jpeg"`, metadata `width === 2048`, `height === 1365`, formato jpeg; imagem 800×600 mantém o tamanho.

- [ ] **Step 2: Rodar e ver falhar**

Run: `Set-Location C:\Repos-GIT\site-capital-imobiliario; npx vitest run tests/unidade/maquete-gemini.test.ts tests/unidade/maquete-fotos-ia.test.ts tests/unidade/maquete-imagem-ia.test.ts`
Expected: FAIL (funções inexistentes).

- [ ] **Step 3: Implementar**

- `gerarImagemGemini`: o texto vai **primeiro** em `input`, depois as imagens em base64; timeout `AbortSignal.timeout(240_000)`; mesmo tratamento de erro/log de `gerarFotoComodo` (que sai). `generateContent` continua só em `reconhecerPlanta`.
- `lerImagemDaInteracao`: percorre `steps[]` com `type === "model_output"` e pega o **último** bloco de `content[]` com `type === "image"` e `data` string não vazia; se nada, tenta `outputs[]` (mesmo critério); mime = `mime_type ?? mimeType ?? "image/jpeg"`.
- `proporcaoMaisProxima`: candidatos `["1:1","2:3","3:2","3:4","4:3","4:5","5:4","9:16","16:9","21:9"]`, menor `|ln(l/a) − ln(rw/rh)|`.
- `aberturasDoComodo`: aberturas do mesmo pavimento cujo ponto médio está a ≤ 0,30 m de alguma aresta do polígono; testa os pontos médio ± normal·0,25 m: o que cai **fora** do cômodo indica o lado de lá; `levaA` = nome do primeiro outro cômodo (mesmo pavimento) que contém esse ponto, senão `null`. Reusar `pontoNoPoligono` de `vista.ts`.
- `descreverPlanta`: uma linha por cômodo, formato `- "{nome}" ({ROTULO_TIPO}): piso {rótulo}; móveis: {lista ou "nenhum"}; aberturas: {"porta de correr para \"Sala\"" | "janela para o exterior", ...}`; precedida por `Cômodos da planta (coordenadas da imagem, Y para baixo):`.
- `montarPromptPlantaHumanizada`: em PT-BR; imagem 1 = planta original da construtora; pede maquete 3D humanizada em perspectiva axonométrica vista de cima, câmera entre 45° e 55°, paredes em corte na altura de ~1 m, fiel à planta (paredes, portas, janelas, móveis, pisos e área externa nos mesmos lugares), luz natural suave, fundo neutro claro; inclui a descrição; termina com "sem textos, cotas, logotipos, selos ou pessoas". Com `comAnterior`: "A imagem 2 é a tentativa anterior: mantenha o que está certo e corrija: {correcao}". `correcao` já chega normalizada.
- `normalizarJpeg`: `sharp(buf).rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 })`.

- [ ] **Step 4: Rodar e ver passar** — mesmo comando, Expected: PASS.

- [ ] **Step 5: Commit**
```bash
git add lib/maquete tests/unidade/maquete-gemini.test.ts tests/unidade/maquete-fotos-ia.test.ts tests/unidade/maquete-imagem-ia.test.ts
git commit -m "feat(maquete): cliente da Interactions API (Nano Banana 3) e descrição da planta para a IA"
```
(A rota `foto-ia` ainda importa `gerarFotoComodo`: ajuste-a nesta task para chamar `gerarImagemGemini(..., { proporcao: "4:3" })` e recomprimir com `normalizarJpeg`, mantendo o corpo atual com `vista`, para a suíte e o typecheck seguirem verdes. A troca do corpo é na Task 4.)

---

### Task 2: Migration 045, gravação da planta aceita e rota `planta-humanizada`

**Files:**
- Create: `supabase/migrations/045_maquete_planta_humanizada.sql`
- Modify: `types/database.ts` (Row/Insert/Update de `imovel_maquetes`: `planta_humanizada_url`, `planta_humanizada_original`, `planta_humanizada_em`, todos `string | null`)
- Modify: `app/actions/admin-imoveis.ts` (`enviarImagem` e `uploadImagemImovel` devolvem também `original`)
- Modify: `app/actions/admin-maquetes.ts` (nova `definirPlantaHumanizada`)
- Create: `lib/maquete/baixar.ts` (`server-only`; mover `baixarReferencia`, `lerCorpoLimitado`, `mimeDaImagem` da rota `foto-ia`)
- Create: `app/api/admin/maquete/planta-humanizada/route.ts`
- Modify: `app/api/admin/maquete/foto-ia/route.ts` (importar de `lib/maquete/baixar.ts`)
- Modify: `CLAUDE.md` ("a última é a **045**"; item da Maquete 3D citando a 045)
- Test: `tests/unidade/maquete-migration-045.test.ts`, `tests/acoes/admin-maquetes.test.ts`, `tests/acoes/admin-maquete-planta-humanizada.test.ts`, teste existente do upload (`grep -rl uploadImagemImovel tests`)

**Interfaces:**
- Consumes: Task 1 (`gerarImagemGemini`, `descreverPlanta`, `montarPromptPlantaHumanizada`, `proporcaoMaisProxima`, `normalizarJpeg`, `configGeminiImagem`, `lerDataUrl`).
- Produces:
  - `uploadImagemImovel(formData): Promise<AcaoResultado & { url?: string; original?: string }>` (`original` = caminho no bucket privado, ex. `ia-<uuid>.jpg`)
  - `definirPlantaHumanizada(maqueteId: string, url: string, original: string): Promise<AcaoResultado>`
  - `baixarReferencia(url: string): Promise<{ mime: string; dados: Uint8Array } | null>`
  - `POST /api/admin/maquete/planta-humanizada/` corpo `{ maqueteId: uuid, correcao?: string, anterior?: string (data URL) }` → `200 { imagem: "data:image/jpeg;base64,..." }`; erros `{ erro }` com 400/401/403/404/422/502/503/504.

- [ ] **Step 1: Testes que falham**

`maquete-migration-045.test.ts` (lê o `.sql` sem comentários, padrão do teste da 044):
```ts
expect(sql).toMatch(/alter table public\.imovel_maquetes/);
expect(sql).toMatch(/add column if not exists planta_humanizada_url text/);
expect(sql).toMatch(/add column if not exists planta_humanizada_original text/);
expect(sql).toMatch(/add column if not exists planta_humanizada_em timestamptz/);
expect(sql).not.toMatch(/\bbegin;|\bcommit;/);
expect(sql).not.toMatch(/create policy|grant /); // herda a RLS da 044
```
`admin-maquetes.test.ts` — `definirPlantaHumanizada`:
- não admin → erro de `exigirAdmin`, sem update;
- `url` fora do bucket público ou sem `ia-` → `{ sucesso:false }` sem update;
- `original` que não casa `^ia-[0-9a-f-]{36}\.(jpg|png|webp|gif)$` ou com UUID diferente do da `url` → erro sem update;
- sucesso: update com `{ planta_humanizada_url, planta_humanizada_original, planta_humanizada_em: <ISO> }`, `.eq("id", id).select("id")`; zero linhas → `ERRO_MAQUETE_NAO_ENCONTRADA`; erro do banco → `console.error` + mensagem;
- não chama `revalidatePath`.

Upload: o teste existente de `uploadImagemImovel` passa a esperar `original: "<uuid>.<ext>"` (com `ia-` quando `ilustrativa=1`).

`admin-maquete-planta-humanizada.test.ts` (mesmo estilo de `admin-maquete-foto-ia.test.ts`; mock de `gerarImagemGemini` e `baixarReferencia`):
- origem de outro site → 403; não admin → 401/403;
- sem `GEMINI_API_KEY` → 503;
- corpo inválido / `maqueteId` não uuid / `correcao` > 500 após trim / `anterior` que não é data URL de imagem → 400 e Gemini **não** chamado;
- maquete inexistente → 404; `dados` fora do schema → 422;
- planta de origem que não baixa → 422 `"Não foi possível ler a planta original."`;
- sucesso sem correção: entradas = [planta]; prompt contém a descrição; `proporcao` = `proporcaoMaisProxima(dados.imagem.largura_px, altura_px)`; resposta `imagem` começa com `data:image/jpeg;base64,`;
- com `correcao` (com aspas e `\n`) + `anterior`: entradas = [planta, anterior]; prompt contém a correção normalizada (`trim`, quebras viram espaço);
- `SEM_IMAGEM` → 422, `GEMINI_TEMPO` → 504, `GEMINI_FALHOU` → 502;
- nenhuma escrita: o Supabase falso não recebe `update/insert/upload`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `Set-Location C:\Repos-GIT\site-capital-imobiliario; npx vitest run tests/unidade/maquete-migration-045.test.ts tests/acoes/admin-maquetes.test.ts tests/acoes/admin-maquete-planta-humanizada.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

- 045: três `add column if not exists` num `alter table public.imovel_maquetes`, comentário de cabeçalho no padrão da 044.
- `enviarImagem` devolve `{ url, original: \`${uuid}.${extensao}\` }`.
- `definirPlantaHumanizada`: usa `comAdmin`; valida `url` com `ehImagemOtimizavel` + `ehArquivoIlustrativo`, extrai o UUID `ia-...` do nome do arquivo da `url` e exige o mesmo no `original`.
- Rota `planta-humanizada`: `runtime = "nodejs"`, `dynamic = "force-dynamic"`, `maxDuration = 300`; lê `id, imovel_id, dados, planta_origem_url`; baixa a planta com `baixarReferencia`; chama `gerarImagemGemini`; recomprime com `normalizarJpeg`. A `correcao` é normalizada (`replace(/\s+/g, " ").trim()`, máx. 500) antes do zod limitar.

- [ ] **Step 4: Rodar e ver passar**, depois a suíte inteira e `npm run typecheck`. Expected: PASS / limpo.

- [ ] **Step 5: Commit**
```bash
git add supabase/migrations/045_maquete_planta_humanizada.sql types/database.ts app lib/maquete/baixar.ts tests CLAUDE.md
git commit -m "feat(maquete): planta humanizada por IA — migration 045, rota de geração e gravação da planta aceita"
```

---

### Task 3: Planta humanizada no editor

**Files:**
- Create: `components/admin/maquete/DialogoPlantaHumanizada.tsx`
- Modify: `components/admin/maquete/EditorMaquete.tsx`
- Modify: `lib/maquete/vista.ts` (nova pura `motivoSemPlantaHumanizada`)
- Test: `tests/unidade/maquete-vista.test.ts`

**Interfaces:**
- Consumes: Task 2 (`POST /api/admin/maquete/planta-humanizada/`, `uploadImagemImovel` com `ilustrativa=1` → `{ url, original }`, `definirPlantaHumanizada`), `arquivoDaDataUrl`.
- Produces: `motivoSemPlantaHumanizada(estado: { dadosMudaram: boolean }): string | null` (`"Salve a maquete antes de gerar."` ou `null`); estado do editor `plantaHumanizada: { url: string; em: string } | null` que a Task 5 lê para liberar a foto.

- [ ] **Step 1: Teste que falha** — `motivoSemPlantaHumanizada({ dadosMudaram: true })` === `MOTIVO_SALVAR_ANTES`; `false` → `null`.

- [ ] **Step 2: Rodar e ver falhar.** Run: `...npx vitest run tests/unidade/maquete-vista.test.ts`

- [ ] **Step 3: Implementar**

- Disponibilidade: o editor só mostra o bloco se `"planta_humanizada_url" in maquete` (coluna existe); senão nada aparece.
- Bloco "Planta humanizada" no painel lateral do editor: miniatura da planta aceita (se houver) com "Gerada em dd/mm/aaaa" (`formatarData` de `lib/crm/tempo.ts`, fuso SP), botão `Gerar planta humanizada` (desabilitado com `title`/texto do motivo de `motivoSemPlantaHumanizada` e durante a geração, com indicador "Gerando… pode levar alguns minutos").
- `DialogoPlantaHumanizada`: mesmo padrão de acessibilidade do `DialogoFotoIa` (role dialog, `aria-modal`, foco inicial, `Esc` descarta, foco volta ao botão); prévia; `<label>` `O que corrigir` com textarea `maxLength={500}`; botões `Gerar de novo` (envia `correcao` + `anterior` = imagem da prévia; sem correção, gera do zero), `Descartar`, `Aceitar`.
- Aceitar: `arquivoDaDataUrl` → `FormData` (`arquivo`, `ilustrativa=1`) → `uploadImagemImovel` → `definirPlantaHumanizada(maquete.id, url, original)` → atualiza o estado `plantaHumanizada` e fecha; erro em qualquer passo → toast com a mensagem e o diálogo fica aberto. Não força Salvar e não mexe em `dados`.
- Pedido em andamento cancelável (`AbortController`), como em `gerarFotoIa`.

- [ ] **Step 4: Rodar** teste + suíte + typecheck + eslint. Expected: verde.

- [ ] **Step 5: Commit**
```bash
git add components/admin/maquete lib/maquete/vista.ts tests/unidade/maquete-vista.test.ts
git commit -m "feat(maquete): gerar, corrigir e aceitar a planta humanizada no editor"
```

**Checkpoint (controlador):** após a revisão desta task, publicar a branch (push em `feature/maquete-fotos-ia`) e pedir ao dono que teste a planta humanizada no deploy antes das Tasks 4–5. Se a resposta real da Interactions vier num formato que `lerImagemDaInteracao` não lê, corrigir o leitor e o teste antes de seguir.

---

### Task 4: Ponto de vista (puro + seta) e nova rota `foto-ia`

**Files:**
- Create: `lib/maquete/ponto-de-vista.ts`
- Modify: `lib/maquete/imagem-ia.ts` (nova `desenharPontoDeVista`)
- Modify: `lib/maquete/fotos-ia.ts` (`montarPromptFoto` novo formato)
- Modify: `app/api/admin/maquete/foto-ia/route.ts`
- Test: `tests/unidade/maquete-ponto-de-vista.test.ts`, `tests/unidade/maquete-imagem-ia.test.ts`, `tests/unidade/maquete-fotos-ia.test.ts`, `tests/acoes/admin-maquete-foto-ia.test.ts` (reescrever)

**Interfaces:**
- Consumes: Tasks 1–2 (`gerarImagemGemini`, `normalizarJpeg`, `aberturasDoComodo`, `ROTULO_ABERTURA`, `baixarReferencia`, colunas da 045), `pontoNoPoligono`, `selecionarReferencias`, `moveisDoComodo`.
- Produces:
  - `type PontoDeVista = { camera: Ponto; alvo: Ponto }`
  - `descreverPontoDeVista(dados: DadosMaquete, comodo: Comodo, v: PontoDeVista): string`
  - `validarPontoDeVista(dados: DadosMaquete, comodo: Comodo, v: PontoDeVista): string | null` (mensagem de erro ou `null`)
  - `conePontoDeVista(v: PontoDeVista, alcance: number, aberturaGraus?: number /* 70 */): Ponto[]` (triângulo `[camera, borda1, borda2]`)
  - `desenharPontoDeVista(planta: Uint8Array, v: { camera: [number, number]; alvo: [number, number] } /* em px */): Promise<Uint8Array>` (PNG)
  - `montarPromptFoto(c: { nome: string; tipo: TipoComodo; piso: Acabamento; moveis: string[]; pontoDeVista: string; comReferencias: boolean }): string`
  - `POST /api/admin/maquete/foto-ia/` corpo `{ maqueteId, comodoId, camera: [number, number], alvo: [number, number] }` (metros).

- [ ] **Step 1: Testes que falham**

`maquete-ponto-de-vista.test.ts` (fixture: "Sala" [0,0]-[4,3] tipo sala; "Quintal" [0,3]-[4,6] tipo externo; porta_correr [1,3]-[3,3]; mesa no quintal centro [2,4.5]):
```ts
test("garden: canto inferior direito olhando a porta da sala", () => {
  const t = descreverPontoDeVista(dados, quintal, { camera: [3.8, 5.8], alvo: [2, 3] });
  expect(t).toContain("canto inferior direito");
  expect(t).toContain('"Quintal"');
  expect(t).toContain('porta de correr que leva a "Sala"');
});
test("alvo em outro cômodo sem abertura no caminho cita o cômodo", ...);   // contém '"Sala"'
test("alvo perto de um móvel cita o móvel", ...);                          // camera [0.3,3.3], alvo [2,4.5] → contém "mesa"
test("centro e lados", () => {
  expect(descreverPontoDeVista(dados, quintal, { camera: [2, 4.5], alvo: [2, 3.2] })).toContain("centro");
  expect(descreverPontoDeVista(dados, quintal, { camera: [0.2, 4.5], alvo: [3, 4.5] })).toContain("lado esquerdo");
});
test("validarPontoDeVista", () => {
  expect(validarPontoDeVista(dados, quintal, { camera: [2, 1], alvo: [2, 4] })).toMatch(/dentro do cômodo/);
  expect(validarPontoDeVista(dados, quintal, { camera: [2, 4], alvo: [2, 4.05] })).toMatch(/direção/);
  expect(validarPontoDeVista(dados, quintal, { camera: [2, 4], alvo: [999, 4] })).toMatch(/planta/);
  expect(validarPontoDeVista(dados, quintal, { camera: [NaN, 4], alvo: [2, 3] })).not.toBeNull();
  expect(validarPontoDeVista(dados, quintal, { camera: [3.8, 5.8], alvo: [2, 3] })).toBeNull();
});
test("conePontoDeVista abre 70° em torno da direção", ...); // ângulo entre as bordas ≈ 70°, ambas a `alcance` da câmera
```
`maquete-imagem-ia.test.ts`: `desenharPontoDeVista` sobre PNG 400×300 devolve PNG 400×300 cujo pixel na câmera não é igual ao original.
`maquete-fotos-ia.test.ts`: `montarPromptFoto` contém o texto de `pontoDeVista`, cita "imagem 1" (planta com a marcação da câmera) e "imagem 2" (planta humanizada), diz que a marcação **não** deve aparecer na foto, "enquadramento horizontal", "Não invente janelas nem portas", "sem pessoas"; com `comReferencias` cita as demais como estilo.
`admin-maquete-foto-ia.test.ts` (reescrito): 403/401/503 como antes; corpo com `vista` ou sem `camera/alvo` → 400; `validarPontoDeVista` falhando → 400 com a mensagem e Gemini não chamado; maquete sem `planta_humanizada_original` (ou coluna ausente no retorno) → 409 `"Gere e aceite a planta humanizada primeiro."`; `storage.from("imovel-images-originais").download` com erro → 409 com a mesma mensagem e `console.error`; sucesso: entradas = [planta com seta (PNG), planta humanizada original, ...referências], `proporcao` `"4:3"`, resposta JPEG data URL; erros do Gemini 422/504/502; nenhuma escrita.

- [ ] **Step 2: Rodar e ver falhar** (os quatro arquivos).

- [ ] **Step 3: Implementar**

- Posição relativa: caixa do polígono; `fx`,`fy` ∈ [0,1]; terços → horizontal `esquerdo|centro|direito`, vertical `superior|centro|inferior`; ambos fora do centro → `"canto {vertical} {horizontal}"`; só horizontal → `"lado {horizontal}"`; só vertical → `"parte {vertical}"`; nenhum → `"centro"`.
- O que se vê, nesta ordem: (a) abertura (de `aberturasDoComodo` do cômodo da câmera ou do cômodo do alvo) cujo ponto médio está a ≤ 25° da direção câmera→alvo e à frente da câmera, a mais próxima do alvo → `"a {ROTULO_ABERTURA} que leva a \"{levaA}\""` ou `"que dá para o exterior"`; (b) alvo dentro de outro cômodo → `"o ambiente \"{nome}\""`; (c) móvel do pavimento com centro a ≤ 1,0 m do alvo → `"o/a {tipo com espaços}"`; (d) senão `"a parede {na direção}"` com `para cima|para baixo|à esquerda|à direita` da planta (eixo dominante).
- Frase: `A foto é tirada do {posição} do ambiente "{nome}", na altura dos olhos (1,6 m), olhando para {o que se vê}.`
- `validarPontoDeVista`: números finitos; ambos dentro de `[0, max(W,H)·mpp·1,05]` (mesmo `limite` da `Planta2D`) → senão `"O ponto de vista está fora da planta."`; câmera dentro do polígono → senão `"A câmera precisa ficar dentro do cômodo."`; distância ≥ 0,2 m → senão `"Arraste para indicar a direção do olhar."`.
- Seta: SVG do tamanho da planta com círculo (raio ~1,2% do maior lado) na câmera, linha + ponta até o alvo, cor `#ff1f8f`, contorno branco; `sharp(planta).composite([{ input: Buffer.from(svg) }]).png()`. Metros → px dividindo por `metros_por_px`.
- Rota: `maxDuration = 300`; zod com `camera`/`alvo` como tupla de 2 números; lê `id, imovel_id, dados, planta_origem_url, planta_humanizada_original` (tolerar coluna ausente → 409); baixa a planta, desenha a seta, baixa a humanizada pelo bucket privado com a sessão do admin, referências como hoje; prompt com `descreverPontoDeVista`; recomprime.

- [ ] **Step 4: Rodar e ver passar**, suíte inteira, typecheck.

- [ ] **Step 5: Commit**
```bash
git add lib/maquete app/api/admin/maquete/foto-ia tests
git commit -m "feat(maquete): foto do cômodo a partir da planta com ponto de vista e da planta humanizada"
```

---

### Task 5: Modo ponto de vista na planta 2D e saída da captura 3D

**Files:**
- Modify: `components/admin/maquete/Planta2D.tsx`
- Modify: `components/admin/maquete/EditorMaquete.tsx`, `components/admin/maquete/PainelComodo.tsx`
- Modify: `lib/maquete/vista.ts` (`motivoSemIa` novo; sai `MOTIVO_SEM_3D`)
- Delete: `components/maquete/CapturaDaVista.tsx`; em `components/maquete/CenaMaquete.tsx` sai a prop `capturaRef` e as tags `userData` usadas só pela captura (conferir com `grep` antes de apagar)
- Modify: `CLAUDE.md` (item "Fase 2" da Maquete 3D reescrito para o fluxo novo)
- Test: `tests/unidade/maquete-vista.test.ts`

**Interfaces:**
- Consumes: Task 3 (estado `plantaHumanizada`), Task 4 (`PontoDeVista`, `conePontoDeVista`, `validarPontoDeVista`, corpo da rota), `cameraDaVista`.
- Produces:
  - `motivoSemIa(estado: { dadosMudaram: boolean; temPlantaHumanizada: boolean }): string | null` — sem planta → `"Gere e aceite a planta humanizada primeiro."` (`MOTIVO_SEM_PLANTA_HUMANIZADA`); senão geometria não salva → `MOTIVO_SALVAR_ANTES`; senão `null`.
  - `pontoDeVistaPadrao(comodo: Comodo): PontoDeVista` (de `cameraDaVista`: `camera = [posicao[0], posicao[2]]`, `alvo = [alvo[0], alvo[2]]`) em `vista.ts`.
  - Props novas da `Planta2D`: `pontoDeVista?: PontoDeVista | null`, `modoPontoDeVista?: boolean`, `onPontoDeVista?: (v: PontoDeVista) => void`.

- [ ] **Step 1: Testes que falham** — `motivoSemIa` nas quatro combinações (sem planta vence geometria suja); `pontoDeVistaPadrao` de um retângulo devolve câmera dentro do polígono e alvo no centro.

- [ ] **Step 2: Rodar e ver falhar.**

- [ ] **Step 3: Implementar**

- `PainelComodo`: botão `Escolher ponto de vista` (alterna o modo, `aria-pressed`) ao lado de "Gerar imagem por IA"; texto curto "Clique onde fica a câmera e arraste para onde ela olha."
- `Planta2D` no modo: `pointerdown` dentro do cômodo selecionado fixa a câmera (fora: ignora), captura o ponteiro; `pointermove` atualiza o alvo (limitado à planta); `pointerup` chama `onPontoDeVista`. Desenha o cone (`conePontoDeVista`, alcance = maior lado do cômodo), a câmera e a linha, em cor viva, sem interferir na seleção normal fora do modo. Teclado com o modo ativo e foco na planta: setas movem a câmera 0,1 m (sem sair do cômodo), `Shift`+setas giram o alvo 10°; `Esc` sai do modo.
- `EditorMaquete`: `pontosDeVista: Record<string, PontoDeVista>` (transitório); o do cômodo sem escolha é `pontoDeVistaPadrao`; `gerarFotoIa` envia `{ maqueteId, comodoId, camera, alvo }`; `motivoSemIa({ dadosMudaram, temPlantaHumanizada: plantaHumanizada !== null })`. Remove `capturaRef`, `semWebGL` (se só servia à captura) e o import de `CapturaDaVista`.
- Conferir que o visualizador público continua intacto (CenaMaquete sem a prop).

- [ ] **Step 4: Rodar** suíte inteira, `npm run typecheck`, `npx eslint .`, `npm run test:cobertura` (≥ piso). Expected: tudo verde.

- [ ] **Step 5: Commit**
```bash
git add components lib/maquete/vista.ts tests CLAUDE.md
git rm components/maquete/CapturaDaVista.tsx
git commit -m "feat(maquete): ponto de vista por clicar e arrastar na planta 2D; sai a captura 3D"
```
