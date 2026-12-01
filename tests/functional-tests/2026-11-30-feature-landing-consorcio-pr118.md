# Relatório de testes funcionais — feature/landing-consorcio (PR #118)

- **Branch:** `feature/landing-consorcio`
- **Commit (SHA):** `8c3c73e` (HEAD da branch no momento dos testes)
- **URL do deploy:** <https://site-capital-imobiliario-git-featu-e6739f-rafitusramos-projects.vercel.app>
- **Data/hora (America/Sao_Paulo):** 2026-11-30
- **Executor:** subagente Sonnet 5.5, skills `playwright-e2e` e `superpowers:test-driven-development`
- **Comando:** `E2E_BASE_URL=<url> npx playwright test <arquivos> --workers=3 --reporter=line`, em 4 blocos (projeto `desktop`)
- **Usuário de QA configurado:** sim (`.env.e2e.local` presente no worktree, ignorado pelo git)

## O que mudou

Nova landing `/consorcio/` (hero, "para quem é", "como funciona", comparativo consórcio x financiamento, compromissos, FAQ de 8 perguntas e CTA final), com modal de lead em 3 etapas (`components/consorcio/LeadConsorcioModal.tsx`, sobre o `LeadFormShell`), JSON-LD (Service, BreadcrumbList, FAQPage), entrada "Consórcio" no menu "Soluções de Crédito", `/consorcio/` no sitemap e no llms.txt, e o card da home virou link. RPC `criar_lead_consorcio` na migration 041 (ainda não aplicada; por isso o envio do formulário não foi exercitado).

## Resumo

| Bloco | Specs | Passou | Falhou | Pulou |
| --- | --- | ---: | ---: | ---: |
| 1. consorcio, landings, seo, robos-ia | `consorcio`, `landings`, `seo`, `robos-ia` | 131 | 0 | 0 |
| 2. blog e imóveis | `blog-autor`, `blog-tabelas`, `imoveis-listagem`, `imoveis-redirect`, `imovel-pagina`, `desempenho-imagens` | 58 | 0 | 1 |
| 3. demais públicos | `legal`, `redirects-legados`, `instagram-dm`, `whatsapp-config`, `whatsapp-consentimento` | 169 | 0 | 0 |
| 4. admin | `admin-acesso`, `admin-crm`, `admin-crm-simulacao`, `admin-editor`, `admin-listas`, `admin-parametros`, `admin-simulacao-pdf`, `admin-simulacao-rota` | 39 | 0 | 8 |
| **Total** | | **397** | **0** | **9** |

Os pulos são condicionais a dado de produção ou específicos de projeto (mesmos de rodadas anteriores). O incidente do Supabase (PGRST303) de hoje está resolvido: os specs de admin passaram.

## Verificação manual (Playwright, somente leitura, 360x740 e 1280x900)

Script e capturas fora do repositório, em `C:\Users\rafae\AppData\Local\Temp\claude\3a6b12145382a3f2\40e2f73d-d0f5-4323-baab-ca07a1dd1ee1\scratchpad\pr118\`.

| Item | Mobile 360 | Desktop 1280 |
| --- | --- | --- |
| Rolagem horizontal (`scrollWidth`) | 360 (nenhuma) | 1280 (nenhuma) |
| Menu "Soluções de Crédito" lista Consórcio e o link visível funciona | sim | sim |
| Modal abre em cada um dos 2 CTAs (`[data-abrir-lead]`) | 2 de 2 | 2 de 2 |
| Validação etapa 1 vazia ("Selecione o objetivo.", "Informe o valor da carta desejado.") | sim | sim |
| Validação etapa 2 vazia ("Selecione o prazo.", "Informe se você já tem consórcio.") | sim | sim |
| Avança 1 -> 2 -> 3 com valores válidos; máscara de valor ("R$ 300.000") e telefone ("(19) 99999-9999") | sim | sim |
| Botão final "Enviar solicitação" **não clicado** | ok | ok |
| Card da home aponta para `/consorcio/` | 1 card | 1 card |
| `sitemap.xml` e `llms.txt` contêm `/consorcio/` | sim | sim |
| JSON-LD: Service, BreadcrumbList, FAQPage (além de `#negocio`, `#rafael`, `#website` do layout) | sim | sim |
| FAQ no JSON-LD x FAQ visível | 8 = 8 | 8 = 8 |
| Bloco "Leia também" | ausente | ausente |
| title / description / canonical | "Consórcio imobiliário — Rafael Teixeira · Capital Imobiliário" / presente / `https://rtcapitalimobiliario.com.br/consorcio/` | idem |
| Erros de console e `pageerror` (hidratação #418 etc.) | 0 | 0 |
| Requisições POST à aplicação | nenhuma (só beacons do GA4) | nenhuma |

Observação: a validação de formato de telefone e e-mail (etapa 3) só dispara no envio final, que não foi clicado por segurança; a cobertura dessa validação é do teste unitário/de ação, não desta rodada. Os beacons do GA4 do navegador de teste somaram alguns page_views/eventos de teste na propriedade.

## Visual

Capturas: `mobile-topo.png`, `mobile-full2.png`, `mobile-nav.png`, `mobile-modal1.png`, `mobile-modal1-erro.png`, `mobile-modal2-erro.png`, `mobile-step3-limpo.png`, e equivalentes `desktop-*`. Hero, "para quem é", linha do tempo, tabela comparativa, FAQ e rodapé sem defeito visível nos dois tamanhos; menu mobile mostra Consórcio com seu subtítulo. As primeiras capturas de página inteira saíram com grandes áreas em branco: é artefato do `reveal` por IntersectionObserver (as seções só aparecem ao rolar); refeitas rolando a página (`*-full2.png`) estão completas. O banner de cookies, fixo, aparece sobre a faixa de confiança nas capturas de página inteira (artefato de captura, igual às outras landings).

## Achado (não bloqueante)

**Erros de validação aparecem na etapa 3 ao entrar nela**, sem o visitante ter tentado enviar: ao clicar "Próximo" na etapa 2, os campos Nome, Telefone e E-mail ficam `invalido` com as mensagens vermelhas já na chegada (`mobile-step3-limpo.png`) e as mensagens só somem ao tentar de novo/enviar. Causa provável: em `components/leads/LeadFormShell.tsx` o botão da última etapa é o mesmo elemento que passa de `type="button"` para `type="submit"` (linha ~324); o React troca o tipo durante o mesmo clique, o navegador então submete o formulário e `aoEnviar` valida tudo com os campos vazios. Nenhum dado é enviado (a validação barra), então é só aparência desagradável. O `LeadFormShell.tsx` **não foi alterado pelo PR** (não consta no diff contra `main`), e é compartilhado por financiamento, home equity e modal de imóvel; portanto é provável que seja pré-existente, mas **não foi confirmado em produção** nesta rodada (os formulários dessas landings exigem muitos campos e a verificação seria mais invasiva). Sugestão: `key` distinta nos dois botões do rodapé do shell, em hot-fix à parte.

## Confirmação da política de segurança

- [x] Nenhum formulário público enviado (nem o do consórcio), nenhuma ação de escrita no admin; os scripts só abrem o modal, selecionam e digitam, e não clicam em "Enviar solicitação".
- [x] Nenhum código da aplicação alterado; só este relatório foi adicionado.

## Veredito

**APROVADO.** 397 testes passaram, 0 falharam, 9 pulos esperados, nos quatro blocos. A landing atende ao pedido em mobile e desktop: sem rolagem horizontal, menu, CTAs, modal e validações de etapa funcionando, JSON-LD completo com FAQ coerente, sitemap, llms.txt e card da home corretos, canonical `/consorcio/`, console limpo. Pendências para depois do merge: aplicar a migration 041 antes de depender do envio do formulário (o envio real não foi testado aqui) e tratar o achado de erros prematuros na etapa 3 como hot-fix do shell compartilhado.

---

## Reteste após ampliação (segmentos e lances)

Commit testado: `19c62c3` (`fix(consorcio): titulo mais curto para nao ser truncado na SERP`), branch `feature/landing-consorcio`, deploy de preview da branch. Escopo novo: seção "O que dá para comprar" (imóvel, automóvel, veículo pesado), seção "Tipos de lance" (`#tipos-de-lance`), FAQ de 9 itens, etapa 1 do formulário com "O que você quer comprar?" e objetivos por segmento, prazos até 60/120/180/240 meses, novo título e card da home "Consórcio".

### Suíte automatizada (somente leitura)

| Bloco | Arquivos | Resultado |
|---|---|---|
| 1 | consorcio, landings, seo, robos-ia | 135 passaram, **2 falharam** (1 teste x 2 projetos) |
| 2 | blog, imóveis, desempenho | 58 passaram, 1 pulo |
| 3 | legal, redirects, instagram, whatsapp | 169 passaram |
| 4 | admin-* | 41 passaram, 6 pulos (esperados) |

Total: 403 passaram, 2 falharam, 7 pulos.

### Falhas e triagem

`consorcio.spec.ts:22` "título e descrição cobrem imóveis, automóveis e veículos pesados" (desktop e mobile, reexecutado com `--workers=1`, mesma falha). O spec espera `/imóveis, automóveis e veículos pesados/` no `<title>`, mas o deploy serve **"Consórcio de imóveis, automóveis e pesados em Vinhedo | Rafael Teixeira"**. A description segue contendo "veículos pesados". Causa: o último commit (`19c62c3`) encurtou o título para não truncar na SERP e o spec não foi atualizado. **Não é bug da página; é teste desatualizado.** Correção sugerida (fora do escopo desta rodada, que não altera código): trocar a regex do título para `/imóveis, automóveis e pesados/` (a asserção de description permanece). Produção não serve para comparar, pois ainda não tem a página.

### Verificações manuais (360 px e 1280 px, Chromium)

| Item | Resultado |
|---|---|
| Rolagem horizontal | nenhuma (`scrollWidth` = largura da janela nos dois tamanhos); nenhum elemento fora da viewport |
| Faixa de confiança (chips) | quebra em linhas no mobile, sem estouro; uma linha no desktop |
| "O que dá para comprar" | três itens (Imóvel, Automóvel, Veículo pesado), em coluna no mobile e em três colunas alinhadas no desktop |
| "Tipos de lance" | três itens (fixo, livre, fidelidade) + nota final sobre regulamento; legível nos dois tamanhos |
| Modal, objetivos por segmento | Imóvel: Comprar imóvel / Construir ou reformar / Investimento. Automóvel: Comprar carro / Trocar de carro. Veículo pesado: Comprar caminhão ou ônibus / Comprar máquina ou implemento / Renovar frota |
| Trocar o segmento limpa o objetivo | sim, nos três segmentos, nos dois tamanhos |
| Prazo (etapa 2) | Selecione, Até 60 / 120 / 180 / 240 meses (5/10/15/20 anos) |
| Avança até a etapa 3 | sim; "Enviar solicitação" **não clicado**; nenhuma requisição POST à aplicação |
| FAQ visível x FAQPage JSON-LD | 9 = 9 |
| title / description / canonical | title novo acima; description cita imóveis, automóveis, veículos pesados e tipos de lance; canonical `https://rtcapitalimobiliario.com.br/consorcio/` |
| Console | 0 erros e 0 `pageerror` |

### Achados visuais

Capturas (em `C:\Users\rafae\AppData\Local\Temp\claude\3a6b12145382a3f2\40e2f73d-d0f5-4323-baab-ca07a1dd1ee1\scratchpad\pr118b\`): `mobile-hero.png`, `desktop-hero.png`, `mobile-confianca.png`, `mobile-comprar2.png`, `desktop-comprar2.png`, `mobile-lance2.png`, `desktop-lance2.png`, `mobile-modal1.png` (e `*-modal2/3`, `*-full`). Sem defeito visível: sem sobreposição, texto cortado ou cartões desiguais (as capturas com `-comprar.png`/`-lance.png` sem o "2" mostram a seção ainda no fade do `reveal` e o banner de cookies, artefatos de captura). O cabeçalho fixo aparece sobre o topo da seção em capturas de elemento, também artefato.

### Segurança

Nenhum formulário enviado, nenhuma ação de escrita no admin, nenhum código da aplicação alterado (só este relatório).

### Veredito do reteste

**APROVADO**, com uma pendência de teste: atualizar a regex do título em `tests/e2e/consorcio.spec.ts:24` para o título encurtado (`/imóveis, automóveis e pesados/`) antes do merge, para a suíte ficar verde. Funcionalidade, layout, JSON-LD (FAQ 9 = 9), modal e SEO da ampliação estão corretos.
