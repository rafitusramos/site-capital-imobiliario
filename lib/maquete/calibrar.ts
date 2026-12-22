import type { DadosMaquete, Ponto, TipoComodo } from "./tipos";

export const TIPOS_FORA_DA_CALIBRACAO: TipoComodo[] = ["externo", "garagem"];
/** Soma dos cômodos ≈ 90% da área privativa: as paredes ocupam o resto. */
export const FATOR_PAREDES = 0.9;

const AVISO_SEM_AREA = "Sem área cadastrada na tipologia: escala estimada pela IA.";
const AVISO_DIVERGIU = "A escala da IA divergiu muito da área cadastrada. Confira as medidas.";

/** Fórmula do laço (shoelace), valor absoluto. */
export function areaPoligono(p: Ponto[]): number {
  let soma = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    soma += x1 * y2 - x2 * y1;
  }
  return Math.abs(soma) / 2;
}

export function areaTotalComodos(dados: DadosMaquete): number {
  return dados.comodos
    .filter((c) => !TIPOS_FORA_DA_CALIBRACAO.includes(c.tipo))
    .reduce((s, c) => s + areaPoligono(c.poligono), 0);
}

function escalar(dados: DadosMaquete, k: number): DadosMaquete {
  const p = ([x, y]: Ponto): Ponto => [x * k, y * k];
  return {
    ...dados,
    escala: { metros_por_px: dados.escala.metros_por_px * k, fonte: "area_tipologia" },
    comodos: dados.comodos.map((c) => ({ ...c, poligono: c.poligono.map(p) })),
    paredes: dados.paredes.map((w) => ({ ...w, a: p(w.a), b: p(w.b) })),
    aberturas: dados.aberturas.map((a) => ({ ...a, a: p(a.a), b: p(a.b) })),
    moveis: dados.moveis.map((m) => ({
      ...m,
      centro: p(m.centro),
      largura: m.largura * k,
      profundidade: m.profundidade * k,
    })),
  };
}

export function calibrarEscala(
  dados: DadosMaquete,
  areaTipologia: number | null,
): { dados: DadosMaquete; aviso: string | null } {
  const atual = areaTotalComodos(dados);
  if (areaTipologia == null || !Number.isFinite(areaTipologia) || areaTipologia <= 0 || atual <= 0) {
    return {
      dados: {
        ...dados,
        escala: { ...dados.escala, fonte: dados.escala.fonte === "area_tipologia" ? "ia" : dados.escala.fonte },
      },
      aviso: AVISO_SEM_AREA,
    };
  }
  const k = Math.sqrt((areaTipologia * FATOR_PAREDES) / atual);
  return {
    dados: escalar(dados, k),
    aviso: k < 0.65 || k > 1.5 ? AVISO_DIVERGIU : null,
  };
}
