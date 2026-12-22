# Piso gramado por cômodo — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:test-driven-development. Steps use checkbox (`- [ ]`).

**Goal:** permitir escolher o acabamento do piso por cômodo no editor da maquete, incluindo o novo `grama`.

**Architecture:** campo opcional `Comodo.piso`; função pura `acabamentoDoComodo(comodo)` decide (escolha >
automático por tipo); renderizador e editor usam só essa função.

**Tech Stack:** TypeScript, zod 4, React Three Fiber, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-maquete-piso-gramado-design.md`

## Global Constraints
- `acabamentoDoPiso(tipo)` não muda de comportamento (externo continua `deck`).
- Sem migration, sem arquivo em `public/`, sem origem nova na CSP, sem `Environment`/`Text` do drei.
- Vitest só a partir de `C:\` maiúsculo (PowerShell): `Set-Location C:\Repos-GIT\site-capital-imobiliario; npx vitest run <arquivo>`.
- `eslint` e `npm run typecheck` com zero erro e zero aviso.
- Atualizar CLAUDE.md (seção "Maquete 3D") e a contagem de testes em "Estado atual".

## Review Focus
- Maquete salva antes da mudança (sem `piso`) renderiza igual a antes.
- `piso` com valor desconhecido é recusado pelo schema (não chega ao renderizador).
- "Automático" remove a chave (não grava `piso: undefined` nem string vazia).
- Trocar o tipo do cômodo não apaga a escolha de piso.
- Destaque bronze do cômodo selecionado continua funcionando sobre a grama.

---

### Task 1: regra, tipo, schema, textura, renderizador e editor

**Files:**
- Modify: `lib/maquete/acabamentos.ts`, `lib/maquete/tipos.ts`, `lib/maquete/schema.ts`
- Modify: `components/maquete/texturas.ts`, `components/maquete/paleta.ts`, `components/maquete/Pisos.tsx`
- Modify: `components/admin/maquete/edicao.ts`, `components/admin/maquete/PainelComodo.tsx`, `components/admin/maquete/EditorMaquete.tsx`
- Test: `tests/unidade/maquete-acabamentos.test.ts`, teste existente de `edicao.ts`, teste do schema

**Interfaces (produz):**
- `export type Acabamento = "madeira" | "ceramica" | "deck" | "cimento" | "grama"`
- `export const ACABAMENTOS: readonly Acabamento[]` (ordem: madeira, ceramica, deck, cimento, grama)
- `export const ROTULOS_ACABAMENTO: Record<Acabamento, string>` = Madeira, Cerâmica, Deck, Cimento, Gramado
- `export function acabamentoDoComodo(c: Pick<Comodo, "tipo" | "piso">): Acabamento` — `c.piso` se presente,
  senão `acabamentoDoPiso(c.tipo)`
- `TAMANHO_TEXTURA_M.grama = 1.5`
- `Comodo.piso?: Acabamento` (comentário: ausente = automático pelo tipo)
- `definirPiso(d: DadosMaquete, comodoId: string, piso: Acabamento | undefined): DadosMaquete` em `edicao.ts`;
  `undefined` remove a chave

- [ ] **Step 1: testes que falham**
  - `acabamentoDoComodo({ tipo: "externo" })` → `"deck"`; `({ tipo: "externo", piso: "grama" })` → `"grama"`;
    `({ tipo: "sala", piso: "ceramica" })` → `"ceramica"`.
  - `ROTULOS_ACABAMENTO.grama === "Gramado"`; `ACABAMENTOS` tem os 5 na ordem acima; `TAMANHO_TEXTURA_M.grama === 1.5`.
  - schema: cômodo com `piso: "grama"` passa e o campo é preservado na saída; `piso: "marmore"` falha; cômodo sem
    `piso` passa e a saída não tem a chave.
  - `definirPiso(d, id, "grama")` grava; `definirPiso(d, id, undefined)` → `"piso" in comodo === false`; outros cômodos
    intactos; `renomearComodo` depois de `definirPiso` mantém `piso`.
- [ ] **Step 2:** rodar e ver falhar.
- [ ] **Step 3: implementar**
  - schema: `piso: z.enum(ACABAMENTOS).optional()` no objeto do cômodo.
  - `texturas.ts`: função `grama` determinística (`aleatorio(<semente nova>)`), base `PALETA.pisoGrama`
    (novo, verde natural tipo `#6f8f4e`) com tufos/manchas de tons próximos; entra em `DESENHO`.
  - `Pisos.tsx`: usar `acabamentoDoComodo(comodo)`; dependências do `useMemo` = `[comodo.tipo, comodo.piso]`.
  - `PainelComodo.tsx`: select "Piso" (rótulo visível, mesmo `CAMPO`) com "Automático (<rótulo do automático>)"
    + `ACABAMENTOS`; nova prop `onDefinirPiso(piso: Acabamento | undefined)`; `EditorMaquete` liga a `definirPiso`.
- [ ] **Step 4:** testes passam; `npm run typecheck`; `npx eslint` nos arquivos tocados.
- [ ] **Step 5:** CLAUDE.md (item na seção "Maquete 3D" + contagem da suíte com `npx vitest run`) e commit
  `feat(maquete): escolha de piso por cômodo, com gramado`.
