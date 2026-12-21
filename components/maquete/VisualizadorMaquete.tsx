"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CenaMaquete } from "./CenaMaquete";
import { FotosDoComodo, type FotoPublica } from "./FotosDoComodo";
import { ImagemImovel } from "@/components/imoveis/ImagemImovel";
import { rastrear } from "@/lib/analytics/eventos";
import { navegar, type AcaoNavegacao, type EstadoNavegacao } from "@/lib/maquete/navegacao";
import { altDaImagem, contextoDoImovel } from "@/lib/imoveis/seo";
import type { DadosMaquete } from "@/lib/maquete/tipos";

interface RespostaMaquete {
  dados: DadosMaquete;
  fotos: FotoPublica[];
  tipologia: { nome: string };
  imovel: { titulo: string; cidade: string | null; bairro: string | null; tipo: string | null };
}

interface Props {
  maqueteId: string;
  imovelSlug: string;
  onFechar: (motivo?: "cta" | "plantas") => void;
}

const FOCAVEIS =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input:not([disabled]), select:not([disabled])';

export function VisualizadorMaquete({ maqueteId, imovelSlug, onFechar }: Props) {
  const [resposta, setResposta] = useState<RespostaMaquete | null>(null);
  const [falha, setFalha] = useState(false);
  const [estado, setEstado] = useState<EstadoNavegacao | null>(null);
  const [destacadoId, setDestacadoId] = useState<string | null>(null);
  const [semWebGL, setSemWebGL] = useState(false);
  const painelRef = useRef<HTMLDivElement>(null);

  // Busca (a barra final acompanha trailingSlash: true).
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/imoveis/maquete/${maqueteId}/`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((json: RespostaMaquete) => {
        const primeiro = [...json.dados.pavimentos].sort((a, b) => a.nivel - b.nivel)[0];
        if (!primeiro) throw new Error("maquete sem pavimento");
        setResposta(json);
        setEstado({ modo: "visao_geral", pavimentoId: primeiro.id });
      })
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        console.error("[VisualizadorMaquete]", e);
        setFalha(true);
      });
    return () => ctrl.abort();
  }, [maqueteId]);

  // Diálogo: bloqueia rolagem do fundo, foca o painel, prende o foco e fecha no Esc.
  useEffect(() => {
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    painelRef.current?.focus();
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onFechar();
        return;
      }
      if (e.key !== "Tab" || !painelRef.current) return;
      const itens = Array.from(painelRef.current.querySelectorAll<HTMLElement>(FOCAVEIS)).filter(
        (el) => el.offsetParent !== null,
      );
      if (itens.length === 0) {
        e.preventDefault();
        return;
      }
      const primeiro = itens[0];
      const ultimo = itens[itens.length - 1];
      const ativo = document.activeElement;
      if (e.shiftKey && (ativo === primeiro || ativo === painelRef.current)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && ativo === ultimo) {
        e.preventDefault();
        primeiro.focus();
      }
    };
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      document.body.style.overflow = overflowAnterior;
    };
  }, [onFechar]);

  const contexto = useMemo(
    () =>
      resposta
        ? contextoDoImovel({
            titulo: resposta.imovel.titulo,
            cidade: resposta.imovel.cidade,
            bairro: resposta.imovel.bairro,
            tipo: { nome: resposta.imovel.tipo ?? "" },
          })
        : "",
    [resposta],
  );

  const agir = useCallback(
    (acao: AcaoNavegacao) => {
      if (!resposta || !estado) return;
      const novo = navegar(estado, acao, resposta.dados);
      setEstado(novo);
      if (novo.modo === "comodo") {
        const nome = resposta.dados.comodos.find((c) => c.id === novo.comodoId)?.nome ?? "";
        setDestacadoId(novo.comodoId);
        rastrear({ nome: "maquete_comodo", imovel: imovelSlug, comodo: nome });
      }
    },
    [resposta, estado, imovelSlug],
  );

  const aoSelecionar = useCallback((comodoId: string) => setDestacadoId(comodoId), []);
  // Idempotente: a cena pode avisar mais de uma vez.
  const aoSemWebGL = useCallback(() => setSemWebGL(true), []);

  const verPlantas = () => {
    onFechar("plantas");
    requestAnimationFrame(() => document.getElementById("plantas")?.scrollIntoView({ behavior: "smooth" }));
  };

  const dados = resposta?.dados;
  const comodoAtual =
    dados && estado?.modo === "comodo" ? dados.comodos.find((c) => c.id === estado.comodoId) : undefined;
  const comodoDestaque = dados?.comodos.find((c) => c.id === destacadoId);
  const fotosDe = (id: string | undefined) => (id && resposta ? resposta.fotos.filter((f) => f.comodo_id === id) : []);
  const fotosComodo = fotosDe(comodoAtual?.id);
  const miniaturas = fotosDe(comodoDestaque?.id).slice(0, 3);
  const pavimentoId = estado?.modo === "visao_geral" ? estado.pavimentoId : undefined;

  return (
    <div className="mq-overlay">
      <div
        ref={painelRef}
        className="mq-painel"
        role="dialog"
        aria-modal="true"
        aria-label={resposta ? `Maquete 3D — ${resposta.tipologia.nome}` : "Maquete 3D"}
        tabIndex={-1}
      >
        <header className="mq-topo">
          <p className="mq-selo">Maquete ilustrativa — medidas aproximadas</p>
          <button type="button" className="mq-fechar" onClick={() => onFechar()} aria-label="Fechar maquete">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M5 5l14 14M19 5L5 19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div className="mq-palco">
          {falha ? (
            <p className="mq-aviso" role="alert">
              Não foi possível carregar a maquete. Feche e tente de novo.
            </p>
          ) : !resposta || !estado || !dados ? (
            <p className="mq-aviso" role="status">
              Carregando maquete…
            </p>
          ) : semWebGL ? (
            <div className="mq-aviso" role="status">
              <p>Seu aparelho não exibe a maquete 3D.</p>
              <a href="#plantas" className="mq-link" onClick={(e) => { e.preventDefault(); verPlantas(); }}>
                Ver plantas
              </a>
            </div>
          ) : (
            <CenaMaquete
              dados={dados}
              estado={estado}
              destacadoId={destacadoId}
              onSelecionar={aoSelecionar}
              onSemWebGL={aoSemWebGL}
            />
          )}

          {comodoAtual && fotosComodo.length > 0 ? (
            <FotosDoComodo key={comodoAtual.id} fotos={fotosComodo} nomeComodo={comodoAtual.nome} contexto={contexto} />
          ) : null}
        </div>

        {resposta && estado && dados && !semWebGL ? (
          <footer className="mq-rodape">
            {estado.modo === "visao_geral" ? (
              <>
                {dados.pavimentos.length > 1 ? (
                  <div className="mq-pavimentos" role="group" aria-label="Pavimento">
                    {[...dados.pavimentos]
                      .sort((a, b) => a.nivel - b.nivel)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="mq-chip"
                          aria-pressed={p.id === pavimentoId}
                          onClick={() => {
                            setDestacadoId(null);
                            agir({ tipo: "pavimento", pavimentoId: p.id });
                          }}
                        >
                          {p.nome}
                        </button>
                      ))}
                  </div>
                ) : null}
                {comodoDestaque ? (
                  <div className="mq-cartao" aria-live="polite">
                    <p className="mq-cartao-nome">{comodoDestaque.nome}</p>
                    {miniaturas.length > 0 ? (
                      <ul className="mq-minis">
                        {miniaturas.map((f, i) => (
                          <li key={`${f.url}-${i}`}>
                            <ImagemImovel
                              src={f.url}
                              alt={
                                f.origem === "ia"
                                  ? `${altDaImagem(comodoDestaque.nome, contexto)} (imagem ilustrativa)`
                                  : altDaImagem(comodoDestaque.nome, contexto)
                              }
                              width={96}
                              height={72}
                              sizes="96px"
                            />
                            {f.origem === "ia" ? <span className="mq-selo-ia">Imagem ilustrativa</span> : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <button
                      type="button"
                      className="mq-entrar"
                      onClick={() => agir({ tipo: "entrar", comodoId: comodoDestaque.id })}
                    >
                      Entrar
                    </button>
                  </div>
                ) : (
                  <p className="mq-dica">Toque em um cômodo para ver detalhes.</p>
                )}
              </>
            ) : (
              <div className="mq-comodo-barra">
                <p className="mq-cartao-nome">{comodoAtual?.nome}</p>
                {fotosComodo.length === 0 ? <p className="mq-dica">Sem fotos deste ambiente.</p> : null}
                <div className="mq-nav">
                  <button type="button" className="mq-chip" onClick={() => agir({ tipo: "anterior" })}>
                    Anterior
                  </button>
                  <button type="button" className="mq-chip" onClick={() => agir({ tipo: "voltar" })}>
                    Voltar à maquete
                  </button>
                  <button type="button" className="mq-chip" onClick={() => agir({ tipo: "proximo" })}>
                    Próximo
                  </button>
                </div>
              </div>
            )}
            <button
              type="button"
              className="cta mq-cta"
              data-abrir-lead="Agendar visita ao decorado"
              onClick={() => {
                rastrear({ nome: "maquete_cta", imovel: imovelSlug });
                // Fecha antes de o clique chegar ao document (onde o modal de lead escuta).
                onFechar("cta");
              }}
            >
              Agendar visita ao decorado
            </button>
          </footer>
        ) : null}
      </div>
    </div>
  );
}

export default VisualizadorMaquete;
