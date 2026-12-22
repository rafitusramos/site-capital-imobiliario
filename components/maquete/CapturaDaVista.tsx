"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import { useThree } from "@react-three/fiber";
import { Mesh, MeshStandardMaterial, PerspectiveCamera, Vector2, type Camera, type Object3D, type Scene, type WebGLRenderer } from "three";
import { alturaBasePavimento, type Bloco } from "@/lib/maquete/geometria";
import type { DadosMaquete } from "@/lib/maquete/tipos";
import { cameraDaVista } from "@/lib/maquete/vista";
import { PALETA } from "./paleta";

/** Captura registrada pelo editor: devolve a vista do cômodo em data URL JPEG, ou `null`. */
export type FuncaoCaptura = (comodoId: string) => Promise<string | null>;

export const LARGURA_VISTA = 1024;
export const ALTURA_VISTA = 768;
const FOV_VISTA = 60;
const QUALIDADE_VISTA = 0.9;

/**
 * Renderiza a vista do cômodo no próprio canvas e lê os pixels **no mesmo tick** (sem
 * `preserveDrawingBuffer`: o buffer só é descartado depois que o navegador compõe o quadro).
 * Câmera temporária dentro do cômodo (`cameraDaVista`), paredes inteiras (sem corte), sem destaque
 * bronze, sem os pavimentos de cima; rótulos são `Html` (DOM) e nunca entram no canvas. Tudo é
 * restaurado antes de devolver, e um quadro normal é redesenhado para o canvas não piscar.
 */
export function capturarVista(
  gl: WebGLRenderer,
  scene: Scene,
  cameraNormal: Camera,
  dados: DadosMaquete,
  comodoId: string,
): string | null {
  const comodo = dados.comodos.find((c) => c.id === comodoId);
  const pav = comodo && dados.pavimentos.find((p) => p.id === comodo.pavimento_id);
  if (!comodo || !pav) return null;
  if (gl.getContext().isContextLost()) return null;

  const base = alturaBasePavimento(dados, pav.id);
  const { posicao, alvo } = cameraDaVista(comodo);
  const cam = new PerspectiveCamera(FOV_VISTA, LARGURA_VISTA / ALTURA_VISTA, 0.05, 500);
  cam.position.set(posicao[0], posicao[1] + base, posicao[2]);
  cam.lookAt(alvo[0], alvo[1] + base, alvo[2]);
  cam.updateMatrixWorld();

  const restaurar: (() => void)[] = [];
  scene.traverse((o: Object3D) => {
    const ud = o.userData as { nivelPavimento?: number; blocoParede?: Bloco; pisoComodo?: string };
    if (typeof ud.nivelPavimento === "number" && ud.nivelPavimento > pav.nivel && o.visible) {
      o.visible = false;
      restaurar.push(() => (o.visible = true));
    }
    if (ud.blocoParede && o instanceof Mesh) {
      const b = ud.blocoParede;
      const { visible } = o;
      const escala = o.scale.clone();
      const pos = o.position.clone();
      o.visible = true;
      o.scale.set(...b.tamanho);
      o.position.set(...b.centro);
      restaurar.push(() => {
        o.visible = visible;
        o.scale.copy(escala);
        o.position.copy(pos);
      });
    }
    if (ud.pisoComodo && o instanceof Mesh && o.material instanceof MeshStandardMaterial) {
      const mat = o.material;
      const cor = mat.color.clone();
      mat.color.set(PALETA.branco);
      restaurar.push(() => mat.color.copy(cor));
    }
  });

  const pr = gl.getPixelRatio();
  const tamanho = gl.getSize(new Vector2());
  let url: string | null = null;
  try {
    gl.setPixelRatio(1);
    gl.setSize(LARGURA_VISTA, ALTURA_VISTA, false);
    gl.render(scene, cam);
    const lido = gl.domElement.toDataURL("image/jpeg", QUALIDADE_VISTA);
    url = lido.startsWith("data:image/jpeg") ? lido : null;
  } finally {
    restaurar.forEach((f) => f());
    gl.setPixelRatio(pr);
    gl.setSize(tamanho.x, tamanho.y, false);
    gl.render(scene, cameraNormal);
  }
  return url;
}

/** Só montado quando o editor passa `capturaRef`: o visualizador público não ganha nada. */
export function CapturaDaVista({
  capturaRef,
  dados,
}: {
  capturaRef: MutableRefObject<FuncaoCaptura | null>;
  dados: DadosMaquete;
}) {
  const get = useThree((s) => s.get);
  const dadosAtuais = useRef(dados);
  useEffect(() => {
    dadosAtuais.current = dados;
  });

  useEffect(() => {
    capturaRef.current = async (comodoId) => {
      try {
        const { gl, scene, camera } = get();
        return capturarVista(gl, scene, camera, dadosAtuais.current, comodoId);
      } catch (e) {
        console.error("[Maquete 3D] captura da vista", e);
        return null;
      }
    };
    return () => {
      capturaRef.current = null;
    };
  }, [capturaRef, get]);

  return null;
}
