# RT Capital Imobiliário

Site de intermediação imobiliária e crédito. Domínio: rtcapitalimobiliario.com.br
Praça principal: Vinhedo/SP e região (Valinhos, Louveira, Jundiaí, Campinas, Itatiba).

## Stack
- Next.js (App Router) + TypeScript
- Tailwind CSS
- Supabase (Postgres, Auth, Storage)
- Deploy: Vercel

## Fluxo de branches
Só existem duas branches permanentes: `Preview` e `main`. **Só `main` publica em
produção**; `Preview` gera deploy de preview e é onde se valida.

Todo trabalho nasce de `main`, numa branch descartável:

- `feature/<nome>` para funcionalidade nova.
- `hot-fix/<nome>` para correção.

Daí o caminho é `feature|hot-fix/<nome>` → `Preview` → `main`, sempre por PR.
Apague a branch depois que ela chegar em `main`.

Partir de `main`, e não de `Preview`, é o que garante que a branch nasça em cima
do que está publicado — `Preview` pode carregar coisa ainda não promovida, e
herdar isso mistura mudanças de terceiros no PR.

A branch `Development` **não existe mais**. Se algum documento ou comentário
antigo ainda a citar, é resíduo.

## Estado atual

Migração concluída: o site roda em Next.js com renderização no servidor, e blog
e imóveis vêm do Supabase. O admin em `/admin` faz o CRUD dos dois e hospeda o
CRM de leads, que é a tela padrão de quem entra. O pipeline estático antigo
(`dist/`, `window.BLOG_POSTS`, `tools/blog/*`) não existe mais. Os markdowns em
`content/blog/` são referência histórica do texto migrado, não fonte de
renderização.

Testes de banco (pgTAP) em `supabase/tests/*.sql` (ver "Testes de banco" abaixo). Suíte em Vitest: `npm test` — 2587 passando + 1 *expected fail*, que é intencional
e deve continuar existindo. Cobertura: `npm run test:cobertura` (v8, só `lib/` e
`app/actions/`); o CI roda este comando e **falha abaixo do piso** de `vitest.config.ts`
(linha de base de 2026-12-21: 78,60% instruções, 75,95% ramos, 81,80% funções, 80,97% linhas;
piso 78 / 75 / 81 / 80). Suba o piso junto com a cobertura; não baixe para um PR passar.
O Supabase falso dos testes (`tests/apoio/supabase-falso.ts`) é **estrito**: cada chamada
consome uma resposta programada e **chamada sem resposta falha** (inclusive se a action
engolir o erro: `tests/apoio/preparar-falso.ts` reprova o teste no `afterEach`). Resposta que
deve valer para várias chamadas é `programarPadrao`/`programarRpcPadrao`, explícita. Ele aceita
`upsert`, `order` e `limit`: não contorne o fake no código de produção. Migrations em `supabase/migrations/`; a última é a **045**.

**Migrations são aplicadas pelo workflow `.github/workflows/migrations-supabase.yml`**:
o merge em `Preview` roda `supabase db push` no job `aplicar` (environment
`producao-db`, onde se pode exigir revisor); o dry-run aparece nos checks do PR.
Migration adicionada/modificada com `drop table`, `truncate` ou `delete from` falha
nos dois jobs, a menos que o arquivo tenha a linha `-- destrutivo: aprovado`
(`.github/scripts/guarda-sql-destrutivo.sh`).
`.github/workflows/qualidade.yml` roda typecheck (`npm run typecheck`), lint, testes
unitários e `npm audit` nos PRs e pushes para `Preview` e `main`.
**`Preview` e produção usam o MESMO banco** — mergear em `Preview` aplica em produção.
Arquivo novo: prefixo numérico `NNN_nome.sql` seguindo a sequência e **sem
`begin;`/`commit;`** (a CLI já abre uma transação por arquivo). SQL Editor só como
fallback — e, se usar, registre a versão em `supabase_migrations.schema_migrations`,
ou o próximo push tenta rodar o arquivo de novo.

### Testes de banco (pgTAP)
`supabase/tests/*.sql` (RLS, grants, `mover_lead_crm`, SLA/lembretes, arquivamento, rate limit,
endurecimento da 042, `10_maquetes.sql`), um arquivo por tema, cada um em `begin; ... rollback;`. O job `banco`
(`qualidade-banco`, `.github/workflows/qualidade.yml`) sobe um Supabase **local e descartável**
no runner (`supabase start`, que reaplica as migrations do zero) e roda `supabase test db`.
**Nunca toca produção**: sem secrets, sem `--linked`, sem `--db-url`. Localmente exige Docker;
sem ele, valide pelo CI. `03b_crm_leads_sem_responsavel.sql` guarda a regra de lead sem
responsável (043: só admin vê, edita e distribui; o corretor vê 0 e não assume).

### CRM
Quadro kanban em `/admin/crm/<origem>`, uma aba por origem de lead
(financiamento, home-equity, consórcio, imóveis). A especificação completa é
`docs/crm-spec.md`, citada nos comentários do módulo inteiro por seção.

- Lead em `ganho`/`perdido` (não `nao-qualificado`) há mais de 30 dias é arquivado
  sozinho, todo dia às 03:00 BRT, pela função `arquivar_leads_finais_antigos` +
  job pg_cron `crm-arquivar-finais-antigos` (migration 023). `arquivado_por` nulo
  = sistema; `restaurarLead` grava `restaurado_em` para o job não re-arquivar.
- Contagens do cabeçalho (por etapa e por aba) vêm do RPC `contar_leads_crm`
  (migration 022), **nunca** somadas em JS: o max-rows do PostgREST truncaria em silêncio.
- `lib/crm/etapas.ts` **espelha** os seeds de `crm_etapas` da migration 014. Os
  dois têm de andar juntos: mudou label, cor, ordem ou `exige_motivo` numa
  ponta, refaça na outra. **Exceção `slaDias`:** o SLA vigente vem da migration
  **029** (não da 014) e significa **dias úteis**; `tests/unidade/crm-etapas.test.ts`
  lê o `.sql` da 029 e compara com `etapas.ts`. **Exceção: `notifica_lead`** (migration 025) é lido do
  banco em tempo de execução e editado em `/admin/parametros`; **não** entra em
  `etapas.ts`, e a seed da 025 não precisa ser espelhada lá.
- **SLA em dias úteis** (segunda a sexta, **sem** calendário de feriados, fuso
  São Paulo): criado 1, simulação/qualificação/apresentação 2, pré-aprovação/
  vistoria/visita/proposta 5, contrato 10. A barra de tempo do card compara
  `diasUteisEntre(status_alterado_em, agora)` (`lib/crm/dias-uteis.ts`, mesma
  régua de `somar_dias_uteis` da 029) com o SLA, via `estadoDaEtapaDoLead`
  (`lib/crm/tempo.ts`) — ponto único de CardLead, ColunaEtapa e `filtrarParados`.
  O texto "N dias em Etapa" do card segue em dias **corridos**.
- **Lembrete automático por trigger** (`agendar_lembrete_sla`, migration 029,
  `security definer`): ao entrar numa etapa com SLA (lead novo ou troca de
  etapa), cria `crm_lembretes.automatico = true` para 18:00 do último dia útil
  do prazo. Na troca de etapa **apaga antes** os automáticos pendentes do lead
  (substituição); lembrete manual nunca é tocado. `criado_por` é nulo em lead do
  site (a timeline já tolera). Falha vira `warning`, jamais derruba captação nem
  movimento. Sem carga retroativa em leads existentes.
- **Contorno do card por lembrete**: `estadoDoLembrete` (`lib/crm/lembretes.ts`,
  comparação de instante) — atrasado = contorno `--erro`; vence em até 24h =
  contorno `--aviso`; sem contorno no card fantasma do DragOverlay. É box-shadow,
  não borda: a barra de tempo de 3px à esquerda segue intacta. `--aviso` nunca
  em texto (o texto de vence-24h usa `--bronze`).
- **`profiles.oculto_no_crm`** (migration 029, sem grant de UPDATE) tira o usuário
  de QA das listas de responsável. `getDominios` lê `profiles` com `select("*")`
  e filtra em JS (`responsaveisVisiveis`, `lib/crm/responsaveis.ts`) para não
  quebrar o deploy da branch antes de a migration rodar; só `id, full_name,
  avatar_url, role` chegam ao cliente.
- Barra de etapa do modal: `components/admin/crm/BarraEtapa.tsx`, uma linha,
  grid `1fr auto 1fr auto` (etapa atual centrada). Perdido / Não Qualificado são
  botões só com ícone (`title` + `aria-label`).
- **Só membro da equipe acessa o CRM** (migration 039). `eh_membro_crm()` (linha em
  `profiles`) é a primeira cláusula de toda policy do CRM, das tabelas de domínio e
  da leitura geral de `profiles`; `leads_visiveis` virou `leads_membros_select|insert|update`
  e **DELETE em `leads` é só `eh_admin()`** (`leads_admin_delete`). No app, toda action do CRM,
  a rota da simulação e `carregarDetalheLead` (`app/actions/admin-crm-leitura.ts`) começam por
  `exigirMembroCRM()` (`lib/admin/auth.ts`; sem perfil = `ERRO_SEM_ACESSO_CRM`, 403 na rota). O
  middleware encerra a sessão de conta sem perfil e redireciona a `/admin/login/?acesso=negado`.
  Falha ao ler o perfil não tranca ninguém: registra e segue (RLS protege).
- **Lead sem responsável é só de admin** (migration 043). Todo lead do site nasce com `corretor_id` nulo; o corretor só enxerga e altera o que foi atribuído a ele (`eh_admin() or corretor_id = (select auth.uid())`, sem `or corretor_id is null`) em `leads_membros_*` e em todas as filhas. Quem distribui é o admin. Policy nova que herde a visibilidade do lead não pode reintroduzir `corretor_id is null` (travado em `tests/unidade/crm-sem-dono-so-admin.test.ts`).
- Trocar um lead de etapa passa **sempre** pelo RPC `mover_lead_crm`, nunca por
  update solto. É lá que vivem o motivo obrigatório de perdido/não-qualificado
  e a concorrência otimista — e vale igual para o arrastar e para os botões do
  modal.
- O modal do lead é dirigido por `lib/crm/campos.ts`: nenhum componente conhece
  origem por nome. `bloco: "lead"` decide se o campo aparece no bloco editável
  da esquerda ou no painel "Origem", que é **só leitura** — o que veio do
  formulário do site. Todo campo editável precisa dessa marca, senão fica sem
  botão de salvar; `tests/unidade/crm-campos.test.ts` trava a invariante.
- Tags vivem no catálogo compartilhado `crm_tags`, com FK em `lead_tags`: não
  existe tag solta por lead. Criar tag pela interface exige admin (RLS
  `crm_tags_admin_write`).

### Instagram comentário → DM
Substitui o ManyChat: comentário numa publicação com palavra-chave dispara resposta pública
+ DM (resposta privada) com botões, link curto rastreado e lembrete. Especificação:
`docs/superpowers/specs/2026-11-11-instagram-comentario-dm-design.md`. Código em `lib/instagram/*`
(puros: `palavras`, `selecao`, `fluxo`, `mensagens`, `textos-padrao`, `link`, `fila`, `assinatura`,
`eventos`, `formulario`; com I/O: `graph`, `repositorio`, `motor`/`motor-padrao`, `config`).

- Rotas: `POST/GET /api/meta/webhook/` (assinatura `X-Hub-Signature-256` com `META_APP_SECRET`,
  200 imediato, processa em `after()`), `/api/meta/disparar/` (fila; chamada a cada minuto pelo
  pg_cron com `CRON_SECRET`), `/api/meta/instagram/retorno/` (login unificado, só admin, `state`
  anti-CSRF), `/ir/<codigo>/` (link curto; `/ir/` está no `disallow` de `app/robots.ts`). Admin em
  `/admin/instagram/` (resumo/caixa de entrada, `automacoes/`, `conexao/`).
- Tabelas `ig_*` (migration **035**): `ig_conta` (token: **só a service role lê**, sem grant de
  coluna para `authenticated`), `ig_automacoes`, `ig_contatos`, `ig_participacoes`, `ig_mensagens`,
  `ig_envios` (fila), `ig_eventos` (brutos), `ig_cliques`. RLS `eh_admin()`; o motor escreve com a
  service role. Números do dia vêm de `ig_resumo_do_dia`, nunca somados em JS.
- **Migration 036 / Vault:** `pg_net` + `ig_chamar_disparador` leem do Vault os segredos
  `ig_disparar_url` e `ig_cron_secret` (**criar à mão no Vault, nunca no `.sql`**) e os jobs
  `ig-disparar` (todo minuto), `ig-apagar-inativos` (diário) e `ig-limpar-eventos` (brutos > 30 dias).
  `CRON_SECRET` na Vercel tem de ser igual a `ig_cron_secret`.
- **Trava 503:** faltando qualquer uma das 5 variáveis (`META_APP_ID`, `META_APP_SECRET`,
  `META_LOGIN_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`, `CRON_SECRET`; `lib/instagram/config.ts`), `webhook` e `disparar`
  respondem 503 e não enviam nada (o `retorno/` é só de admin e não usa a trava). É o que impede preview e produção (mesmo banco) de
  processarem o mesmo evento: as variáveis existem **só** no ambiente Production da Vercel.
- **Eco:** a Meta devolve ao webhook as DMs que nós mesmos mandamos. Identificamos pelo `meta_id`
  (`ig_mensagens`/`ig_envios`) **e** pela janela de 60 s de `envioRecente` (o eco pode chegar antes de
  o `meta_id` ser gravado). Sem isso o eco seria lido como mensagem do dono e cancelaria todo
  lembrete. Comentário da própria conta é ignorado.
- **Idempotência:** `ig_eventos.chave` = `${tipo}:${chave}` (`chaveDoEvento`); envio por
  `ig_envios.chave` (`c:<comentario>:privada|publica`, `b:<mid>`, `l:<evento>`). Reentrega
  do webhook não duplica. A `situacao` da participação só avança com envio bem-sucedido. Depois que a
  Graph aceita um envio ele **nunca** volta para a fila. Erro 0 (rede), 429 e 5xx são temporários.
- **Lembrete só nasce de toque em botão**: comentário não abre a janela de 24 h, então não agenda
  lembrete. Resposta privada = 1 por comentário, até 7 dias; demais mensagens só em até 24 h do último
  toque. Limites: mensagem com botão 640, título de botão 20, resposta pública 300.
- **Caixa de entrada** guarda só conversa de quem entrou numa automação; DM de outras pessoas
  guarda só o identificador (conteúdo descartado). Retenção: contato sem interação há 12 meses é
  apagado por `ig_apagar_inativos`; "Excluir dados deste contato" na caixa de entrada.
- **Excluir automação mantém o histórico** (migration 037): `ig_participacoes.automacao_id` ficou
  nulável com FK `on delete set null`; participações, mensagens e cliques ficam, a caixa mostra
  "Automação excluída" (`nomeDaAutomacao`, `lib/instagram/rotulos.ts`) e os números do dia seguem
  corretos. `repo.automacao(null)` devolve nulo = "automação não encontrada": toque em botão é
  ignorado, lembrete pendente é cancelado no disparo e o link antigo cai no fallback do `/ir/`
  (site). Apagar de verdade é só por "Excluir dados deste contato".
- **Validado com a conta real em 2026-11-18** (versão/endereço da Graph, template de botão na
  resposta privada, campo "segue a conta", login e troca do código em `lib/instagram/graph.ts`).
  O ManyChat foi desligado: o fluxo comentário → DM roda só por este código.
- **Política de privacidade** ganhou seção própria sobre as conversas do Instagram (data "atualizado em" 13/11/2026).
- **Vitest só roda a partir de `C:\` maiúsculo** (PowerShell). Com `c:` minúsculo todo arquivo
  falha com "Cannot read properties of undefined (reading 'config')": não é bug do código.

### WhatsApp
Atendimento por WhatsApp Cloud API (fase 1: base de crédito). Especificação:
`docs/superpowers/specs/2026-11-13-whatsapp-atendimento-design.md`. Código em `lib/whatsapp/*`
(puros: `telefone`, `eventos` com `statusAvanca`/`chaveGravadaWa`, `templates`, `mensagens`,
`erros`, `mascara`; com I/O: `config`, `cloud`, `repositorio`, `motor`/`motor-padrao`, `notificar`).
Admin em `/admin/whatsapp/`.

- **Rotas reaproveitadas, sem rota nova de webhook:** `POST /api/meta/webhook/` despacha pelo
  `object` (`whatsapp_business_account` vai ao motor do WhatsApp, o resto ao Instagram);
  `/api/meta/disparar/` roda os dois motores e responde `{ instagram, whatsapp }` (o do WhatsApp faz
  `reprocessarPendentes` + `dispararFila`). Como a rota tem a trava 503 do Instagram, **a fila do
  WhatsApp só escoa se as 5 variáveis `META_*`/`CRON_SECRET` também existirem**: os dois conjuntos
  precisam estar no ambiente Production da Vercel. Variáveis do WhatsApp (`.env.local.example`):
  `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID` e, opcional,
  `WHATSAPP_APP_SECRET` (segredo extra aceito na assinatura do webhook, além de `META_APP_SECRET`).
- **Migration 038** (`038_whatsapp_base.sql`): tabelas `wa_config`, `wa_contatos`, `wa_mensagens`,
  `wa_envios` (fila), `wa_eventos` (brutos); `wa_reservar_envios` (1 envio por contato por vez,
  espaçamento de 6 s, estado reconferido dentro do lock); `wa_lead_por_wa_id` (normaliza o telefone
  de formato livre do lead); `wa_apagar_inativos` e `wa_limpar_eventos` com jobs pg_cron;
  `leads.consentimento_whatsapp_em`; `crm_emails.tipo` aceita `whatsapp-admin`.
- **Consentimento:** template só para lead com `consentimento_whatsapp_em`, carimbado **apenas**
  pelo formulário público. Lead anterior à mudança do texto não tem consentimento de WhatsApp.
- **Avisos de etapa** saem +10 min depois, são cancelados por movimento posterior do mesmo lead,
  respeitam `notifica_lead` e a supressão da simulação (mesma regra do e-mail).
- **Resposta fixa** a quem escreve: no máximo 1 por 12 h por contato (reserva atômica; liberada se
  o enfileiramento falhar). **Toda mensagem recebida** vira interação do lead (`lead_interacoes`,
  tipo `whatsapp`) e e-mail ao dono.
- **Envio aceito pela Meta nunca volta para a fila.** Evento que falha no processamento é
  reprocessado até 3 vezes. Status de entrega **nunca regride** (`statusAvanca`). Variantes do
  9º dígito casam o mesmo contato.
- **Templates** vivem em `lib/whatsapp/templates.ts` e têm de ser **iguais** a
  `docs/whatsapp-templates.md` (travado em teste). Mudar corpo exige novo cadastro e nova
  aprovação no WhatsApp Manager.
- **`TEXTO_CONSENTIMENTO` mudou em 2026-11 por decisão do dono**, para cobrir o WhatsApp. Mudança
  futura tem de gravar nova coluna/versão de aceite (não reinterpretar consentimentos antigos). A
  CAPI ainda exige revisar o texto.

### Data de nascimento do lead (migration 033)
Obrigatória nos formulários de **financiamento** e **home equity** (a idade entra no
seguro MIP e muda a parcela); imóveis não pede. Regra única em `lib/data-nascimento.ts`
(pura, travada em `tests/unidade/data-nascimento.test.ts`): data real, idade de 18 a 100
anos, "hoje" sempre em `America/Sao_Paulo`. O campo é texto com máscara `dd/mm/aaaa`
(`mascaraData`), vai ao servidor em ISO `aaaa-mm-dd` e nunca passa por `Date` na
exibição (`formatarDataNascimento`). Coluna `data_nascimento date` em
`lead_financiamento` e `lead_home_equity`; o RPC aceita `p_data_nascimento date default
null` e o banco rejeita data futura. CRM: campo editável (`bloco: "lead"`, tipo `data`),
só exige data real não futura (`isoDataNaoFutura`). O e-mail ao dono mostra data e idade.
Fora do CSV do quadro (a view `leads_quadro` não tem a coluna).

- Os RPCs `criar_lead_*` só executam com a service role (a 033 revoga de `public`,
  `anon` e `authenticated`). Parâmetro novo em RPC de lead entra como `default null`:
  o deploy de produção, ainda sem o código novo, continua criando leads depois da
  migration.
- Layout: CPF e data lado a lado (`.dupla`, 2 colunas também no celular) para não
  somar altura. Causa-raiz de o botão sair da tela em telas baixas era `.painel form` sem
  `display:flex` (o `<form>` nunca encolhia): hoje o miolo (`.bloco`) rola e o rodapé fica
  sempre visível.

### E-mails
Provider **Resend** (`lib/email/`). Variáveis só de servidor (nunca `NEXT_PUBLIC_`),
documentadas em `.env.local.example`: `RESEND_API_KEY`, `EMAIL_REMETENTE`,
`EMAIL_ADMIN`. O domínio remetente precisa estar verificado no Resend.

- **Sem `RESEND_API_KEY` é no-op** (`enviar.ts` loga uma vez e devolve
  `sem-chave`), e o wrapper **nunca lança**: falha vira `console.error` +
  resultado. E-mail jamais pode derrubar a captação de lead nem o movimento de etapa.
- Dono recebe e-mail em **todo lead novo** e em **toda mudança de etapa**. O lead
  recebe confirmação ao entrar e, na mudança de etapa, **só se a etapa destino tem
  `crm_etapas.notifica_lead = true`** (ligado por etapa em `/admin/parametros`;
  etapas sem texto em `templates/etapa-lead.ts` ficam desabilitadas lá).
- Os dois disparos rodam em `after()` (`criarLead`, `moverLead`). `moverLead` lê
  o status **antes** do RPC `mover_lead_crm` (que segue sendo a única forma de mover);
  etapa igual à atual não envia nada.
- **Aviso ao lead é agendado +10 min** (`scheduledAt` do Resend). Qualquer movimento
  posterior do mesmo lead — inclusive o "desfazer" do quadro, que também chama
  `moverLead` — **cancela primeiro** os `etapa-lead` ainda `agendado` com horário
  futuro (`cancelarAgendados`) e só depois agenda o novo. Se o Resend recusar o
  cancelamento (já enviado), a linha não é marcada `cancelado`.
- Cada tentativa vira linha em `crm_emails` (migration 025), escrita com a service
  role (sem policy de escrita para `authenticated`; leitura só `eh_admin()`).
  `agendado` não vira `enviado` sozinho (sem webhook): compare `agendado_para` com agora.
- Templates em `lib/email/templates/` são funções puras; todo dado do visitante passa
  por `escaparHtml`. Copy para o lead nunca promete aprovação de crédito.
- Estes e-mails não dependem de mudança em `TEXTO_CONSENTIMENTO`: são transacionais
  sobre o pedido da própria pessoa (a mudança de 2026-11 foi por causa do WhatsApp; ver "WhatsApp").
- `enviado_whatsapp` em `leads` ficou sem uso (a coluna foi mantida; o stub de
  WhatsApp foi removido).

### Simulação de financiamento por e-mail
Só financiamento. **Anexar e enviar são coisas separadas.** O botão **"Anexar simulação"**
do modal (bloco Simulações) lê o PDF da Creditas **no navegador** (`pdfjs-dist`), mostra a
prévia e, ao confirmar ("Anexar"), grava o PDF no bucket e a linha em `crm_simulacoes`
(`email_status = 'anexado'`). **Nenhum e-mail sai ao anexar, em nenhuma etapa.** O e-mail
só sai no movimento `criado` → `simulacao` (arrastar ou botão), que abre `DialogoSimulacao`:
se há simulação anexada e não enviada, abre direto na prévia dela (com "Trocar por outro PDF");
senão pede o PDF. Ações: **Mover e enviar**, **Mover sem enviar** e **Cancelar**.
Especificação em `docs/crm-spec.md` §3.7.

- Gatilho puro `exigeSimulacao` (`lib/simulacao/gatilho.ts`). Home equity **não muda**.
- Rota `POST /api/admin/crm/simulacao/`, ações `previa`, `anexar`, `obter` (devolve o PDF
  gravado) e `enviar` (recebe só `simulacaoId`, lê o PDF **do bucket**, nunca regera;
  confere que a simulação é do `leadId`, que o lead é visível pela RLS e que ainda não foi
  enviada; trava de clique duplo por `enviado_em`). Atualiza `email_status`/`resend_id`/`enviado_em`.
  Não há envio fora do movimento. Falha no envio mantém o lead movido e o diálogo oferece
  "Tentar enviar de novo" com a mesma `simulacaoId`.
- **Regra no servidor, em `moverLead`:** lead de financiamento indo para `simulacao` com
  qualquer linha em `crm_simulacoes` (anexada ou enviada) **não recebe** o aviso `etapa-lead`,
  venha o movimento de onde vier ("Mover sem enviar" incluso); o e-mail ao dono segue.
  Leitura falhando = `console.error` e segue como sem simulação. Foi o bug do teste manual:
  o lead recebeu a simulação e o aviso "avançou: simulação". Sem simulação, o aviso é normal.
- Migration 032: `email_status` aceita `anexado` e há `enviado_em`. Antes dela rodar, anexar
  falha com mensagem clara (e `console.error`); o histórico cai para a leitura sem `enviado_em`.
- A rota **não** usa `exigirAdmin` (corretor também opera o CRM): lê o lead com o
  cliente de cookies e a RLS decide (404 para quem não vê). Nome e e-mail do cliente
  vêm do banco, nunca do corpo; a referência do documento e do arquivo é `leads.protocolo`.
- PDF gerado no servidor com `puppeteer-core` + `@sparticuz/chromium` (`serverExternalPackages`
  e `outputFileTracingIncludes` em `next.config.ts`); fora da Vercel use
  `SIMULACAO_CHROME_PATH`. Fontes embutidas em base64 (`lib/simulacao/fontes-asset.ts`,
  gerado por `scripts/gerar-fontes-simulacao.mjs`) porque `public/` não existe na função.
- E-mail com anexo **nunca é agendado** (`EmailParaEnviar.anexos`). Histórico em
  `crm_simulacoes` + bucket privado `crm-simulacoes` (migration 030); `excluirLead`
  apaga os PDFs do bucket. Prévia não exige a chave de serviço; envio exige.
- Blocos novos no modal só existem para financiamento; sem a tabela, o bloco fica vazio
  (`getSimulacoes` nunca lança).

### Imagens de imóveis
Toda imagem enviada em `/admin` para as 3 galerias e para as plantas da aba
Tipologias sai com o selo da marca (RT · Rafael Teixeira · Capital Imobiliário ·
rtcapitalimobiliario.com.br) queimado no canto inferior
direito — a composição roda no servidor, dentro de `enviarImagem`
(`app/actions/admin-imoveis.ts`), via `lib/imoveis/marca-dagua.ts` (`sharp`).
Não é proteção contra crop nem contra remoção deliberada; é o teto do que dá
para fazer numa imagem servida em página pública.

- O original sem marca é gravado primeiro no bucket privado
  `imovel-images-originais` (migration 019, `public = false`, sem policy de
  leitura pública) — existe só para permitir refazer o selo depois. O
  publicado em `imovel-images` é sempre WebP; o UUID do nome é o mesmo nos
  dois buckets, é o que amarra marcado ↔ original sem tabela nova.
- `lib/imoveis/marca-dagua.ts` é módulo puro (`import "server-only"`, sem
  Supabase) e por isso não pode ser importado por um script `node` avulso —
  `scripts/marcar-imagens.mjs`, o backfill das imagens publicadas antes dessa
  feature existir, carrega uma cópia da mesma lógica. Mudou a composição do
  selo num lugar, muda no outro.
- `public/marca-dagua.png` é gerado e commitado à mão (não em runtime): o
  `sharp` não garante fonte disponível no ambiente da Vercel para rasterizar
  texto. O PNG é a fonte da verdade, mas **o servidor não o lê do disco**: usa
  `lib/imoveis/marca-dagua-asset.ts`, gerado por `scripts/gerar-asset-marca.mjs`
  com os bytes em base64. Trocou o PNG, rode o script.

- **Fotos servidas por `next/image`** (`components/imoveis/ImagemImovel.tsx`), só as
  do bucket público `imovel-images`: `images.remotePatterns` em `next.config.ts` (host
  derivado de `NEXT_PUBLIC_SUPABASE_URL`) e predicado `ehImagemOtimizavel`
  (`lib/imoveis/imagem-otimizada.ts`); URL fora do bucket vai `unoptimized`.
  **As capas do blog (bucket público `blog-images`) também passam pelo otimizador**
  (`PostCard`/`PostCardDestaque` e a capa do artigo, que segue `priority`), com o
  predicado `ehCapaDeBlogOtimizavel` e `sizes` em `SIZES_CARD_BLOG`/`SIZES_DESTAQUE_BLOG`/
  `SIZES_CAPA_ARTIGO`; a foto local do Rafael (`/images/rafael-teixeira-2026.jpg`) em home e
  `/sobre/` também usa `next/image`. Capa nova do blog tem nome UUID (`upsert: false`),
  então o cache de 1 ano é seguro; não regrave um arquivo existente no mesmo nome. A lista
  `deviceSizes`/`imageSizes` é curta de propósito: cada largura x formato é uma
  transformação e o Hobby tem cota mensal; não acrescente tamanho sem motivo. Os
  `sizes` espelham o CSS (a foto ativa do carrossel é escalada 1.5x). og:image,
  JSON-LD e sitemap seguem com a URL original do Supabase, nunca `/_next/image`.
  Uploads novos saem com `cacheControl` de 1 ano (nome UUID imutável); os antigos
  seguem com 1h.
- **Carregamento do carrossel é por proximidade, não `loading="lazy"`**: lazy nativo
  dentro do `overflow:hidden` do Embla nunca dispara. Um IntersectionObserver
  (`rootMargin` 600px) liga `perto`; antes disso só o slide 0 da primeira galeria
  tem `<img>`, o resto é a caixa `.im-carrossel-reserva`. O fade-in é CSS
  (`img[data-fade]`), ativo só com `@media (scripting: enabled)`.

### Texto de descoberta (alt, title, description)
Tudo derivado do cadastro em `lib/imoveis/seo.ts`, travado em
`tests/unidade/imoveis-seo.test.ts`. Nenhuma dessas funções devolve vazio.

- **`alt`** de imagem de imóvel vem dos dados: `altDoImovel` monta
  "`{tipo} {nome} — {bairro}, {cidade}`" (hero e card), e `altDaImagem` monta
  "`{ambiente} — {nome}, {cidade}`" nas galerias. O carrossel e a galeria de
  plantas exigem a prop `contexto` (de `contextoDoImovel`) justamente para
  isso: "Sala de estar" sozinho não diz de qual empreendimento é a sala, e é
  fora da página que o Google Imagens mostra a foto.
- **`alt=""` continua certo** para imagem cujo texto adjacente, dentro do
  mesmo link, já é equivalente — capa de card de post (o `<h3>` ao lado é o
  mesmo texto) e as fotos dos cards de serviço da home. Repetir ali só faria o
  leitor de tela ler duas vezes. A regra é: `alt` que **acrescenta** informação
  entra; `alt` que duplica o vizinho, não.
- **`title`/`description`** de imóvel saem de `tituloDoImovel` e
  `descricaoDoImovel`. `seo_title`/`seo_description` do admin mandam quando
  existem — o template não reescreve copy que uma pessoa escolheu. Sem elas,
  monta do cadastro: título ganha tipo, cidade e marca; a description desce
  para `descricao_breve` e, faltando as duas, vira frase montada. Sem isso um
  imóvel cadastrado sem os campos saía **sem meta description nenhuma**, e aí
  quem escreve o resumo na SERP é o Google.
- Todo texto de meta passa por `normalizarTexto`. `seo_description` é textarea:
  quebra de linha ali vira quebra **literal** dentro do atributo `content`. O
  HTML segue válido e nada reclama — só aparece lendo o fonte servido (foi o
  caso do Jabô Studio).
- **O modal de lead nunca abre sozinho.** Só por clique em
  `[data-abrir-lead]`, via delegação em `LeadImovelModal`. Nada de timer, de
  scroll nem de exit-intent: modal que cobre o conteúdo sem o visitante pedir é
  intersticial intrusivo, penalizado no mobile.
- **`VideoObject` só com todos os campos obrigatórios** (`name`,
  `description`, `thumbnailUrl`, `uploadDate`). Sai de `montarVideoObjectSchema`
  (`lib/imoveis/schema.ts`) **apenas** quando há URL de YouTube reconhecível,
  descrição e `video_data_publicacao` (coluna da migration 026, preenchida no
  admin ao lado da URL do vídeo). Sem a data, não é emitido: não dá para obtê-la
  em build sem chamar a API do YouTube, e schema incompleto cria erro de rich
  result novo — foi assim que o `Product` sem `offers` apareceu. A thumbnail é
  `img.youtube.com/vi/<id>/hqdefault.jpg`. Vale para as duas modalidades.

### Autor e revisão dos artigos
Todo artigo mostra a assinatura "Por Rafael Teixeira" (link `rel="author"` para `/sobre/`)
na linha de meta e, no fim do `<article>`, entre o texto e o CTA, a caixa
`components/blog/CaixaAutor.tsx` (`<aside aria-label>`, sem `<h2>`, foto com `alt=""`).
Fora de `.artigo-texto`: o corpo do artigo não é tocado. Os dados e o texto vêm de
`lib/autor.ts`, o mesmo de `/sobre/` (`DESCRICAO_SOBRE` é a meta description de `/sobre/`,
travada caractere por caractere em `tests/unidade/autor.test.ts`; a caixa mostra a
mesma descrição sem o "Rafael Teixeira:" inicial, via `resumoDoAutor`).

- **`posts.revisado_em` (migration 034, `date`) x `updated_at`.** `updated_at` muda com
  qualquer salvamento; usá-lo como "atualizado em" declararia revisão que não houve (o Google
  trata data de atualização enganosa como sinal negativo, e crédito é YMYL). `revisado_em` é
  preenchido à mão no admin ("Revisado em", máscara `dd/mm/aaaa`), não futuro e não anterior
  ao dia da publicação (zod, action e constraint do banco, mesmo fuso São Paulo).
- A regra mora em `lib/blog/revisao.ts` (pura): `dataDeRevisaoVisivel` decide o "Revisado em"
  da página (só se posterior à publicação); `dataDeModificacao` (revisão, senão `published_at`,
  senão `updated_at`) alimenta `dateModified` do JSON-LD, `lastModified` do sitemap e
  `article:modified_time`. Trate `undefined` como `null`: as consultas usam `select("*")` e o
  deploy da branch roda antes da migration. Data `aaaa-mm-dd` nunca passa por `new Date()` sem
  fuso (`formatarDataRevisao` trabalha por texto). A importação de `.md` não tem o campo
  (o frontmatter ignora chaves desconhecidas).

### Maquete 3D
Visualizador 3D de planta por tipologia na página do lançamento, com editor 2D+3D em tela própria
(`/admin/imoveis/<id>/maquete/<tipologiaId>`, rota de admin, não indexável). Especificação:
`docs/superpowers/specs/2026-12-21-maquete-3d-lancamento-design.md`. Código em `lib/maquete/*`
(puro), `components/maquete/*` (público) e `components/admin/maquete/*`.

- **Migration 044**: `imovel_maquetes` (`dados` jsonb) e `imovel_maquete_fotos`. Leitura pública (`anon`)
  **só** de maquete `publicada` de imóvel `ativo` (fotos herdam via maquete); escrita só `eh_admin()`
  com `to authenticated`. pgTAP em `supabase/tests/10_maquetes.sql`.
- **`dados` em metros**, origem no canto superior esquerdo da planta, Y para baixo. Contrato em
  `lib/maquete/tipos.ts`; mudou o formato, mude lá e no schema zod.
- **Migration 045**: três colunas em `imovel_maquetes` (`planta_humanizada_url`, `planta_humanizada_original`, `planta_humanizada_em`), sem policy nova (herda a RLS da 044). Pelo PostgREST o `anon` lê essas colunas de maquete publicada (aceito: a imagem já é pública). A rota `POST /api/admin/maquete/planta-humanizada/` só gera e devolve data URL; quem grava é `definirPlantaHumanizada` (valida `ia-<uuid>` igual em `url` e `original`).
- **Calibração** (`lib/maquete/calibrar.ts`): escala pela área da tipologia com
  `FATOR_PAREDES = 0.90` (área útil ≈ 90% da bruta); cômodos `externo` e `garagem` ficam
  **fora** da soma (`TIPOS_FORA_DA_CALIBRACAO`).
- **Gemini só no servidor** (`lib/maquete/gemini.ts`): `GEMINI_API_KEY` e `GEMINI_MODELO` (opcional),
  chave no header `x-goog-api-key`, nunca na URL, nunca `NEXT_PUBLIC_`, nunca em log. A chave existe nos
  ambientes Production e Preview da Vercel (preview e produção usam o mesmo banco).
- **Rota `POST /api/admin/maquete/gerar/`** é síncrona, com `maxDuration = 120` (confirmar fluid compute
  na Vercel; senão a geração precisa virar assíncrona). Rotas POST do admin conferem a origem com
  `origemDeOutroSite` (`lib/admin/origem.ts`, helper compartilhado). Todo erro faz `console.error` antes
  da mensagem amigável.
- **Consultas de maquete nunca lançam** (`getMaquete*`): o deploy da branch roda antes da migration; sem
  a tabela, a página do lançamento simplesmente não mostra o visualizador e o editor de imóvel esconde os
  links "Criar/Editar maquete 3D" (`getMaquetesDoImovelAdmin` devolve `{ itens, disponivel }`).
- **Rota pública `GET /api/imoveis/maquete/<id>/`** (`revalidate = 300`, colunas em lista branca): entrega
  `dados` e fotos só de maquete publicada de imóvel ativo. Quem publica, despublica, salva ou regera
  maquete publicada chama `revalidatePath` da página do imóvel e desta rota. Pela RLS, `anon` também lê
  `rascunho_ia` e `planta_origem_url` de maquete publicada direto no PostgREST (aceito: não é sensível).
- **Proibido `Environment preset` e `Text` do drei**: ambos baixam HDR/fonte de CDN externa e a CSP
  (`lib/seguranca/csp.ts`) não libera origem nova. Rótulos usam `Html` do drei; luz é explícita. O
  visualizador carrega por import dinâmico (fora do bundle inicial da página).
- **Gerar de novo** exige confirmação (perde ajustes de geometria) e **sempre volta a maquete para
  rascunho** (saída da IA nunca vai ao ar sem revisão); se estava publicada, a página do imóvel e a rota
  pública são revalidadas e a maquete sai do site até ser publicada de novo. Os ids dos cômodos levam
  prefixo da geração (`c<base36>-N`) para nunca reaproveitar id antigo. **As fotos não se perdem**:
  `lib/maquete/religar.ts` religa cada foto ao cômodo novo de mesmo tipo e nome (ou de maior
  sobreposição); o que não casar vai para a bandeja "fotos sem cômodo" do editor.
- **Fase 2: foto do cômodo por IA, a partir da planta humanizada.** Primeiro se gera e **aceita** a planta
  humanizada da tipologia (`POST /api/admin/maquete/planta-humanizada/`; migration 045). Só então "Gerar imagem
  por IA" libera (`motivoSemIa`: sem planta aceita → "Gere e aceite a planta humanizada primeiro."; geometria
  não salva também bloqueia; fotos pendentes, não). A foto sai do **Nano Banana 3 pela Interactions API**
  (`lib/maquete/gemini.ts`; modelo `gemini-nano-banana-3`, `GEMINI_MODELO_IMAGEM` opcional troca) com a planta
  com a seta do ponto de vista, a planta humanizada e as fotos de referência. As rotas `planta-humanizada` e
  `foto-ia` (`maxDuration = 300`) **não gravam nada**: só **Aceitar** no diálogo grava (upload com
  `ilustrativa=1`, que queima o aviso "Imagem ilustrativa" e nomeia o arquivo `ia-<uuid>`, `ehArquivoIlustrativo`);
  a foto entra com `origem: 'ia'` e o select de origem fica travado. **Ponto de vista** (`lib/maquete/ponto-de-vista.ts`,
  puro): `{ camera, alvo }` em metros da planta, **transitório** (fica no estado do editor, não vai em `dados`, não
  suja a maquete). Escolhe-se no botão "Escolher ponto de vista" **clicando e arrastando na planta 2D** (clique =
  câmera dentro do cômodo; arrasto = para onde olha; setas movem 0,1 m, Shift+setas giram 10°, Esc sai); sem escolha
  vale `pontoDeVistaPadrao` (`vista.ts`). O editor valida com `validarPontoDeVista` antes de chamar a rota, que
  recebe `{ maqueteId, comodoId, camera, alvo }`. A captura da vista 3D (`CapturaDaVista`, `capturaRef`) não existe mais.
- **Visual do visualizador**: parede em corte conforme o ângulo da câmera (`lib/maquete/corte.ts`, 1,0 m,
  com histerese de 0,15 m para não piscar); pisos por acabamento gerados em canvas em tempo de execução
  (sem arquivo em `public/`); móveis montados em peças (`lib/maquete/pecas-moveis.ts`, puro). Trocar por
  modelos GLB depois mexe só no renderizador (`components/maquete/Moveis.tsx`).
- **Mureta de varanda**: `Parede.mureta?: boolean` (opcional; ausente = automático). Regra em
  `lib/maquete/mureta.ts` (`ehMureta`, `muretasDoPavimento`): parede com cômodo `varanda` de um lado e nenhum
  cômodo do outro vira mureta (sala+varanda continua parede). Alvenaria 0,90 m (`ALTURA_MURETA`) + vidro até
  1,10 m (`ALTURA_GUARDA_CORPO`) com corrimão, em `components/maquete/Mureta.tsx`; fora do corte de parede,
  sem vão de porta/janela. No editor, o select "Mureta de varanda" (Automático/Sim/Não, `definirMureta`) vale
  para a parede selecionada; "Automático" remove a chave. Sem migration.
- **Piso por cômodo**: `Comodo.piso?: Acabamento` (opcional; ausente = automático por tipo, `acabamentoDoPiso`,
  que não muda: `externo` segue deck). `acabamentoDoComodo` (`lib/maquete/acabamentos.ts`) é o ponto único que o
  renderizador usa. Acabamento novo `grama` (textura em canvas, repetição 1,5 m, sem arquivo em `public/`). No
  editor, o select "Piso" do `PainelComodo` (`definirPiso`) lista Automático + os 5 acabamentos; "Automático"
  remove a chave, e trocar o tipo do cômodo não apaga a escolha. Sem migration (`dados` é jsonb; o zod recusa valor
  desconhecido).
- **Editor**: além de cômodos, cria, move e apaga parede, abertura e móvel (botões "+ Parede", "+ Porta",
  "+ Janela", "+ Móvel", "Excluir item"; setas e Delete no teclado).

### Modalidade: lançamento x pronto
`imoveis.modalidade` (migration 026; `lancamento` por padrão, então todo imóvel
antigo segue igual) separa **empreendimento** de **imóvel pronto / unidade
única**. É a mesma tabela, a mesma listagem `/imoveis/` (filtro "Lançamento /
Pronto" em `ImoveisFiltro`, que só aparece com as duas modalidades publicadas)
e a mesma rota `/imoveis/<slug>/`: **nenhuma URL nova**, layout por modalidade.

- Pronto usa colunas de valor único (`area_util`, `area_total`, `dormitorios`,
  `suites`, `banheiros`, `vagas`, `valor_venda`, `valor_condominio`, `valor_iptu`,
  `nome_condominio`, `andar`, `mobiliado`, `ano_construcao`) no lugar das faixas
  `*_min/_max`, e não tem tipologias, fase de obra, plantas, decorado nem
  realização. A página mostra a "Ficha do imóvel" (`fichaDoPronto`,
  `lib/imoveis/ficha.ts`) e "Outros imóveis". Ordem das seções: vídeo, fotos da
  unidade, descrição da unidade, fotos do condomínio, o condomínio, lazer,
  diferenciais, localização, CTA final, outros imóveis, FAQ.
- **Capa do pronto** (`imoveis.capa_origem`, migration 028): `unidade` (padrão,
  grupo `decorado`) ou `condominio` (grupo `empreendimento`), escolhida em "Foto
  de capa" nos dados gerais (`CamposPronto`). Se o grupo escolhido está vazio, cai
  para o outro. `capaDaPagina`/`capaDoCard` (`lib/imoveis/capa.ts`) e
  `grupoDaCapa`/`achatarGaleria` (`lib/imoveis/galeria.ts`) recebem a origem;
  lançamento a ignora.
- **Endereço exato só com `exibir_endereco`** (padrão `false`): sem ele, nem o
  texto nem o `q=` do mapa embutido levam o endereço — só bairro e cidade.
- Imóvel removido ou despublicado (ex.: vendido): `/imoveis/<slug>/` faz redirect
  permanente (308) para `/imoveis/` — nunca 404. Não é preciso cadastrar redirect
  por slug. Vale também para slug desconhecido ou malformado; a page e o
  `generateMetadata` chamam `permanentRedirect`, travado em
  `tests/unidade/imovel-removido-redirect.test.ts`.
- **Fase fixa**: pronto sempre tem `fase_id` = fase `pronto`. A action
  `salvarImovel` busca e grava (descartando o que o cliente mandar) e o trigger
  `imoveis_fase_pronto` da 026 garante no banco. A modalidade **não muda**
  depois de criada (a action recusa): trocar deixaria colunas da outra órfãs e
  mudaria o layout de uma URL já indexada.
- Validação: `imovelFormSchema` é `discriminatedUnion("modalidade")`; payload sem
  `modalidade` vale como `lancamento` (formato anterior). O editor monta o
  payload em `lib/imoveis/formulario.ts` e os blocos de campos vivem em
  `components/admin/imovel/` — `/admin/imoveis/novo` pergunta a modalidade antes.
- **Galerias do pronto** reaproveitam os grupos do banco, sem migration de grupo:
  `decorado` = **Fotos da unidade** (aparece primeiro no admin e na página) e
  `empreendimento` = **Fotos do condomínio**; planta/implantação não existem para
  pronto. A capa (hero, og:image, card) é a primeira foto da unidade, caindo para a
  do condomínio (`lib/imoveis/capa.ts`; `achatarGaleria(grupos, modalidade)` marca
  o `destaque` no grupo certo). `descricao_unidade` (migration 027, só pronto) é a
  "Descrição da unidade"; no pronto `descricao_completa` passa a ser a descrição do
  **condomínio**. Ordem da página: vídeo, fotos da unidade, descrição da unidade
  (texto + ficha), fotos do condomínio, o condomínio, localização, lazer,
  diferenciais, CTA, outros imóveis, FAQ. O hero mostra "Valor de venda" e, abaixo,
  condomínio e IPTU por mês (mesmo com o valor "sob consulta"). A ficha da descrição
  **não** repete condomínio nem IPTU (só o hero os mostra).
- Schema: pronto gera `Offer` simples com `valor_venda` (nunca `AggregateOffer`;
  `valor_a_partir_de` e tipologias são ignorados) e, **além do `Product`**,
  um nó `RealEstateListing` complementar (`montarRealEstateListingSchema`),
  também suprimido por `valor_sob_consulta`. Lançamento nunca emite o nó.

### Dados estruturados dos imóveis
A página de imóvel usa `@type: Product` com **`offers` obrigatório**: o Google
exige `offers`, `review` ou `aggregateRating`, imóvel não tem os dois últimos, e
`Product` sem nenhum deles é **erro crítico** no teste de resultados aprimorados
— não aviso. `RealEstateListing` é camada complementar (só em imóvel pronto), nunca substituição.

Tudo sai de `montarOfferSchema` (`lib/imoveis/schema.ts`), módulo puro travado
em `tests/unidade/imoveis-schema.test.ts`. `priceCurrency` é sempre `BRL`.

- `availability` vem da **fase de obra**, com o status na frente: `vendido` e
  `inativo` → `SoldOut`; `reservado` → `LimitedAvailability`; senão
  `pre_lancamento`/`lancamento`/`em_construcao` → `PreOrder` e `pronto` →
  `InStock`. Quem compra na planta não recebe a chave hoje — só imóvel entregue
  é `InStock`. Os slugs espelham os seeds de `imovel_fases` (migration 011).
- `AggregateOffer` **só quando há faixa real** (teto acima do piso); com um
  preço só, `Offer` simples. `lowPrice` igual a `highPrice` descreve uma faixa
  que não existe, e teto abaixo do piso reprova o rich result.
- `valor_sob_consulta` tem precedência sobre o valor, **igual à página**: nem
  hero, nem tabela de tipologias, nem barra fixa mostram preço. Então o JSON-LD
  também não mostra — nem o das tipologias. Marcação tem de representar o
  conteúdo visível, e publicar ali entregaria de graça, na SERP, o preço que o
  cadastro escondeu.
- Sem preço publicável a página cai para **`Residence`**, que descreve a mesma
  coisa e não exige oferta. `Product` inválido é pior que marcação nenhuma:
  põe em dúvida o resto da página. Efeito colateral: esse imóvel não gera rich
  result — para gerar, é preciso desligar `valor_sob_consulta`, que é decisão
  comercial, não técnica.
- `priceValidUntil` fica fora de propósito: não há regra de validade no
  cadastro, e data vencida derruba o rich result. Campo ausente > campo vencido.

### Inventário de JSON-LD por rota
Tudo sai de construtores puros em `lib/seo/` (travados em
`tests/unidade/seo-estruturados.test.ts`). O layout declara `#negocio`,
`#rafael` e `#website` (sem `SearchAction`: não há busca no site).

- `/financiamento/`, `/home_equity/`: Service (`areaServed` de `CIDADES_ATENDIDAS`
  via `areaServida`), BreadcrumbList e FAQPage. O FAQ visível e o JSON-LD saem do
  mesmo array em `lib/seo/faqs-landings.ts` — edite lá, nunca no JSX. Fecham com
  o bloco "Leia também" (3 posts mais recentes da categoria).
- `/consorcio/`: Service (`areaServed` via `areaServida`), BreadcrumbList e FAQPage (`FAQ_CONSORCIO`, mesma fonte do FAQ
  visível). Landing sem simulador: texto é **rascunho do dono**, sem administradora, percentual, taxa ou prazo de
  contemplação. Formulário de 3 etapas (`components/consorcio/LeadConsorcioModal.tsx`, origem `lp-consorcio`, RPC
  `criar_lead_consorcio`, migration 041). "Leia também" só renderiza se houver posts da categoria consórcio.
- `/sobre/`: BreadcrumbList + ProfilePage (`mainEntity` só referencia `#rafael`). `/blog/`: BreadcrumbList + ItemList (ordem exibida).
  `/imoveis/`: BreadcrumbList + ItemList. Artigo e imóvel: ver seções acima.
- Sitemap: posts (capa) e imóveis (capa + galerias) levam `images`.
- **`title.template` não foi adotado**: os sufixos das páginas divergem ("— Rafael
  Teixeira · Capital Imobiliário", "| Rafael Teixeira", "| RT Capital Imobiliário",
  artigo sem sufixo). Um template único mudaria o `<title>` final de várias.
- Rótulos de seção da página de imóvel são `<h2 class="eyebrow">` (regra
  `h2.eyebrow` em `lp.css` zera o estilo de h2).

### Robôs de IA e llms.txt
Decisão do dono (2026-11-10): **todos os robôs de IA liberados, inclusive os de treino**.
A lista vive em `lib/seo/robos-ia.ts` (busca, leitura sob demanda, treino) e `app/robots.ts` a
usa num grupo próprio, travado em `tests/unidade/robots.test.ts`. Armadilha: grupo com
user-agent específico **substitui** o `*` para aquele robô, por isso o `disallow: /admin` se
repete no grupo; restrição futura no `*` não vale para eles. Bloquear só o treino é mover
`ROBOS_IA_TREINO` para um grupo com `disallow: /`. O `/llms.txt` sai de `lib/seo/llms.ts`
(construtor puro, `tests/unidade/llms.test.ts`) via `app/llms.txt/route.ts`, com `revalidate`
de 1h; falha do Supabase omite artigos/imóveis em vez de responder 500.

### Simuladores
Financiamento (`/financiamento/`) e home equity (`/home_equity/`). O de
financiamento tem interruptor SAC/PRICE, com SAC como padrão.

As duas taxas **não estão em código**: vivem na tabela singleton
`parametros_simulador` (migration 013), editáveis em `/admin/parametros`.
`lib/queries/parametros.ts` lê com o cliente anon sem cookies e cai em
`TAXAS_PADRAO` se a leitura falhar — uma landing de captação não pode responder
500 por causa da tabela de configuração. As duas páginas têm `revalidate = 3600`;
sem ISR, a taxa lida em build time congelaria e a edição no admin nunca apareceria.

### Medição e anúncios
Consentimento **opt-out** (`lib/consentimento.ts`): as tags carregam na entrada e
param quando a pessoa recusa. Banner na primeira visita e link "Cookies e
privacidade" no rodapé para rever a escolha.

- **GA4** — ativo **só em produção**: GA4, Google Ads e Meta Pixel carregam apenas no host
  `rtcapitalimobiliario.com.br` (`ehHostDeProducao`, `lib/analytics/ambiente.ts`), porque o E2E
  roda nos previews e poluía os números. Relatório anterior à correção (dez/2026) precisa de
  filtro por nome do host.
- **Google Ads** — conversão `generate_lead` importada do GA4. Falta
  `NEXT_PUBLIC_GOOGLE_ADS_ID`, necessário só para remarketing e para a
  importação de conversão offline da Fase 2.
- **Meta Pixel** — **sem medição nenhuma**. Falta `NEXT_PUBLIC_META_PIXEL_ID`.
  Rodar campanha no Meta antes disso é pagar por tráfego sem sinal de retorno.

Todo evento passa por `rastrear()` em `lib/analytics/eventos.ts`, que traduz para
cada plataforma num lugar só e é no-op silencioso quando não há consentimento ou
IDs. Nenhuma tag carrega em `/admin` — `Tags` é montado só no layout do site.

Atribuição: `lib/utm.ts` captura na **entrada da sessão** (não no envio do
formulário, que era o bug antigo — quem navegava antes de converter perdia o
`gclid`) e guarda em sessionStorage. Inclui UTMs, `gclid`, `fbclid`, `wbraid`,
`gbraid` e referrer externo. Tudo vai no jsonb `utm` da tabela `leads`, sem
coluna nova.

Variáveis de ambiente da medição estão documentadas em `.env.local.example`.

### Fase 2, pendente
Meta Conversions API disparada da server action de lead, e importação de
conversão offline a partir do pipeline do CRM, casando o `gclid` já capturado —
é o que permite otimizar por contrato assinado em vez de formulário preenchido.

A CAPI ainda exige **revisar** `TEXTO_CONSENTIMENTO` em `lib/legal.ts`: ele cobre
instituições financeiras parceiras e o WhatsApp, e a Meta (CAPI) não é nenhuma
das duas. Revise antes de a CAPI existir, para o texto não descrever algo que ainda
não acontece, e siga a regra de nova versão de aceite (ver "WhatsApp").

### Domínio
O apex é o canônico; `www` redireciona 308 para ele. Isso é configuração de
domínio **na Vercel, não em código**. Não crie redirect www→apex no
`next.config.ts`: é redundante e, se a Vercel um dia apontar ao contrário, vira
loop infinito.

## Design
Direção: "Minimalismo Exagerado". Paleta preto quente + bronze-dourado.

Tipografia que o layout de fato carrega: Libre Caslon Display (`--display`),
Libre Caslon Text (`--texto`), Archivo (`--sans`), IBM Plex Mono (`--mono`).
O admin carrega ainda Geologica (`--geologica`), usada só na soma de valores do
cabeçalho das colunas do CRM.
Fontes hospedadas em `app/fonts/` via `next/font/local` (woff2 latin em `app/fonts/arquivos/`); os 3 root layouts importam de lá.
Cores: `--jade`, `--bronze`, `--ouro`, `--abissal`, `--marfim`, `--areia`, `--tinta`,
`--branco`, `--erro`, `--aviso` (`#b8860b`, amarelo-ouro só do admin: contorno de
lembrete vencendo; ≥3:1 sobre branco como elemento não textual, **nunca em texto**).
`--ouro` (`#B8904A`): cor exclusiva do botão principal (`.cta`) no site, texto sempre
em `--abissal` (branco reprova contraste); hover clareia para `--ouro-hover`
(`#C49A55`); o banner de consentimento mantém o jade.

## Categorias do blog
Financiamento, Home Equity, Consórcio, Imóveis.

## Documentos de referência
- `docs/carousel-spec.md`: usar sempre que for criada uma página com galeria de imagens.
- `docs/modelo-artigo.md`: formato de frontmatter aceito pela importação de `.md`
  no admin. É contrato de código (`lib/blog/frontmatter.ts`), não doc solta.
- `docs/crm-spec.md`: especificação do módulo de CRM. Os comentários do código
  citam seções dela por número — ao mudar comportamento do CRM, confira se a
  seção citada continua descrevendo o que o código faz.

## Armadilhas já pagas
- Variável `NEXT_PUBLIC_*` é embutida em **build time**: alterá-la na Vercel
  **exige redeploy**; salvar não basta.
- Um `UPDATE` que não casa com nenhuma linha é sucesso no Postgres (`error`
  nulo, zero linhas). Confira o retorno com `.select()` antes de dizer "salvo".
- As taxas são guardadas em **decimal** (0.115), não em percentual (11.5).
  Converter apenas por `lib/parametros/taxa.ts` — errar isso não gera erro
  nenhum e faz a parcela sair ~100x errada.
- `lastModified` das páginas fixas do sitemap é mapa mantido à mão. Nunca
  `new Date()`: faria toda página parecer alterada em todo deploy.
- Toda rota indexável emite `alternates.canonical` **auto-referenciada, relativa
  e com barra final** — a barra acompanha o `trailingSlash: true`, senão a
  canonical aponta para a URL que redireciona em vez da final. Canonical
  condicional é armadilha: o `alternates` do artigo saía de um ternário sobre
  `posts.canonical_url`, coluna opcional que só os posts migrados do site antigo
  têm preenchida, e por isso 3 dos 6 artigos eram servidos **sem canonical
  nenhuma** — o Google escolheu a dele e reportou "Cópia — Google escolheu
  canônica diferente". Agora passa por `canonicalDoArtigo`
  (`lib/blog/blog.ts`), que nunca devolve vazio, travada em
  `tests/unidade/blog-canonical.test.ts`. Nada avisa quando isso quebra: a
  página renderiza perfeita, só o `<head>` fica mudo.
- As entidades JSON-LD `#negocio` e `#rafael` são declaradas **uma única vez**,
  no layout, a partir de `lib/seo/negocio.ts`. Não redeclare em página, ou
  voltam as entidades conflitantes.
- O `image` do BlogPosting concatenava `SITE_URL` com a capa, que já é URL
  absoluta do Supabase: saía `https://rtcapitalimobiliario.com.brhttps://...`
  em todo artigo com capa. O JSON-LD do artigo agora vem de `montarJsonLdArtigo`
  (`lib/blog/json-ld.ts`), travado em `tests/unidade/blog-json-ld.test.ts`.
  Toda URL que pode vir absoluta ou relativa passa por `urlAbsoluta`
  (`lib/og.ts`), nunca por concatenação com `SITE_URL`.
- Formatar data em qualquer componente que renderiza no servidor exige `timeZone: "America/Sao_Paulo"` (o servidor é UTC): use `formatarData` de `lib/crm/tempo.ts`. Sem isso o texto do SSR difere do hidratado e dá React #418 — foi o caso de `/admin/parametros`.
- Build no Windows falhando com `spawn UNKNOWN` na geração de páginas: é
  processo `node` órfão. Encerre os `node` pendentes e apague `.next`.
- Data que **volta do banco** não passa em `z.string().datetime()`: o PostgREST
  serializa `timestamptz` com deslocamento (`...+00:00`), e o zod 4 só aceita o
  sufixo `Z` por padrão. Use `datetime({ offset: true })` nesses campos. Campo
  que nasce de `toISOString()` no cliente é o caso oposto e não precisa disso.
  Um campo opcional nessa situação passa despercebido pela suíte inteira se
  nenhum teste o preencher — foi o que deixou o arraste do CRM quebrado.
- Editar um arquivo `"use server"` invalida os IDs de Server Action: as abas já
  abertas quebram na próxima action com `UnrecognizedActionError`. É hard reload,
  não regressão. Mas **dois `next dev` do mesmo projeto** compartilham o mesmo
  `.next` e fazem isso voltar sozinho — rode só um servidor.
- Arquivo em `public/` **não entra no bundle da função serverless** da Vercel:
  ele é publicado na CDN, não no filesystem do lambda. Um
  `readFile(process.cwd() + "/public/algo")` funciona no `next dev` e falha em
  produção com ENOENT. Foi assim que todo upload de imagem do admin quebrou em
  produção. Asset que o servidor precisa ler vai embutido no bundle (base64 num
  módulo), não lido do disco.
- `catch` que não registra a exceção transforma bug de 5 minutos em
  investigação de hora. O `catch` mudo de `enviarImagem` devolvia "Não foi
  possível processar a imagem." e não deixava **nada** no log da Vercel — sem
  causa, sem stack, sem pista. Sempre `console.error` antes de converter
  exceção em mensagem amigável.
- Texto acentuado num SVG rasterizado pelo `sharp` sai corrompido se o buffer
  não for montado como UTF-8 explícito: a primeira versão de `marca-dagua.png`
  ficou com "CAPITAL TMOBILIARIO" — e ninguém percebe olhando o código, só
  abrindo o PNG. Escreva acento como entidade numérica (`&#193;`) no SVG e
  **confira o PNG gerado sobre fundo escuro** antes de commitar.
- `DndContext` do dnd-kit precisa de `id` fixo quando a página é renderizada no
  servidor: sem ele o `aria-describedby` dos itens vem de um contador de módulo
  que diverge entre servidor e cliente e quebra a hidratação.
- Build da Vercel quebrou em `next/font/google` (`Cannot read properties of null (reading '1')`): o Google passou a devolver URLs de fonte sem extensão às máquinas de build. Por isso as fontes são locais. Peso novo exige baixar o woff2 `latin` para `app/fonts/arquivos/` e declarar em `app/fonts/index.ts` — nunca volte ao `next/font/google`.
- **Replay do zero das migrations.** `posts.rotulo` e `posts.cta_pagina` foram criadas à mão em
  produção, antes das migrations, e nenhuma migration as criava: a 040 quebrava num banco novo
  (`column cta_pagina does not exist`). A 040 ganhou `add column if not exists` das duas (no-op em
  produção, onde ela já está registrada). Objeto criado à mão em produção sem migration quebra o
  job `qualidade-banco`: ponha a migration, não só o SQL Editor.
- Estas quatro decisões de estrutura **parecem** desvio da convenção do Next e
  não são — não as "conserte":
  1. **Não existe `app/layout.tsx`.** São dois root layouts,
     `app/(site)/layout.tsx` e `app/admin/layout.tsx`. Criar um layout raiz
     obrigaria o admin a herdar nav, rodapé e design system do site. É essa
     ausência que exige o `app/global-not-found.tsx` (flag
     `experimental.globalNotFound`) para a URL que não casa com rota nenhuma.
  2. **`app/actions/` fica sem underscore.** A convenção de pasta privada
     (`_actions`) existe, mas a pasta já não é roteável (não tem `page` nem
     `route`) e `actions` não é nome reservado. Renomear custaria ~20 imports
     e 4 documentos por ganho estilístico.
  3. **`middleware.ts` não vira `proxy.ts`** enquanto o projeto estiver no
     Next 15. `proxy.ts` é convenção do Next 16 — antes disso, quebra.
  4. **A nav usa `<a>`, não `<Link>`.** É medição, não descuido:
     `gtag('config')` roda uma vez por carga de página e é ele quem manda o
     `page_view`. Com navegação client-side o GA4 contaria só a primeira
     página de cada sessão, e a conversão `generate_lead` do Google Ads é
     importada dali. A regra `@next/next/no-html-link-for-pages` está
     desligada no `eslint.config.mjs` por causa disso; para religar, primeiro
     dispare `page_view` a cada mudança de rota em `lib/analytics/eventos.ts`.
- **Endurecimento do banco (migration 042).** Função em `public` sempre com
  `set search_path = public, pg_temp`. RPC nova do admin precisa de `grant execute
  ... to authenticated` explícito e `revoke execute ... from public, anon` na
  própria migration (o padrão global de PUBLIC não se remove por schema; os
  privilégios padrão da 042 só fecham `anon` e tabelas novas). `anon` só tem
  SELECT nas tabelas de conteúdo (nunca devolva escrita/TRUNCATE). Os buckets
  públicos `blog-images` e `imovel-images` **não têm** policy de SELECT público:
  a URL pública continua servindo, mas listar/baixar via API é só admin.
- **Policy sem `to authenticated` vale para o anônimo.** `create policy` sem
  `to <papel>` vale para `public`, que inclui `anon` — a chave pública que vai
  no navegador de todo visitante. Somado ao grant padrão do Supabase para
  `anon` nas tabelas do schema public, a `leads_visiveis` (que libera
  `corretor_id is null`) deixava qualquer visitante ler, alterar e apagar leads
  sem responsável, com CPF e dados financeiros. Corrigido na 031: o `anon` não
  tem privilégio em tabela nem view do CRM e toda policy do CRM é `to
  authenticated` (travado em `tests/unidade/crm-sem-acesso-anonimo.test.ts`).
  Tabela nova de CRM: policy com `to authenticated` **e** `revoke all ... from
  anon`. O formulário do site grava pela service role e não precisa do anon.
  Em **função**, `revoke ... from anon` não basta: o execute padrão é de
  `PUBLIC` (acl `=X/postgres`) e o anon o herda — revogue `from public` (a 032
  fez isso em `mover_lead_crm`, `registrar_interacao_crm`, `definir_tags_lead`).
- **Escrita de conteúdo é só para admin, nas duas camadas.** Policy de escrita
  usa `public.eh_admin()` (migration 020), **nunca** `auth.role() =
  'authenticated'`: esta última deixa qualquer corretor logado apagar posts,
  imóveis e imagens. Policy nova de escrita sem `eh_admin()` é regressão. Na
  aplicação, o ponto único da checagem é `exigirAdmin()` em `lib/admin/auth.ts`
  (toda action de `admin-posts`, `admin-imoveis` e `admin-parametros` começa
  por ele; as páginas usam `garantirAdminOuRedirecionar()` nos layouts de
  `posts/`, `imoveis/` e `parametros/`). As ações do CRM seguem a RLS do CRM.
- **`profiles.role` nunca pode ser atualizável pelo próprio usuário.**
  `profiles_update_own` filtra a *linha*, não a *coluna*: sem revogar o
  privilégio de coluna, qualquer logado fazia `update profiles set role =
  'admin'` e passava em `eh_admin()` e em toda policy. A 020 deixa só
  `full_name, phone, avatar_url, creci` com UPDATE. Coluna nova em `profiles`
  nasce **sem** grant — conceda explicitamente só se for editável pelo dono.
- Coleção filha gravada em várias chamadas (apagar, depois inserir/atualizar)
  deixa a lista pela metade se uma falhar. Tipologias, diferenciais, FAQs,
  imagens do imóvel e tags do lead vão por RPC `security invoker` (migration
  021), uma transação por coleção.
- A tabela `supabase_migrations.schema_migrations` tinha versões por timestamp (apply
  via MCP) e não listava as migrations aplicadas à mão; a `018b` existia só em
  produção (hoje `0181_*`). Versão ausente ali = `db push` reexecuta o arquivo.
- **Cabeçalhos HTTP e CSP.** Os cabeçalhos de segurança (nosniff, Referrer-Policy,
  Permissions-Policy, `X-Frame-Options: DENY`, HSTS com `includeSubDomains` e sem `preload`) e
  `poweredByHeader: false` vivem em `next.config.ts` (`headers()`, travado em
  `tests/unidade/next-config-headers.test.ts`). A CSP é montada em `lib/seguranca/csp.ts` e hoje
  sai como **`Content-Security-Policy-Report-Only`**: para ativar, depois de preview e produção
  sem violações no console, troque `MODO_CSP` para `"enforce"` (muda o nome do cabeçalho e acrescenta
  `upgrade-insecure-requests`, que **só** existe no modo enforce: em Report-Only o navegador a ignora e
  loga erro de console em toda página). `img-src` é `'self' data: blob: https:` (o admin aceita URL
  externa de imagem; não dá para enumerar). `https://vercel.live` entra em script/frame/connect **só**
  no build de preview (`VERCEL_ENV === "preview"`), nunca em produção. Toda origem nova de terceiros
  (tag, embed, CDN) entra **nesse arquivo**. O zod roda com `jitless` (`lib/validations/zod-config.ts`,
  importado por `lead.ts`): o JIT sonda `new Function` e a CSP sem `'unsafe-eval'` registraria violação
  de `eval` nos formulários. `'unsafe-inline'` em
  `script-src` é deliberado (nonce tornaria toda página dinâmica e mataria ISR/estáticas). Não há
  `report-uri`: não existe rota de relatório.
- **JSON-LD sempre por `jsonLdSeguro`** (`lib/seo/json-ld-seguro.ts`), nunca `JSON.stringify` cru em
  `dangerouslySetInnerHTML`: título/FAQ do banco com `</script>` fecharia a tag. Travado por
  varredura de código em `tests/unidade/json-ld-seguro.test.ts`; script JSON-LD novo entra na lista.
- **Envelope do lead público** (`lib/validations/lead-envelope.ts`, usado por `criarLead`): `tipo`
  desconhecido vira erro amigável (nunca 500); `paginaUrl` só é gravada como caminho+query de URL do
  próprio site (produção, `*.vercel.app`, localhost), até 500 caracteres, senão vazia; `utm` só
  mantém as chaves que `lib/utm.ts` captura, com texto de até 200 caracteres. Todo schema de
  `lib/validations/lead.ts` tem `.max()`: o `bodySizeLimit` de 5mb é do upload do admin, o limite
  real da action anônima é o schema.
- **Policy nova de CRM** usa `to authenticated` **e** `public.eh_membro_crm()` (migration 039); `auth.role() = 'authenticated'` deixa entrar conta sem perfil.
- `eslint .` tem de sair com zero erro e zero aviso — é assim que a suíte está
  hoje. Regra desligada exige comentário com o motivo e a condição de voltar,
  no próprio `eslint.config.mjs`. Não silencie aviso sem justificar.

## Como trabalhar comigo neste projeto

Toda melhoria ou ajuste segue cinco etapas, cada uma com seu modelo:

1. **Planejar — Opus 5.5.** Levantamento, decisões de arquitetura, especificação.
2. **Desenvolver — subagente Sonnet 5.5.** A implementação derivada do plano.
3. **Publicar a branch.** PR aberto e deploy de preview da Vercel verde.
4. **Testar — novo subagente Sonnet 5.5.** Roda `npm run e2e` contra a URL do deploy da
   branch (`E2E_BASE_URL=<deploy>`), com as skills `playwright-e2e` e
   `superpowers:test-driven-development`, e salva o relatório em `tests/functional-tests/`.
5. **Validar — Opus 5.5.** Revisa o relatório; só com veredito APROVADO faz o merge em `Preview`.

Segurança dos testes: todo deploy usa o MESMO banco de produção, então a suíte é somente
leitura (nada de excluir, mover lead, publicar, salvar ou enviar formulário público) — política
completa em `tests/functional-tests/README.md`. Os specs de admin precisam de um usuário de QA
dedicado em `.env.e2e.local` (modelo: `.env.e2e.local.example`); sem ele são pulados.

Para qualquer diretiva de design, carregar **sempre** as duas skills: `frontend-design`
(web design) e `ui-ux-pro-max`.

## REGRAS INVIOLÁVEIS
1. Nenhum slug de URL pode mudar. As URLs atuais são a base do SEO.
2. Nenhum texto de artigo pode ser reescrito. Conteúdo migra idêntico.
3. SUPABASE_SERVICE_ROLE_KEY nunca pode aparecer em código de cliente.
4. Toda página indexável precisa de metadata (title, description, canonical).
5. Não crie páginas novas nem remova páginas existentes sem eu pedir.

## URLs que precisam continuar existindo
Herança do site antigo, base do SEO:
- /
- /financiamento/
- /home_equity/
- /sobre.html  (vira /sobre/ com redirect permanente)
- /blog/
- /blog/home-equity-empresario-capital-de-giro/
- /blog/home-equity-o-que-e-como-funciona/
- /blog/melhor-taxa-financiamento-imobiliario-bancos/

Criadas depois, também não podem quebrar (linkadas no rodapé e citadas em
documento legal): `/politica-de-privacidade/` e `/termos-de-uso/`.

O inventário completo de URLs é o `app/sitemap.ts`.
Slugs de imóvel (`/imoveis/<slug>/`) são cobertos pela regra de redirect 308 para `/imoveis/` quando o imóvel é removido ou despublicado (ver "Modalidade").
