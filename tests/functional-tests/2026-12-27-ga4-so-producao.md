# Relatório funcional: GA4 só em produção (PR #149)

- **Data:** 2026-12-27
- **Deploy:** `site-capital-imobiliario-btzz4oppu-rafitusramos-projects.vercel.app` (branch `hot-fix/ga4-so-producao`)
- **Escopo:** suíte E2E completa, em duas partes paralelas, sem o usuário de QA (specs de admin pulados; a mudança não toca o admin).

## Resultado

| Execução | Passou | Falhou | Pulado |
|---|---|---|---|
| Suíte completa | 453 | 5 | 127 |
| `consentimento-analytics` (celular e desktop) | 10 | 0 | 1 |
| Os 3 testes que falharam, sozinhos (celular e desktop) | 6 | 0 | 1 |

O teste "GA4 e Meta só carregam no domínio de produção" confirma que o deploy de preview, com o consentimento aceito, não chama nenhum domínio do Google nem da Meta.

## Falhas da suíte completa

`blog-autor` (layout), `blog-tabelas` (360px) e `maquete` (abrir o diálogo) estouraram o tempo com 10 workers na mesma máquina. Estouraram também no deploy de `Preview`, sem esta mudança. Sozinhos, com 3 workers, sem gravação de trace e com limite de tempo ampliado só localmente, passaram em 9 a 17 s, abaixo dos limites originais (30 s e 60 s).

## Não verificado

- O carregamento do GA4 no domínio de produção: só dá para conferir depois do merge em `main`.
