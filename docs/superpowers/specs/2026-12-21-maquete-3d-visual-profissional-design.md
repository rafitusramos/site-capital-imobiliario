# Maquete 3D: visual profissional e paredes em corte

Data: 2026-12-21 · Continua `2026-12-21-maquete-3d-lancamento-design.md`.

## Intenção
O dono, testando no Preview, quer a maquete com cara de render de arquiteto (referência: planta
isométrica "casa de bonecas" com piso de madeira e cerâmica, móveis reconhecíveis, luz quente) e
paredes que baixam para meia altura conforme o ângulo, para enxergar o ambiente. O porquê continua o
da feature: o cliente "sentir o apartamento antes de visitar o decorado".

## Metas
- Paredes voltadas para a câmera baixam para meia altura; as do fundo ficam inteiras.
- Piso com acabamento por tipo de cômodo; maquete apoiada numa base.
- Móveis com forma reconhecível, montados em código.
- Valem o visualizador público e a prévia 3D do editor (mesma `CenaMaquete`).

## Fora do escopo
- Modelos 3D prontos (GLB). Ficou para depois; o desenho abaixo não impede (opção 2 da conversa).
- Folhas de porta, rodapé, cor de parede por cômodo, fotos de IA.
- Qualquer mudança em `dados`, schema zod, migration ou geração pelo Gemini.

## Anti-metas
- Arquivo baixado de CDN externa (a CSP não muda; nada de `Environment`, `Text`, loaders remotos).
- Paredes piscando ao girar a câmera.
- Travar celular médio (o visualizador já roda nele hoje).

## Abordagens
1. **Móveis em código a partir de peças simples** — escolhida pelo dono ("vai de 1 agora"). Sem
   arquivos nem licença, leve; visual de maquete estilizada.
2. Modelos GLB de licença livre no próprio site — mais próximo da referência, alguns MB, curadoria
   e licença. Fica possível depois: trocar o renderizador de um tipo de móvel não muda os dados.

## Como fica

**Paredes em corte (minha proposta, apresentada ao dono sem objeção).** Função pura
`paredeEmCorte(bloco, camera, alvo, margem)`: a parede baixa quando a câmera e o alvo (centro do
pavimento na visão geral, centro do cômodo no modo cômodo) estão em lados opostos da linha da
parede — ou seja, ela está entre o olho e o ambiente. Vale nos dois modos.
*Correção do que eu disse na conversa:* no modo cômodo a câmera olha de cima e da frente; parede da
frente inteira taparia o cômodo, então a regra é a mesma nos dois modos.
- Altura do corte: `ALTURA_CORTE = 1.0` m. Transição de ~250 ms na escala vertical; com
  `prefers-reduced-motion`, imediata.
- Sem pisca: histerese de `0.15` m na distância assinada antes de trocar de estado.
- Topo da parede com cor própria (tampa em tom de areia), para ler como corte de maquete.

**Piso.** Texturas geradas em tempo de execução (`CanvasTexture`, sem arquivo): madeira em réguas
(sala, dormitório, suíte, closet, circulação, outro), cerâmica em grade (banheiro, cozinha,
serviço), deck/porcelanato externo (varanda, externo) e cimento (garagem). UV em metros, para as
réguas terem o mesmo tamanho em qualquer cômodo. Escolha por `acabamentoDoPiso(tipo)`, pura.
A planta inteira assenta numa base de `0.15` m com borda escura.

**Móveis.** `pecasDoMovel(tipo, largura, profundidade)` (pura, em `lib/maquete/`) devolve uma lista
de peças `{ forma: "caixa" | "caixa_arredondada" | "cilindro" | "esfera", centro, tamanho, cor }`
em coordenadas locais do móvel, cabendo em `largura × profundidade × altura do catálogo`. Um
componente genérico as desenha. Peças por tipo (resumo): cama com cabeceira, colchão, travesseiros
e manta; sofá e poltrona com assento, encosto, braços e almofadas; mesas com tampo e pernas; cadeira;
rack; armário com divisão de portas; bancada e pia com cuba; fogão com bocas; geladeira; máquina de
lavar com porta redonda; vaso; lavatório; chuveiro com box translúcido; banheira; planta com vaso e
copa; `outro` como bloco arredondado. Tipo desconhecido cai em `outro` (já é o comportamento).

**Luz.** Luz hemisférica quente + a direcional atual; sombras `percentage` mantidas (a troca anterior
para `soft` gerava aviso). `ContactShadows` do drei sob a base (gerado na GPU, sem download).

## Restrições
- three/R3F/drei já instalados; só componentes que não baixam nada.
- Tudo dentro de `components/maquete/*` e `lib/maquete/*`; o import dinâmico continua tirando o 3D do
  bundle inicial.
- `eslint .` sem aviso; testes das funções puras.

## Decisões minhas (para o dono conferir)
- Branch `feature/maquete-3d-visual` sai de `feature/maquete-3d`, não de `main`: o código da maquete
  ainda não está em `main`. O PR vai para `Preview` como de costume.
- Corte também no modo cômodo (acima).
- Altura de corte 1,0 m, histerese 0,15 m, base de 0,15 m, transição 250 ms.

## Fica com quem implementa
Cores exatas das peças e dos pisos dentro da paleta da marca; resolução das texturas (até 512 px);
quantidade de peças por móvel, desde que leia como o objeto.

## Verificação
Testes das funções puras (corte, acabamento, peças). Conferência visual com captura de tela no deploy
da branch, numa maquete publicada, antes do merge em `Preview`.
