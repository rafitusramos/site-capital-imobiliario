"use client";

import { useMemo } from "react";
import { ESPESSURA_BASE } from "@/lib/maquete/acabamentos";
import type { DadosMaquete } from "@/lib/maquete/tipos";
import { limitesDaPlanta } from "./camera";
import { PALETA } from "./paleta";

/** Folga da laje além dos limites da planta, em cada lado (m). */
export const FOLGA_BASE = 0.3;

/**
 * Laje sob o pavimento mais baixo, com o topo em y = 0 do grupo do pavimento.
 * Dá a leitura de "maquete sobre uma base" e recebe a sombra das paredes.
 */
export function Base({ dados }: { dados: DadosMaquete }) {
  const { largura, profundidade, cx, cz } = useMemo(() => {
    const l = limitesDaPlanta(dados);
    return {
      largura: l.maxX - l.minX + FOLGA_BASE * 2,
      profundidade: l.maxZ - l.minZ + FOLGA_BASE * 2,
      cx: (l.minX + l.maxX) / 2,
      cz: (l.minZ + l.maxZ) / 2,
    };
  }, [dados]);

  return (
    <mesh position={[cx, -ESPESSURA_BASE / 2, cz]} receiveShadow raycast={() => null}>
      <boxGeometry args={[largura, ESPESSURA_BASE, profundidade]} />
      {/* Faces do BoxGeometry: +x, -x, +y (topo), -y, +z, -z. Só as laterais são escuras. */}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <meshStandardMaterial
          key={i}
          attach={`material-${i}`}
          color={i === 2 ? PALETA.baseTopo : PALETA.abissal}
          roughness={0.85}
        />
      ))}
    </mesh>
  );
}
