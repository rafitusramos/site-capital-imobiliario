# Maquete 3D — fase 2: fotos dos cômodos geradas por IA

**Pedido do dono (2026-12-22):** "vamos começar a fase 2 das fotos por IA". Escolha do dono: a imagem segue a
**maquete** (forma) **e** as **fotos da construtora** (estilo) — "os dois juntos, pode seguir".
Spec-mãe: `docs/superpowers/specs/2026-12-21-maquete-3d-lancamento-design.md` (fases e anti-metas valem aqui).

## Intenção
O cliente "sente o apartamento antes de visitar o decorado". A construtora costuma ter render de poucos cômodos
(sala, dormitório); os demais ficam sem foto no passeio da maquete. A IA completa esses cômodos com uma imagem
realista, coerente com a planta da maquete e com o padrão de acabamento das fotos reais, sempre marcada como
ilustrativa.

## Metas
- No editor da maquete, para um cômodo, gerar uma imagem realista a partir de: (a) uma vista do próprio cômodo
  renderizada no 3D e (b) até 3 fotos da construtora como referência de estilo.
- O admin vê a prévia e decide: **Aceitar**, **Gerar outra** ou **Descartar**. Só "Aceitar" grava.
- Foto aceita entra no cômodo com `origem = 'ia'`, passa pelo mesmo upload do admin (WebP, selo da marca, original
  no bucket privado) e vai ao site só quando a maquete é salva e publicada, como qualquer foto.

## Não-metas
- Gerar em lote para todos os cômodos de uma vez (pode vir depois; começa por cômodo).
- Gerar imagem automaticamente sem clique, ou ao publicar.
- Vídeo, 360°, ou editar foto da construtora com IA.
- Mudar a página pública além do que já existe (selo "Imagem ilustrativa" e `alt` já tratam `origem = 'ia'`).

## Anti-metas (falhou mesmo que "funcione")
- Imagem de IA no site sem aviso de ilustrativa — inclusive fora da página (Google Imagens, download).
- Imagem gerada que vai ao ar sem o admin aceitar.
- Chave do Gemini no navegador, na URL ou em log.
- Visualizador público mais pesado ou mais lento por causa da captura (a captura é só do editor).
- Servidor buscando URL arbitrária vinda do navegador (SSRF).

## Restrições
- Gemini só no servidor (`lib/maquete/gemini.ts`, header `x-goog-api-key`), mesma `GEMINI_API_KEY`. Modelo de
  imagem em variável própria **`GEMINI_MODELO_IMAGEM`** (opcional) com padrão no código. O nome do modelo muda com
  frequência: o construtor confirma na documentação oficial (página "image generation" da Gemini API) o modelo de
  imagem estável atual que aceita imagens de entrada e devolve imagem (`responseModalities: ["IMAGE"]` ou
  `["TEXT","IMAGE"]`, em maiúsculas), e registra a fonte num comentário.
- A chave existe nos ambientes Production e Preview da Vercel (a geração de maquete já funciona no deploy de
  Preview); localmente não há chave — a geração real só é testada no deploy.
- Rotas POST do admin conferem origem com `origemDeOutroSite` e exigem admin (`exigirAdmin`). Todo erro faz
  `console.error` antes da mensagem amigável. `maxDuration = 120`.
- Sem migration: `imovel_maquete_fotos.origem` já aceita `ia`.
- CSP não muda (a imagem volta pelo nosso servidor, não do Google para o navegador).
- Fontes/texto queimado em imagem: nunca rasterizar texto no `sharp` em runtime (armadilha da marca d'água);
  usar PNG gerado e embutido em base64, como `lib/imoveis/marca-dagua-asset.ts`.

## Abordagens consideradas
1. **Maquete + fotos da construtora (escolhida pelo dono):** a vista do 3D dá paredes, janelas, móveis e piso; as
   fotos da construtora dão paleta, materiais e padrão. Mais convincente, sem contradizer planta nem decorado.
   Custa um pouco mais por imagem (mais imagens de entrada).
2. Só a maquete: coerente com a planta, estilo pode destoar do decorado.
3. Só as fotos da construtora: estilo certo, layout pode divergir da planta.

## Como funciona (decidido)
### No editor
- O painel do cômodo ganha o botão **"Gerar imagem por IA"** (só com a maquete já salva, para ter `maquete_id`;
  com alterações não salvas, o botão pede para salvar antes — a vista e os dados do servidor têm de bater).
- Ao clicar, o editor **captura a vista do cômodo** no componente 3D do editor: câmera dentro do cômodo, na altura
  dos olhos (~1,6 m), olhando para o centro, com paredes inteiras (sem corte) e sem rótulos/destaques. Saída: PNG
  ou JPEG de no máximo 1024 px no lado maior. A captura não pode exigir `preserveDrawingBuffer` no visualizador
  público (renderizar e ler o canvas no mesmo frame, ou um render dedicado só no editor).
- Diálogo de prévia: imagem gerada + texto "Imagem ilustrativa gerada por IA" + **Aceitar** / **Gerar outra** /
  **Descartar**. "Gerar outra" chama de novo (nova cobrança, sem confirmação extra). Fechar = descartar.
- **Aceitar** envia a imagem pelo mesmo caminho de upload das fotos do admin (`uploadImagemImovel`), com uma marca
  de que é ilustrativa (ver "Selo"), e acrescenta a foto ao cômodo com `origem: 'ia'` no estado do editor. Ela é
  gravada no "Salvar" da maquete, como as outras fotos.

### Rota `POST /api/admin/maquete/foto-ia/`
- Corpo: `{ maqueteId, comodoId, vista }` (`vista` = data URL de imagem, limite de tamanho ~3 MB, tipo png/jpeg/webp).
- O servidor **lê do banco** a maquete (`dados`) e o imóvel; nome, tipo, piso e móveis do cômodo saem de `dados`,
  nunca do corpo. Cômodo inexistente = 400.
- **Referências de estilo** (até 3), escolhidas no servidor por função pura: fotos `origem = 'construtora'` da
  própria maquete (de outros cômodos primeiro; do mesmo tipo de cômodo primeiro), completando com a galeria
  `decorado` do imóvel. Só URLs do bucket público `imovel-images` do nosso Supabase (predicado do tipo
  `ehImagemOtimizavel`); qualquer outra é ignorada. Baixadas no servidor com tempo limite; falha em uma = segue sem
  ela. Sem nenhuma referência, gera só com a vista (e o prompt pede um padrão "médio-alto contemporâneo").
- **Prompt** montado por função pura (testada): pede foto de interiores realista do cômodo `<tipo/nome>` mantendo
  exatamente a disposição de paredes, aberturas, móveis e piso da imagem 1 (vista da maquete) e seguindo paleta,
  materiais e padrão das imagens seguintes; sem pessoas, sem texto, sem marca d'água, sem logotipos, enquadramento
  horizontal; não inventar janelas ou portas que não existem na vista.
- Resposta: `{ imagem: data URL }` ou erro amigável (`GEMINI_FALHOU`, `GEMINI_TEMPO`, `SEM_IMAGEM` quando o modelo
  responde sem imagem ou recusa). O servidor não grava nada nesta rota.

### Selo
- Toda imagem aceita leva o selo da marca no canto inferior direito, como as demais (`marca-dagua.ts`).
- **Chamada minha:** imagem de IA leva também um aviso "Imagem ilustrativa" queimado no canto inferior esquerdo
  (PNG gerado por script e embutido em base64, como o selo). Motivo: a anti-meta vale fora da página — no Google
  Imagens ou num download o selo do HTML não aparece. O upload recebe um campo `ilustrativa=1` que liga esse aviso;
  sem o campo, nada muda para os outros uploads.
- O `alt` e o selo no HTML já existentes continuam.

## Decisões da revisão do construtor (chamadas minhas, 2026-12-22)
1. **Foto de IA fica travada como IA.** Foto aceita pelo fluxo de IA nasce `origem: 'ia'` e o select de origem
   do `PainelComodo` fica desabilitado para ela (não vira "construtora"). Marcar manualmente como "ia" uma foto
   enviada pelo upload comum continua possível (o selo do HTML aparece; o aviso queimado não). Sem validação extra
   no servidor: o admin é o próprio dono.
2. **O aviso sobrevive a refazer o selo.** Upload com `ilustrativa=1` grava os dois arquivos com prefixo `ia-` no
   nome (`ia-<uuid>.webp` no público e o original com o mesmo nome no bucket privado). O original segue sem marca
   nenhuma; `scripts/marcar-imagens.mjs` (cópia da lógica) passa a compor também o aviso quando o nome começa com
   `ia-`. Sem migration.
3. **"Salve antes de gerar" vale só para geometria** (`dados` diferentes do salvo). Fotos pendentes não bloqueiam:
   dá para aceitar imagens em vários cômodos e salvar uma vez no fim.
4. **Referências de estilo, em ordem:** fotos da construtora do próprio cômodo; depois de outros cômodos do mesmo
   tipo; depois de outros cômodos; depois a galeria `decorado` do imóvel; sem repetir URL; até 3. O botão aparece
   em todo cômodo (com ou sem foto), porque pode haver cômodo com render ruim ou de outro ângulo.
5. **`GEMINI_API_KEY` está em Production e Preview** (conferido nas variáveis da Vercel em 2026-12-22): a geração
   real é validada no deploy da branch. Atualizar a frase do CLAUDE.md que diz "só no ambiente Production".
6. **Captura sem afetar o site público:** `CenaMaquete` é compartilhado com o visualizador público. A captura entra
   por uma prop opcional, só usada pelo editor (ou por um canvas próprio do editor); sem ela, o componente público
   se comporta exatamente como hoje (sem `preserveDrawingBuffer`, sem custo extra).

## Fica para o construtor
- Escolha exata do modelo de imagem (com a fonte), formato e tamanho de saída.
- Técnica de captura no R3F, respeitando "sem custo no visualizador público".
- Redação final do prompt, dentro do que está acima.
- Visual do diálogo de prévia, no padrão do admin.

## Testes esperados
- Puros: seleção de referências, montagem do prompt, leitura da resposta do Gemini (com imagem, sem imagem, partes
  de pensamento antes da imagem, recusa).
- Rota: sem admin = 401/403, origem de outro site = 403, corpo inválido/vista grande = 400, cômodo inexistente =
  400, Gemini falha/tempo = erro amigável com `console.error`, sucesso devolve data URL; nunca grava no banco.
- Upload com `ilustrativa=1` compõe o aviso; sem o campo, a imagem sai igual a hoje.
