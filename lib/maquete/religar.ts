import type { Comodo, Ponto } from "./tipos";

export interface FotoLigada {
  id: string;
  comodo_id: string | null;
}

/** Minúsculo, sem acento, sem espaços nas pontas: "Suíte " → "suite". */
function normalizar(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function caixa(poligono: Ponto[]): { x1: number; y1: number; x2: number; y2: number } {
  const xs = poligono.map((p) => p[0]);
  const ys = poligono.map((p) => p[1]);
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

function areaInterseccao(a: Ponto[], b: Ponto[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const ca = caixa(a);
  const cb = caixa(b);
  const w = Math.min(ca.x2, cb.x2) - Math.max(ca.x1, cb.x1);
  const h = Math.min(ca.y2, cb.y2) - Math.max(ca.y1, cb.y1);
  return w > 0 && h > 0 ? w * h : 0;
}

function equivalente(antigo: Comodo, novos: Comodo[]): Comodo | null {
  const mesmoTipo = novos.filter((n) => n.tipo === antigo.tipo);
  const nome = normalizar(antigo.nome);
  const porNome = mesmoTipo.find((n) => normalizar(n.nome) === nome);
  if (porNome) return porNome;

  let melhor: Comodo | null = null;
  let melhorArea = 0;
  for (const n of mesmoTipo) {
    const area = areaInterseccao(antigo.poligono, n.poligono);
    if (area > melhorArea) {
      melhor = n;
      melhorArea = area;
    }
  }
  return melhor;
}

/**
 * Religa as fotos aos cômodos da maquete regerada. Ordem da regra: mesmo `tipo`
 * e mesmo nome normalizado; senão maior interseção de caixas delimitadoras entre
 * cômodos do mesmo `tipo`; senão `null` (bandeja). Nenhuma foto some do resultado,
 * e um cômodo novo pode receber fotos de mais de um antigo.
 */
export function religarFotos(fotos: FotoLigada[], antigos: Comodo[], novos: Comodo[]): FotoLigada[] {
  return fotos.map((foto) => {
    if (foto.comodo_id === null) return { id: foto.id, comodo_id: null };
    const antigo = antigos.find((c) => c.id === foto.comodo_id);
    const alvo = antigo ? equivalente(antigo, novos) : null;
    return { id: foto.id, comodo_id: alvo ? alvo.id : null };
  });
}
