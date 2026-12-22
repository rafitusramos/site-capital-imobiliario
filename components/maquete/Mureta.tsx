"use client";

import { useEffect, useMemo } from "react";
import { MeshStandardMaterial } from "three";
import { ALTURA_GUARDA_CORPO, ALTURA_MURETA, type SegmentoMureta } from "@/lib/maquete/mureta";
import { PALETA } from "./paleta";

interface Props {
  muretas: SegmentoMureta[];
  opacidade: number;
}

/** Ordem das faces do BoxGeometry: +x, -x, +y, -y, +z, -z. */
const FACE_TOPO = 2;
const ESPESSURA_CORRIMAO = 0.04;
const OPACIDADE_VIDRO = 0.28;

function Peca({ m, opacidade, materiais, vidro, corrimao }: {
  m: SegmentoMureta;
  opacidade: number;
  materiais: MeshStandardMaterial[];
  vidro: MeshStandardMaterial;
  corrimao: MeshStandardMaterial;
}) {
  const dx = m.b[0] - m.a[0];
  const dz = m.b[1] - m.a[1];
  const L = Math.hypot(dx, dz);
  if (L < 0.01) return null;
  const ux = dx / L;
  const uz = dz / L;
  // Mesma convenção dos blocos de parede (lib/maquete/geometria.ts).
  const rotacaoY = Math.atan2(-uz, ux);
  const cx = (m.a[0] + m.b[0]) / 2;
  const cz = (m.a[1] + m.b[1]) / 2;
  // Com essa rotação o +z local aponta para a normal (−uz, ux); se `externo` está do lado contrário,
  // gira a peça 180° para a face de acabamento (+z) ficar para fora.
  const normalX = -uz;
  const normalZ = ux;
  const paraFora = normalX * m.externo[0] + normalZ * m.externo[1] >= 0;
  const giro = paraFora ? rotacaoY : rotacaoY + Math.PI;
  const projeta = opacidade >= 1;
  const alturaVidro = ALTURA_GUARDA_CORPO - ALTURA_MURETA;

  return (
    <group position={[cx, 0, cz]} rotation={[0, giro, 0]}>
      <mesh
        position={[0, ALTURA_MURETA / 2, 0]}
        scale={[L, ALTURA_MURETA, m.espessura]}
        castShadow={projeta}
        receiveShadow
        raycast={() => null}
        material={materiais}
      >
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
      <mesh
        position={[0, ALTURA_MURETA + alturaVidro / 2, 0]}
        scale={[L, alturaVidro, 0.02]}
        receiveShadow={false}
        raycast={() => null}
        material={vidro}
      >
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
      <mesh
        position={[0, ALTURA_GUARDA_CORPO - ESPESSURA_CORRIMAO / 2, 0]}
        scale={[L, ESPESSURA_CORRIMAO, 0.05]}
        castShadow={projeta}
        raycast={() => null}
        material={corrimao}
      >
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
    </group>
  );
}

export function Mureta({ muretas, opacidade }: Props) {
  const transparente = opacidade < 1;
  const { materiais, vidro, corrimao } = useMemo(() => {
    const novo = (cor: string, extra: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) =>
      new MeshStandardMaterial({
        color: cor,
        roughness: 0.9,
        transparent: transparente,
        opacity: opacidade,
        depthWrite: !transparente,
        ...extra,
      });
    // +x, -x: cabeceiras (marfim); +y topo claro; -y; +z: face externa (acabamento); -z: face interna (marfim).
    const faces = [0, 1, 2, 3, 4, 5].map((f) => {
      if (f === FACE_TOPO) return novo(PALETA.muretaTopo);
      if (f === 4) return novo(PALETA.mureta);
      return novo(PALETA.marfim);
    });
    const opVidro = OPACIDADE_VIDRO * opacidade;
    return {
      materiais: faces,
      vidro: new MeshStandardMaterial({
        color: PALETA.vidro,
        roughness: 0.1,
        transparent: true,
        opacity: opVidro,
        depthWrite: false,
      }),
      corrimao: novo(PALETA.corrimao, { roughness: 0.4, metalness: 0.5 }),
    };
  }, [opacidade, transparente]);

  useEffect(
    () => () => {
      materiais.forEach((m) => m.dispose());
      vidro.dispose();
      corrimao.dispose();
    },
    [materiais, vidro, corrimao],
  );

  return (
    <>
      {muretas.map((m, i) => (
        <Peca key={i} m={m} opacidade={opacidade} materiais={materiais} vidro={vidro} corrimao={corrimao} />
      ))}
    </>
  );
}
