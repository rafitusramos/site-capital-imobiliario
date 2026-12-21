"use client";

import { useCallback, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { rastrear } from "@/lib/analytics/eventos";

// O 3D só entra depois do clique: nada de three no HTML nem no JS inicial.
const VisualizadorMaquete = dynamic(
  () => import("./VisualizadorMaquete").then((m) => m.VisualizadorMaquete),
  { ssr: false },
);

interface Props {
  maqueteId: string;
  imovelSlug: string;
  rotulo: string;
  className?: string;
}

export function BotaoMaquete({ maqueteId, imovelSlug, rotulo, className }: Props) {
  const [aberta, setAberta] = useState(false);
  const botaoRef = useRef<HTMLButtonElement>(null);

  const fechar = useCallback((motivo?: "cta" | "plantas") => {
    setAberta(false);
    // CTA e "Ver plantas" levam o foco para outro lugar; só o fechar comum volta ao botão.
    if (!motivo) requestAnimationFrame(() => botaoRef.current?.focus());
  }, []);

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        className={className ?? "mq-botao"}
        aria-haspopup="dialog"
        onClick={() => {
          setAberta(true);
          rastrear({ nome: "maquete_aberta", imovel: imovelSlug });
        }}
      >
        {rotulo}
      </button>
      {aberta ? <VisualizadorMaquete maqueteId={maqueteId} imovelSlug={imovelSlug} onFechar={fechar} /> : null}
    </>
  );
}
