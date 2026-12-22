# Maquete 3D: escolha de piso por cômodo (gramado) — design curto

**Pedido do dono (2026-12-22):** "a área de quintal como no garden do Gran VIC Niágara queria ter a opção de
colocar o piso gramado". Aprovado com "pode seguir".

## Intenção
O quintal do apartamento garden aparece como deck (automático de `externo`). O dono quer poder escolher gramado
para esse cômodo no editor, sem mudar as outras maquetes.

## Decisões
- Novo acabamento `grama` em `lib/maquete/acabamentos.ts` (textura em canvas, como os outros; sem arquivo em
  `public/`, sem origem nova na CSP).
- `Comodo.piso?: Acabamento` opcional. Ausente = automático (`acabamentoDoPiso(tipo)`, que **não muda**: externo
  continua deck). Presente = escolha do editor.
- Editor (`PainelComodo`): select "Piso" com Automático / Madeira / Cerâmica / Deck / Cimento / Gramado.
  "Automático" remove a chave (mesmo padrão de `definirMureta`).
- Sem migration: `dados` é jsonb; o schema zod aceita o campo opcional e o preserva.

## Abordagens
1. **Escolha por cômodo com automático (escolhida):** só muda o cômodo que o dono marcar.
2. Gramado como padrão de `externo`: descartada, mudaria quintais que são cimentado ou deck.
3. Novo tipo de cômodo "jardim": descartada, mexe em calibração, rótulos e prompt do Gemini para algo que é só
   acabamento.

## Fica para o construtor
Tom e desenho exatos da grama (verde natural, variação de tom, sem granulação dura; repetição ~1,5 m).
