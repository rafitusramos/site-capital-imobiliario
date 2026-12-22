import { TIPOS_MOVEL } from "./catalogo-moveis";

/**
 * Móveis da maquete montados em peças simples (caixas, cilindros, esferas), para a
 * cena ler como mobília e não como bloco. Módulo puro: o renderizador
 * (`components/maquete/Moveis.tsx`) é quem desenha; trocar por modelos GLB depois
 * mexe só nele.
 *
 * Coordenadas locais do móvel, em metros: x ∈ [−largura/2, largura/2],
 * y ∈ [0, altura], z ∈ [−profundidade/2, profundidade/2]. Encosto, cabeceira e
 * fundo ficam no lado −z; a frente (portas, gavetas, boca do fogão) é +z.
 */
export type FormaPeca = "caixa" | "caixa_arredondada" | "cilindro" | "esfera";

export interface Peca {
  forma: FormaPeca;
  /** Centro da peça no espaço local do móvel. */
  centro: [number, number, number];
  /** Extensão total em x, y, z (cilindro e esfera: diâmetros; o cilindro tem eixo em y). */
  tamanho: [number, number, number];
  /** `#rrggbb` ou `#rrggbbaa` (alfa < ff vira material translúcido). */
  cor: string;
}

/** Cores de detalhe (as cores-base vêm de `TIPOS_MOVEL`). */
const COR_ESCURA = "#3a3631";
const COR_METAL = "#8c9093";
const COR_PORCELANA = "#f4f4f2";
const COR_VIDRO = "#bfdfe8";
const COR_PANO = "#e9e4da";
const COR_FOLHA = "#4f7a45";
const COR_TERRA = "#8b5e3c";

/** Menor dimensão que uma peça pode ter: nunca zero, nunca fora do retângulo. */
const MINIMO = 1e-3;

function limitar(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

function misturar(hex: string, alvo: number, t: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const canal = (c: number) => Math.round(c + (alvo - c) * t);
  const r = canal((n >> 16) & 255);
  const g = canal((n >> 8) & 255);
  const b = canal(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

const clarear = (hex: string, t: number) => misturar(hex, 255, t);
const escurecer = (hex: string, t: number) => misturar(hex, 0, t);

class Montador {
  readonly pecas: Peca[] = [];

  constructor(
    readonly l: number,
    readonly p: number,
    readonly h: number,
  ) {}

  /**
   * Acrescenta uma peça pelo centro e pelo tamanho; o tamanho é limitado ao
   * retângulo do móvel e o centro é empurrado para dentro. Assim, por mais
   * minúsculo ou enorme que seja o móvel, nada vaza e nada zera.
   */
  add(
    forma: FormaPeca,
    centro: [number, number, number],
    tamanho: [number, number, number],
    cor: string,
  ): this {
    const tx = limitar(tamanho[0], MINIMO, this.l);
    const ty = limitar(tamanho[1], MINIMO, this.h);
    const tz = limitar(tamanho[2], MINIMO, this.p);
    this.pecas.push({
      forma,
      centro: [
        limitar(centro[0], -this.l / 2 + tx / 2, this.l / 2 - tx / 2),
        limitar(centro[1], ty / 2, this.h - ty / 2),
        limitar(centro[2], -this.p / 2 + tz / 2, this.p / 2 - tz / 2),
      ],
      tamanho: [tx, ty, tz],
      cor,
    });
    return this;
  }
}

type Construtor = (m: Montador, cor: string) => void;

/** Perna fina nos quatro cantos, de y=0 até `altura`. */
function pernas(m: Montador, altura: number, cor: string, espessura: number) {
  const e = Math.min(espessura, m.l * 0.2, m.p * 0.2);
  const dx = m.l / 2 - e / 2;
  const dz = m.p / 2 - e / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      m.add("caixa", [sx * dx, altura / 2, sz * dz], [e, altura, e], cor);
    }
  }
}

/** Puxador/linha de porta na frente (+z) do móvel. */
function frontal(m: Montador): { z: number; e: number } {
  const e = Math.min(0.02, m.p * 0.05);
  return { z: m.p / 2 - e / 2, e };
}

const cama = (casal: boolean): Construtor => (m, cor) => {
  const { l, p, h } = m;
  const cabeceira = Math.min(0.08, p * 0.08);
  m.add("caixa", [0, 0.15 * h, 0], [l, 0.3 * h, p], escurecer(cor, 0.35));
  const zc = -p / 2 + cabeceira + (p - cabeceira) / 2;
  m.add("caixa_arredondada", [0, 0.45 * h, zc], [l * 0.95, 0.3 * h, (p - cabeceira) * 0.98], clarear(cor, 0.5));
  const nTrav = casal ? 2 : 1;
  const largTrav = (l * 0.94) / nTrav - 0.04 * l;
  const zTrav = -p / 2 + cabeceira + p * 0.04 + p * 0.075;
  for (let i = 0; i < nTrav; i++) {
    const cx = nTrav === 1 ? 0 : (i === 0 ? -1 : 1) * (l * 0.235);
    m.add("caixa_arredondada", [cx, 0.675 * h, zTrav], [largTrav, 0.15 * h, p * 0.15], COR_PANO);
  }
  m.add("caixa_arredondada", [0, 0.63 * h, p / 2 - p * 0.28], [l * 0.97, 0.08 * h, p * 0.55], escurecer(cor, 0.2));
  m.add("caixa", [0, h / 2, -p / 2 + cabeceira / 2], [l, h, cabeceira], escurecer(cor, 0.45));
};

const assentoEstofado = (poltrona: boolean): Construtor => (m, cor) => {
  const { l, p, h } = m;
  const braco = Math.min(l * 0.12, 0.18);
  const espEncosto = p * 0.25;
  m.add("caixa", [0, 0.2 * h, 0], [l, 0.4 * h, p], escurecer(cor, 0.2));
  m.add("caixa_arredondada", [0, 0.475 * h, p / 2 - (p * 0.75) / 2], [l - 2 * braco, 0.15 * h, p * 0.75], clarear(cor, 0.1));
  m.add("caixa_arredondada", [0, 0.7 * h, -p / 2 + espEncosto / 2], [l, 0.6 * h, espEncosto], cor);
  for (const s of [-1, 1]) {
    m.add("caixa_arredondada", [s * (l / 2 - braco / 2), 0.325 * h, p / 2 - (p * 0.8) / 2], [braco, 0.65 * h, p * 0.8], escurecer(cor, 0.1));
  }
  const n = poltrona ? 1 : 2;
  const largura = (l - 2 * braco) / n;
  for (let i = 0; i < n; i++) {
    const cx = -(l - 2 * braco) / 2 + largura * (i + 0.5);
    m.add("caixa_arredondada", [cx, 0.65 * h, -p / 2 + espEncosto + p * 0.07], [largura * 0.85, 0.2 * h, p * 0.14], clarear(cor, 0.3));
  }
};

const mesa = (comGaveta: boolean): Construtor => (m, cor) => {
  const { l, p, h } = m;
  const tampo = Math.max(0.03, h * 0.08);
  m.add("caixa", [0, h - tampo / 2, 0], [l, tampo, p], cor);
  pernas(m, h - tampo, escurecer(cor, 0.25), 0.06);
  if (comGaveta) {
    m.add("caixa", [0, h - tampo - 0.04, 0], [l * 0.9, 0.08, p * 0.12], escurecer(cor, 0.2));
  }
};

const cadeira: Construtor = (m, cor) => {
  const { l, p, h } = m;
  const assento = 0.06 * h;
  m.add("caixa_arredondada", [0, 0.5 * h, 0], [l, assento, p], cor);
  pernas(m, 0.5 * h - assento / 2, escurecer(cor, 0.25), 0.04);
  m.add("caixa_arredondada", [0, (0.5 * h + assento / 2 + h) / 2, -p / 2 + p * 0.05], [l, h - (0.5 * h + assento / 2), p * 0.1], escurecer(cor, 0.1));
};

const rack: Construtor = (m, cor) => {
  const { l, p, h } = m;
  m.add("caixa", [0, 0.425 * h, 0], [l, 0.85 * h, p], cor);
  m.add("caixa", [0, 0.925 * h, 0], [l, 0.15 * h, p], escurecer(cor, 0.3));
  const f = frontal(m);
  for (const s of [-1, 1]) {
    m.add("caixa", [s * l * 0.245, 0.42 * h, f.z], [l * 0.47, 0.7 * h, f.e], escurecer(cor, 0.15));
  }
};

const armario: Construtor = (m, cor) => {
  const { l, p, h } = m;
  m.add("caixa", [0, h / 2, 0], [l, h, p], cor);
  const f = frontal(m);
  for (const s of [-1, 1]) {
    m.add("caixa", [s * l * 0.247, h / 2, f.z], [l * 0.48, h * 0.96, f.e], clarear(cor, 0.2));
    m.add("caixa", [s * l * 0.04, h * 0.5, f.z], [0.02, Math.min(0.18, h * 0.12), f.e], COR_METAL);
  }
};

/** Bancada, pia e fogão partilham o corpo com portas. */
function corpoDeBancada(m: Montador, cor: string, alturaTampo: number) {
  const { l, p, h } = m;
  m.add("caixa", [0, (h - alturaTampo) / 2, 0], [l * 0.98, h - alturaTampo, p * 0.96], escurecer(cor, 0.25));
  m.add("caixa", [0, h - alturaTampo / 2, 0], [l, alturaTampo, p], cor);
  const f = frontal(m);
  const n = l > 1.2 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const cx = -l / 2 + (l / n) * (i + 0.5);
    m.add("caixa", [cx, (h - alturaTampo) / 2, f.z], [(l / n) * 0.92, (h - alturaTampo) * 0.9, f.e], escurecer(cor, 0.1));
  }
}

const bancada: Construtor = (m, cor) => corpoDeBancada(m, cor, 0.04);

const pia: Construtor = (m, cor) => {
  const { l, p, h } = m;
  corpoDeBancada(m, cor, 0.05);
  m.add("caixa_arredondada", [0, h - 0.015, 0], [l * 0.4, 0.03, p * 0.6], COR_METAL);
  m.add("cilindro", [0, h - 0.03, -p / 2 + p * 0.12], [Math.min(0.03, l * 0.1), 0.06, Math.min(0.03, l * 0.1)], COR_METAL);
};

const fogao: Construtor = (m, cor) => {
  const { l, p, h } = m;
  m.add("caixa", [0, 0.485 * h, 0], [l, 0.97 * h, p], cor);
  const f = frontal(m);
  m.add("caixa", [0, 0.4 * h, f.z], [l * 0.82, 0.5 * h, f.e], COR_ESCURA);
  m.add("caixa", [0, 0.68 * h, f.z], [l * 0.7, 0.04 * h, f.e], COR_METAL);
  const d = Math.min(l * 0.3, p * 0.3, 0.16);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      m.add("cilindro", [sx * l * 0.22, h - 0.015 * h, sz * p * 0.22], [d, 0.03 * h, d], COR_ESCURA);
    }
  }
};

const geladeira: Construtor = (m, cor) => {
  const { l, p, h } = m;
  m.add("caixa_arredondada", [0, h / 2, 0], [l, h, p], cor);
  const f = frontal(m);
  m.add("caixa", [0, 0.6 * h, f.z], [l * 0.98, 0.01 * h + 0.01, f.e], COR_ESCURA);
  for (const y of [0.7, 0.4]) {
    m.add("caixa", [l * 0.38, y * h, f.z], [0.025, 0.2 * h, f.e * 1.5], COR_METAL);
  }
};

const maquinaLavar: Construtor = (m, cor) => {
  const { l, p, h } = m;
  m.add("caixa", [0, h / 2, 0], [l, h, p], cor);
  const f = frontal(m);
  const d = Math.min(l, h) * 0.6;
  m.add("esfera", [0, h * 0.45, p / 2 - f.e], [d, d, Math.min(0.06, p * 0.2)], `${COR_VIDRO}aa`);
  m.add("caixa", [0, h * 0.92, f.z], [l * 0.8, h * 0.08, f.e], COR_METAL);
};

const vasoSanitario: Construtor = (m, cor) => {
  const { l, p, h } = m;
  m.add("caixa_arredondada", [0, h * 0.5, -p / 2 + p * 0.12], [l * 0.8, h, p * 0.24], COR_PORCELANA);
  m.add("caixa_arredondada", [0, h * 0.25, p * 0.12], [l * 0.9, h * 0.5, p * 0.7], cor);
  m.add("caixa_arredondada", [0, h * 0.55, p * 0.12], [l * 0.82, h * 0.1, p * 0.62], clarear(cor, 0.3));
};

const lavatorio: Construtor = (m, cor) => {
  const { l, p, h } = m;
  const d = Math.min(l, p) * 0.3;
  m.add("cilindro", [0, h * 0.35, -p * 0.05], [d, h * 0.7, d], COR_PORCELANA);
  m.add("caixa_arredondada", [0, h * 0.8, 0], [l, h * 0.2, p], cor);
  m.add("cilindro", [0, h * 0.95, -p / 2 + p * 0.12], [Math.min(0.03, l * 0.1), h * 0.1, Math.min(0.03, l * 0.1)], COR_METAL);
};

const chuveiro: Construtor = (m, cor) => {
  const { l, p, h } = m;
  m.add("caixa", [0, 0.01 * h, 0], [l, 0.02 * h, p], cor);
  const d = Math.min(l, p) * 0.12;
  m.add("cilindro", [0, 0.03 * h, 0], [d, 0.02 * h, d], COR_ESCURA);
  m.add("caixa", [0, h / 2, 0], [l, h, p], `${COR_VIDRO}40`);
  m.add("cilindro", [0, h * 0.97, -p / 2 + p * 0.1], [Math.min(0.12, l * 0.3), 0.03 * h, Math.min(0.12, l * 0.3)], COR_METAL);
};

const banheira: Construtor = (m, cor) => {
  const { l, p, h } = m;
  m.add("caixa_arredondada", [0, h / 2, 0], [l, h, p], cor);
  const e = Math.min(0.08, l * 0.12, p * 0.12);
  m.add("caixa_arredondada", [0, h * 0.985, 0], [l - 2 * e, h * 0.03, p - 2 * e], `${COR_VIDRO}99`);
  m.add("cilindro", [0, h * 0.9, -p / 2 + e], [0.03, h * 0.2, 0.03], COR_METAL);
};

const planta: Construtor = (m, cor) => {
  const { l, p, h } = m;
  const d = Math.min(l, p);
  m.add("cilindro", [0, h * 0.15, 0], [d * 0.55, h * 0.3, d * 0.55], COR_TERRA);
  m.add("esfera", [0, h * 0.65, 0], [d, h * 0.7, d], cor);
  m.add("esfera", [d * 0.1, h * 0.75, -d * 0.05], [d * 0.55, h * 0.5, d * 0.55], COR_FOLHA);
};

const outro: Construtor = (m, cor) => {
  m.add("caixa_arredondada", [0, m.h / 2, 0], [m.l, m.h, m.p], cor);
};

const CONSTRUTORES: Record<keyof typeof TIPOS_MOVEL, Construtor> = {
  cama_casal: cama(true),
  cama_solteiro: cama(false),
  sofa: assentoEstofado(false),
  poltrona: assentoEstofado(true),
  mesa_jantar: mesa(false),
  cadeira,
  mesa_centro: mesa(false),
  rack,
  armario,
  escrivaninha: mesa(true),
  bancada,
  pia,
  fogao,
  geladeira,
  maquina_lavar: maquinaLavar,
  vaso_sanitario: vasoSanitario,
  lavatorio,
  chuveiro,
  banheira,
  planta,
  outro,
};

const FORMAS_PLANAS: ReadonlySet<FormaPeca> = new Set(["caixa", "caixa_arredondada"]);
/** Recuo da peça de baixo quando duas faces cairiam no mesmo plano (5 mm). */
const RECUO = 0.005;
const FOLGA_COPLANAR = 1e-4;

/**
 * Desfaz faces coplanares (z-fighting): quando uma peça posterior tem uma face
 * no mesmo plano, voltada para o mesmo lado, de uma peça anterior (frente de porta
 * sobre o corpo, cuba sobre o tampo, cabeceira sobre a base), a anterior recua
 * `RECUO` nessa face. A posterior fica 5 mm saliente e nada sai do retângulo. A
 * face de baixo (y mínimo) não conta: ninguém a vê.
 */
function separarFacesCoplanares(pecas: Peca[]): Peca[] {
  const lim = pecas.map((q) => ({
    min: q.centro.map((c, i) => c - q.tamanho[i] / 2),
    max: q.centro.map((c, i) => c + q.tamanho[i] / 2),
  }));
  for (let passada = 0; passada < 8; passada++) {
    let mudou = false;
    for (let j = 1; j < pecas.length; j++) {
      if (!FORMAS_PLANAS.has(pecas[j].forma)) continue;
      for (let i = 0; i < j; i++) {
        if (!FORMAS_PLANAS.has(pecas[i].forma)) continue;
        for (let eixo = 0; eixo < 3; eixo++) {
          for (const sinal of [-1, 1]) {
            if (eixo === 1 && sinal === -1) continue;
            const pi = sinal < 0 ? lim[i].min[eixo] : lim[i].max[eixo];
            const pj = sinal < 0 ? lim[j].min[eixo] : lim[j].max[eixo];
            if (Math.abs(pi - pj) > FOLGA_COPLANAR) continue;
            const sobrepoe = [0, 1, 2]
              .filter((e) => e !== eixo)
              .every(
                (e) =>
                  Math.min(lim[i].max[e], lim[j].max[e]) - Math.max(lim[i].min[e], lim[j].min[e]) >
                  FOLGA_COPLANAR,
              );
            if (!sobrepoe) continue;
            const recuo = Math.min(RECUO, (lim[i].max[eixo] - lim[i].min[eixo]) * 0.25);
            if (sinal < 0) lim[i].min[eixo] += recuo;
            else lim[i].max[eixo] -= recuo;
            mudou = true;
          }
        }
      }
    }
    if (!mudou) break;
  }
  return pecas.map((q, k) => ({
    ...q,
    centro: lim[k].min.map((v, e) => (v + lim[k].max[e]) / 2) as [number, number, number],
    tamanho: lim[k].min.map((v, e) => lim[k].max[e] - v) as [number, number, number],
  }));
}

function chaveDoTipo(tipo: string): keyof typeof TIPOS_MOVEL {
  return Object.prototype.hasOwnProperty.call(TIPOS_MOVEL, tipo)
    ? (tipo as keyof typeof TIPOS_MOVEL)
    : "outro";
}

/**
 * Peças que compõem o móvel. Tipo fora do catálogo cai em `outro`. Dimensões
 * proporcionais a `largura`/`profundidade`, com espessuras mínimas limitadas, de
 * modo que toda peça fica dentro de `[−l/2, l/2] × [0, altura] × [−p/2, p/2]`.
 */
export function pecasDoMovel(tipo: string, largura: number, profundidade: number): Peca[] {
  const chave = chaveDoTipo(tipo);
  const { altura, cor } = TIPOS_MOVEL[chave];
  const m = new Montador(Math.max(largura, MINIMO), Math.max(profundidade, MINIMO), altura);
  CONSTRUTORES[chave](m, cor);
  return separarFacesCoplanares(m.pecas);
}
