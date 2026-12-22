# Maquete 3D: mureta na parede externa da varanda

Data: 2026-12-22 · Continua `2026-12-21-maquete-3d-visual-profissional-design.md`. Aprovado pelo dono ("pode seguir").

## Intenção
Na varanda, a parede que dá para fora vira mureta baixa com acabamento e guarda-corpo de vidro
(referência enviada pelo dono: alvenaria cinza-azulada por fora, topo claro, vidro com corrimão). Fica
como opção na edição.

## Abordagens
- Só automático — erra quando a planta vem com a varanda mal marcada.
- Só manual — obriga marcar parede por parede em toda maquete.
- **Automático com ajuste manual (escolhida).**

## Desenho
- `Parede.mureta?: boolean` (campo novo e opcional em `lib/maquete/tipos.ts` e no schema zod; sem ele o
  zod descartaria o valor ao salvar). Ausente = regra automática; `true`/`false` = escolha do editor.
  Maquetes já salvas seguem válidas, sem migration.
- Regra automática (`lib/maquete/mureta.ts`, pura): parede vira mureta quando, no seu ponto médio,
  um lado (a `espessura/2 + 0,2 m` da linha) cai dentro de um cômodo `varanda` do mesmo pavimento e o
  outro lado não cai em cômodo nenhum. A parede entre sala e varanda (cômodo dos dois lados) continua
  parede.
- Mureta: alvenaria até `0,90 m` (face externa `PALETA.mureta`, cinza-azulado; face interna marfim; topo
  claro) + vidro translúcido até `1,10 m` (mínimo de norma) com corrimão fino. Não entra no corte de
  parede (já é baixa). Porta/janela sobre mureta é ignorada.
- Editor: com uma parede selecionada, controle "Mureta de varanda": Automático / Sim / Não. Na planta 2D,
  a parede que é mureta aparece com traço diferente.

## Fora do escopo
Cor da mureta escolhível, ripado de madeira na face interna, mudança no prompt do Gemini.
