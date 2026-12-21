"use client";

import { useMemo } from "react";
import { DoubleSide, Shape } from "three";
import type { Comodo } from "@/lib/maquete/tipos";
import { centroDoComodo } from "@/lib/maquete/geometria";
import { Html } from "@react-three/drei";
import { PALETA } from "./paleta";

interface Props {
  comodos: Comodo[];
  destacadoId: string | null;
  opacidade: number;
  interativo: boolean;
  rotulos: boolean;
  onSelecionar: (comodoId: string) => void;
}

function Piso({
  comodo,
  destacado,
  opacidade,
  interativo,
  onSelecionar,
}: {
  comodo: Comodo;
  destacado: boolean;
  opacidade: number;
  interativo: boolean;
  onSelecionar: (id: string) => void;
}) {
  const forma = useMemo(() => {
    const s = new Shape();
    comodo.poligono.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
    s.closePath();
    return s;
  }, [comodo.poligono]);

  return (
    <mesh
      rotation={[Math.PI / 2, 0, 0]}
      position={[0, 0.005, 0]}
      receiveShadow
      raycast={interativo ? undefined : () => null}
      onClick={
        interativo
          ? (e) => {
              e.stopPropagation();
              onSelecionar(comodo.id);
            }
          : undefined
      }
      onPointerOver={
        interativo
          ? (e) => {
              e.stopPropagation();
              document.body.style.cursor = "pointer";
            }
          : undefined
      }
      onPointerOut={interativo ? () => (document.body.style.cursor = "") : undefined}
    >
      <shapeGeometry args={[forma]} />
      <meshStandardMaterial
        color={destacado ? PALETA.bronze : PALETA.areia}
        roughness={0.95}
        side={DoubleSide}
        transparent={opacidade < 1}
        opacity={opacidade}
        depthWrite={opacidade >= 1}
      />
    </mesh>
  );
}

export function Pisos({ comodos, destacadoId, opacidade, interativo, rotulos, onSelecionar }: Props) {
  return (
    <>
      {comodos.map((c) => (
        <Piso
          key={c.id}
          comodo={c}
          destacado={c.id === destacadoId}
          opacidade={opacidade}
          interativo={interativo}
          onSelecionar={onSelecionar}
        />
      ))}
      {rotulos &&
        comodos.map((c) => {
          const [x, z] = centroDoComodo(c.poligono);
          return (
            <Html key={`r-${c.id}`} position={[x, 0.05, z]} center style={{ pointerEvents: "none" }}>
              <span
                style={{
                  font: "500 11px/1 var(--sans, system-ui)",
                  letterSpacing: "0.04em",
                  color: c.id === destacadoId ? PALETA.branco : PALETA.abissal,
                  background: c.id === destacadoId ? PALETA.bronze : "rgba(252,250,244,0.82)",
                  padding: "4px 7px",
                  whiteSpace: "nowrap",
                }}
              >
                {c.nome}
              </span>
            </Html>
          );
        })}
    </>
  );
}
