# Mureta de varanda: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** parede externa de varanda vira mureta (alvenaria 0,90 m + vidro até 1,10 m), automática e ajustável no editor.

**Architecture:** regra pura em `lib/maquete/mureta.ts`; `blocosDeParede` deixa de gerar blocos para muretas e uma função nova devolve os segmentos de mureta; componente `Mureta` desenha; editor ganha o controle por parede.

**Tech Stack:** Next.js 15, React Three Fiber 9, zod 4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-maquete-mureta-varanda-design.md`

## Global Constraints
- `ALTURA_MURETA = 0.9`, `ALTURA_GUARDA_CORPO = 1.1`, `FOLGA_LADO_MURETA = 0.2` (m).
- `Parede.mureta?: boolean`; ausente = automático. Schema zod aceita o campo opcional e o preserva.
- Sem migration, sem mudança no Gemini, CSP intacta, nada baixado de fora.
- Cores novas em `components/maquete/paleta.ts` (`mureta` cinza-azulado, ex. `#8fa3ad`).
- Vitest só pelo PowerShell: `Set-Location C:\Repos-GIT\site-capital-imobiliario; npx vitest run <arquivo>`. Lint e typecheck sem erro nem aviso.

## Review Focus
1. Parede entre sala e varanda (cômodo dos dois lados) nunca vira mureta automaticamente — teste Task 1.
2. Maquete antiga sem o campo continua passando no schema e o campo `mureta` sobrevive a um ciclo parse → salvar — teste Task 1.
3. Varanda num pavimento e parede de outro pavimento não se misturam — teste Task 1.
4. Mureta com abertura sobre ela não gera vão nem bloco de parede — teste Task 1.
5. Voltar para "Automático" remove o campo (não grava `undefined` literal) — teste Task 2.

---

### Task 1: Regra, dados e geometria

**Files:** Create `lib/maquete/mureta.ts`, `tests/unidade/maquete-mureta.test.ts`. Modify `lib/maquete/tipos.ts`, `lib/maquete/schema.ts`, `lib/maquete/geometria.ts`, `tests/unidade/maquete-geometria.test.ts`, `tests/unidade/maquete-schema.test.ts`.

**Interfaces — Produces:**
- `ehMureta(parede: Parede, dados: DadosMaquete): boolean` — `parede.mureta` quando definido; senão a regra automática do spec (ponto médio ± normal × (`espessura/2 + FOLGA_LADO_MURETA`); point-in-polygon nos cômodos do mesmo `pavimento_id`; um lado em `varanda`, o outro em nenhum).
- `interface SegmentoMureta { a: Ponto; b: Ponto; espessura: number; externo: [number, number] }` — `externo` é o vetor unitário (x, z) que aponta para o lado sem cômodo.
- `muretasDoPavimento(dados: DadosMaquete, pavimentoId: string): SegmentoMureta[]`.
- `blocosDeParede` passa a ignorar paredes em que `ehMureta` é verdadeiro (sem bloco, sem vão).

- [ ] Testes que falham: parede externa da varanda → `true`; parede sala|varanda → `false`; parede externa de dormitório → `false`; `mureta: false` vence a regra, `mureta: true` vale para qualquer parede; varanda em outro pavimento não conta; `externo` aponta para o lado vazio; `blocosDeParede` não devolve bloco para a mureta mesmo com abertura sobre ela; schema aceita dados sem o campo e preserva `mureta: true`.
- [ ] Rodar e ver falhar; implementar; rodar e ver passar; lint, typecheck.
- [ ] Commit `feat(maquete): regra e geometria da mureta de varanda`.

### Task 2: Desenho 3D, editor e documentação

**Files:** Create `components/maquete/Mureta.tsx`. Modify `components/maquete/CenaMaquete.tsx` (desenha as muretas de cada pavimento, com a mesma `opacidade`, fora do corte), `components/maquete/paleta.ts`, `components/admin/maquete/edicao.ts` (+ teste em `tests/unidade/maquete-edicao.test.ts`), `components/admin/maquete/EditorMaquete.tsx`, `components/admin/maquete/Planta2D.tsx`, `CLAUDE.md` (seção "Maquete 3D").

**Interfaces — Consumes:** `muretasDoPavimento`, `ehMureta`, `ALTURA_MURETA`, `ALTURA_GUARDA_CORPO` da Task 1. **Produces:** `definirMureta(dados: DadosMaquete, paredeId: string, valor: boolean | undefined): DadosMaquete` — `undefined` remove a chave.

- [ ] Teste de `definirMureta`: grava `true`/`false`; com `undefined` a chave some (`"mureta" in parede === false`); id inexistente devolve os dados iguais.
- [ ] `Mureta.tsx`: caixa de alvenaria até `ALTURA_MURETA` (face do lado `externo` em `PALETA.mureta`, face interna `PALETA.marfim`, topo `PALETA.tampa` ou tom claro), vidro translúcido de `ALTURA_MURETA` a `ALTURA_GUARDA_CORPO` e corrimão fino no topo; sombras como as paredes; respeita `opacidade`.
- [ ] Editor: com `itemSel.colecao === "paredes"`, um `<select>` rotulado "Mureta de varanda" (Automático / Sim / Não) na barra de ferramentas da planta, ligado a `definirMureta`. `Planta2D`: parede que é mureta (`ehMureta`) com traço tracejado ou cor própria.
- [ ] CLAUDE.md: um item curto na seção "Maquete 3D" (campo opcional, regra automática, alturas, controle no editor) e a contagem de testes atualizada.
- [ ] lint, typecheck, `npm test`; commit `feat(maquete): mureta de varanda no 3D e no editor`.
