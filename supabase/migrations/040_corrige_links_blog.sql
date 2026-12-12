-- Corrige links internos quebrados (404) nos artigos do blog, achados na auditoria
-- OpenSEO de 28/11/2026.
--
-- Muda SOMENTE o alvo do link markdown `](HREF)` em posts.content e o valor de
-- posts.cta_pagina. Nenhuma palavra do texto é alterada. Os redirects 308 do
-- next.config.ts (lib/seo/redirects-legados.ts) cobrem o que sobrar e links externos.
-- Só update; o bloco final aborta (e reverte) se algum link antigo escapar.

-- Drift de schema: `posts.rotulo` e `posts.cta_pagina` foram criadas a mao em
-- producao, antes de as migrations existirem, e nenhuma migration as cria. Os
-- `add column if not exists` abaixo sao no-op em producao (onde a 040 ja esta
-- registrada e nao roda de novo) e existem so para um replay do zero (banco
-- local de teste, pgTAP) nao falhar com `column cta_pagina does not exist`.
alter table public.posts add column if not exists rotulo text;
alter table public.posts add column if not exists cta_pagina text;

update public.posts
set content =
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
  replace(
    content,
    '](/home-equity/#simulador)', '](/home_equity/#simulador)'),
    '](/home-equity/simulador#)', '](/home_equity/#simulador)'),
    '](/financiamento/simulador#)', '](/financiamento/#simulador)'),
    '](/simulador/financiamento)', '](/financiamento/#simulador)'),
    '](/fiananciamento)', '](/financiamento/)'),
    '](/financiamento)', '](/financiamento/)'),
    '](/imoveis)', '](/imoveis/)'),
    '](/blog/taxas-financiamento-imobiliario-2026)', '](/blog/taxas-de-financiamento-imobiliario/)'),
    '](/blog/como-usar-fgts-financiamento-2026)', '](/financiamento/)'),
    '](/blog/custos-compra-imovel-itbi-escritura-registro)', '](/blog/quanto-custa-comprar-um-imovel-cartorio-itbi/)'),
    '](/blog/portabilidade-financiamento-imobiliario)', '](/blog/portabilidade-de-financiamento-vale-a-pena/)'),
    '](/blog/quanto-meu-imovel-libera-credito)', '](/blog/quanto-meu-imovel-libera-de-credito/)'),
    '](/blog/sac-ou-price-qual-tabela-escolher)', '](/blog/tabela-sac-ou-price-que-os-bancos-nao-mostram-no-balcao/)'),
    '](/blog/condominios-vinhedo-analise-mercado)', '](/blog/os-condominios-de-vinhedo-analise-dos-precos/)'),
    '](/blog/home-equity-o-que-e-como-funciona)', '](/blog/home-equity-o-que-e-como-funciona/)'),
    '](/blog/home-equity-para-comprar-outro-imovel)', '](/blog/home-equity-para-comprar-outro-imovel/)')
where content like any (array[
  '%](/home-equity/#simulador)%',
  '%](/home-equity/simulador#)%',
  '%](/financiamento/simulador#)%',
  '%](/simulador/financiamento)%',
  '%](/fiananciamento)%',
  '%](/financiamento)%',
  '%](/imoveis)%',
  '%](/blog/taxas-financiamento-imobiliario-2026)%',
  '%](/blog/como-usar-fgts-financiamento-2026)%',
  '%](/blog/custos-compra-imovel-itbi-escritura-registro)%',
  '%](/blog/portabilidade-financiamento-imobiliario)%',
  '%](/blog/quanto-meu-imovel-libera-credito)%',
  '%](/blog/sac-ou-price-qual-tabela-escolher)%',
  '%](/blog/condominios-vinhedo-analise-mercado)%',
  '%](/blog/home-equity-o-que-e-como-funciona)%',
  '%](/blog/home-equity-para-comprar-outro-imovel)%'
]);

-- Destino do botão de CTA do artigo.
update public.posts
set cta_pagina = case cta_pagina
  when '/home-equity/#simulador' then '/home_equity/#simulador'
  when '/simulador/home-equity' then '/home_equity/#simulador'
  when '/imoveis' then '/imoveis/'
end
where cta_pagina in ('/home-equity/#simulador', '/simulador/home-equity', '/imoveis');

-- Rede de segurança: falha (e reverte tudo) se algo escapou.
do $$
declare
  restantes int;
begin
  select count(*) into restantes
  from public.posts
  where content ~ '\]\((/home-equity|/simulador/|/fiananciamento|/financiamento/simulador|/blog/(taxas-financiamento-imobiliario-2026|como-usar-fgts-financiamento-2026|custos-compra-imovel-itbi-escritura-registro|portabilidade-financiamento-imobiliario|quanto-meu-imovel-libera-credito|sac-ou-price-qual-tabela-escolher|condominios-vinhedo-analise-mercado))'
     or cta_pagina in ('/home-equity/#simulador', '/simulador/home-equity');
  if restantes > 0 then
    raise exception 'Migration 040: % post(s) ainda com link antigo', restantes;
  end if;
end
$$;
