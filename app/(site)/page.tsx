import type { Metadata } from "next";
import Image from "next/image";
import "@/styles/home.css";
import { IMAGEM_OG_PADRAO, OG_IMAGEM_PADRAO } from "@/lib/og";

// A marca vem primeiro: no Search Console, as buscas por "rt capital" caíam em
// /imoveis/ (posição ~7) porque o título da home não trazia o nome da marca.
const TITULO = "RT Capital Imobiliário | Crédito e imóveis em Vinhedo/SP";
const DESCRICAO =
  "Financiamento imobiliário e home equity com cotação multibanco: a mesma operação disputada em múltiplas instituições, comparada pelo custo efetivo total. Análise sem custo. Rafael Teixeira · Capital Imobiliário.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRICAO,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Rafael Teixeira · Capital Imobiliário",
    title: "Crédito imobiliário estruturado — cotação multibanco",
    description:
      "Financiamento imobiliário e home equity com a mesma lógica: bancos disputando a sua operação e a recomendação partindo do menor crédito que resolve.",
    url: "/",
    images: [IMAGEM_OG_PADRAO],
    locale: "pt_BR",
  },
  twitter: {
    card: "summary_large_image",
    title: "Crédito imobiliário estruturado — cotação multibanco",
    description:
      "Financiamento imobiliário e home equity com cotação em múltiplos bancos e comparação pelo custo efetivo total.",
    images: [OG_IMAGEM_PADRAO],
  },
};

export default function HomePage() {
  return (
    <>
      <header className="hero hero-home" id="topo">
        <div className="wrap">
          <h1 className="reveal d1">O crédito certo depende de quem disputa por você.</h1>
          <p className="sub reveal d2">
            Financiamento imobiliário e crédito com garantia de imóvel estruturados com a mesma
            lógica: a sua operação cotada em múltiplos bancos, comparada pelo custo efetivo
            total — e a recomendação partindo do menor crédito que resolve.
          </p>
          <a className="cta reveal d3" href="#solucoes">
            Conhecer as soluções
          </a>
          <div className="cta-nota reveal d3">Análise sem custo · resposta em até 1 dia útil</div>
        </div>
      </header>

      <div className="trust">
        <div className="wrap">
          <div className="rotulo reveal">Cotação em instituições reguladas pelo Banco Central do Brasil</div>
          <div className="marcas reveal d1">
            <span>Bancos de varejo</span>
            <span>Bancos digitais</span>
            <span>Bancos de investimento</span>
            <span>Cooperativas de crédito</span>
          </div>
        </div>
      </div>

      <section id="solucoes">
        <div className="wrap">
          <div className="eyebrow reveal">Soluções de Crédito</div>
          <h2 className="reveal d1">Três caminhos, um método</h2>
          <p className="intro reveal d1" style={{ maxWidth: "62ch", marginBottom: 28 }}>
            Comprar um imóvel, destravar capital de um imóvel que já é seu ou se planejar para uma
            compra futura: cada situação pede uma estrutura diferente, e cada uma recebe a
            mesma análise criteriosa.
          </p>
          <div className="cards">
            <a className="card reveal" href="/financiamento/" data-produto="financiamento">
              <div className="card-img">
                <img src="/images/card-financiamento.jpg" alt="" />
                <span className="rotulo-img">Compra · SBPE</span>
                <span className="card-seta" aria-hidden="true">→</span>
              </div>
              <div className="card-corpo">
                <h3>Financiamento Imobiliário</h3>
                <p>
                  Adquira seu imóvel com a taxa disputada banco a banco. Pré-aprovação sem custo,
                  comparação pelo Custo Efetivo Total e acompanhamento até as chaves.
                </p>
                <span className="card-meta">Simular financiamento →</span>
              </div>
            </a>

            <a className="card reveal d1" href="/home_equity/" data-produto="home_equity">
              <div className="card-img">
                <img src="/images/card-home-equity.jpg" alt="" />
                <span className="rotulo-img">Garantia de imóvel</span>
                <span className="card-seta" aria-hidden="true">→</span>
              </div>
              <div className="card-corpo">
                <h3>Home Equity</h3>
                <p>
                  Capital de longo prazo usando um imóvel quitado como garantia — a uma fração do
                  custo do crédito empresarial, sem vender o patrimônio.
                </p>
                <span className="card-meta">Simular crédito →</span>
              </div>
            </a>

            <a className="card reveal d2" href="/consorcio/" data-produto="consorcio">
              <div className="card-img">
                <img src="/images/card-consorcio.jpg" alt="" />
                <span className="rotulo-img">Planejamento de compra</span>
                <span className="card-seta" aria-hidden="true">→</span>
              </div>
              <div className="card-corpo">
                <h3>Consórcio</h3>
                <p>
                  Compra planejada de imóvel, automóvel ou veículo pesado, sem juros, com taxa de
                  administração e contemplação por sorteio ou lance. Entenda como funciona e se faz
                  sentido para o seu caso.
                </p>
                <span className="card-meta">Conhecer o consórcio →</span>
              </div>
            </a>
          </div>
        </div>
      </section>

      <section className="metodo-dark">
        <div className="wrap">
          <div className="eyebrow reveal">Método</div>
          <h2 className="reveal d1">Três compromissos que valem para qualquer produto</h2>
          <div className="metodo">
            <div className="item reveal">
              <h3>Multibanco, sem bandeira</h3>
              <p>
                A mesma operação é cotada em múltiplas instituições ao mesmo tempo. Você vê as
                propostas lado a lado, com os critérios abertos.
              </p>
            </div>
            <div className="item reveal d1">
              <h3>O menor crédito que resolve</h3>
              <p>
                A recomendação parte do valor mínimo que atinge seu objetivo — nunca do máximo que
                o banco libera. Alavancagem desnecessária é risco, não conquista.
              </p>
            </div>
            <div className="item reveal d2">
              <h3>Análise sem custo</h3>
              <p>
                O diagnóstico, a cotação multibanco e o comparativo de propostas não custam nada —
                em nenhuma etapa, decida avançar ou não.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="eyebrow reveal">Quem responde</div>
          <h2 className="reveal d1">Um único interlocutor, do diagnóstico ao registro</h2>
          <div className="quem reveal d1">
            <div className="foto">
              <Image
                src="/images/rafael-teixeira-2026.jpg"
                alt="Rafael Teixeira, corretor de imóveis e correspondente bancário"
                width={896}
                height={1200}
                sizes="150px"
              />
            </div>
            <div>
              <p>
                Rafael Teixeira é corretor de imóveis (CRECI-SP) e correspondente bancário com
                certificação FEBRABAN CA-600 — a combinação que permite cuidar da operação
                inteira: do crédito ao imóvel, da proposta ao cartório.
              </p>
              <a className="link-sobre" href="/sobre/">
                Conhecer a trajetória e as credenciais →
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
