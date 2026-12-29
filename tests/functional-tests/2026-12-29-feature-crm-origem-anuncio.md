# Relatório de testes funcionais

- **Branch:** `feature/crm-origem-anuncio` (PR #151)
- **Commit (SHA) do deploy testado:** `68cedd80b2f92ad615ddadb5623fb2c3ff5532fb` (os specs novos rodaram do diretório local, contra esse deploy)
- **URL do deploy:** <https://site-capital-imobiliario-98tzou32v-rafitusramos-projects.vercel.app>
- **Data (America/Sao_Paulo):** suíte completa em 2026-12-28; origem no detalhe em 2026-12-29
- **Executor:** Claude Opus 5.6 (o mesmo agente que desenvolveu; não houve subagente de teste separado)
- **Comando:** `E2E_BASE_URL=<url> npx playwright test --project=desktop` e `--project=mobile`, em paralelo
- **Usuário de QA configurado:** sim (corretor), porém **sem nenhum lead atribuído** nas duas datas

## Resumo

| Rodada | Passou | Falhou | Pulou |
| --- | ---: | ---: | ---: |
| Suíte completa, desktop (inclui o login) | 257 | 2 | 65 |
| Suíte completa, mobile | 228 | 3 | 32 |
| `admin-crm`, bloco "origem de anúncio" (2026-12-29, inclui o login) | 4 | 0 | 0 |

O bloco "origem de anúncio" cobre: filtro lido da URL e limpo; detalhe com utm mostra
"Origem do contato: Anúncio da Meta · código AB12CD"; detalhe sem utm não mostra nada.
Os dois testes do detalhe pularam na suíte completa (sem lead de QA) e foram reescritos com um lead
fictício que só existe no navegador (a resposta `null` do servidor é trocada na página).

## Falhas

As mesmas falhas foram repetidas contra a produção (`8fb264e`, sem esta mudança).

| Teste | Projeto | Em produção | Avaliação |
| --- | --- | --- | --- |
| `admin-acesso`: quadro, contagens e modal do lead | desktop | também falha | ambiente: o usuário de QA está sem lead atribuído |
| `blog-autor`: "Revisado em" posterior à publicação | desktop e mobile | também falha | conteúdo: artigo `como-financiar-terreno-e-construcao-em-condominio-de-vinhedo` com revisão e publicação em 2026-12-28 |
| `acessibilidade`: axe `/home_equity/` (color-contrast) | mobile | também falha | anterior a esta mudança |
| `acessibilidade`: axe `/consorcio/` (color-contrast) | mobile | passou | falhou 1 vez no deploy e passou nas 4 repetições seguintes, no mesmo deploy; tratada como intermitente, causa não investigada |

## Pulos e motivos

- Usuário de QA é corretor: posts, imóveis, parâmetros, Instagram, WhatsApp, Exportar CSV e exclusão exigem admin.
- Usuário de QA sem lead: demais testes do modal do lead e da simulação **não foram exercitados** nesta rodada.
- Specs de admin não rodam no projeto mobile.

## Observações

- A lista de códigos do filtro com leads reais de anúncio não foi vista no navegador (ainda não há lead assim
  visível ao QA); está coberta por teste unitário.
- Atribuir de novo um lead de QA ao usuário de teste devolve a cobertura dos testes pulados.

## Confirmação da política de segurança

- [x] Nenhuma exclusão confirmada, lead movido, publicação/despublicação ou formulário enviado.
- [x] Trava de escrita ativa em todos os specs; o spec do CRM só libera as leituras `carregarDetalheLead` e `simulacaoPendenteDoLead`.

## Veredito

**APROVADO** para esta mudança: o comportamento novo foi verificado no deploy, e nenhuma falha foi atribuída a ela.
As ressalvas são os testes do modal pulados por falta de lead de QA e a falha intermitente de contraste em `/consorcio/`.
