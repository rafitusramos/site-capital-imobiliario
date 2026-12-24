"use client";

import { useEffect, useRef, type RefObject } from "react";
import { IconeFechar } from "@/components/admin/crm/icones";

/** Mesmo critério de foco de components/admin/ConfirmarAcao.tsx. */
function elementosFocaveis(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => el.offsetParent !== null);
}

export interface DialogoFotoIaProps {
  /** Data URL da imagem gerada; `null` = fechado. */
  imagem: string | null;
  nomeComodo: string;
  gerando: boolean;
  aceitando: boolean;
  /** Para onde o foco volta ao fechar (o botão "Gerar imagem por IA"). */
  devolverFocoA?: RefObject<HTMLElement | null>;
  onAceitar: () => void;
  onGerarOutra: () => void;
  onDescartar: () => void;
}

const BOTAO_PRIMARIO =
  "min-h-10 rounded-md bg-[var(--jade)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#175840] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jade)] disabled:cursor-not-allowed disabled:opacity-50";
const BOTAO_SECUNDARIO =
  "min-h-10 rounded-md border border-neutral-300 px-4 py-2 text-sm font-semibold text-[var(--abissal)] transition hover:border-[var(--abissal)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--jade)] disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Prévia da foto do cômodo gerada por IA. Nada é gravado aqui: só "Aceitar" envia a imagem
 * (pelo upload do admin, com o aviso "Imagem ilustrativa" queimado). Esc, o X e o clique fora
 * descartam — exceto enquanto o aceite está em curso, para a foto não entrar depois de fechada.
 */
export function DialogoFotoIa({
  imagem,
  nomeComodo,
  gerando,
  aceitando,
  devolverFocoA,
  onAceitar,
  onGerarOutra,
  onDescartar,
}: DialogoFotoIaProps) {
  const aberto = imagem !== null;
  const painelRef = useRef<HTMLDivElement>(null);
  const aceitarRef = useRef<HTMLButtonElement>(null);
  const ultimoFocoRef = useRef<HTMLElement | null>(null);
  // Refs: os handlers chegam como arrow inline; o efeito depende só de `aberto`.
  const descartar = useRef(onDescartar);
  const travado = useRef(aceitando);
  useEffect(() => {
    descartar.current = onDescartar;
    travado.current = aceitando;
  });

  useEffect(() => {
    if (!aberto) return;
    ultimoFocoRef.current = document.activeElement as HTMLElement | null;
    aceitarRef.current?.focus();
    const retorno = devolverFocoA;

    function aoTeclar(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!travado.current) descartar.current();
        return;
      }
      if (e.key !== "Tab" || !painelRef.current) return;
      const focaveis = elementosFocaveis(painelRef.current);
      if (focaveis.length === 0) {
        e.preventDefault();
        return;
      }
      const primeiro = focaveis[0];
      const ultimo = focaveis[focaveis.length - 1];
      const dentro = painelRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === primeiro || !dentro)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && (document.activeElement === ultimo || !dentro)) {
        e.preventDefault();
        primeiro.focus();
      }
    }
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      const alvo = retorno?.current ?? ultimoFocoRef.current;
      // O botão de origem fica desabilitado durante a geração; volta ao foco no próximo quadro.
      requestAnimationFrame(() => alvo?.focus());
    };
  }, [aberto, devolverFocoA]);

  if (!aberto) return null;
  const ocupado = gerando || aceitando;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !aceitando) onDescartar();
      }}
    >
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="foto-ia-titulo"
        aria-describedby="foto-ia-legenda"
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col rounded-lg bg-white p-5 shadow-xl"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 id="foto-ia-titulo" className="text-base font-semibold text-[var(--abissal)]">
            Imagem por IA · {nomeComodo || "Cômodo sem nome"}
          </h2>
          <button
            type="button"
            onClick={onDescartar}
            disabled={aceitando}
            aria-label="Fechar e descartar"
            className="min-h-10 min-w-10 rounded-md p-1 text-neutral-500 transition hover:bg-black/5 hover:text-neutral-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--jade)] disabled:opacity-40"
          >
            <IconeFechar className="mx-auto h-4 w-4" />
          </button>
        </div>

        <figure className="min-h-0 flex-1 overflow-hidden">
          <div className="relative overflow-hidden rounded-md border border-neutral-200 bg-[var(--marfim)]" aria-busy={gerando}>
            {/* data URL local: o otimizador de imagem não se aplica. */}
            <img
              src={imagem}
              alt={`Prévia da imagem ilustrativa gerada por IA para ${nomeComodo || "o cômodo"}`}
              className={`mx-auto max-h-[60dvh] w-auto object-contain transition-opacity motion-reduce:transition-none ${gerando ? "opacity-40" : ""}`}
            />
            {gerando ? (
              <p className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-[var(--abissal)]">
                Gerando outra imagem… pode levar alguns minutos
              </p>
            ) : null}
          </div>
          <figcaption id="foto-ia-legenda" className="mt-2 text-sm text-neutral-700">
            Imagem ilustrativa gerada por IA. Só entra no cômodo se você aceitar; depois, salve o rascunho.
          </figcaption>
        </figure>

        <p role="status" className="sr-only">
          {gerando ? "Gerando outra imagem." : aceitando ? "Enviando a imagem." : ""}
        </p>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onDescartar} disabled={aceitando} className={BOTAO_SECUNDARIO}>
            Descartar
          </button>
          <button type="button" onClick={onGerarOutra} disabled={ocupado} className={BOTAO_SECUNDARIO}>
            {gerando ? "Gerando…" : "Gerar outra"}
          </button>
          <button ref={aceitarRef} type="button" onClick={onAceitar} disabled={ocupado} className={BOTAO_PRIMARIO}>
            {aceitando ? "Aceitando…" : "Aceitar"}
          </button>
        </div>
      </div>
    </div>
  );
}
