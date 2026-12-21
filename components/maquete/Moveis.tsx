"use client";

import { TIPOS_MOVEL } from "@/lib/maquete/catalogo-moveis";
import type { Movel } from "@/lib/maquete/tipos";

interface Props {
  moveis: Movel[];
  opacidade: number;
}

export function Moveis({ moveis, opacidade }: Props) {
  return (
    <>
      {moveis.map((m) => {
        const { altura, cor } = TIPOS_MOVEL[m.tipo] ?? TIPOS_MOVEL.outro;
        return (
          <mesh
            key={m.id}
            position={[m.centro[0], altura / 2, m.centro[1]]}
            // Imagem: Y para baixo, sentido horário; cena: y → Z, então o giro em Y inverte.
            rotation={[0, (-m.rotacao_graus * Math.PI) / 180, 0]}
            castShadow={opacidade >= 1}
            receiveShadow
            raycast={() => null}
          >
            <boxGeometry args={[m.largura, altura, m.profundidade]} />
            <meshStandardMaterial
              color={cor}
              roughness={0.8}
              transparent={opacidade < 1}
              opacity={opacidade}
              depthWrite={opacidade >= 1}
            />
          </mesh>
        );
      })}
    </>
  );
}
