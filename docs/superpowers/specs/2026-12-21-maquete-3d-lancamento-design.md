# Maquete virtual 3D das plantas (lançamentos) — design

Data: 2026-12-21. Status: aprovado pelo dono em 2026-12-21.

## Intenção e o porquê

Na página de um imóvel de modalidade **lançamento**, o visitante pode abrir uma
**maquete 3D navegável** de cada planta (pode haver mais de uma por imóvel). Cada
cômodo da maquete guarda **uma ou mais fotos ultrarrealistas** daquele ambiente.

Por quê (palavras do dono): "para o cliente sentir o apartamento antes de visitar o
decorado". A maquete é ferramenta para **gerar visita**, não para substituí-la.
Sucesso = o visitante entende como os cômodos se ligam e o tamanho relativo deles,
vê como cada ambiente fica, e sai com vontade de visitar o decorado / falar com o
corretor.

A maquete é criada e editada no `/admin` a partir da planta já carregada; o dono
quer o mínimo de trabalho manual, mas aceita conferir e ajustar no admin quando
precisar.

## Metas

1. **Reconhecimento automático da planta pelo Gemini**: a partir da imagem da planta,
   gerar um rascunho com cômodos (nome, tipo, polígono), paredes, portas/janelas e
   móveis.
2. **Escala calibrada pela área da tipologia** (`imovel_tipologias.area`), não pela
   estimativa do modelo.
3. **Editor de revisão no admin**: ajustar o rascunho em 2D sobre a imagem original,
   com prévia 3D ao lado em tempo real; associar fotos a cada cômodo; publicar.
4. **Visualizador público "casa de bonecas com entrar no cômodo"**: apartamento sem
   teto, inclinado; girar/aproximar com dedo ou mouse; tocar num cômodo acende e
   mostra as fotos; botão "entrar" desce a câmera até o cômodo e abre as fotos em
   tela cheia, com navegação para o cômodo vizinho.
5. Fotos por cômodo: **fase 1 = renders da construtora** enviados pelo admin.
   **Fase 2 = IA completa os cômodos sem foto**, sempre com o aviso
   "imagem ilustrativa" (ver "Fases").

## Não-metas

- Passeio livre em primeira pessoa (descartado: ruim no celular, desorienta, pesa).
- Maquete para imóvel **pronto** (só lançamento).
- Fidelidade de projeto executivo: é ilustrativa; medidas são aproximadas.
- Realidade aumentada, VR, tour 360°.
- Reconhecer planta de **pavimento inteiro com várias unidades** (ex.: Jabô Studio):
  o admin avisa e pede a planta de uma unidade.
- Página nova ou URL nova (regra 5 do CLAUDE.md): a maquete vive dentro da página
  existente `/imoveis/<slug>/`.

## Anti-metas (falhou mesmo que "funcione")

- Página do imóvel mais lenta para quem não abre a maquete (LCP/INP piores) ou
  qualquer mudança em SEO/JSON-LD/canonical por causa da maquete.
- Maquete que parece jogo barato e desvaloriza o lançamento.
- Imagem gerada por IA apresentada como foto real ou como o decorado, sem o aviso
  "imagem ilustrativa" visível.
- Publicar no site um rascunho do Gemini que ninguém revisou.
- Visitante perdido na navegação no celular.
- Chave do Gemini exposta ao navegador.

## Dados atuais (produção, 2026-12-21)

Os 3 lançamentos ativos: Gran VIC Niágara (tipologias 54 m² e 69 m² Garden, ambas com
`planta_url`), Villagio Santanna Vinhedo (Casa, 140 m², com `planta_url`; a imagem
mostra 117 m² — a regra de calibração tem de lidar com a diferença entre área
cadastrada e área dos cômodos, p. ex. tolerância + aviso no editor), Jabô Studio (sem
tipologia cadastrada; só plantas de pavimento na galeria → sem maquete até ter planta
de unidade e tipologia).

## Evidência do spike (2026-12-21)

Teste descartável com `gemini-pro-latest` (= `gemini-3.1-pro-preview`), saída JSON
via `responseSchema`, coordenadas numa grade normalizada 0–1000, nas 6 plantas dos 3
lançamentos publicados:

| Planta | Resultado |
|---|---|
| Gran VIC Garden | Boa: 9 cômodos com nomes certos, paredes externas alinhadas, móveis no lugar. |
| Villagio (2 pavimentos numa imagem) | Boa: separou os pavimentos sozinho; contornos aproximados, um ou outro nome trocado. |
| Gran VIC Tipo | Razoável: divisão certa, cozinha mal posicionada, escala dobrada (31,5 m² num dormitório). |
| Jabô (3 plantas de pavimento) | Inutilizável: classificou corretamente como `pavimento_com_varias_unidades`. |

5–50 s por planta, ~US$ 0,10–0,15 estimado. Conclusões que moldam o design:
rascunho bom mas não final → revisão obrigatória antes de publicar; escala do modelo
não confiável → calibrar pela área; detectar e recusar planta de pavimento.

## Restrições do projeto (CLAUDE.md)

- Next.js App Router + Supabase; branch `feature/maquete-3d` a partir de `main`.
- Próxima migration: **044** (sem `begin/commit`; Preview e produção usam o mesmo
  banco: o merge em Preview aplica em produção). Função nova em `public` com
  `set search_path = public, pg_temp`; grants/revokes explícitos (042).
- Escrita de conteúdo **só admin** nas duas camadas: policy com `eh_admin()`, action
  começando por `exigirAdmin()`. Leitura pública só de maquete **publicada** de imóvel
  publicado (mesmo padrão de `imovel_tipologias_public_read`).
- Imagens enviadas no admin passam por `enviarImagem` (selo da marca, original no
  bucket privado, WebP no `imovel-images`).
- CSP em `lib/seguranca/csp.ts`: nada de origem nova sem passar por lá. O three.js
  vai empacotado (sem CDN). Atenção a `'unsafe-eval'` (não temos) e a workers/blob.
- `next/image` só para o bucket `imovel-images`; texturas da cena 3D são carregadas
  pelo three, não por `next/image`.
- Fotos em galeria seguem `docs/carousel-spec.md`.
- `alt` derivado dos dados (`altDaImagem`: "`{ambiente} — {nome}, {cidade}`").
- Design: "Minimalismo Exagerado", paleta do site; carregar `frontend-design` e
  `ui-ux-pro-max` na implementação visual.
- Fluxo de 5 etapas (Opus planeja, Sonnet desenvolve, PR + preview, Sonnet testa
  e2e somente leitura, Opus valida).

## Abordagens consideradas

- **A. Cena montada no navegador com three.js (React Three Fiber + drei)** a partir
  dos dados da maquete. — **Escolhida.** Única que entrega "tocar no cômodo / entrar /
  ir ao vizinho" sem remendo; o mesmo componente serve o site e a prévia do admin;
  ajuste no admin aparece na hora. Custo: mais código próprio (câmera, transições).
- **B. GLB gerado no servidor + `<model-viewer>`.** Giro e AR de graça, mas
  interação por cômodo e "entrar" limitadas, outro visualizador no admin e regerar
  arquivo a cada ajuste. Descartada.
- **C. Pseudo-3D isométrico em SVG.** Leve, mas sem giro livre nem "entrar": vira
  planta bonita, não maquete. Descartada.

Decisões do dono na conversa: Gemini em vez de Claude; ajuste manual no admin quando
precisar; fotos = renders da construtora + IA completando (opção 3, construtora
primeiro); navegação = casa de bonecas com "entrar no cômodo"; abordagem A.

## Design

### Modelo de dados (migration 044)

Tabela `imovel_maquetes` (proposta; nomes finais ao builder):

- `id uuid pk`, `imovel_id uuid fk imoveis on delete cascade`
- `tipologia_id uuid fk imovel_tipologias on delete cascade` — **uma maquete por
  tipologia** (unique). A tipologia dá a área privativa da calibração e o nome
  exibido. Os ids de tipologia sobrevivem ao salvar a aba (o RPC
  `salvar_imovel_tipologias` faz update por id); remover a tipologia no admin remove
  a maquete — o admin avisa antes.
- `planta_origem_url text` — a imagem que alimentou o reconhecimento (normalmente
  `planta_url` da tipologia).
- `dados jsonb` — o modelo editável (abaixo), validado por zod no servidor.
- `rascunho_ia jsonb` — resposta original do Gemini, guardada para comparar/refazer.
- `status text check in ('rascunho','publicada')` default `rascunho`.
- `modelo_ia text`, `gerado_em`, `revisado_em`, `publicado_em`, `updated_at`.

Fotos por cômodo: tabela `imovel_maquete_fotos` (`maquete_id`, `comodo_id` text que
casa com o id do cômodo dentro de `dados`, `url`, `origem check in
('construtora','ia')`, `ordem`). Gravação atômica por RPC `security invoker`, no
padrão da 021.

RLS: leitura pública só com `status = 'publicada'` e imóvel publicado; escrita só
`eh_admin()`. `anon` só SELECT.

### Formato de `dados` (contrato entre Gemini, editor e visualizador)

Unidade: **metros**, origem no canto superior esquerdo da planta, eixo Y para
"baixo" da imagem (o visualizador converte para o plano XZ). Campos:

- `escala`: `{ metros_por_unidade, fonte: 'area_tipologia'|'manual'|'ia' }`
- `pavimentos[]`: `{ id, nome, nivel (0,1…), altura_pe_direito (padrão 2,60) }`
- `comodos[]`: `{ id, pavimento_id, nome, tipo (sala|dormitorio|suite|banheiro|
  cozinha|servico|varanda|circulacao|closet|garagem|externo|outro), poligono[[x,y]] }`
- `paredes[]`: `{ id, pavimento_id, x1,y1,x2,y2, espessura (0,15 / 0,10), externa }`
- `aberturas[]`: `{ id, parede_id?, tipo (porta|porta_correr|janela|porta_janela),
  segmento }`
- `moveis[]`: `{ id, comodo_id?, tipo (catálogo fixo), caixa, rotacao_graus }`

Um módulo puro (`lib/maquete/`) converte a resposta do Gemini (grade 0–1000) para
esse formato e **calibra a escala**: soma a área dos polígonos dos cômodos internos
(exclui varanda/área externa conforme regra a definir pelo builder com base no que o
mercado chama de área privativa; documentar a regra) e ajusta `metros_por_unidade`
para bater com `imovel_tipologias.area`. Sem área cadastrada: usa a estimativa do
Gemini e marca `fonte: 'ia'` com aviso no editor.

### Reconhecimento (servidor)

- Server action admin-only `gerarMaquete(tipologiaId)`: lê a imagem da planta, chama
  `generateContent` do Gemini com `responseSchema` (o do spike, refinado) e grava
  `rascunho_ia` + `dados` calibrados com `status = 'rascunho'`.
- Variáveis só de servidor (`.env.local.example`): `GEMINI_API_KEY`, `GEMINI_MODELO`
  (padrão `gemini-pro-latest`). Sem chave: o botão explica que a configuração falta
  (no-op claro, sem 500). Chamada com timeout generoso (spike: até ~50 s) —
  `maxDuration` de 120 s na rota/action. **Primeiro passo do plano: confirmar na Vercel
  que o projeto tem fluid compute (no Hobby é o que permite passar de 60 s).** Se não
  couber, a geração vira assíncrona (status `gerando`, o editor consulta até terminar).
  Chamada minha.
- Se o Gemini classificar como pavimento com várias unidades, não grava geometria e
  mostra: "Esta planta mostra o pavimento inteiro. Envie a planta de uma unidade."
- Erros sempre com `console.error` antes da mensagem amigável.
- "Gerar de novo" substitui o rascunho só depois de confirmação (perde ajustes de
  geometria). **As fotos não se perdem**: cada foto é religada ao cômodo novo de mesmo
  tipo e nome (ou maior sobreposição); o que não casar fica numa bandeja "fotos sem
  cômodo" no editor para reatribuir. Chamada minha.

### Editor no admin

Nova seção dentro da aba **Tipologias** do `ImovelEditor` (cada tipologia com planta
ganha "Criar maquete 3D" / "Editar maquete 3D"), abrindo um editor em tela cheia
(rota `/admin/imoveis/<id>/maquete/<tipologiaId>` — rota de admin, não indexável; aprovada pelo dono como tela própria).

- Esquerda: planta original de fundo com camada SVG editável — arrastar vértices de
  cômodo, mover/criar/apagar parede, abertura e móvel, renomear e trocar tipo de
  cômodo, escolher pavimento.
- Direita: prévia 3D (o mesmo componente do site) atualizando ao vivo.
- Painel do cômodo selecionado: fotos — **escolher entre as imagens já cadastradas no
  imóvel** (os renders da construtora normalmente já estão na galeria "decorado") ou
  enviar uma nova via `enviarImagem` (com selo); reordenar, remover, origem
  construtora/IA. A foto da maquete referencia a URL; enviar uma nova pela maquete não
  a coloca nas galerias. Chamada minha.
- Mostra a área calculada de cada cômodo e o total vs. a área da tipologia.
- Botões: Salvar rascunho, Publicar, Despublicar. Publicar exige ter salvo; não há
  publicação automática do resultado da IA.

### Visualizador no site

- Na seção "Plantas e quadro de áreas" de `app/(site)/imoveis/[slug]/page.tsx`
  (lançamento): cada linha do quadro de áreas cuja tipologia tem maquete publicada
  ganha "Ver em 3D", e acima da galeria de plantas aparece um botão "Maquete 3D"
  (com escolha de tipologia quando houver mais de uma). A galeria em si não muda: suas
  imagens não têm ligação com tipologia. Chamada minha. Nada de
  3D carrega antes do clique (`next/dynamic` com `ssr: false`); o HTML servido e o
  JSON-LD não mudam.
- Abre em sobreposição de tela cheia (diálogo acessível, Esc fecha, foco preso).
- Cena: paredes extrudadas (altura ~2,60 m, sem teto), piso por tipo de cômodo, portas
  como vãos e janelas como recortes, móveis low-poly de um **catálogo fixo
  procedural** (cama, sofá, mesa, pia, vaso, chuveiro, armário…) — sem modelos
  externos nesta fase. Iluminação suave, paleta do site.
- Interação: orbit + zoom com limites (não atravessa o piso, não se perde);
  tocar/passar sobre cômodo realça e mostra o nome + miniatura das fotos; "Entrar"
  anima a câmera até o cômodo e abre as fotos em tela cheia (carrossel conforme
  `docs/carousel-spec.md`), com "anterior/próximo cômodo" e "voltar à maquete".
  Vários pavimentos: seletor de pavimento (o de cima some/fica translúcido).
- Foto de origem `ia` sempre com o selo "Imagem ilustrativa" sobreposto e no `alt`.
- Selo fixo "Maquete ilustrativa — medidas aproximadas" no visualizador.
- CTA dentro do visualizador: "Agendar visita ao decorado" usando o mecanismo de lead
  existente da página (`[data-abrir-lead]`), sem modal automático.
- Sem WebGL (ou falha ao iniciar): o botão some ou cai para a galeria de plantas atual.
- Medição: eventos via `rastrear()` (abrir maquete, entrar em cômodo, CTA) — nomes ao
  builder.

### Fases

1. **Fase 1 (este design)**: migration 044, reconhecimento + calibração, editor,
   visualizador, fotos da construtora.
2. **Fase 2 (design próprio depois)**: geração por IA das fotos dos cômodos sem foto
   (com aviso "imagem ilustrativa"), a partir dos dados da maquete. O campo `origem`
   já existe na fase 1 para não exigir migration de esquema depois.

## Decidido como chamada minha (o dono pode corrigir)

- Uma maquete por tipologia, ancorada em `imovel_tipologias` (não nas imagens do grupo
  `planta` da galeria), porque é a tipologia que tem a área para calibrar.
- Gemini chamado só no servidor; modelo configurável por variável.
- Catálogo de móveis procedural, sem arquivos 3D externos.
- Selo "Maquete ilustrativa — medidas aproximadas" sempre visível.
- CTA de visita dentro do visualizador.

## Deixado ao builder

- Nomes finais de tabelas, colunas, componentes e eventos.
- Refino do prompt/schema do Gemini (partir do spike em
  `scratchpad/teste-plantas/extrair.py`).
- Algoritmo de "fechar" paredes e posicionar aberturas no segmento da parede.
- Regra exata de quais cômodos entram na soma da calibração (documentada e testada).
- Biblioteca de edição 2D (SVG próprio é suficiente).
- Orçamento de bundle do visualizador e estratégia de carregamento de texturas.
- Testes: módulos puros de conversão/calibração com Vitest; RLS da 044 em pgTAP;
  e2e somente leitura (abrir visualizador numa maquete publicada).
