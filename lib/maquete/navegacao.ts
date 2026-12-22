import type { DadosMaquete } from "./tipos";

export type EstadoNavegacao =
  | { modo: "visao_geral"; pavimentoId: string }
  | { modo: "comodo"; comodoId: string };

export type AcaoNavegacao =
  | { tipo: "entrar"; comodoId: string }
  | { tipo: "proximo" }
  | { tipo: "anterior" }
  | { tipo: "voltar" }
  | { tipo: "pavimento"; pavimentoId: string };

export function navegar(
  estado: EstadoNavegacao,
  acao: AcaoNavegacao,
  dados: DadosMaquete,
): EstadoNavegacao {
  const { comodos } = dados;
  switch (acao.tipo) {
    case "entrar":
      return comodos.some((c) => c.id === acao.comodoId) ? { modo: "comodo", comodoId: acao.comodoId } : estado;
    case "pavimento":
      return { modo: "visao_geral", pavimentoId: acao.pavimentoId };
    case "voltar": {
      if (estado.modo === "visao_geral") return estado;
      const c = comodos.find((x) => x.id === estado.comodoId);
      return c ? { modo: "visao_geral", pavimentoId: c.pavimento_id } : estado;
    }
    case "proximo":
    case "anterior": {
      if (comodos.length === 0) return estado;
      const passo = acao.tipo === "proximo" ? 1 : -1;
      if (estado.modo === "visao_geral") {
        const doPav = comodos.filter((c) => c.pavimento_id === estado.pavimentoId);
        const alvo = (passo === 1 ? doPav[0] : doPav[doPav.length - 1]) ?? comodos[0];
        return { modo: "comodo", comodoId: alvo.id };
      }
      const i = comodos.findIndex((c) => c.id === estado.comodoId);
      if (i < 0) return { modo: "comodo", comodoId: comodos[0].id };
      return { modo: "comodo", comodoId: comodos[(i + passo + comodos.length) % comodos.length].id };
    }
  }
}
