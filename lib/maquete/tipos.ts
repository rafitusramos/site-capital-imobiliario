import type { Acabamento } from "./acabamentos";
import type { TIPOS_MOVEL } from "./catalogo-moveis";

export type TipoComodo =
  | "sala"
  | "dormitorio"
  | "suite"
  | "banheiro"
  | "cozinha"
  | "servico"
  | "varanda"
  | "circulacao"
  | "closet"
  | "garagem"
  | "externo"
  | "outro";

export type TipoAbertura = "porta" | "porta_correr" | "janela" | "porta_janela";

export type TipoMovel = keyof typeof TIPOS_MOVEL;

/** [x, y] em metros; origem no canto superior esquerdo da imagem, Y cresce para baixo. */
export type Ponto = [number, number];

export type FonteEscala = "area_tipologia" | "manual" | "ia";

export interface Pavimento {
  id: string;
  nome: string;
  nivel: number;
  pe_direito: number;
}

export interface Comodo {
  id: string;
  pavimento_id: string;
  nome: string;
  tipo: TipoComodo;
  poligono: Ponto[];
  /** Ausente = automático pelo tipo (`acabamentoDoPiso`); presente = escolha do editor. */
  piso?: Acabamento;
}

export interface Parede {
  id: string;
  pavimento_id: string;
  a: Ponto;
  b: Ponto;
  espessura: number;
  externa: boolean;
  /** Ausente = automático (regra de `mureta.ts`); `true`/`false` = escolha do editor. */
  mureta?: boolean;
}

export interface Abertura {
  id: string;
  pavimento_id: string;
  tipo: TipoAbertura;
  a: Ponto;
  b: Ponto;
}

export interface Movel {
  id: string;
  pavimento_id: string;
  tipo: TipoMovel;
  centro: Ponto;
  largura: number;
  profundidade: number;
  rotacao_graus: number;
}

export interface DadosMaquete {
  versao: 1;
  imagem: { largura_px: number; altura_px: number };
  escala: { metros_por_px: number; fonte: FonteEscala };
  pavimentos: Pavimento[];
  comodos: Comodo[];
  paredes: Parede[];
  aberturas: Abertura[];
  moveis: Movel[];
}

/** Saída do Gemini (schema do spike), em grade normalizada 0–1000 por eixo. */
export interface RespostaGemini {
  tipo_de_imagem: string;
  escala: { metros_por_unidade: number | null; como_estimou?: string };
  pavimentos: {
    nome: string;
    comodos: {
      nome: string;
      tipo: string;
      poligono: number[][];
      area_m2_estimada?: number | null;
    }[];
    paredes: { x1: number; y1: number; x2: number; y2: number; externa?: boolean }[];
    aberturas: { x1: number; y1: number; x2: number; y2: number; tipo: string }[];
    moveis: { tipo: string; caixa: number[]; rotacao_graus?: number | null }[];
  }[];
  observacoes?: string;
}
