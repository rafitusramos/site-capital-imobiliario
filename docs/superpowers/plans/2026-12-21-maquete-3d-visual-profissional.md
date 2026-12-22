# Maquete 3D — visual profissional e paredes em corte: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a maquete 3D ganha paredes que baixam para meia altura conforme o ângulo, piso com acabamento por cômodo sobre uma base, móveis reconhecíveis montados em código e luz mais quente.

**Architecture:** três funções puras novas em `lib/maquete/` (corte de parede, acabamento de piso, peças de móvel) testadas em Vitest; os componentes de `components/maquete/` só desenham o que elas devolvem. Sem mudança em `dados`, schema, migration ou geração.

**Tech Stack:** Next.js 15, React Three Fiber 9, drei 10, three 0.188, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-maquete-3d-visual-profissional-design.md`

## Global Constraints
- Nada baixado de origem externa: proibidos `Environment`, `Text`/`Text3D` do drei e loaders remotos (a CSP em `lib/seguranca/csp.ts` não muda). `ContactShadows`, `RoundedBox` e `Html` são permitidos.
- Texturas geradas em tempo de execução (`CanvasTexture`), sem arquivo novo em `public/`; no máximo 512 px por lado.
- `ALTURA_CORTE = 1.0` m; `HISTERESE_CORTE = 0.15` m; `DURACAO_CORTE_MS = 250`; base da planta `ESPESSURA_BASE = 0.15` m.
- Com `prefers-reduced-motion` (`prefereMovimentoReduzido()` de `components/maquete/camera.ts`), o corte é imediato.
- Sombras seguem `shadows="percentage"` no `Canvas`.
- Cores dentro da paleta (`components/maquete/paleta.ts`); cor nova de material vai para lá ou para o módulo puro, nunca solta no JSX.
- Materiais respeitam `opacidade` (pavimento acima do selecionado): `transparent` e `depthWrite` como hoje.
- Vitest roda só pelo PowerShell: `Set-Location C:\Repos-GIT\site-capital-imobiliario; npx vitest run <arquivo>`. `npm run lint` e `npm run typecheck` sem erro nem aviso.
- Não rodar `next dev` em paralelo a outro; nenhuma escrita em banco.

## Review Focus
1. Câmera orbitando devagar perto da linha de uma parede: a parede não pode piscar (histerese) — teste em Task 1.
2. Alvo exatamente sobre a linha da parede (parede interna passando pelo centro): mantém o estado anterior, sem lançar — teste em Task 1.
3. Móvel minúsculo (0,2 m) ou enorme (6 m): toda peça cabe no retângulo do móvel e nenhuma dimensão é ≤ 0 — teste em Task 3.
4. Cômodo destacado (selecionado) continua visivelmente distinto com piso texturizado — conferido pelo revisor em Task 2 (tinge com `PALETA.bronze`).
5. Tipo de cômodo ou de móvel fora do mapa: cai em madeira / `outro`, sem lançar — testes em Tasks 2 e 3.

---

### Task 1: Paredes em corte

**Files:**
- Create: `lib/maquete/corte.ts`
- Test: `tests/unidade/maquete-corte.test.ts`
- Modify: `components/maquete/Paredes.tsx`, `components/maquete/CenaMaquete.tsx` (passa o alvo), `components/maquete/paleta.ts` (cor da tampa)

**Interfaces:**
- Consumes: `Bloco` de `lib/maquete/geometria.ts` (`centro` [x,y,z], `tamanho` [comprimento, altura, espessura], `rotacaoY` = `atan2(-uz, ux)`); `enquadrar(estado, dados).alvo` de `components/maquete/camera.ts`.
- Produces:
  - `ALTURA_CORTE = 1.0`, `HISTERESE_CORTE = 0.15`, `DURACAO_CORTE_MS = 250`
  - `paredeEmCorte(bloco: Bloco, camera: [number, number], alvo: [number, number], anterior: boolean, margem = HISTERESE_CORTE): boolean` — pontos em (x, z) do plano.
  - `faixaVisivel(bloco: Bloco, limite: number): { y0: number; y1: number } | null` — recorta o bloco em `y ≤ limite`; `null` se nada sobra.

Regra de `paredeEmCorte`: normal da parede `n = (-uz, ux)` com `ux = cos(rotacaoY)`, `uz = -sin(rotacaoY)`; distâncias assinadas `sc = (camera − c)·n` e `sa = (alvo − c)·n`, `c` = (centro[0], centro[2]). Se `|sa| < 1e-6` ou `|sc| < margem`, devolve `anterior`. Senão devolve `sc * sa < 0`.

- [ ] **Step 1: Write the failing tests** (`tests/unidade/maquete-corte.test.ts`)
  - parede horizontal em z=0 (bloco centro [0,1.35,0], rotacaoY 0): câmera (0,10), alvo (0,-3) → `true`; câmera (0,-10), alvo (0,-3) → `false`.
  - parede vertical (rotacaoY = π/2, centro [5,1.35,0]): câmera (10,0), alvo (2,0) → `true`.
  - histerese: câmera a 0,1 m do lado oposto ao alvo com `anterior=false` → `false`; com `anterior=true` → `true`.
  - alvo sobre a linha (`sa = 0`): devolve `anterior` nos dois valores.
  - `faixaVisivel` de bloco y∈[0,2.7] com limite 1.0 → `{y0:0,y1:1}`; bloco y∈[2.1,2.7] (verga) com limite 1.0 → `null`; bloco y∈[0,1.1] (peitoril) com limite 2.7 → `{y0:0,y1:1.1}`.
- [ ] **Step 2: Run** `npx vitest run tests/unidade/maquete-corte.test.ts` — Expected: FAIL (módulo inexistente).
- [ ] **Step 3: Implement `lib/maquete/corte.ts`** (puro, sem three).
- [ ] **Step 4: Run** o mesmo comando — Expected: PASS.
- [ ] **Step 5: `Paredes.tsx`** recebe `alvo: [number, number]` e `peDireito: number`. Em `useFrame`, para cada bloco: estado de corte via `paredeEmCorte` (guardado em ref por índice), limite alvo `ALTURA_CORTE` ou `peDireito`, limite atual aproximando-se do alvo em `DURACAO_CORTE_MS` (imediato com movimento reduzido); aplica `faixaVisivel` em `mesh.scale.y`/`position.y` (geometria unitária em Y) e `visible=false` quando `null`. Material em array de 6 faces: face `+y` (índice 2) com `PALETA.tampa` (tom de areia mais escuro, novo token), demais `PALETA.marfim`. `CenaMaquete` passa `alvo` = `[enquadrar(estado, dados).alvo[0], ...[2]]` e o `pe_direito` do pavimento.
- [ ] **Step 6:** `npm run lint`, `npm run typecheck`, `npx vitest run tests/unidade/maquete-*.test.ts` — todos verdes.
- [ ] **Step 7: Commit** `feat(maquete): paredes em corte conforme o ângulo da câmera`

### Task 2: Piso com acabamento, base e luz

**Files:**
- Create: `lib/maquete/acabamentos.ts`, `components/maquete/texturas.ts`, `components/maquete/Base.tsx`
- Test: `tests/unidade/maquete-acabamentos.test.ts`
- Modify: `components/maquete/Pisos.tsx`, `components/maquete/CenaMaquete.tsx` (base, `hemisphereLight`, `ContactShadows`), `components/maquete/paleta.ts`

**Interfaces:**
- Consumes: `TipoComodo` de `lib/maquete/tipos.ts`; `limitesDaPlanta` de `components/maquete/camera.ts`.
- Produces:
  - `type Acabamento = "madeira" | "ceramica" | "deck" | "cimento"`
  - `acabamentoDoPiso(tipo: string): Acabamento` — madeira: sala, dormitorio, suite, closet, circulacao, outro e qualquer desconhecido; ceramica: banheiro, cozinha, servico; deck: varanda, externo; cimento: garagem.
  - `TAMANHO_TEXTURA_M: Record<Acabamento, number>` — metros cobertos por uma repetição da textura (madeira 1.2, ceramica 0.6, deck 1.0, cimento 2.0).
  - `ESPESSURA_BASE = 0.15`
  - `texturaDoPiso(acabamento: Acabamento): CanvasTexture` (em `components/maquete/texturas.ts`) — memoizada por acabamento, `RepeatWrapping`, `SRGBColorSpace`, ≤ 512 px.

- [ ] **Step 1: Write the failing tests:** cada `TipoComodo` mapeia para o acabamento da lista acima; `"inexistente"` → `"madeira"`; todo valor de `TAMANHO_TEXTURA_M` > 0.
- [ ] **Step 2: Run** `npx vitest run tests/unidade/maquete-acabamentos.test.ts` — FAIL.
- [ ] **Step 3: Implement** `lib/maquete/acabamentos.ts`.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: `texturas.ts`**: desenho em canvas — madeira em réguas com veio e juntas desencontradas; cerâmica com rejunte claro; deck com tábuas largas; cimento com ruído suave. **`Pisos.tsx`**: material com `map = texturaDoPiso(...)` clonada por cômodo com `repeat = 1 / TAMANHO_TEXTURA_M[acab]` (UV da `ShapeGeometry` já está em metros); cômodo destacado tinge com `PALETA.bronze` (cor do material), os demais branco. **`Base.tsx`**: laje de `ESPESSURA_BASE` sob os limites da planta + 0,3 m de folga em cada lado, topo em `y = 0`, laterais escuras (`PALETA.abissal`), recebe sombra; só sob o pavimento de menor nível. **`CenaMaquete`**: `hemisphereLight` quente (céu `#fff4e2`, chão `PALETA.areia`), ambiente reduzido para compensar, `ContactShadows` logo abaixo da base.
- [ ] **Step 6:** lint, typecheck, `npx vitest run tests/unidade/maquete-*.test.ts` — verdes.
- [ ] **Step 7: Commit** `feat(maquete): piso com acabamento por cômodo, base e luz quente`

### Task 3: Móveis montados em peças + documentação

**Files:**
- Create: `lib/maquete/pecas-moveis.ts`
- Test: `tests/unidade/maquete-pecas-moveis.test.ts`
- Modify: `components/maquete/Moveis.tsx`, `CLAUDE.md` (seção "Maquete 3D")

**Interfaces:**
- Consumes: `TIPOS_MOVEL` (altura e cor base por tipo) de `lib/maquete/catalogo-moveis.ts`.
- Produces:
  - `type FormaPeca = "caixa" | "caixa_arredondada" | "cilindro" | "esfera"`
  - `interface Peca { forma: FormaPeca; centro: [number, number, number]; tamanho: [number, number, number]; cor: string }` — coordenadas locais do móvel: x ∈ [−largura/2, largura/2], y ∈ [0, altura], z ∈ [−profundidade/2, profundidade/2]; `tamanho` = extensão total em x, y, z (cilindro/esfera: diâmetros).
  - `pecasDoMovel(tipo: string, largura: number, profundidade: number): Peca[]`
  - Convenção de frente: encosto, cabeceira e portas ficam no lado −z (fundo); a frente é +z.

- [ ] **Step 1: Write the failing tests:**
  - para todo tipo de `TIPOS_MOVEL` e para (largura, profundidade) ∈ {(0.2, 0.2), (1.6, 2.0), (6, 3)}: toda peça cabe no retângulo `[−l/2, l/2] × [0, altura] × [−p/2, p/2]` (tolerância 1e-6) e todo `tamanho` > 0.
  - todo tipo exceto `outro` devolve ≥ 2 peças; `outro` ≥ 1.
  - `"inexistente"` devolve o mesmo que `outro`.
  - `cama_casal` tem ≥ 2 peças com y-topo acima do colchão (travesseiros) e a peça mais alta fica no lado −z (cabeceira).
  - `sofa`: a peça de encosto é a mais alta e fica no lado −z.
- [ ] **Step 2: Run** `npx vitest run tests/unidade/maquete-pecas-moveis.test.ts` — FAIL.
- [ ] **Step 3: Implement** `pecasDoMovel` com as peças do spec (cama: estrutura, colchão, travesseiros, manta, cabeceira; sofá/poltrona: base, assento, encosto, braços, almofadas; mesas: tampo e pernas; cadeira; rack; armário com divisão de portas; bancada e pia com cuba; fogão com bocas; geladeira; máquina com porta redonda; vaso; lavatório; chuveiro com box translúcido — a cor do vidro pode levar alfa no formato `#rrggbbaa`; banheira; planta com vaso e copa; `outro` bloco arredondado). Dimensões proporcionais a largura/profundidade, com espessuras mínimas limitadas para nunca passar do retângulo.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: `Moveis.tsx`**: um `group` por móvel (posição e rotação como hoje) desenhando cada `Peca` (`boxGeometry`, `RoundedBox` do drei, `cylinderGeometry`, `sphereGeometry`), `castShadow`/`receiveShadow` como hoje, opacidade respeitada; cor com alfa vira `transparent` + `opacity`. **CLAUDE.md**: na seção "Maquete 3D", um item curto: corte de parede (`lib/maquete/corte.ts`, 1,0 m, histerese), pisos por acabamento gerados em canvas (sem arquivo), móveis como peças (`lib/maquete/pecas-moveis.ts`), e que trocar por GLB depois é só no renderizador.
- [ ] **Step 6:** lint, typecheck, `npm test` inteiro — verdes; anotar a contagem de testes no CLAUDE.md (linha "Suíte em Vitest").
- [ ] **Step 7: Commit** `feat(maquete): móveis montados em peças; documentação`
