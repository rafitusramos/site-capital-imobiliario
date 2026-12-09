# Relatório de testes funcionais

- **Branch:** `hot-fix/ws-audit` (PR #124)
- **Commit (SHA):** `bc0425ed54faebbb7e53337feb1e94e62f4c9051`
- **URL do deploy:** <https://site-capital-imobiliario-uz8bayi0r-rafitusramos-projects.vercel.app>
- **Data/hora (America/Sao_Paulo):** 2026-12-08 22:35
- **Executor:** subagente Sonnet 5.5 (etapa 4), skill `playwright-e2e`
- **Comando:** `E2E_BASE_URL=https://site-capital-imobiliario-uz8bayi0r-rafitusramos-projects.vercel.app npm run e2e`
- **Usuário de QA configurado:** sim (`setup` autenticou em 10,8 s; specs de admin rodaram)

Mudança testada: apenas dependências (`puppeteer-core` 25.16.0 -> 25.19.0, que traz `ws` 8.23.1 / GHSA-37g9-w4hg-h9qr; lockfile: `@puppeteer/browsers`, `devtools-protocol`, `webdriver-bidi-protocol`, `yargs`). `@sparticuz/chromium` segue 153.0.0. Único consumidor em runtime: `lib/simulacao/pdf.ts`.

## Totais

| Projeto | Passou | Falhou | Pulou | Flaky |
| --- | ---: | ---: | ---: | ---: |
| setup | 1 | 0 | 0 | 0 |
| desktop | 237 | 0 | 1 | 0 |
| mobile | 189 | 0 | 3 | 0 |
| **Total** | **427** | **0** | **4** | **0** |

Duração: 4,1 min.

## Resumo por spec

| Spec | Projeto | Passou | Falhou | Pulou |
| --- | --- | ---: | ---: | ---: |
| admin-acesso | desktop | 5 | 0 | 0 |
| admin-crm | desktop | 11 | 0 | 0 |
| admin-crm-simulacao | desktop | 7 | 0 | 1 |
| admin-editor | desktop | 5 | 0 | 0 |
| admin-listas | desktop | 11 | 0 | 0 |
| admin-parametros | desktop | 2 | 0 | 0 |
| admin-simulacao-pdf | desktop | 1 | 0 | 0 |
| admin-simulacao-rota | desktop | 3 | 0 | 0 |
| banco-endurecimento | desktop | 6 | 0 | 0 |
| blog-autor | desktop | 8 | 0 | 0 |
| blog-tabelas | desktop | 2 | 0 | 0 |
| consorcio | desktop | 11 | 0 | 0 |
| cta-ouro | desktop | 5 | 0 | 0 |
| desempenho-imagens | desktop | 10 | 0 | 0 |
| imoveis-listagem | desktop | 2 | 0 | 0 |
| imoveis-redirect | desktop | 2 | 0 | 0 |
| imovel-pagina | desktop | 5 | 0 | 0 |
| instagram-dm | desktop | 27 | 0 | 0 |
| landings | desktop | 24 | 0 | 0 |
| legal | desktop | 5 | 0 | 0 |
| redirects-legados | desktop | 44 | 0 | 0 |
| robos-ia | desktop | 13 | 0 | 0 |
| seo | desktop | 20 | 0 | 0 |
| whatsapp-config | desktop | 2 | 0 | 0 |
| whatsapp-consentimento | desktop | 6 | 0 | 0 |
| banco-endurecimento | mobile | 4 | 0 | 2 |
| blog-autor | mobile | 7 | 0 | 1 |
| blog-tabelas | mobile | 2 | 0 | 0 |
| consorcio | mobile | 11 | 0 | 0 |
| cta-ouro | mobile | 5 | 0 | 0 |
| desempenho-imagens | mobile | 10 | 0 | 0 |
| imoveis-listagem | mobile | 2 | 0 | 0 |
| imoveis-redirect | mobile | 2 | 0 | 0 |
| imovel-pagina | mobile | 5 | 0 | 0 |
| instagram-dm | mobile | 27 | 0 | 0 |
| landings | mobile | 24 | 0 | 0 |
| legal | mobile | 5 | 0 | 0 |
| redirects-legados | mobile | 44 | 0 | 0 |
| robos-ia | mobile | 13 | 0 | 0 |
| seo | mobile | 20 | 0 | 0 |
| whatsapp-config | mobile | 2 | 0 | 0 |
| whatsapp-consentimento | mobile | 6 | 0 | 0 |
| auth.setup.ts | setup | 1 | 0 | 0 |

## Spec do PDF da simulação (foco do PR)

`tests/e2e/admin-simulacao-pdf.spec.ts` — **rodou (não foi pulado) e passou** (desktop, 9,6 s):
`POST /api/admin/crm/simulacao/ (ação previa) autenticado › gera um PDF válido para um lead de financiamento`.

O que ele faz e afirma:
- Abre `/admin/crm/financiamento/`, abre o modal de um lead de financiamento já existente (só leitura) e captura o `leadId` da Server Action de leitura. Nenhum lead é criado, movido ou alterado.
- Chama a rota real no deploy com a ação **`previa`** (gera e devolve o PDF; não grava nem envia e-mail, conforme docs/crm-spec.md §3.7) usando números fictícios.
- Asserções: status HTTP 200; `content-type` contém `application/pdf`; os 5 primeiros bytes do corpo são `%PDF-`; tamanho do corpo > 5.000 bytes. **Não** confere número de páginas nem texto do PDF.
- Conclusão: a geração com `puppeteer-core` 25.19.0 + `@sparticuz/chromium` 153.0.0 no runtime da Vercel funciona (Chromium sobe, CDP/ws conecta, PDF é renderizado e devolvido). Não houve regressão de CDP entre as versões.

Specs vizinhos que também exercitam a rota e passaram: `admin-simulacao-rota` (3) e `admin-crm-simulacao` (7).

## Falhas

_Nenhuma._

## Pulos e motivos

| Teste | Projeto | Motivo |
| --- | --- | --- |
| admin-crm-simulacao › lead de home equity não tem 'Simulações' nem 'Anexar simulação' | desktop | sem lead em home equity no CRM ("nenhum lead em home equity: bloco não verificável com dado real"). Não relacionado ao PR; nenhum dado foi criado para forçar o teste. |
| banco-endurecimento › (e) /admin/posts/ carrega a lista | mobile | "admin só roda no projeto desktop" (o equivalente desktop passou). |
| banco-endurecimento › (e) /admin/imoveis/ lista e o editor mostra a galeria (sem salvar) | mobile | idem. |
| blog-autor › admin: campo Revisado em › editor de post tem o campo e o texto de ajuda | mobile | idem (o equivalente desktop passou). |

## Observações

- Nenhum flaky e nenhuma retentativa. Ruído de terceiros no console não derrubou nenhum teste de SEO.
- A execução deixou a pasta `test-results/` (screenshots `palavras-chips-*.png`) não rastreada na raiz do repositório; é artefato da rodada, não foi commitada nem alterada.
- Lacuna de cobertura: o spec do PDF valida bytes/tipo/tamanho, não o conteúdo nem a contagem de páginas. Para este PR (troca de cliente CDP) isso basta para detectar quebra de geração.

## Confirmação da política de segurança

- [x] Nenhuma exclusão confirmada, lead movido, publicação/despublicação ou formulário enviado.
- [x] Nenhuma Server Action registrada pela fixture `acoesServidor` como disparada (nenhum teste falhou por isso; a ação do PDF foi apenas `previa`, sem `anexar`/`enviar`).

## Veredito

Veredito: APROVADO — 427 passaram, 0 falharam, 0 flaky, 4 pulos sem relação com o PR; o spec de PDF rodou e passou (200, application/pdf, `%PDF-`, >5 KB), então a atualização do puppeteer-core com o Chromium 153.0.0 não quebrou a geração da simulação.
