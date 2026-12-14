# Relatório de testes funcionais

- **Branch:** `feature/testes-unidade`
- **Commit (SHA):** `ed98a15ae86d1c5326dc1b89e7b4827209dae860`
- **URL do deploy:** <https://site-capital-imobiliario-j21gm2244-rafitusramos-projects.vercel.app>
- **Data/hora (America/Sao_Paulo):** 2026-12-14 02:20
- **Executor:** Opus 5.5 (sessão principal), rodando a suíte direto: os três subagentes testadores travaram (watchdog de 10 min sem progresso) sem gerar relatório.
- **Comando:** `E2E_BASE_URL=<url> npx playwright test --reporter=line,json --timeout=60000`
- **Usuário de QA configurado:** sim (conta admin)

## Resumo

| Spec | Passou | Falhou | Pulou |
| --- | ---: | ---: | ---: |
| auth.setup.ts | 1 | 0 | 0 |
| admin-acesso | 5 | 0 | 0 |
| admin-crm-simulacao | 7 | 0 | 1 |
| admin-crm | 11 | 0 | 0 |
| admin-editor | 5 | 0 | 0 |
| admin-listas | 11 | 0 | 0 |
| admin-parametros | 2 | 0 | 0 |
| admin-simulacao-pdf | 1 | 0 | 0 |
| admin-simulacao-rota | 3 | 0 | 0 |
| banco-endurecimento | 6 | 0 | 6 |
| blog-autor | 15 | 0 | 1 |
| blog-tabelas | 4 | 0 | 0 |
| consorcio | 22 | 0 | 0 |
| cta-ouro | 10 | 0 | 0 |
| desempenho-imagens | 20 | 0 | 0 |
| fotos-card-consorcio | 20 | 0 | 0 |
| imoveis-listagem | 4 | 0 | 0 |
| imoveis-redirect | 4 | 0 | 0 |
| imovel-pagina | 10 | 0 | 0 |
| instagram-dm | 52 | 2 | 0 |
| landings | 48 | 0 | 0 |
| legal | 10 | 0 | 0 |
| redirects-legados | 88 | 0 | 0 |
| robos-ia | 26 | 0 | 0 |
| seguranca-http | 56 | 0 | 8 |
| seo | 40 | 0 | 0 |
| whatsapp-config | 4 | 0 | 0 |
| whatsapp-consentimento | 12 | 0 | 0 |
| **Total** | 497 | 2 | 16 |

## Falhas

`instagram-dm.spec.ts:228` — "sugestões de palavras já usadas: listbox, ArrowDown+Enter e Escape" (desktop e mobile). Esperado chip com /simular/i, obtido "SIMULA". **Defeito do teste, não do código:** o spec pega a primeira palavra cadastrada ("simular"), digita as 2 primeiras letras e aceita a primeira sugestão; em produção existe também a palavra "simula", que vem antes na lista. Depende do dado real do Instagram e não tem relação com este PR (que não toca em `lib/instagram` nem em `app/admin/instagram`). Trace e screenshot em `tests/functional-tests/.artefatos/instagram-dm-Instagram-DM--9ed25-*`.

## Pulos e motivos

| Qtde | Spec: motivo |
| --- | --- |
| 1 | admin-crm-simulacao: nenhum lead em home equity: bloco não verificável com dado real |
| 4 | banco-endurecimento: NEXT_PUBLIC_SUPABASE_URL/ANON_KEY ausentes em .env.local |
| 2 | banco-endurecimento: admin só roda no projeto desktop |
| 1 | blog-autor: admin só roda no projeto desktop |
| 8 | seguranca-http: admin só no projeto desktop |

## Observações

Os pulos por "NEXT_PUBLIC_SUPABASE_URL/ANON_KEY ausentes" são do spec de endurecimento do banco, que precisa de `.env.local` no worktree; o mesmo pulo existe em `main`. A falha do Instagram aparece idêntica nos PRs #131 e #132, o que reforça que é do spec.

## Confirmação da política de segurança

- [x] Nenhuma exclusão confirmada, lead movido, publicação/despublicação ou formulário enviado.
- [x] Nenhuma Server Action registrada pela fixture `acoesServidor` como disparada.

## Veredito

**APROVADO** — 497 passaram, incluindo todo o CRM (tags, detalhe de origem) que teve código alterado; as 2 falhas são o teste frágil do Instagram, alheio ao PR.
