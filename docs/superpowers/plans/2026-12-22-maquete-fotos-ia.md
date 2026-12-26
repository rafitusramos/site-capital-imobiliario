# Fotos dos cômodos por IA (fase 2) — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** no editor da maquete, gerar por IA uma imagem realista de um cômodo (forma pela vista 3D, estilo pelas
fotos da construtora), revisar e aceitar; a imagem aceita sai com selo da marca e aviso "Imagem ilustrativa"
queimados.

**Architecture:** o editor captura a vista do cômodo no próprio `CenaMaquete` (prop opcional, só no editor) e
chama `POST /api/admin/maquete/foto-ia/`, que lê dados e referências do banco, chama o Gemini de imagem e devolve
a prévia sem gravar nada. "Aceitar" reaproveita `uploadImagemImovel` com `ilustrativa=1` (aviso queimado, nome
`ia-<uuid>`), e a foto entra no estado do editor com `origem: 'ia'`, gravada no "Salvar" de sempre.

**Tech Stack:** Next.js 15 (route handler, server actions), sharp, React Three Fiber 9 / three 0.188, zod 4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-maquete-fotos-ia-design.md` (leia também a seção "Decisões da revisão
do construtor").

## Global Constraints
- Gemini só no servidor; chave no header `x-goog-api-key`, nunca na URL nem em log (logar só nome do erro/status).
- Variável nova opcional `GEMINI_MODELO_IMAGEM`; `GEMINI_API_KEY` existe em Production e Preview.
- Rotas POST do admin: `origemDeOutroSite` → 403; `exigirAdmin` → 401/403; `maxDuration = 120`; `runtime = "nodejs"`;
  `dynamic = "force-dynamic"`; respostas com `Cache-Control: no-store`.
- Todo `catch` faz `console.error` antes da mensagem amigável.
- Sem migration; CSP inalterada; nada novo lido de `public/` em runtime (asset embutido em base64).
- Texto queimado em imagem: PNG gerado por script e commitado; acento como entidade numérica no SVG; conferir o PNG
  sobre fundo escuro.
- O servidor só baixa URLs que passam em `ehImagemOtimizavel` (bucket público `imovel-images` do nosso Supabase).
- Visualizador público sem a prop de captura se comporta exatamente como hoje.
- Vitest só pelo PowerShell com `C:` maiúsculo: `Set-Location C:\Repos-GIT\site-capital-imobiliario; npx vitest run <arquivo>`.
- `npm run typecheck` e `npx eslint <arquivos>` com zero erro e zero aviso.
- Supabase falso dos testes é estrito (cada chamada consome uma resposta programada); veja `tests/apoio/`.

## Review Focus
- Vista enorme (> 3 MB) ou com tipo não imagem → 400 sem chamar o Gemini nem o banco além do necessário.
- Referência com URL fora do bucket público → nunca baixada (nenhum `fetch` para ela).
- Gemini responde só texto, recusa ou sem candidatos → `SEM_IMAGEM` com mensagem amigável (422), não 500.
- Cômodo em "L" (não convexo) → câmera da captura fica dentro do polígono.
- Upload comum (sem `ilustrativa`) → nome `<uuid>.webp` e imagem idêntica à de hoje.

---

### Task 1: aviso "Imagem ilustrativa" no upload

**Files:**
- Create: `scripts/gerar-asset-aviso-ia.mjs`, `public/aviso-ia.png`, `lib/imoveis/aviso-ia-asset.ts`, `lib/imoveis/ilustrativa.ts`
- Modify: `lib/imoveis/marca-dagua.ts`, `app/actions/admin-imoveis.ts` (`enviarImagem`, `uploadImagemImovel`), `scripts/marcar-imagens.mjs`
- Test: `tests/unidade/marca-dagua.test.ts`, `tests/unidade/imoveis-ilustrativa.test.ts`, teste existente das actions de imóveis (procure em `tests/acoes/` o que cobre `uploadImagemImovel`; se não houver, crie `tests/acoes/admin-imoveis-upload.test.ts` no padrão de `tests/acoes/`)

**Interfaces (produz):**
- `lib/imoveis/ilustrativa.ts`: `export const PREFIXO_ILUSTRATIVA = "ia-"`; `export function ehArquivoIlustrativo(urlOuNome: string): boolean` (true se o último segmento do caminho começa com `ia-`).
- `aplicarMarcaDagua(entrada: Buffer, opcoes?: { ilustrativa?: boolean }): Promise<Buffer>` — com `ilustrativa`, compõe também o aviso no canto inferior esquerdo (mesma margem e mesma regra de escala do selo).
- `uploadImagemImovel(formData)`: campo `ilustrativa` igual a `"1"` liga o aviso e grava `ia-<uuid>.webp` (público) e `ia-<uuid>.<ext>` (original); sem o campo, igual a hoje.

- [ ] **Step 1:** `scripts/gerar-asset-aviso-ia.mjs`: monta SVG com o texto `Imagem ilustrativa` (fundo escuro translúcido arredondado, texto claro, Archivo/sans), rasteriza com sharp para `public/aviso-ia.png` (largura ~600 px) e gera `lib/imoveis/aviso-ia-asset.ts` com `export const AVISO_IA_BASE64 = "..."` (mesmo formato de `marca-dagua-asset.ts`). Rode o script; o controlador confere o PNG.
- [ ] **Step 2: testes que falham**
  - `ehArquivoIlustrativo("https://x/storage/v1/object/public/imovel-images/ia-abc.webp") === true`; `("abc.webp") === false`; `("ia-abc.webp") === true`; `("pasta/ia-x/abc.webp") === false`.
  - `aplicarMarcaDagua(img, { ilustrativa: true })` difere de `aplicarMarcaDagua(img)` na região inferior esquerda (média de pixels do quadrante 20%×20% inferior esquerdo) e é igual na região superior direita; `aplicarMarcaDagua(img)` continua produzindo a mesma saída que antes (teste existente segue verde).
  - upload com `ilustrativa=1` → `storage.upload` chamado com caminhos que começam com `ia-` nos dois buckets; sem o campo → caminhos sem prefixo.
- [ ] **Step 3:** rodar e ver falhar.
- [ ] **Step 4:** implementar (assinaturas acima). `enviarImagem(supabase, arquivo, opcoes?: { ilustrativa?: boolean })`. `scripts/marcar-imagens.mjs`: compõe o aviso também quando o nome do arquivo começa com `ia-` (carrega `public/aviso-ia.png`; o script roda local, pode ler do disco).
- [ ] **Step 5:** testes, typecheck e eslint verdes; commit `feat(imoveis): aviso "Imagem ilustrativa" queimado em upload de IA`.

---

### Task 2: geração no servidor

**Files:**
- Create: `lib/maquete/fotos-ia.ts`, `app/api/admin/maquete/foto-ia/route.ts`
- Modify: `lib/maquete/config.ts`, `lib/maquete/gemini.ts`, `.env.local.example`
- Test: `tests/unidade/maquete-fotos-ia.test.ts`, `tests/unidade/maquete-gemini.test.ts`, `tests/acoes/admin-maquete-foto-ia.test.ts` (no padrão de `tests/acoes/admin-maquete-gerar.test.ts`)

**Interfaces (produz):**
- `lib/maquete/fotos-ia.ts` (puro, sem `server-only`):
  - `export const VISTA_MAX_BYTES = 3 * 1024 * 1024`; `export const LIMITE_REFERENCIAS = 3`
  - `export function lerDataUrl(s: string): { mime: "image/png" | "image/jpeg" | "image/webp"; bytes: Uint8Array } | null`
  - `export interface FotoRef { comodo_id: string | null; url: string; origem: "construtora" | "ia" }`
  - `export function selecionarReferencias(a: { comodoId: string; dados: DadosMaquete; fotos: FotoRef[]; decorado: string[]; permitida: (url: string) => boolean; limite?: number }): string[]` — ordem: construtora do próprio cômodo; construtora de outros cômodos do mesmo tipo; construtora de outros cômodos; `decorado`; sem repetir; só `permitida`; fotos `origem: 'ia'` nunca entram.
  - `export function montarPromptFoto(c: { nome: string; tipo: TipoComodo; piso: Acabamento; moveis: string[]; comReferencias: boolean }): string`
  - `export function lerImagemDaResposta(json: unknown): { mime: string; base64: string } | null` — ignora partes `thought: true`; aceita `inlineData` e `inline_data` (`mimeType`/`mime_type`).
- `lib/maquete/config.ts`: `export const MODELO_IMAGEM_PADRAO` (nome confirmado na página oficial "image generation" da Gemini API, com o link num comentário; modelo que aceita imagens de entrada e devolve imagem) e `export function configGeminiImagem(): { chave: string; modelo: string } | null` (lê `GEMINI_MODELO_IMAGEM`).
- `lib/maquete/gemini.ts`: `export async function gerarFotoComodo(entradas: { mime: string; dados: Uint8Array }[], prompt: string, cfg: { chave: string; modelo: string }): Promise<{ imagem: { mime: string; base64: string } } | { erro: "GEMINI_FALHOU" | "GEMINI_TEMPO" | "SEM_IMAGEM" }>` — `generationConfig.responseModalities: ["IMAGE"]` (ou `["TEXT","IMAGE"]` se o modelo exigir), primeira entrada = vista; mesmo tratamento de tempo/erro de `reconhecerPlanta`.
- Rota `POST /api/admin/maquete/foto-ia/`: corpo `{ maqueteId: uuid, comodoId: string (1..80), vista: string }` → `200 { imagem: "data:<mime>;base64,..." }`. Erros: 400 corpo/vista inválida ou cômodo inexistente; 404 maquete não encontrada; 503 sem chave; 502 `GEMINI_FALHOU`; 504 `GEMINI_TEMPO`; 422 `SEM_IMAGEM` ("A IA não devolveu uma imagem. Tente gerar de novo."). Nunca grava no banco nem no storage.

- [ ] **Step 1: testes puros que falham**
  - `lerDataUrl`: png válido → `{ mime: "image/png", bytes }`; `data:text/plain;base64,...` → `null`; sem prefixo `data:` → `null`; bytes > `VISTA_MAX_BYTES` → `null`.
  - `selecionarReferencias`: cenário com foto construtora do próprio cômodo, de outro dormitório (mesmo tipo), da sala e 2 do decorado → devolve as 3 primeiras nessa ordem; foto `ia` ignorada; URL que `permitida` recusa ignorada; URL repetida aparece uma vez; `limite: 1` devolve só a do próprio cômodo; sem fotos e sem decorado → `[]`.
  - `montarPromptFoto`: contém o nome do cômodo, menciona a imagem 1 como layout a manter, contém "sem pessoas" e "sem texto"; com `comReferencias: false` não menciona imagens de referência de estilo.
  - `lerImagemDaResposta`: resposta com parte `thought` e depois `inlineData` → a imagem; com `inline_data` → a imagem; só texto → `null`; `{}` → `null`; `null` → `null`.
- [ ] **Step 2: testes de rota que falham** (Supabase falso + `fetch` simulado; `gerarFotoComodo` pode ser simulado via `vi.mock` do módulo do Gemini)
  - origem de outro site → 403; sem login → 401; não admin → 403; corpo inválido → 400; vista de 4 MB → 400 sem chamar Gemini; sem `GEMINI_API_KEY` → 503; maquete inexistente → 404; `comodoId` fora de `dados` → 400.
  - referência fora do bucket não é baixada (o `fetch` simulado nunca recebe essa URL); falha ao baixar uma referência → segue com as outras.
  - Gemini `SEM_IMAGEM` → 422; `GEMINI_TEMPO` → 504; `GEMINI_FALHOU` → 502 (com `console.error`).
  - sucesso → 200 com `imagem` começando por `data:image/`; nenhuma chamada de escrita ao Supabase.
- [ ] **Step 3:** rodar e ver falhar.
- [ ] **Step 4:** implementar. A rota lê `imovel_maquetes` (`id, imovel_id, dados`), valida `dados` com `dadosMaqueteSchema`, lê `imovel_maquete_fotos` (`comodo_id, url, origem`) da maquete e as imagens do grupo `decorado` do imóvel (mesma tabela que o editor usa para listar imagens do imóvel), baixa as referências escolhidas com tempo limite de 10 s cada, chama `gerarFotoComodo`. Nome/tipo/móveis do cômodo saem de `dados` (móveis = tipos dos móveis do mesmo pavimento cujo centro está dentro do polígono do cômodo); piso = `acabamentoDoComodo`. Acrescente `GEMINI_MODELO_IMAGEM` comentado em `.env.local.example`.
- [ ] **Step 5:** testes, typecheck e eslint verdes; commit `feat(maquete): rota de geração de foto do cômodo por IA`.

---

### Task 3: editor — captura, prévia e aceite

**Files:**
- Create: `lib/maquete/vista.ts`, `components/admin/maquete/DialogoFotoIa.tsx`
- Modify: `components/maquete/CenaMaquete.tsx`, `components/admin/maquete/EditorMaquete.tsx`, `components/admin/maquete/PainelComodo.tsx`, `CLAUDE.md`
- Test: `tests/unidade/maquete-vista.test.ts` (+ testes de componente existentes do editor, se houver, para o select travado)

**Interfaces:**
- Consumes: rota da Task 2 (corpo/respostas acima); `uploadImagemImovel` com `ilustrativa=1` e `ehArquivoIlustrativo` da Task 1.
- Produces:
  - `lib/maquete/vista.ts`: `export const ALTURA_OLHOS = 1.6`; `export function cameraDaVista(comodo: Comodo): { posicao: [number, number, number]; alvo: [number, number, number] }` — alvo = centro do cômodo (`centroDoComodo`) a 1,2 m; posição = 70% do caminho do centro até o vértice mais distante dele, na `ALTURA_OLHOS`; se esse ponto cair fora do polígono, recua em passos até o centro (cômodo em L). Coordenadas da cena: planta (x, y) = cena (x, z).
  - `CenaMaquete` prop opcional `capturaRef?: MutableRefObject<((comodoId: string) => Promise<string | null>) | null>`. Com ela, registra uma função que renderiza o cômodo pela `cameraDaVista`, com paredes inteiras (sem corte), sem rótulos e sem destaque, em 1024×768, e devolve data URL JPEG (qualidade ~0,9); `null` se falhar. Sem a prop, nada muda (sem `preserveDrawingBuffer`, sem listener ou estado extra).

- [ ] **Step 1: testes que falham** (`cameraDaVista`): quadrado 4×4 → posição dentro do quadrado, altura 1,6, alvo no centro a 1,2; cômodo em L (6×6 sem o quadrante 3×3 superior direito) → posição dentro do polígono; triângulo → posição dentro.
- [ ] **Step 2:** rodar e ver falhar; implementar `vista.ts`; verde.
- [ ] **Step 3:** captura no `CenaMaquete` (técnica livre: câmera temporária + `gl.render` + `toDataURL` no mesmo tick, ou render target dedicado), respeitando "sem a prop, nada muda".
- [ ] **Step 4:** UI.
  - `PainelComodo`: botão "Gerar imagem por IA" (props `onGerarIa: () => void`, `gerandoIa: boolean`, `motivoSemIa: string | null` — quando não nulo, botão desabilitado e o motivo aparece abaixo). Select de origem desabilitado (com `title` explicando) para foto `origem === 'ia'` cuja URL passa em `ehArquivoIlustrativo`.
  - `EditorMaquete`: separa `dadosMudaram` de `fotosMudaram`. `motivoSemIa` = "Salve a maquete antes de gerar." se não há maquete salva ou se `dadosMudaram`; senão `null`. Gerar = captura → POST na rota → abre o diálogo; erros em toast com a mensagem da rota.
  - `DialogoFotoIa`: imagem, legenda "Imagem ilustrativa gerada por IA", botões **Aceitar** (primário), **Gerar outra**, **Descartar**; `Esc`/fechar = descartar; estado de carregando em "Gerar outra" e "Aceitar"; foco preso no diálogo e devolvido ao botão.
  - Aceitar: data URL → `File` → `prepararImagem` → `FormData` com `arquivo` e `ilustrativa=1` → `uploadImagemImovel` → acrescenta foto `{ comodo_id, url, origem: "ia" }` ao estado (mesmo formato de `onAdicionarFoto`) e fecha.
- [ ] **Step 5:** CLAUDE.md, seção "Maquete 3D": trocar "Fase 2 pendente" por um item curto da fase 2 (rota `foto-ia`, `GEMINI_MODELO_IMAGEM`, aviso queimado + prefixo `ia-`, foto de IA travada, nada gravado sem "Aceitar"); corrigir "A chave existe só no ambiente Production" para "Production e Preview"; atualizar a contagem da suíte (`npx vitest run`).
- [ ] **Step 6:** suíte inteira, typecheck e eslint verdes; commit `feat(maquete): gerar, revisar e aceitar foto do cômodo por IA no editor`.
