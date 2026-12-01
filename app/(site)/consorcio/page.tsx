import type { Metadata } from "next";
import { LeadConsorcioModal } from "@/components/consorcio/LeadConsorcioModal";
import { SITE_URL } from "@/lib/site";
import { areaServida } from "@/lib/seo/area";
import { montarBreadcrumb } from "@/lib/seo/breadcrumb";
import { montarFaqPage } from "@/lib/seo/faq";
import { FAQ_CONSORCIO } from "@/lib/seo/faqs-landings";
import { postsParaLeituraOuVazio } from "@/lib/queries/posts-seguro";
import { LeiaTambem } from "@/components/blog/LeiaTambem";
import { IMAGEM_OG_PADRAO, OG_IMAGEM_PADRAO } from "@/lib/og";

// RASCUNHO: o texto desta página será revisado pelo dono. Regras para qualquer revisão:
// não citar administradora, percentual, taxa nem prazo médio de contemplação, e não prometer
// contemplação, rapidez ou aprovação. As condições dependem da administradora e do grupo.

// A seção "Leia também" lê o blog; revalidar de hora em hora faz um post novo da categoria
// consórcio aparecer sem novo deploy.
export const revalidate = 3600;

const TITULO = "Consórcio imobiliário — Rafael Teixeira · Capital Imobiliário";
const DESCRICAO =
  "Entenda como funciona o consórcio imobiliário: carta de crédito, taxa de administração, sorteio e lance, sem juros. Atendimento em Vinhedo e região. Rafael Teixeira · Capital Imobiliário.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: "/consorcio/" },
  openGraph: {
    type: "website",
    siteName: "Rafael Teixeira · Capital Imobiliário",
    title: "Consórcio imobiliário — compra planejada, sem juros",
    description:
      "Como funciona a carta de crédito, a taxa de administração, o sorteio e o lance, e quando o consórcio faz sentido no seu plano de compra.",
    url: "/consorcio/",
    images: [IMAGEM_OG_PADRAO],
    locale: "pt_BR",
  },
  twitter: {
    card: "summary_large_image",
    title: "Consórcio imobiliário — compra planejada, sem juros",
    description:
      "Carta de crédito, taxa de administração, sorteio e lance: o que é o consórcio e para quem ele faz sentido.",
    images: [OG_IMAGEM_PADRAO],
  },
};

const servicoJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Service",
      "@id": `${SITE_URL}/consorcio/#servico`,
      name: "Consórcio imobiliário — orientação e intermediação",
      serviceType: "Intermediação de consórcio imobiliário",
      provider: { "@id": `${SITE_URL}/#negocio` },
      areaServed: areaServida(),
      description:
        "Orientação sobre consórcio imobiliário: como funcionam a carta de crédito, a taxa de administração, o sorteio e o lance, e análise de quando ele faz sentido para o objetivo de cada pessoa. As condições dependem da administradora e do grupo.",
    },
    montarBreadcrumb([{ nome: "Consórcio imobiliário" }]),
    montarFaqPage(FAQ_CONSORCIO),
  ].filter(Boolean),
};

export default async function ConsorcioPage() {
  const posts = await postsParaLeituraOuVazio();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(servicoJsonLd) }}
      />

      <header className="hero" id="topo">
        <div className="wrap">
          <h1 className="reveal d1">Comprar o imóvel com planejamento, sem pagar juros.</h1>
          <p className="sub reveal d2">
            O consórcio imobiliário é um caminho para quem pode esperar a contemplação e prefere
            substituir os juros por uma taxa de administração conhecida desde o contrato. Eu
            explico como funciona e se faz sentido para o seu caso.
          </p>
          <a className="cta reveal d3" href="#contato" data-abrir-lead>
            Quero conhecer o consórcio
          </a>
          <div className="cta-nota reveal d3">Conversa sem custo · resposta em até 1 dia útil</div>
        </div>
      </header>

      <div className="trust">
        <div className="wrap">
          <div className="rotulo reveal">Consórcio regulado pelo Banco Central do Brasil</div>
          <div className="marcas reveal d1">
            <span>Carta de crédito</span>
            <span>Sorteio e lance</span>
            <span>Sem juros</span>
            <span>Vinhedo e região</span>
          </div>
        </div>
      </div>

      <section>
        <div className="wrap">
          <div className="eyebrow reveal">Para quem é</div>
          <h2 className="reveal d1">O consórcio não serve para todo objetivo</h2>
          <div className="qual">
            <div className="col sim reveal d1">
              <h3>Faz sentido avaliar se você</h3>
              <ul>
                <li>Pode esperar pela contemplação, sem data certa, para usar a carta de crédito</li>
                <li>
                  Tem renda que comporta a parcela por todo o prazo, inclusive nos meses em que o
                  orçamento aperta
                </li>
                <li>
                  Quer planejar uma compra, uma obra ou um investimento sem entrar em
                  financiamento com juros
                </li>
              </ul>
            </div>
            <div className="col nao reveal d2">
              <h3>Não recomendo avançar se você</h3>
              <ul>
                <li>Precisa do imóvel agora: a contemplação não tem data garantida</li>
                <li>
                  Não tem folga no orçamento para manter as parcelas em dia durante todo o prazo
                </li>
                <li>
                  Espera que o consórcio seja uma aplicação financeira: ele é uma forma de comprar,
                  não de render
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="como-funciona">
        <div className="wrap">
          <div className="eyebrow reveal">Como funciona</div>
          <h2 className="reveal d1">Da escolha do grupo ao uso da carta de crédito</h2>
          <div className="processo">
            <div className="linha-central" aria-hidden="true" />
            <div className="etapa-v esq reveal">
              <div className="caixa">
                <div className="tempo">Conversa</div>
                <h3>Entendemos o seu objetivo</h3>
                <p>
                  Compra, obra ou investimento, o valor da carta e o prazo que cabe no seu
                  orçamento. É a partir daí que se escolhe o plano.
                </p>
              </div>
              <div className="num-v">01</div>
            </div>
            <div className="etapa-v dir reveal">
              <div className="num-v">02</div>
              <div className="caixa">
                <div className="tempo">Contratação</div>
                <h3>Você entra em um grupo</h3>
                <p>
                  A administradora forma o grupo e cobra uma parcela mensal, que inclui o fundo
                  comum, a taxa de administração e o fundo de reserva. Todas as condições estão no
                  contrato.
                </p>
              </div>
            </div>
            <div className="etapa-v esq reveal">
              <div className="caixa">
                <div className="tempo">Assembleias mensais</div>
                <h3>Sorteio ou lance</h3>
                <p>
                  Todo mês há contemplações por sorteio e por lance. Quem está em dia concorre; o
                  lance é um valor a mais, oferecido para antecipar a contemplação, e não garante
                  que ela aconteça.
                </p>
              </div>
              <div className="num-v">03</div>
            </div>
            <div className="etapa-v dir reveal">
              <div className="num-v">04</div>
              <div className="caixa">
                <div className="tempo">Contemplação</div>
                <h3>Uso da carta de crédito</h3>
                <p>
                  Contemplado, você escolhe o imóvel dentro das regras do contrato. A
                  administradora analisa o crédito e a documentação antes de liberar o valor ao
                  vendedor.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="compare">
        <div className="wrap">
          <div className="eyebrow reveal">Consórcio e financiamento</div>
          <h2 className="reveal d1">Dois caminhos para o mesmo imóvel</h2>
          <p className="intro reveal d1">
            Os dois servem para comprar um imóvel, mas funcionam de formas diferentes. A escolha
            depende do seu prazo, da sua renda e de quanto você pode esperar.
          </p>
          <div className="tab-scroll reveal d2" aria-label="Comparação qualitativa entre consórcio e financiamento">
            <table className="tabela">
              <thead>
                <tr>
                  <th scope="col">Aspecto</th>
                  <th scope="col">Consórcio</th>
                  <th scope="col">Financiamento</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td data-label="Aspecto">Custo</td>
                  <td data-label="Consórcio">
                    Sem juros; taxa de administração e fundo de reserva
                    <small>definidos no contrato de cada administradora</small>
                  </td>
                  <td data-label="Financiamento">
                    Juros, seguros e tarifas
                    <small>comparados pelo Custo Efetivo Total</small>
                  </td>
                </tr>
                <tr>
                  <td data-label="Aspecto">Acesso ao crédito</td>
                  <td data-label="Consórcio">
                    Só depois da contemplação, por sorteio ou lance
                    <small>sem data garantida</small>
                  </td>
                  <td data-label="Financiamento">
                    Após a aprovação do crédito
                    <small>sujeita à análise do banco</small>
                  </td>
                </tr>
                <tr>
                  <td data-label="Aspecto">Entrada</td>
                  <td data-label="Consórcio">
                    Não há entrada
                    <small>o lance, quando houver, é opcional</small>
                  </td>
                  <td data-label="Financiamento">
                    Exige entrada
                    <small>o valor depende do banco e do programa</small>
                  </td>
                </tr>
                <tr className="destaque">
                  <td data-label="Aspecto">Indicado para</td>
                  <td data-label="Consórcio">
                    Compra planejada, sem urgência
                    <small>quem pode esperar a contemplação</small>
                  </td>
                  <td data-label="Financiamento">
                    Compra com data definida
                    <small>quem precisa do imóvel agora</small>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="disclaimer">
            Comparação qualitativa, sem valores: percentuais, prazos e regras dependem da
            administradora e do grupo, e devem ser conferidos no contrato. Não constitui oferta
            de crédito nem promessa de contemplação.
          </p>
        </div>
      </section>

      <section className="metodo-dark">
        <div className="wrap">
          <div className="eyebrow reveal">Método</div>
          <h2 className="reveal d1">Três compromissos na conversa</h2>
          <div className="metodo">
            <div className="item reveal">
              <h3>Sem promessa de contemplação</h3>
              <p>
                Ninguém pode garantir quando o seu número será sorteado. Eu explico o que o lance
                muda e o que não muda, antes de você assinar.
              </p>
            </div>
            <div className="item reveal d1">
              <h3>Contrato lido junto</h3>
              <p>
                Taxa de administração, fundo de reserva, regras de desistência e de uso do FGTS:
                tudo o que pesa no custo está no contrato, e nós o lemos com calma.
              </p>
            </div>
            <div className="item reveal d2">
              <h3>Alternativa quando for o caso</h3>
              <p>
                Se o consórcio não combina com o seu prazo, eu digo, e comparamos com
                financiamento ou outra solução. A decisão é sua.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="eyebrow reveal">Perguntas diretas</div>
          <h2 className="reveal d1">Antes de decidir, as dúvidas reais</h2>
          {FAQ_CONSORCIO.map((item) => (
            <details key={item.pergunta}>
              <summary>{item.pergunta}</summary>
              <div className="resp">{item.resposta}</div>
            </details>
          ))}
        </div>
      </section>

      <section id="contato">
        <div className="wrap">
          <h2 className="reveal">Quer entender se o consórcio cabe no seu plano?</h2>
          <p className="intro reveal d1" style={{ maxWidth: "58ch", margin: "12px 0 24px" }}>
            Conte o seu objetivo e o valor da carta que você tem em mente. Eu retorno em até 1
            dia útil, sem compromisso.
          </p>
          <a className="cta reveal d2" href="#contato" data-abrir-lead>
            Quero conhecer o consórcio
          </a>
        </div>
      </section>

      <LeiaTambem posts={posts} categoriaSlug="consorcio" />

      <LeadConsorcioModal />
    </>
  );
}
