"use client";

import { useMemo } from "react";
import { RoundedBox } from "@react-three/drei";
import { pecasDoMovel, type Peca } from "@/lib/maquete/pecas-moveis";
import type { Movel } from "@/lib/maquete/tipos";

interface Props {
  moveis: Movel[];
  opacidade: number;
}

/** `#rrggbb` ou `#rrggbbaa` → cor opaca + alfa (0–1). */
function separarAlfa(cor: string): { cor: string; alfa: number } {
  if (cor.length === 9) return { cor: cor.slice(0, 7), alfa: parseInt(cor.slice(7), 16) / 255 };
  return { cor, alfa: 1 };
}

function PecaMovel({ peca, opacidade }: { peca: Peca; opacidade: number }) {
  const { cor, alfa } = separarAlfa(peca.cor);
  const opacidadeFinal = opacidade * alfa;
  const translucido = opacidadeFinal < 1;
  // Peça de vidro não projeta sombra: ela é só contorno; o resto some junto com o pavimento fantasma.
  const projeta = opacidade >= 1 && alfa >= 1;
  const material = (
    <meshStandardMaterial
      color={cor}
      roughness={0.8}
      transparent={translucido}
      opacity={opacidadeFinal}
      depthWrite={!translucido}
    />
  );
  const comum = {
    position: peca.centro,
    castShadow: projeta,
    receiveShadow: true,
    raycast: () => null,
  };
  const [tx, ty, tz] = peca.tamanho;

  switch (peca.forma) {
    case "caixa_arredondada":
      return (
        <RoundedBox
          {...comum}
          args={[tx, ty, tz]}
          radius={Math.min(0.03, Math.min(tx, ty, tz) / 2.5)}
          smoothness={3}
        >
          {material}
        </RoundedBox>
      );
    case "cilindro":
      return (
        <mesh {...comum}>
          <cylinderGeometry args={[tx / 2, tx / 2, ty, 24]} />
          {material}
        </mesh>
      );
    case "esfera":
      return (
        <mesh {...comum} scale={[tx / 2, ty / 2, tz / 2]}>
          <sphereGeometry args={[1, 24, 16]} />
          {material}
        </mesh>
      );
    default:
      return (
        <mesh {...comum}>
          <boxGeometry args={[tx, ty, tz]} />
          {material}
        </mesh>
      );
  }
}

/** Um móvel; as peças (com a passada de faces coplanares) só mudam com tipo e medidas. */
function MovelNaCena({ movel: m, opacidade }: { movel: Movel; opacidade: number }) {
  const pecas = useMemo(
    () => pecasDoMovel(m.tipo, m.largura, m.profundidade),
    [m.tipo, m.largura, m.profundidade],
  );
  return (
    <group
      position={[m.centro[0], 0, m.centro[1]]}
      // Imagem: Y para baixo, sentido horário; cena: y → Z, então o giro em Y inverte.
      rotation={[0, (-m.rotacao_graus * Math.PI) / 180, 0]}
    >
      {pecas.map((peca, i) => (
        <PecaMovel key={i} peca={peca} opacidade={opacidade} />
      ))}
    </group>
  );
}

export function Moveis({ moveis, opacidade }: Props) {
  return (
    <>
      {moveis.map((m) => (
        <MovelNaCena key={m.id} movel={m} opacidade={opacidade} />
      ))}
    </>
  );
}
