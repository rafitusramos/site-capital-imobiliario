/**
 * Ponto de vista da foto do cômodo por IA: de onde a câmera olha (`camera`) e para onde (`alvo`),
 * ambos em metros na planta (origem no canto superior esquerdo, Y para baixo). Puro (sem three,
 * sem React, sem Supabase): usado pelo editor (cone no mapa) e pela rota `foto-ia`; travado em
 * tests/unidade/maquete-ponto-de-vista.test.ts.
 */
import { TIPOS_MOVEL } from "./catalogo-moveis";
import { ROTULO_ABERTURA, aberturasDoComodo } from "./fotos-ia";
import type { Comodo, DadosMaquete, Ponto } from "./tipos";
import { ALTURA_OLHOS, pontoNoPoligono } from "./vista";

export type PontoDeVista = { camera: Ponto; alvo: Ponto };

/** Abertura do cone de visão desenhado no editor. */
export const ABERTURA_CONE_GRAUS = 70;
/** Distância mínima entre câmera e alvo para haver direção. */
export const DISTANCIA_MINIMA = 0.2;
/** Abertura (ponto médio) até esse ângulo da direção do olhar conta como "o que se vê". */
const ANGULO_ABERTURA_GRAUS = 25;
/** Móvel com centro a até essa distância do alvo conta como "o que se vê". */
const RAIO_MOVEL_M = 1.0;
const FOLGA_LIMITE = 1.05;

const FEMININOS = new Set(["cama", "poltrona", "mesa", "cadeira", "escrivaninha", "bancada", "pia", "geladeira", "maquina", "banheira", "planta"]);

const finito = (p: Ponto) => Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** Limite (m) da planta para o ponto de vista: o mesmo da `Planta2D`. */
export function limiteDaPlanta(dados: DadosMaquete): number {
  return Math.max(dados.imagem.largura_px, dados.imagem.altura_px) * dados.escala.metros_por_px * FOLGA_LIMITE;
}

/** Mensagem de erro do ponto de vista, ou `null` se vale para gerar a foto do cômodo. */
export function validarPontoDeVista(dados: DadosMaquete, comodo: Comodo, v: PontoDeVista): string | null {
  if (!finito(v.camera) || !finito(v.alvo)) return "O ponto de vista é inválido.";
  const limite = limiteDaPlanta(dados);
  const dentro = (p: Ponto) => p[0] >= 0 && p[0] <= limite && p[1] >= 0 && p[1] <= limite;
  if (!dentro(v.camera) || !dentro(v.alvo)) return "O ponto de vista está fora da planta.";
  if (!pontoNoPoligono(v.camera, comodo.poligono)) return "A câmera precisa ficar dentro do cômodo.";
  if (Math.hypot(v.alvo[0] - v.camera[0], v.alvo[1] - v.camera[1]) < DISTANCIA_MINIMA) return "Arraste para indicar a direção do olhar.";
  return null;
}

/** Triângulo `[camera, borda1, borda2]` com a abertura dada em torno da direção câmera→alvo. */
export function conePontoDeVista(v: PontoDeVista, alcance: number, aberturaGraus: number = ABERTURA_CONE_GRAUS): Ponto[] {
  const base = Math.atan2(v.alvo[1] - v.camera[1], v.alvo[0] - v.camera[0]);
  const meia = (aberturaGraus / 2) * (Math.PI / 180);
  const borda = (ang: number): Ponto => [v.camera[0] + Math.cos(ang) * alcance, v.camera[1] + Math.sin(ang) * alcance];
  return [[v.camera[0], v.camera[1]], borda(base - meia), borda(base + meia)];
}

/** Passo do teclado ao mover a câmera (m) e ao girar o alvo (graus). */
export const PASSO_CAMERA_M = 0.1;
export const PASSO_GIRO_GRAUS = 10;
/** Distância câmera→alvo usada quando os dois coincidem e é preciso girar. */
const DISTANCIA_PADRAO_M = 1;

/** Move a câmera `dx, dy` (m) mantendo o alvo; recusa (devolve o mesmo ponto) sair do cômodo. */
export function moverCamera(v: PontoDeVista, dx: number, dy: number, comodo: Comodo): PontoDeVista {
  const nova: Ponto = [v.camera[0] + dx, v.camera[1] + dy];
  return pontoNoPoligono(nova, comodo.poligono) ? { camera: nova, alvo: v.alvo } : v;
}

/** Gira o alvo em torno da câmera (graus; positivo = sentido horário na planta, Y para baixo). */
export function girarAlvo(v: PontoDeVista, graus: number): PontoDeVista {
  let dx = v.alvo[0] - v.camera[0];
  let dy = v.alvo[1] - v.camera[1];
  if (Math.hypot(dx, dy) < 1e-9) {
    dx = DISTANCIA_PADRAO_M;
    dy = 0;
  }
  const rad = (graus * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { camera: v.camera, alvo: [v.camera[0] + dx * cos - dy * sin, v.camera[1] + dx * sin + dy * cos] };
}

/** Maior lado da caixa do cômodo: alcance do cone desenhado. */
export function alcanceDoCone(comodo: Comodo): number {
  const { x0, x1, y0, y1 } = caixa(comodo.poligono);
  return Math.max(x1 - x0, y1 - y0);
}

function caixa(poligono: Ponto[]) {
  const xs = poligono.map((p) => p[0]);
  const ys = poligono.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

function terco(f: number): -1 | 0 | 1 {
  return f < 1 / 3 ? -1 : f > 2 / 3 ? 1 : 0;
}

/** Posição da câmera no cômodo: "canto inferior direito", "lado esquerdo", "parte superior", "centro". */
function posicaoNoComodo(camera: Ponto, comodo: Comodo): string {
  const { x0, x1, y0, y1 } = caixa(comodo.poligono);
  const fx = x1 > x0 ? (camera[0] - x0) / (x1 - x0) : 0.5;
  const fy = y1 > y0 ? (camera[1] - y0) / (y1 - y0) : 0.5;
  const h = terco(fx);
  const vert = terco(fy);
  const hTxt = h < 0 ? "esquerdo" : "direito";
  const vTxt = vert < 0 ? "superior" : "inferior";
  if (h !== 0 && vert !== 0) return `canto ${vTxt} ${hTxt}`;
  if (h !== 0) return `lado ${hTxt}`;
  if (vert !== 0) return `parte ${vTxt}`;
  return "centro";
}

function artigoDaPosicao(posicao: string): string {
  return posicao.startsWith("parte") ? "da" : "do";
}

function aberturaVista(dados: DadosMaquete, v: PontoDeVista, daCamera: Comodo, doAlvo: Comodo | undefined): string | null {
  const dx = v.alvo[0] - v.camera[0];
  const dy = v.alvo[1] - v.camera[1];
  const dist = Math.hypot(dx, dy);
  let melhor: { texto: string; distAoAlvo: number } | null = null;
  for (const ab of dados.aberturas) {
    const meio: Ponto = [(ab.a[0] + ab.b[0]) / 2, (ab.a[1] + ab.b[1]) / 2];
    const mx = meio[0] - v.camera[0];
    const my = meio[1] - v.camera[1];
    const m = Math.hypot(mx, my);
    if (m < 1e-6 || mx * dx + my * dy <= 0) continue;
    const cos = Math.min(1, (mx * dx + my * dy) / (m * dist));
    if ((Math.acos(cos) * 180) / Math.PI > ANGULO_ABERTURA_GRAUS) continue;
    // aberturasDoComodo devolve 0 ou 1 item quando só esta abertura é considerada.
    const so = { ...dados, aberturas: [ab] };
    const achada = aberturasDoComodo(so, daCamera)[0] ?? (doAlvo ? aberturasDoComodo(so, doAlvo)[0] : undefined);
    if (!achada) continue;
    const destino = achada.levaA === null ? "que dá para o exterior" : `que leva a "${achada.levaA}"`;
    const distAoAlvo = Math.hypot(meio[0] - v.alvo[0], meio[1] - v.alvo[1]);
    if (!melhor || distAoAlvo < melhor.distAoAlvo) melhor = { texto: `a ${ROTULO_ABERTURA[ab.tipo]} ${destino}`, distAoAlvo };
  }
  return melhor?.texto ?? null;
}

function movelVisto(dados: DadosMaquete, comodo: Comodo, alvo: Ponto): string | null {
  let melhor: { texto: string; d: number } | null = null;
  for (const m of dados.moveis) {
    if (m.pavimento_id !== comodo.pavimento_id) continue;
    const d = Math.hypot(m.centro[0] - alvo[0], m.centro[1] - alvo[1]);
    if (d > RAIO_MOVEL_M || (melhor && d >= melhor.d)) continue;
    const nome = m.tipo in TIPOS_MOVEL ? m.tipo.replace(/_/g, " ") : String(m.tipo);
    melhor = { texto: `${FEMININOS.has(nome.split(" ")[0]) ? "a" : "o"} ${nome}`, d };
  }
  return melhor?.texto ?? null;
}

function paredeNaDirecao(v: PontoDeVista): string {
  const dx = v.alvo[0] - v.camera[0];
  const dy = v.alvo[1] - v.camera[1];
  if (Math.abs(dx) >= Math.abs(dy)) return `a parede ${dx >= 0 ? "à direita" : "à esquerda"}`;
  return `a parede ${dy >= 0 ? "para baixo" : "para cima"}`;
}

/** Frase do ponto de vista para o prompt da foto, a partir da planta (nunca devolve vazio). */
export function descreverPontoDeVista(dados: DadosMaquete, comodo: Comodo, v: PontoDeVista): string {
  const doAlvo = dados.comodos.find((c) => c.pavimento_id === comodo.pavimento_id && pontoNoPoligono(v.alvo, c.poligono));
  const outroComodo = doAlvo && doAlvo.id !== comodo.id ? doAlvo : undefined;
  const visto =
    aberturaVista(dados, v, comodo, doAlvo) ??
    (outroComodo ? `o ambiente "${outroComodo.nome}"` : null) ??
    movelVisto(dados, comodo, v.alvo) ??
    paredeNaDirecao(v);
  const posicao = posicaoNoComodo(v.camera, comodo);
  const altura = String(ALTURA_OLHOS).replace(".", ",");
  return `A foto é tirada ${artigoDaPosicao(posicao)} ${posicao} do ambiente "${comodo.nome}", na altura dos olhos (${altura} m), olhando para ${visto}.`;
}
