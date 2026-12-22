# Relatório de testes funcionais — Preview → main (Maquete 3D)

- **Branch:** `Preview` (diferença para `main`: só a Maquete 3D)
- **Commit (SHA):** `1648a74` (informado pelo coordenador). O checkout local onde a suíte rodou está em `f92f0c85f2d09f297a309dd8d0591b50b6d924e4` (`feature/maquete-mureta-varanda`); os specs rodam contra a URL, então o que vale é o deploy.
- **URL do deploy:** <https://site-capital-imobiliario-cmolrjgu4-rafitusramos-projects.vercel.app>
- **Data:** 2026-12-22
- **Executor:** Sonnet 5.5 (subagente), skills `playwright-e2e` e `superpowers:test-driven-development`
- **Comando:** `E2E_BASE_URL=<url> npm run e2e` (PowerShell, `C:` maiúsculo)
- **Usuário de QA configurado:** sim (corretor, não admin)

## Resumo

Suíte inteira (1ª rodada, 8,2 min): **479 passou, 4 falhou, 95 pulou.**

Re-execução focada (`maquete`, `admin-maquete`, `admin-acesso`, `blog-autor`): 16 passou, 3 falhou, 3 pulou.

Depois de corrigir o spec `maquete` (ver abaixo), `maquete.spec.ts` com `--repeat-each=3`: **6/6 passou (desktop + mobile)**.

| Spec | Projeto | Resultado final |
| --- | --- | --- |
| maquete (pública) | desktop | passou (3/3 após ajuste do spec) |
| maquete (pública) | mobile | passou (3/3 após ajuste do spec) |
| admin-maquete | desktop | **pulou** (ver pulos) |
| admin-acesso › CRM carrega quadro | desktop | **falhou** (dados do QA, ver abaixo) |
| blog-autor › layout 360x740 | desktop | falhou na 1ª rodada, passou na re-execução (flaky/lento) |
| demais specs (imóveis, landings, seo, segurança, consentimento, etc.) | desktop/mobile | passaram |

## Falhas

1. **`maquete.spec.ts` (desktop e mobile) — defeito do TESTE, corrigido.**
   - Causa: `page.getByRole("dialog")` também casa o banner de cookies (`role="dialog"`, "Preferências de cookies e privacidade"). Resultado: ora `toBeVisible` passava no banner antes do visualizador abrir (e o chunk do three nunca era detectado: "JS do three após o clique" = 0); ora o `Esc` fechava a maquete mas o banner continuava "visível" e o `toBeHidden` falhava. O mobile da 1ª rodada estourou por `page.goto` lento (varredura de até 15 imóveis dentro de 30 s).
   - O produto está certo: o diálogo da maquete tem `aria-label="Maquete 3D — <tipologia>"`, `Esc` fecha e o three só baixa após o clique.
   - Correção: ver "Mudanças em specs".
2. **`admin-acesso.spec.ts:21` › `/admin/crm/` carrega quadro, contagens e modal do lead — falha de DADOS, não de código.** O QA logado vê todas as origens com **0 leads** ("Nenhum lead nesta origem ainda"), então o card `Lead …, protocolo` não existe. Provável causa: o lead de QA deixou de estar atribuído ao corretor de QA (migration 043, só enxerga o que foi atribuído). Nada a ver com a Maquete 3D (diff Preview→main não toca CRM); falharia igual em `main`. Pendência para o dono: reatribuir o lead de QA. Artefatos: `tests/functional-tests/.artefatos/admin-acesso-QA-logado-adm-eb386-o-contagens-e-modal-do-lead-desktop/`.
3. **`blog-autor.spec.ts:149` › layout 360x740 — flaky.** Falhou na suíte completa (carga), passou 2/2 na re-execução (19,9 s desktop / 21,1 s mobile, perto do timeout de 30 s). Sem relação com a maquete.

## Pulos e motivos

| Teste | Projeto | Motivo |
| --- | --- | --- |
| `admin-maquete.spec.ts` (aba Tipologias oferece link da maquete e o editor abre planta e canvas) | desktop | exige admin; o usuário de QA é corretor. **O editor 2D+3D não foi exercitado.** |
| `blog-autor` › campo "Revisado em" (editor de post) | desktop/mobile | exige admin |
| demais (95 na suíte inteira) | — | specs de admin que exigem admin, conforme `README.md` |

## Observações

- A maquete publicada de `/imoveis/gran-vic-niagara-vinhedo/` foi encontrada pelo spec: botão "Ver em 3D" abre o diálogo, o selo "Maquete ilustrativa — medidas aproximadas" aparece, o `<canvas>` do visualizador fica visível, o JS com `WebGLRenderer` só baixa após o clique, `Esc` fecha e devolve o foco ao botão.
- Nenhum erro de console com CSP/WebGL durante a abertura (asserção nova; o modo CSP continua Report-Only).
- Não validado por esta suíte (somente leitura/sem admin): visual das paredes em corte, mureta de varanda, "entrar no cômodo" e celular real; seguem como conferência manual.
- O spec público leva ~22 s (limite 30 s) por varrer imóveis; pode ficar flaky se o deploy estiver lento. Sugestão futura: ir direto ao slug conhecido ou subir o timeout do teste.

## Mudanças em specs

- `tests/e2e/maquete.spec.ts` (não commitado): diálogo localizado por `getByRole("dialog", { name: /Maquete 3D/ })` (exclui o banner de cookies); novas asserções somente-leitura: `<canvas>` visível no diálogo e nenhum erro de console de CSP/WebGL.
- Nenhum outro arquivo de teste ou de produção alterado. Nada commitado, nenhum push/PR.

## Confirmação da política de segurança

- [x] Nenhuma exclusão confirmada, lead movido, publicação/despublicação ou formulário enviado.
- [x] Nenhuma Server Action liberada fora das leituras nomeadas; a trava de escrita ficou ativa em todos os specs.

## Veredito

**APROVADO** para a ida a `main`, com ressalvas: a Maquete 3D pública está verde e estável (6/6 após corrigir o seletor do spec); as falhas restantes (CRM do usuário de QA sem lead atribuído e um teste de layout do blog lento) não têm relação com o diff. Editor admin da maquete não foi coberto (QA é corretor), então deve ser conferido manualmente pelo dono antes/depois do merge.
