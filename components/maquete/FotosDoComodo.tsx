"use client";

import { useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ImagemImovel } from "@/components/imoveis/ImagemImovel";
import { altDaImagem } from "@/lib/imoveis/seo";

export interface FotoPublica {
  comodo_id: string;
  url: string;
  origem: "construtora" | "ia";
  ordem: number;
}

interface Props {
  fotos: FotoPublica[];
  nomeComodo: string;
  contexto: string;
}

/**
 * Fotos de um cômodo em tela cheia. Embla simples (um slide por vez, sem
 * efeito de foco central: aqui a foto é o conteúdo, ver docs/carousel-spec.md
 * para os mesmos ajustes de loop/movimento reduzido do carrossel do site).
 */
export function FotosDoComodo({ fotos, nomeComodo, contexto }: Props) {
  const [reduzir, setReduzir] = useState(false);
  useEffect(() => {
    const consulta = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduzir(consulta.matches);
    const aoMudar = (e: MediaQueryListEvent) => setReduzir(e.matches);
    consulta.addEventListener("change", aoMudar);
    return () => consulta.removeEventListener("change", aoMudar);
  }, []);

  const [ref, api] = useEmblaCarousel({ loop: false, align: "center", duration: reduzir ? 0 : 25 });
  const [indice, setIndice] = useState(0);

  useEffect(() => {
    if (!api) return;
    const aoSelecionar = () => setIndice(api.selectedScrollSnap());
    aoSelecionar();
    api.on("select", aoSelecionar);
    api.on("reInit", aoSelecionar);
    return () => {
      api.off("select", aoSelecionar);
      api.off("reInit", aoSelecionar);
    };
  }, [api]);

  const aoTeclar = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      api?.scrollPrev();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      api?.scrollNext();
    }
  };

  return (
    <div
      className="mq-fotos"
      role="region"
      aria-roledescription="carousel"
      aria-label={`Fotos: ${nomeComodo}`}
      tabIndex={0}
      onKeyDown={aoTeclar}
    >
      <div className="mq-fotos-viewport" ref={ref}>
        <div className="mq-fotos-trilho">
          {fotos.map((foto, i) => (
            <figure className="mq-fotos-slide" key={`${foto.url}-${i}`}>
              <ImagemImovel
                src={foto.url}
                alt={foto.origem === "ia" ? `${altDaImagem(nomeComodo, contexto)} (imagem ilustrativa)` : altDaImagem(nomeComodo, contexto)}
                width={1400}
                height={900}
                sizes="100vw"
                loading={Math.abs(i - indice) <= 1 ? "eager" : "lazy"}
              />
              {foto.origem === "ia" ? <span className="mq-selo-ia">Imagem ilustrativa</span> : null}
            </figure>
          ))}
        </div>
      </div>
      {fotos.length > 1 ? (
        <>
          <button
            type="button"
            className="mq-foto-seta mq-foto-seta-ant"
            aria-label="Foto anterior"
            disabled={indice === 0}
            onClick={() => api?.scrollPrev()}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="mq-foto-seta mq-foto-seta-prox"
            aria-label="Próxima foto"
            disabled={indice === fotos.length - 1}
            onClick={() => api?.scrollNext()}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </>
      ) : null}
      {fotos.length > 1 ? (
        <p className="mq-fotos-contador" aria-live="polite">
          {indice + 1} / {fotos.length}
        </p>
      ) : null}
    </div>
  );
}
