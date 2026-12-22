"use client";

import { Component, useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { Object3D } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { ESPESSURA_BASE } from "@/lib/maquete/acabamentos";
import { alturaBasePavimento, blocosDeParede } from "@/lib/maquete/geometria";
import type { EstadoNavegacao } from "@/lib/maquete/navegacao";
import { muretasDoPavimento } from "@/lib/maquete/mureta";
import type { DadosMaquete } from "@/lib/maquete/tipos";
import {
  DURACAO_TRANSICAO_MS,
  chaveDeEnquadramento,
  enquadrar,
  lerpVetor,
  limitesDaPlanta,
  limitesDeDistancia,
  prefereMovimentoReduzido,
  suavizar,
  tamanhoDaPlanta,
  type Enquadramento,
  type Vetor3,
} from "./camera";
import { Base } from "./Base";
import { CapturaDaVista, type FuncaoCaptura } from "./CapturaDaVista";
import { Moveis } from "./Moveis";
import { Mureta } from "./Mureta";
import { Paredes } from "./Paredes";
import { PALETA } from "./paleta";
import { Pisos } from "./Pisos";

export interface CenaMaqueteProps {
  dados: DadosMaquete;
  estado: EstadoNavegacao;
  destacadoId: string | null;
  onSelecionar: (comodoId: string) => void;
  onSemWebGL: () => void;
  /**
   * Só o editor passa: recebe a função que captura a vista do cômodo (foto por IA). Sem ela,
   * a cena é a mesma do visualizador público, sem nenhum custo extra.
   */
  capturaRef?: MutableRefObject<FuncaoCaptura | null>;
}

const OPACIDADE_ACIMA = 0.15;

function pavimentoSelecionado(dados: DadosMaquete, estado: EstadoNavegacao): string | undefined {
  if (estado.modo === "visao_geral") return estado.pavimentoId;
  return dados.comodos.find((c) => c.id === estado.comodoId)?.pavimento_id;
}

function Pavimentos({
  dados,
  estado,
  destacadoId,
  onSelecionar,
}: Pick<CenaMaqueteProps, "dados" | "estado" | "destacadoId" | "onSelecionar">) {
  const selecionado = pavimentoSelecionado(dados, estado);
  const nivelSel = dados.pavimentos.find((p) => p.id === selecionado)?.nivel ?? Infinity;
  const emVisaoGeral = estado.modo === "visao_geral";
  const alvoDoCorte = useMemo<[number, number]>(() => {
    const a = enquadrar(estado, dados).alvo;
    return [a[0], a[2]];
  }, [dados, estado]);

  const camadas = useMemo(
    () =>
      dados.pavimentos.map((p) => ({
        pav: p,
        base: alturaBasePavimento(dados, p.id),
        blocos: blocosDeParede(dados, p.id),
        muretas: muretasDoPavimento(dados, p.id),
        comodos: dados.comodos.filter((c) => c.pavimento_id === p.id),
        moveis: dados.moveis.filter((m) => m.pavimento_id === p.id),
      })),
    [dados],
  );

  const limites = useMemo(() => limitesDaPlanta(dados), [dados]);
  const pavimentoMaisBaixo = useMemo(
    () =>
      dados.pavimentos.reduce<(typeof dados.pavimentos)[number] | undefined>(
        (menor, p) => (!menor || p.nivel < menor.nivel ? p : menor),
        undefined,
      )?.id,
    [dados],
  );

  return (
    <>
      {camadas.map(({ pav, base, blocos, muretas, comodos, moveis }) => {
        const acima = pav.nivel > nivelSel;
        const opacidade = acima ? OPACIDADE_ACIMA : 1;
        return (
          <group key={pav.id} position={[0, base, 0]} userData={{ nivelPavimento: pav.nivel }}>
            {pav.id === pavimentoMaisBaixo && <Base dados={dados} />}
            <Pisos
              comodos={comodos}
              destacadoId={destacadoId}
              opacidade={opacidade}
              interativo={!acima}
              rotulos={emVisaoGeral && pav.id === selecionado}
              onSelecionar={onSelecionar}
            />
            <Paredes
              blocos={blocos}
              opacidade={opacidade}
              alvo={alvoDoCorte}
              peDireito={pav.pe_direito}
            />
            <Mureta muretas={muretas} opacidade={opacidade} />
            <Moveis moveis={moveis} opacidade={opacidade} />
          </group>
        );
      })}
      {/* frames={1}: o drei zera o contador no corpo do componente, então cada re-render (nova
          `dados`, troca de pavimento) recozinha um quadro. Sem `key`: remontar vazaria o alvo de
          render da sombra na GPU. */}
      <ContactShadows
        frames={1}
        position={[
          (limites.minX + limites.maxX) / 2,
          (camadas.find((c) => c.pav.id === pavimentoMaisBaixo)?.base ?? 0) - ESPESSURA_BASE - 0.01,
          (limites.minZ + limites.maxZ) / 2,
        ]}
        // Arredondado a 0,5 m: arrastar parede por pouco não realoca o alvo de render.
        scale={Math.ceil((tamanhoDaPlanta(limites) * 1.6) / 0.5) * 0.5}
        opacity={0.35}
        blur={2.4}
        far={1.5}
        resolution={512}
      />
    </>
  );
}

interface Transicao {
  inicio: number;
  de: Enquadramento;
  para: Enquadramento;
}

function ControleCamera({ dados, estado }: Pick<CenaMaqueteProps, "dados" | "estado">) {
  const camera = useThree((s) => s.camera);
  const controles = useRef<OrbitControlsImpl>(null);
  const transicao = useRef<Transicao | null>(null);
  const primeira = useRef(true);
  const dadosAtuais = useRef(dados);
  const estadoAtual = useRef(estado);
  useEffect(() => {
    dadosAtuais.current = dados;
    estadoAtual.current = estado;
  });
  const chave = useMemo(() => chaveDeEnquadramento(dados, estado), [dados, estado]);
  const limites = useMemo(() => limitesDaPlanta(dados), [dados]);
  const distancia = useMemo(() => limitesDeDistancia(limites), [limites]);

  useEffect(() => {
    const ctl = controles.current;
    const para = enquadrar(estadoAtual.current, dadosAtuais.current);
    if (!ctl) return;
    if (primeira.current || prefereMovimentoReduzido()) {
      primeira.current = false;
      camera.position.set(...para.posicao);
      ctl.target.set(...para.alvo);
      ctl.update();
      transicao.current = null;
      return;
    }
    transicao.current = {
      inicio: performance.now(),
      de: {
        posicao: camera.position.toArray() as Vetor3,
        alvo: ctl.target.toArray() as Vetor3,
      },
      para,
    };
  }, [chave, camera]);

  useFrame(() => {
    const ctl = controles.current;
    const tr = transicao.current;
    if (!ctl || !tr) return;
    const t = (performance.now() - tr.inicio) / DURACAO_TRANSICAO_MS;
    const e = suavizar(t);
    camera.position.set(...lerpVetor(tr.de.posicao, tr.para.posicao, e));
    ctl.target.set(...lerpVetor(tr.de.alvo, tr.para.alvo, e));
    ctl.update();
    if (t >= 1) transicao.current = null;
  });

  return (
    <OrbitControls
      ref={controles}
      makeDefault
      enablePan={false}
      maxPolarAngle={1.25}
      minDistance={distancia.min}
      maxDistance={distancia.max}
      enableDamping
    />
  );
}

function Luzes({ dados }: { dados: DadosMaquete }) {
  const l = useMemo(() => limitesDaPlanta(dados), [dados]);
  const t = tamanhoDaPlanta(l);
  const cx = (l.minX + l.maxX) / 2;
  const cz = (l.minZ + l.maxZ) / 2;
  const alvo = useMemo(() => new Object3D(), []);
  return (
    <>
      <ambientLight intensity={0.5} color={PALETA.branco} />
      <hemisphereLight args={[PALETA.ceuQuente, PALETA.areia, 0.85]} />
      <primitive object={alvo} position={[cx, 0, cz]} />
      <directionalLight
        target={alvo}
        castShadow
        intensity={1.2}
        color={PALETA.solQuente}
        position={[cx + t, t * 1.6, cz + t * 0.6]}
        shadow-mapSize={[2048, 2048]}
        shadow-radius={4}
        shadow-bias={-0.0004}
        shadow-camera-left={-t}
        shadow-camera-right={t}
        shadow-camera-top={t}
        shadow-camera-bottom={-t}
        shadow-camera-near={0.5}
        shadow-camera-far={t * 5}
      />
    </>
  );
}

class Limite extends Component<{ onErro: () => void; children: ReactNode }, { falhou: boolean }> {
  state = { falhou: false };
  static getDerivedStateFromError() {
    return { falhou: true };
  }
  componentDidCatch(erro: unknown) {
    console.error("Maquete 3D: falha ao criar o contexto WebGL", erro);
    this.props.onErro();
  }
  render() {
    return this.state.falhou ? null : this.props.children;
  }
}

function temWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

export function CenaMaquete({
  dados,
  estado,
  destacadoId,
  onSelecionar,
  onSemWebGL,
  capturaRef,
}: CenaMaqueteProps) {
  const semWebGL = useRef(onSemWebGL);
  useEffect(() => {
    semWebGL.current = onSemWebGL;
  }, [onSemWebGL]);

  useEffect(() => {
    if (!temWebGL()) semWebGL.current();
    return () => {
      document.body.style.cursor = "";
    };
  }, []);

  const inicial = useMemo(() => enquadrar(estado, dados), []); // eslint-disable-line react-hooks/exhaustive-deps -- só o enquadramento de abertura; o ControleCamera cuida das mudanças

  return (
    <Limite onErro={() => semWebGL.current()}>
      <Canvas
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ position: inicial.posicao, fov: 40, near: 0.1, far: 500 }}
        style={{ width: "100%", height: "100%", touchAction: "none" }}
        onCreated={({ gl }) => {
          const ctx = gl.getContext();
          if (!ctx || ctx.isContextLost()) semWebGL.current();
          gl.domElement.addEventListener("webglcontextlost", (ev) => {
            ev.preventDefault();
            semWebGL.current();
          });
        }}
      >
        <color attach="background" args={[PALETA.marfim]} />
        <Luzes dados={dados} />
        <Pavimentos
          dados={dados}
          estado={estado}
          destacadoId={destacadoId}
          onSelecionar={onSelecionar}
        />
        <ControleCamera dados={dados} estado={estado} />
        {capturaRef ? <CapturaDaVista capturaRef={capturaRef} dados={dados} /> : null}
      </Canvas>
    </Limite>
  );
}

export default CenaMaquete;
