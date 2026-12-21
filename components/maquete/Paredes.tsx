"use client";

import type { Bloco } from "@/lib/maquete/geometria";
import { PALETA } from "./paleta";

interface Props {
  blocos: Bloco[];
  opacidade: number;
}

export function Paredes({ blocos, opacidade }: Props) {
  return (
    <>
      {blocos.map((b, i) => (
        <mesh
          key={i}
          position={b.centro}
          rotation={[0, b.rotacaoY, 0]}
          castShadow={opacidade >= 1}
          receiveShadow
          raycast={() => null}
        >
          <boxGeometry args={b.tamanho} />
          <meshStandardMaterial
            color={PALETA.marfim}
            roughness={0.9}
            transparent={opacidade < 1}
            opacity={opacidade}
            depthWrite={opacidade >= 1}
          />
        </mesh>
      ))}
    </>
  );
}
