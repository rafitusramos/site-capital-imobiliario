# Maquete — planta humanizada e foto do cômodo com ponto de vista (fase 2, revisão)

Data: 2026-12-22. Substitui a entrada da IA descrita em
`2026-12-22-maquete-fotos-ia-design.md` (mesma branch `feature/maquete-fotos-ia`, ainda não mergeada).
O que aquele documento decidiu sobre diálogo de prévia, Aceitar, selo "Imagem ilustrativa", prefixo `ia-`,
origem travada em IA e referências de estilo **continua valendo**; aqui muda o que vai ao Gemini, o modelo e
como se escolhe o ponto de vista.

## Por que

O dono testou no app do Gemini (Nano Banana 3) o caminho planta original → planta 3D humanizada → foto
ultrarrealista "tirada do canto inferior direito do garden, com vista para a entrada da sala" (Gran VIC
Niágara, final 01). O resultado manteve mesa, bancos, vasos e a porta de correr nos lugares da planta e ficou
no padrão das fotos da construtora. A entrada atual da branch — uma captura da nossa maquete 3D, com bem
menos detalhe que a planta da construtora — e o modelo legado (`gemini-2.5-flash-image`) não chegam lá.
Objetivo de produto inalterado: o cliente sentir o apartamento antes de visitar o decorado.

O raciocínio do Gemini mostrou dois fatos que moldam o design:
1. Ele primeiro descreve a planta por escrito (cômodos, portas, móveis, pisos). Nós **já temos** essa descrição
   estruturada e medida em `dados` da maquete.
2. Ele errou na primeira tentativa (criou um "corredor fantasma" entre a suíte e o jardim), conferiu contra a
   planta, gerou variações e escolheu. No site, **quem confere é o admin**, não um laço automático.

## Objetivos

- Botão por tipologia, no editor da maquete, **"Gerar planta humanizada"**: imagem axonométrica 3D
  humanizada (paredes em corte, móveis, pisos, jardim) gerada a partir da planta original + descrição de `dados`.
  O admin revisa; se estiver errada, escreve uma **correção** em texto e gera de novo; só **Aceitar** grava.
- A foto do cômodo ("Gerar imagem por IA") passa a usar como entrada: planta original **com o ponto de vista
  desenhado** + planta humanizada aceita + descrição do cômodo vinda de `dados` + frase do ponto de vista +
  até 3 fotos de estilo da construtora (regra de `selecionarReferencias`, inalterada).
- **Ponto de vista por clicar e arrastar na planta 2D** (decisão do dono): clica onde fica a câmera, arrasta
  na direção do olhar. O código transforma em frase ("do canto inferior direito do quintal, olhando para a
  porta de correr da sala") e em seta desenhada sobre a planta enviada.
- Modelo padrão **`gemini-nano-banana-3`** pela **Interactions API**.

## Não objetivos

- Planta humanizada **não aparece no site público** nesta fase (fica só no editor, como base das fotos).
  Mostrá-la na página do lançamento é decisão futura do dono.
- Nada de laço automático gerar → conferir → regerar no servidor (minutos por clique e várias cobranças).
- Nenhuma página nova, nenhuma mudança no visualizador público.
- Não persistir o ponto de vista no banco.

## Anti-objetivos

- Saída da IA no ar sem o admin ver: continua proibido (só Aceitar grava; foto de IA leva o selo
  "Imagem ilustrativa"; maquete publicada só muda o site ao Salvar, como hoje).
- Chave do Gemini fora do servidor, na URL ou em log.
- Gemini reproduzir na foto a seta do ponto de vista, o selo ou textos da planta.

## Abordagens consideradas

1. **Manter a captura 3D e só trocar o modelo** — barato, mas a captura carrega pouca informação (sem
   móveis reais, sem acabamentos); o teste do dono mostra que a planta da construtora é a entrada boa.
2. **Planta original + planta humanizada aceita + ponto de vista desenhado e descrito (escolhida)** —
   reproduz o caminho que funcionou no app, usa `dados` para evitar erros de porta/parede e põe o admin
   como conferente. Custo: um passo a mais por tipologia (uma vez) e uma migration pequena.
3. **Laço automático com verificação por IA** — mais fiel ao app, mas estoura o tempo da rota, multiplica o
   custo e ainda precisaria de revisão humana. Descartada.

## Como funciona

### Modelo e chamada (lib/maquete/gemini.ts)

- `POST https://generativelanguage.googleapis.com/v1beta/interactions`, headers `x-goog-api-key`,
  `Content-Type: application/json`, `Api-Revision: 2026-05-20`.
- Corpo: `{ model, input: [ {type:"text", text}, {type:"image", mime_type, data(base64)}, ... ],
  response_format: { type:"image", mime_type:"image/jpeg", aspect_ratio, image_size:"2K" } }`.
- Resposta: imagem final = último bloco `type:"image"` com `data` em `steps[]` de `type:"model_output"`
  (pensamento é on por padrão e pode gerar imagens intermediárias de `type:"thought"`; ignorar).
  O formato exato da resposta não está totalmente documentado: o leitor é puro, tolerante e testado, e a
  primeira chamada real no deploy confirma.
- `gerarFotoComodo` passa a falar Interactions; o caminho `generateContent` de imagem sai (fica só o de
  reconhecimento de planta). `MODELO_IMAGEM_PADRAO = "gemini-nano-banana-3"`; `GEMINI_MODELO_IMAGEM` segue
  trocando o modelo.
- Proporções: foto do cômodo `"4:3"`; planta humanizada na proporção suportada mais próxima da imagem da
  planta (`imagem.largura_px/altura_px`), função pura.
- Tempo: o modelo "pensa" e a latência não é documentada. Conferido em 2026-12-22: o projeto na Vercel tem
  **fluid compute ligado e timeout padrão de 300 s**. `maxDuration = 300` nas duas rotas e timeout do Gemini
  de 240 s; `thinking_level` fica no padrão (`medium`).
- Custo de referência (Standard, 2K): ~US$ 0,05 por imagem.

### Planta humanizada

- **Migration 045** (`045_maquete_planta_humanizada.sql`): `imovel_maquetes.planta_humanizada_url text`
  (nula; URL pública marcada, a que o editor mostra), `planta_humanizada_original text` (nula; caminho do
  original sem selo no bucket `imovel-images-originais`, o que vai ao Gemini) e `planta_humanizada_em
  timestamptz`. Para isso o fluxo de upload passa a devolver também o caminho do original (hoje só devolve
  a URL pública). Sem RLS nova (herda as da 044). Consultas continuam com o
  padrão "nunca lança" (deploy da branch roda antes da migration): sem a coluna, o editor esconde o botão.
- Rota **`POST /api/admin/maquete/planta-humanizada/`** (mesmo padrão de `foto-ia`: `origemDeOutroSite`,
  `exigirAdmin`, zod, `console.error` antes da mensagem amigável, **não grava nada**). Corpo:
  `{ maqueteId, correcao?: string (até 500), anterior?: dataURL }`. Lê `planta_origem_url` e `dados` do banco.
  Entradas ao Gemini: planta original; com correção, também a imagem anterior + o texto da correção.
  Prompt: maquete axonométrica humanizada, câmera 45–55°, paredes em corte, fiel à planta, descrição
  cômodo a cômodo gerada de `dados` (nome, tipo, piso, móveis, aberturas e para que cômodo cada uma leva),
  sem textos, logotipos, cotas, pessoas.
- Diálogo no editor (reaproveita `DialogoFotoIa` ou irmão dele): prévia, campo **"O que corrigir"**,
  **Gerar de novo**, **Descartar**, **Aceitar**. Aceitar: upload pelo fluxo existente com `ilustrativa=1`
  (`ia-<uuid>`, selo + aviso) e grava `planta_humanizada_url`/`planta_humanizada_em` pela action de salvar
  — **action própria** (`definirPlantaHumanizada`, `exigirAdmin`) que grava só as três colunas e confere
  o retorno com `.select()`; não depende do estado da geometria nem força Salvar. Sem `revalidatePath`:
  nada público lê a coluna. A nova coluna **não** entra na lista branca da rota pública
  `GET /api/imoveis/maquete/<id>/`; pela RLS o `anon` a lê no PostgREST em maquete publicada (aceito, mesmo
  caso de `planta_origem_url`: a imagem já está em bucket público). Aceitar de novo substitui; arquivos
  antigos ficam órfãos, como as demais imagens do admin hoje.
- Tamanho: antes de devolver ao editor, a rota recomprime com `sharp` para JPEG (lado maior ≤ 2048 px,
  qualidade ~85), garantindo bem menos que os 5 MB do upload e do bucket de originais.
- Para alimentar o Gemini usa-se o **original sem selo** (bucket privado `imovel-images-originais`, mesmo
  nome `ia-<uuid>`), lido pela sessão do admin — senão o modelo tende a copiar selo e aviso.
- "Gerar de novo" a maquete (geometria) **não** apaga a planta humanizada (ela nasce da planta original).

### Ponto de vista

- Novo modo na `Planta2D` com o cômodo selecionado: **clicar** dentro do cômodo marca a câmera, **arrastar**
  define o alvo. A câmera tem de ficar dentro do cômodo da foto (vale para `externo`/`varanda`, como o
  garden); o **alvo pode cair em qualquer ponto da planta** (ex.: câmera no jardim olhando a porta da sala); desenha ícone de câmera + cone de visão (~70°). Teclado: com o modo ativo, setas movem a
  câmera e `Shift`+setas giram (acessibilidade; não precisa ser sofisticado).
- Estado **transitório** no editor, por cômodo (não entra em `dados`, não suja a geometria, não bloqueia
  a geração). Sem escolha, usa o automático de `cameraDaVista` (`lib/maquete/vista.ts`).
- Função pura `descreverPontoDeVista(dados, comodo, camera, alvo)` (novo `lib/maquete/ponto-de-vista.ts`):
  posição relativa no cômodo em termos da imagem da planta ("canto inferior direito", "junto à parede de
  cima", "centro") — as coordenadas de `dados` já são as da imagem, Y para baixo — e o que está na direção
  do olhar: abertura mais próxima do raio (e o cômodo vizinho a que leva), senão móvel, senão parede.
- Seta sobre a planta: o servidor compõe com `sharp` (SVG) um círculo + seta em cor viva sobre a planta
  original, convertendo metros → px por `escala.metros_por_px`. O prompt diz que a seta só marca a câmera e
  não deve aparecer na foto.
- Corpo de `POST /api/admin/maquete/foto-ia/` passa a ser `{ maqueteId, comodoId, camera:[x,y], alvo:[x,y] }`
  (metros, validados dentro dos limites da planta); o campo `vista` (captura) sai.

### Foto do cômodo — o que muda

- Pré-condição: a maquete tem planta humanizada aceita, além das regras atuais (geometria não salva
  bloqueia, porque a descrição sai de `dados` gravado). Sem ela, o botão fica desabilitado com o motivo
  "Gere e aceite a planta humanizada primeiro" (junto às regras atuais de `motivoSemIa`).
- Entradas, em ordem: (1) planta original com a seta; (2) planta humanizada aceita (original sem selo);
  (3) até 3 referências de estilo. Prompt reescrito: imagem 1 dá layout e posição da câmera, imagem 2 dá
  volumes, móveis e materiais, demais só estilo; descrição do cômodo e frase do ponto de vista; regras de
  sempre (horizontal, sem pessoas/texto/logo/marca, não inventar portas e janelas).
- `CapturaDaVista`, `capturaRef` e as tags `userData` usadas só pela captura saem (código morto); a câmera
  automática de `vista.ts` continua como padrão do ponto de vista.

## Ordem de entrega (testável cedo)

1. Cliente Interactions + planta humanizada (rota, migration, diálogo). O dono testa no deploy da branch:
   é aqui que se confirma o formato da resposta, o tempo e a qualidade.
2. Ponto de vista na planta 2D + nova foto do cômodo; remoção da captura.

- Mesma recompressão JPEG da planta humanizada antes de devolver a foto.
- Testes da captura e do corpo antigo (`vista`) saem junto com o código; o código novo vem com testes para
  a cobertura não cair do piso de `vitest.config.ts`.
- Trocar a planta original da tipologia não é detectado: a planta humanizada antiga continua até o admin
  gerar outra (o editor mostra a data `planta_humanizada_em`).

## Restrições

- Preview e produção usam o mesmo banco; migration aplica no merge em `Preview`.
- Chave só no servidor; nunca `NEXT_PUBLIC_`, URL ou log. CSP: chamada é servidor → Google, sem origem nova
  no navegador.
- Resposta da função ≤ 4,5 MB na Vercel: JPEG 2K em base64 cabe; não pedir 4K.
- Testes: suíte Vitest (Supabase falso estrito), cobertura não pode cair do piso, eslint zero aviso.

## Decisões minhas (para o dono conferir)

- Planta humanizada fica fora do site público por ora.
- Ponto de vista não é salvo; some ao recarregar o editor.
- Foto do cômodo exige planta humanizada aceita.
- Resolução 2K, JPEG; proporção 4:3 nas fotos.
- Correção da planta humanizada reenvia planta + imagem anterior + texto (sem estado no Google);
  `previous_interaction_id` fica como alternativa se o builder confirmar que é melhor.

## Deixado ao builder

- Nomes de componentes e se o diálogo da planta humanizada é novo ou generalização de `DialogoFotoIa`.
- Ícone/cor da seta e do cone; detalhes do teclado no modo ponto de vista.
- Formato exato da resposta da Interactions API: leitor tolerante e testado; a primeira tarefa entrega a
  planta humanizada para o dono testar no deploy antes do resto.
