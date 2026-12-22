/**
 * Acabamento do piso por tipo de cômodo. Módulo puro: a textura em si
 * (canvas) vive em `components/maquete/texturas.ts`.
 */
import type { Comodo } from "./tipos";

export type Acabamento = "madeira" | "ceramica" | "deck" | "cimento" | "grama";

/** Ordem do seletor de piso no editor. */
export const ACABAMENTOS: readonly Acabamento[] = ["madeira", "ceramica", "deck", "cimento", "grama"];

export const ROTULOS_ACABAMENTO: Record<Acabamento, string> = {
  madeira: "Madeira",
  ceramica: "Cerâmica",
  deck: "Deck",
  cimento: "Cimento",
  grama: "Gramado",
};

const POR_TIPO: Record<string, Acabamento> = {
  banheiro: "ceramica",
  cozinha: "ceramica",
  servico: "ceramica",
  varanda: "deck",
  externo: "deck",
  garagem: "cimento",
};

/** Madeira é o padrão: sala, dormitório, suíte, closet, circulação, outro e qualquer tipo desconhecido. */
export function acabamentoDoPiso(tipo: string): Acabamento {
  return Object.prototype.hasOwnProperty.call(POR_TIPO, tipo) ? POR_TIPO[tipo] : "madeira";
}

/** Piso efetivo do cômodo: a escolha do editor (`piso`) vence; ausente = automático pelo tipo. */
export function acabamentoDoComodo(c: Pick<Comodo, "tipo" | "piso">): Acabamento {
  return c.piso ?? acabamentoDoPiso(c.tipo);
}

/** Metros cobertos por uma repetição da textura. */
export const TAMANHO_TEXTURA_M: Record<Acabamento, number> = {
  madeira: 1.2,
  ceramica: 0.6,
  deck: 1.0,
  cimento: 2.0,
  grama: 1.5,
};

/** Espessura da laje sob a planta, em metros. */
export const ESPESSURA_BASE = 0.15;
