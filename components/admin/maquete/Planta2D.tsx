"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ehMureta } from "@/lib/maquete/mureta";
import {
  PASSO_CAMERA_M,
  PASSO_GIRO_GRAUS,
  alcanceDoCone,
  conePontoDeVista,
  girarAlvo,
  moverCamera,
  type PontoDeVista,
} from "@/lib/maquete/ponto-de-vista";
import { pontoNoPoligono } from "@/lib/maquete/vista";
import type { DadosMaquete, Ponto } from "@/lib/maquete/tipos";
import {
  PASSO_TECLADO_GRANDE_M,
  PASSO_TECLADO_M,
  inserirVertice,
  moverAbertura,
  moverMovel,
  moverParede,
  moverVertice,
  removerItem,
  removerVertice,
  type ItemSelecionado,
} from "./edicao";

interface Planta2DProps {
  dados: DadosMaquete;
  pavimentoId: string;
  /** Planta de fundo (`planta_origem_url`): <image> comum, não next/image. */
  imagemUrl: string;
  selecionadoId: string | null;
  onSelecionar: (comodoId: string | null) => void;
  /** Parede, abertura ou móvel selecionado (exclusivo com o cômodo selecionado). */
  itemSelecionado: ItemSelecionado | null;
  onSelecionarItem: (item: ItemSelecionado | null) => void;
  onMudar: (dados: DadosMaquete) => void;
  /** Ponto de vista do cômodo selecionado (câmera da foto por IA), em metros da planta. */
  pontoDeVista?: PontoDeVista | null;
  /** Com o modo ativo, clicar e arrastar dentro do cômodo selecionado escolhe o ponto de vista. */
  modoPontoDeVista?: boolean;
  onPontoDeVista?: (v: PontoDeVista) => void;
  /** Esc com o foco na planta. */
  onSairPontoDeVista?: () => void;
}

const COR_PONTO_DE_VISTA = "#0b6bcb";

const TECLAS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

interface AlcaProps {
  cx: number;
  cy: number;
  raio: number;
  rotulo: string;
  ativa: boolean;
  /** Recebe o ponto do ponteiro (px da imagem) durante o arraste. */
  onArrastar: (px: [number, number]) => void;
  onTecla: (dx: number, dy: number) => void;
  onRemover?: () => void;
  onFoco: () => void;
  svg: () => SVGSVGElement | null;
}

/** Alça arrastável (pointer capture) e movível pelo teclado: setas 0,05 m; Shift 0,5 m. */
function Alca({ cx, cy, raio, rotulo, ativa, onArrastar, onTecla, onRemover, onFoco, svg }: AlcaProps) {
  const arrastando = useRef(false);

  function aoMover(e: PointerEvent<SVGGElement>) {
    if (!arrastando.current) return;
    const el = svg();
    const m = el?.getScreenCTM();
    if (!el || !m) return;
    const pt = el.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    onArrastar([p.x, p.y]);
  }

  function aoTeclar(e: KeyboardEvent<SVGGElement>) {
    const dir = TECLAS[e.key];
    if (dir) {
      e.preventDefault();
      const passo = e.shiftKey ? PASSO_TECLADO_GRANDE_M : PASSO_TECLADO_M;
      onTecla(dir[0] * passo, dir[1] * passo);
    } else if ((e.key === "Delete" || e.key === "Backspace") && onRemover) {
      e.preventDefault();
      onRemover();
    }
  }

  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={rotulo}
      className="cursor-grab outline-none active:cursor-grabbing [&:focus-visible>circle:nth-child(2)]:stroke-[var(--ouro)] [&:focus-visible>circle:nth-child(2)]:stroke-[3px]"
      onFocus={onFoco}
      onKeyDown={aoTeclar}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        arrastando.current = true;
        onFoco();
      }}
      onPointerMove={aoMover}
      onPointerUp={(e) => {
        arrastando.current = false;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={() => {
        arrastando.current = false;
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <circle cx={cx} cy={cy} r={raio * 2.4} fill="transparent" />
      <circle
        cx={cx}
        cy={cy}
        r={raio}
        fill={ativa ? "var(--ouro)" : "var(--branco)"}
        stroke="var(--abissal)"
        strokeWidth={raio / 3}
      />
    </g>
  );
}

export function Planta2D({
  dados,
  pavimentoId,
  imagemUrl,
  selecionadoId,
  onSelecionar,
  itemSelecionado,
  onSelecionarItem,
  onMudar,
  pontoDeVista = null,
  modoPontoDeVista = false,
  onPontoDeVista,
  onSairPontoDeVista,
}: Planta2DProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [vertice, setVertice] = useState<number | null>(null);
  // Arraste do ponto de vista em andamento (ainda não confirmado em `onPontoDeVista`).
  const [arrasto, setArrasto] = useState<PontoDeVista | null>(null);
  const arrastoRef = useRef<PontoDeVista | null>(null);

  useEffect(() => {
    if (modoPontoDeVista) svgRef.current?.focus();
  }, [modoPontoDeVista]);

  const { largura_px: W, altura_px: H } = dados.imagem;
  const mpp = dados.escala.metros_por_px;
  const limite = Math.max(W, H) * mpp * 1.05;
  const raio = Math.max(W, H) / 110;
  const px = (p: Ponto): [number, number] => [p[0] / mpp, p[1] / mpp];
  const m = (p: [number, number]): Ponto => [
    Math.min(Math.max(p[0] * mpp, 0), limite),
    Math.min(Math.max(p[1] * mpp, 0), limite),
  ];
  const pontos = (poligono: Ponto[]) => poligono.map((p) => px(p).join(",")).join(" ");

  const comodos = dados.comodos.filter((c) => c.pavimento_id === pavimentoId);
  const paredes = dados.paredes.filter((w) => w.pavimento_id === pavimentoId);
  const aberturas = dados.aberturas.filter((a) => a.pavimento_id === pavimentoId);
  const moveis = dados.moveis.filter((x) => x.pavimento_id === pavimentoId);
  const selecionado = comodos.find((c) => c.id === selecionadoId) ?? null;
  const parede = itemSelecionado?.colecao === "paredes" ? (paredes.find((w) => w.id === itemSelecionado.id) ?? null) : null;
  const abertura = itemSelecionado?.colecao === "aberturas" ? (aberturas.find((a) => a.id === itemSelecionado.id) ?? null) : null;
  const movel = itemSelecionado?.colecao === "moveis" ? (moveis.find((x) => x.id === itemSelecionado.id) ?? null) : null;
  const limitar = (p: Ponto): Ponto => [Math.min(Math.max(p[0], 0), limite), Math.min(Math.max(p[1], 0), limite)];

  function selecionarItem(item: ItemSelecionado) {
    onSelecionar(null);
    onSelecionarItem(item);
    setVertice(null);
  }
  function excluirItem(item: ItemSelecionado) {
    onMudar(removerItem(dados, item.colecao, item.id).dados);
    onSelecionarItem(null);
  }

  function mover(i: number, ponto: Ponto) {
    if (selecionado) onMudar(moverVertice(dados, selecionado.id, i, ponto));
  }

  const modoAtivo = modoPontoDeVista && selecionado !== null && !!onPontoDeVista;
  const vistaAtual = arrasto ?? pontoDeVista;

  /** Ponteiro → metros da planta, sem limitar. */
  function pontoDoPonteiro(e: PointerEvent<SVGSVGElement>): Ponto | null {
    const el = svgRef.current;
    const ctm = el?.getScreenCTM();
    if (!el || !ctm) return null;
    const pt = el.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return [p.x * mpp, p.y * mpp];
  }

  function aoPressionar(e: PointerEvent<SVGSVGElement>) {
    if (!modoAtivo || !selecionado || !e.isPrimary || e.button !== 0) return;
    const p = pontoDoPonteiro(e);
    if (!p || !pontoNoPoligono(p, selecionado.poligono)) return; // fora do cômodo: ignora
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    // Um clique simples só move a câmera e mantém para onde ela olhava.
    const inicial: PontoDeVista = { camera: p, alvo: vistaAtual?.alvo ?? p };
    arrastoRef.current = inicial;
    setArrasto(inicial);
  }

  function aoArrastar(e: PointerEvent<SVGSVGElement>) {
    const atual = arrastoRef.current;
    if (!atual) return;
    const p = pontoDoPonteiro(e);
    if (!p) return;
    const novo: PontoDeVista = { camera: atual.camera, alvo: limitar(p) };
    arrastoRef.current = novo;
    setArrasto(novo);
  }

  function aoSoltar(e: PointerEvent<SVGSVGElement>) {
    const final = arrastoRef.current;
    if (!final) return;
    arrastoRef.current = null;
    setArrasto(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    onPontoDeVista?.(final);
  }

  function aoTeclarPontoDeVista(e: KeyboardEvent<SVGSVGElement>) {
    if (!modoAtivo || !selecionado || e.target !== e.currentTarget) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onSairPontoDeVista?.();
      return;
    }
    const dir = TECLAS[e.key];
    if (!dir || !vistaAtual) return;
    e.preventDefault();
    const novo = e.shiftKey
      ? girarAlvo(vistaAtual, (dir[0] + dir[1]) * PASSO_GIRO_GRAUS)
      : moverCamera(vistaAtual, dir[0] * PASSO_CAMERA_M, dir[1] * PASSO_CAMERA_M, selecionado);
    if (novo !== vistaAtual) onPontoDeVista?.({ camera: novo.camera, alvo: limitar(novo.alvo) });
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      role="group"
      aria-label={
        modoAtivo
          ? "Planta 2D da maquete. Modo ponto de vista: clique onde fica a câmera e arraste para onde ela olha. Setas movem a câmera 0,1 m; Shift e setas giram o olhar; Esc sai."
          : "Planta 2D da maquete"
      }
      tabIndex={modoAtivo ? 0 : undefined}
      className={`block h-auto w-full touch-none select-none rounded-md border border-neutral-300 bg-[var(--branco)] ${
        modoAtivo ? "cursor-crosshair outline-none focus-visible:ring-2 focus-visible:ring-[var(--ouro)]" : ""
      }`}
      onPointerDown={aoPressionar}
      onPointerMove={aoArrastar}
      onPointerUp={aoSoltar}
      onPointerCancel={() => {
        arrastoRef.current = null;
        setArrasto(null);
      }}
      onKeyDown={aoTeclarPontoDeVista}
      onClick={() => {
        if (modoAtivo) return; // o clique do ponto de vista não deseleciona o cômodo
        onSelecionar(null);
        onSelecionarItem(null);
        setVertice(null);
      }}
    >
      <image href={imagemUrl} x={0} y={0} width={W} height={H} opacity={0.55} preserveAspectRatio="none" />

      {comodos
        .filter((c) => c.id !== selecionadoId)
        .map((c) => {
          const [cx, cy] = px([
            c.poligono.reduce((s, p) => s + p[0], 0) / c.poligono.length,
            c.poligono.reduce((s, p) => s + p[1], 0) / c.poligono.length,
          ]);
          return (
            <g
              key={c.id}
              className="cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onSelecionar(c.id);
                onSelecionarItem(null);
                setVertice(null);
              }}
            >
              <polygon
                points={pontos(c.poligono)}
                fill="var(--jade)"
                fillOpacity={0.14}
                stroke="var(--jade)"
                strokeWidth={raio / 4}
              />
              <text x={cx} y={cy} textAnchor="middle" fontSize={raio * 1.7} fill="var(--abissal)" className="pointer-events-none">
                {c.nome}
              </text>
            </g>
          );
        })}

      {paredes.map((w) => (
        <g
          key={w.id}
          className="cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            selecionarItem({ colecao: "paredes", id: w.id });
          }}
        >
          <line
            x1={px(w.a)[0]}
            y1={px(w.a)[1]}
            x2={px(w.b)[0]}
            y2={px(w.b)[1]}
            stroke="var(--abissal)"
            strokeOpacity={parede?.id === w.id ? 0.9 : 0.4}
            strokeWidth={Math.max(w.espessura / mpp, raio / 3)}
            strokeDasharray={ehMureta(w, dados) ? `${raio} ${raio / 2}` : undefined}
          />
          <line x1={px(w.a)[0]} y1={px(w.a)[1]} x2={px(w.b)[0]} y2={px(w.b)[1]} stroke="transparent" strokeWidth={raio * 2} />
        </g>
      ))}

      {aberturas.map((a) => (
        <g
          key={a.id}
          className="cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            selecionarItem({ colecao: "aberturas", id: a.id });
          }}
        >
          <line
            x1={px(a.a)[0]}
            y1={px(a.a)[1]}
            x2={px(a.b)[0]}
            y2={px(a.b)[1]}
            stroke="var(--bronze)"
            strokeWidth={abertura?.id === a.id ? raio : raio / 1.5}
            strokeDasharray={`${raio} ${raio / 2}`}
          />
          <line x1={px(a.a)[0]} y1={px(a.a)[1]} x2={px(a.b)[0]} y2={px(a.b)[1]} stroke="transparent" strokeWidth={raio * 2} />
        </g>
      ))}

      {moveis.map((x) => {
        const [cx, cy] = px(x.centro);
        const ativo = movel?.id === x.id;
        return (
          <g
            key={x.id}
            className="cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              selecionarItem({ colecao: "moveis", id: x.id });
            }}
          >
            <rect
              x={cx - x.largura / mpp / 2}
              y={cy - x.profundidade / mpp / 2}
              width={x.largura / mpp}
              height={x.profundidade / mpp}
              transform={`rotate(${x.rotacao_graus} ${cx} ${cy})`}
              fill="var(--bronze)"
              fillOpacity={ativo ? 0.5 : 0.25}
              stroke="var(--bronze)"
              strokeWidth={ativo ? raio / 3 : raio / 5}
            >
              <title>{x.tipo.replace(/_/g, " ")}</title>
            </rect>
          </g>
        );
      })}

      {selecionado ? (
        <g>
          <polygon
            points={pontos(selecionado.poligono)}
            fill="var(--ouro)"
            fillOpacity={0.28}
            stroke="var(--ouro)"
            strokeWidth={raio / 2.5}
          />
          {/* Com o modo ponto de vista ativo não há alças: o pointerdown de um canto vai ao svg. */}
          {!modoAtivo && selecionado.poligono.map((p, i) => {
            const prox = selecionado.poligono[(i + 1) % selecionado.poligono.length];
            const [mx, my] = px([(p[0] + prox[0]) / 2, (p[1] + prox[1]) / 2]);
            return (
              <g
                key={`meio-${i}`}
                role="button"
                tabIndex={0}
                aria-label={`Inserir vértice após o vértice ${i + 1}`}
                className="cursor-copy outline-none [&:focus-visible>circle]:stroke-[var(--ouro)]"
                onClick={(e) => {
                  e.stopPropagation();
                  onMudar(inserirVertice(dados, selecionado.id, i));
                  setVertice(i + 1);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onMudar(inserirVertice(dados, selecionado.id, i));
                    setVertice(i + 1);
                  }
                }}
              >
                <circle cx={mx} cy={my} r={raio * 1.8} fill="transparent" />
                <circle cx={mx} cy={my} r={raio * 0.55} fill="var(--branco)" stroke="var(--bronze)" strokeWidth={raio / 4} />
              </g>
            );
          })}
          {!modoAtivo && selecionado.poligono.map((p, i) => {
            const [cx, cy] = px(p);
            return (
              <Alca
                key={`v-${selecionado.id}-${i}`}
                cx={cx}
                cy={cy}
                raio={raio}
                ativa={vertice === i}
                rotulo={`Vértice ${i + 1} de ${selecionado.poligono.length} de ${selecionado.nome}. Setas movem 0,05 m; Shift move 0,5 m; Delete remove.`}
                svg={() => svgRef.current}
                onFoco={() => setVertice(i)}
                onArrastar={(q) => mover(i, m(q))}
                onTecla={(dx, dy) => mover(i, [Math.min(Math.max(p[0] + dx, 0), limite), Math.min(Math.max(p[1] + dy, 0), limite)])}
                onRemover={() => {
                  onMudar(removerVertice(dados, selecionado.id, i));
                  setVertice(null);
                }}
              />
            );
          })}
        </g>
      ) : null}

      {selecionado && vistaAtual ? (
        <g className="pointer-events-none" data-testid="ponto-de-vista" data-modo={modoAtivo ? "ativo" : "discreto"} opacity={modoAtivo ? 1 : 0.55}>
          <polygon
            points={conePontoDeVista(vistaAtual, alcanceDoCone(selecionado)).map((p) => px(p).join(",")).join(" ")}
            fill={COR_PONTO_DE_VISTA}
            fillOpacity={0.22}
            stroke={COR_PONTO_DE_VISTA}
            strokeWidth={raio / 4}
            strokeDasharray={modoAtivo ? undefined : `${raio} ${raio / 2}`}
          />
          <line
            x1={px(vistaAtual.camera)[0]}
            y1={px(vistaAtual.camera)[1]}
            x2={px(vistaAtual.alvo)[0]}
            y2={px(vistaAtual.alvo)[1]}
            stroke={COR_PONTO_DE_VISTA}
            strokeWidth={raio / 3}
          />
          <circle cx={px(vistaAtual.alvo)[0]} cy={px(vistaAtual.alvo)[1]} r={raio * 0.6} fill={COR_PONTO_DE_VISTA} />
          <circle
            cx={px(vistaAtual.camera)[0]}
            cy={px(vistaAtual.camera)[1]}
            r={raio * 0.9}
            fill="var(--branco)"
            stroke={COR_PONTO_DE_VISTA}
            strokeWidth={raio / 2.5}
          />
        </g>
      ) : null}

      {movel ? (
        <Alca
          cx={px(movel.centro)[0]}
          cy={px(movel.centro)[1]}
          raio={raio}
          ativa
          rotulo={`Móvel ${movel.tipo.replace(/_/g, " ")}. Setas movem 0,05 m; Shift move 0,5 m; Delete remove.`}
          svg={() => svgRef.current}
          onFoco={() => undefined}
          onArrastar={(q) => onMudar(moverMovel(dados, movel.id, m(q)))}
          onTecla={(dx, dy) => onMudar(moverMovel(dados, movel.id, limitar([movel.centro[0] + dx, movel.centro[1] + dy])))}
          onRemover={() => excluirItem({ colecao: "moveis", id: movel.id })}
        />
      ) : null}

      {abertura ? (
        <g>
          {(["a", "b"] as const).map((ponta) => {
            const [cx, cy] = px(abertura[ponta]);
            const mudar = (novo: Ponto) =>
              onMudar(
                ponta === "a" ? moverAbertura(dados, abertura.id, novo, abertura.b) : moverAbertura(dados, abertura.id, abertura.a, novo),
              );
            return (
              <Alca
                key={ponta}
                cx={cx}
                cy={cy}
                raio={raio}
                ativa
                rotulo={`Ponta ${ponta === "a" ? "inicial" : "final"} da abertura. Setas movem 0,05 m; Shift move 0,5 m; Delete remove a abertura.`}
                svg={() => svgRef.current}
                onFoco={() => undefined}
                onArrastar={(q) => mudar(m(q))}
                onTecla={(dx, dy) => mudar(limitar([abertura[ponta][0] + dx, abertura[ponta][1] + dy]))}
                onRemover={() => excluirItem({ colecao: "aberturas", id: abertura.id })}
              />
            );
          })}
        </g>
      ) : null}

      {parede ? (
        <g>
          {(["a", "b"] as const).map((ponta) => {
            const [cx, cy] = px(parede[ponta]);
            const mudar = (novo: Ponto) =>
              onMudar(
                ponta === "a" ? moverParede(dados, parede.id, novo, parede.b) : moverParede(dados, parede.id, parede.a, novo),
              );
            return (
              <Alca
                key={ponta}
                cx={cx}
                cy={cy}
                raio={raio}
                ativa
                rotulo={`Ponta ${ponta === "a" ? "inicial" : "final"} da parede. Setas movem 0,05 m; Shift move 0,5 m; Delete remove a parede.`}
                svg={() => svgRef.current}
                onFoco={() => undefined}
                onArrastar={(q) => mudar(m(q))}
                onTecla={(dx, dy) => mudar(limitar([parede[ponta][0] + dx, parede[ponta][1] + dy]))}
                onRemover={() => excluirItem({ colecao: "paredes", id: parede.id })}
              />
            );
          })}
        </g>
      ) : null}
    </svg>
  );
}
