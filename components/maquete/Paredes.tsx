"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MeshStandardMaterial, type Mesh } from "three";
import { DURACAO_CORTE_MS, alturaDeCorte, faixaVisivel, paredeEmCorte } from "@/lib/maquete/corte";
import type { Bloco } from "@/lib/maquete/geometria";
import { prefereMovimentoReduzido } from "./camera";
import { PALETA } from "./paleta";

interface Props {
  blocos: Bloco[];
  opacidade: number;
  /** Alvo da câmera em (x, z) do plano: o ambiente que a parede pode esconder. */
  alvo: [number, number];
  /** Pé-direito do pavimento: limite da parede inteira. */
  peDireito: number;
}

/** Ordem das faces do BoxGeometry: +x, -x, +y, -y, +z, -z. A tampa é a +y. */
const FACE_TAMPA = 2;

export function Paredes({ blocos, opacidade, alvo, peDireito }: Props) {
  const malhas = useRef<(Mesh | null)[]>([]);
  const emCorte = useRef<boolean[]>([]);
  const limites = useRef<number[]>([]);
  const imediato = useRef(false);

  // Lê a preferência ao vivo: quem liga "reduzir movimento" com a página aberta vale já.
  useEffect(() => {
    imediato.current = prefereMovimentoReduzido();
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const aoMudar = (ev: MediaQueryListEvent) => {
      imediato.current = ev.matches;
    };
    mq.addEventListener("change", aoMudar);
    return () => mq.removeEventListener("change", aoMudar);
  }, []);

  const materiais = useMemo(() => {
    const transparente = opacidade < 1;
    return [0, 1, 2, 3, 4, 5].map((face) => {
      const m = new MeshStandardMaterial({
        color: face === FACE_TAMPA ? PALETA.tampa : PALETA.marfim,
        roughness: 0.9,
        transparent: transparente,
        opacity: opacidade,
        depthWrite: !transparente,
      });
      return m;
    });
  }, [opacidade]);

  useEffect(
    () => () => {
      materiais.forEach((m) => m.dispose());
    },
    [materiais],
  );

  useFrame((state, delta) => {
    const cam: [number, number] = [state.camera.position.x, state.camera.position.z];
    // Alvo vivo do OrbitControls (o pan está desligado, mas o alvo muda durante a transição
    // de câmera); a prop `alvo` só vale enquanto os controles não existem.
    const ctl = state.controls as { target?: { x: number; z: number } } | null;
    const alvoVivo: [number, number] = ctl?.target ? [ctl.target.x, ctl.target.z] : alvo;
    const alturaCorte = alturaDeCorte(peDireito);
    const passo = ((peDireito - alturaCorte) * delta * 1000) / DURACAO_CORTE_MS;
    blocos.forEach((b, i) => {
      const malha = malhas.current[i];
      if (!malha) return;
      const corte = paredeEmCorte(b, cam, alvoVivo, emCorte.current[i] ?? false);
      emCorte.current[i] = corte;
      const meta = corte ? alturaCorte : peDireito;
      const atual = limites.current[i] ?? peDireito;
      let proximo = meta;
      if (!imediato.current) {
        proximo = meta > atual ? Math.min(meta, atual + passo) : Math.max(meta, atual - passo);
      }
      limites.current[i] = proximo;
      const faixa = faixaVisivel(b, proximo);
      if (!faixa) {
        malha.visible = false;
        return;
      }
      malha.visible = true;
      malha.scale.set(b.tamanho[0], faixa.y1 - faixa.y0, b.tamanho[2]);
      malha.position.set(b.centro[0], (faixa.y0 + faixa.y1) / 2, b.centro[2]);
    });
  });

  return (
    <>
      {blocos.map((b, i) => (
        <mesh
          key={i}
          ref={(m) => {
            malhas.current[i] = m;
          }}
          position={b.centro}
          scale={b.tamanho}
          rotation={[0, b.rotacaoY, 0]}
          castShadow={opacidade >= 1}
          receiveShadow
          raycast={() => null}
          material={materiais}
          // Marca inerte: a captura do editor (`CapturaDaVista`) restaura a parede inteira por ela.
          userData={{ blocoParede: b }}
        >
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
      ))}
    </>
  );
}
