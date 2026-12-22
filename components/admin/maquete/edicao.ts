import type { Acabamento } from "@/lib/maquete/acabamentos";
import type { Abertura, Comodo, DadosMaquete, Movel, Parede, Ponto, TipoAbertura, TipoComodo, TipoMovel } from "@/lib/maquete/tipos";

/**
 * Operações puras de edição da maquete. Cada uma devolve NOVOS `DadosMaquete`
 * (nunca muta a entrada) e id/índice desconhecido devolve os dados como estão.
 */

export type Colecao = "comodos" | "paredes" | "aberturas" | "moveis";
/** Item da planta (fora cômodo) que está selecionado para mover ou excluir. */
export interface ItemSelecionado {
  colecao: "paredes" | "aberturas" | "moveis";
  id: string;
}
type ItemDe = { comodos: Comodo; paredes: Parede; aberturas: Abertura; moveis: Movel };

export const PASSO_TECLADO_M = 0.05;
export const PASSO_TECLADO_GRANDE_M = 0.5;

function mapearComodo(d: DadosMaquete, comodoId: string, fn: (c: Comodo) => Comodo): DadosMaquete {
  if (!d.comodos.some((c) => c.id === comodoId)) return d;
  return { ...d, comodos: d.comodos.map((c) => (c.id === comodoId ? fn(c) : c)) };
}

export function moverVertice(d: DadosMaquete, comodoId: string, indice: number, p: Ponto): DadosMaquete {
  return mapearComodo(d, comodoId, (c) => {
    if (indice < 0 || indice >= c.poligono.length) return c;
    return { ...c, poligono: c.poligono.map((v, i) => (i === indice ? ([p[0], p[1]] as Ponto) : v)) };
  });
}

/** Insere o ponto médio entre `indiceAposDe` e o próximo vértice (o último fecha com o primeiro). */
export function inserirVertice(d: DadosMaquete, comodoId: string, indiceAposDe: number): DadosMaquete {
  return mapearComodo(d, comodoId, (c) => {
    const n = c.poligono.length;
    if (indiceAposDe < 0 || indiceAposDe >= n) return c;
    const a = c.poligono[indiceAposDe];
    const b = c.poligono[(indiceAposDe + 1) % n];
    const meio: Ponto = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const poligono = [...c.poligono.slice(0, indiceAposDe + 1), meio, ...c.poligono.slice(indiceAposDe + 1)];
    return { ...c, poligono };
  });
}

/** Mantém o mínimo de 3 vértices: abaixo disso devolve os mesmos dados. */
export function removerVertice(d: DadosMaquete, comodoId: string, indice: number): DadosMaquete {
  const c = d.comodos.find((x) => x.id === comodoId);
  if (!c || c.poligono.length <= 3 || indice < 0 || indice >= c.poligono.length) return d;
  return mapearComodo(d, comodoId, (x) => ({ ...x, poligono: x.poligono.filter((_, i) => i !== indice) }));
}

export function moverParede(d: DadosMaquete, paredeId: string, a: Ponto, b: Ponto): DadosMaquete {
  if (!d.paredes.some((w) => w.id === paredeId)) return d;
  return {
    ...d,
    paredes: d.paredes.map((w) => (w.id === paredeId ? { ...w, a: [a[0], a[1]], b: [b[0], b[1]] } : w)),
  };
}

/** `undefined` volta para o automático: a chave `mureta` sai da parede (nunca fica `undefined` literal). */
export function definirMureta(d: DadosMaquete, paredeId: string, valor: boolean | undefined): DadosMaquete {
  if (!d.paredes.some((w) => w.id === paredeId)) return d;
  return {
    ...d,
    paredes: d.paredes.map((w) => {
      if (w.id !== paredeId) return w;
      if (valor === undefined) {
        const { mureta, ...resto } = w;
        return resto;
      }
      return { ...w, mureta: valor };
    }),
  };
}

/** `undefined` volta para o automático: a chave `piso` sai do cômodo (nunca fica `undefined` literal). */
export function definirPiso(d: DadosMaquete, comodoId: string, piso: Acabamento | undefined): DadosMaquete {
  return mapearComodo(d, comodoId, (c) => {
    if (piso === undefined) {
      const { piso: _removido, ...resto } = c;
      return resto;
    }
    return { ...c, piso };
  });
}

export function moverAbertura(d: DadosMaquete, aberturaId: string, a: Ponto, b: Ponto): DadosMaquete {
  if (!d.aberturas.some((x) => x.id === aberturaId)) return d;
  return {
    ...d,
    aberturas: d.aberturas.map((x) => (x.id === aberturaId ? { ...x, a: [a[0], a[1]], b: [b[0], b[1]] } : x)),
  };
}

export function moverMovel(d: DadosMaquete, movelId: string, centro: Ponto): DadosMaquete {
  if (!d.moveis.some((x) => x.id === movelId)) return d;
  return { ...d, moveis: d.moveis.map((x) => (x.id === movelId ? { ...x, centro: [centro[0], centro[1]] } : x)) };
}

/** Centro da planta em metros: onde entram os itens novos. */
export function centroDaPlanta(d: DadosMaquete): Ponto {
  return [(d.imagem.largura_px * d.escala.metros_por_px) / 2, (d.imagem.altura_px * d.escala.metros_por_px) / 2];
}

/** Parede nova de 2 m, horizontal, centrada em `centro`. */
export function novaParede(d: DadosMaquete, pavimentoId: string, centro: Ponto = centroDaPlanta(d)): Parede {
  return {
    id: novoId("w-", d.paredes),
    pavimento_id: pavimentoId,
    a: [centro[0] - 1, centro[1]],
    b: [centro[0] + 1, centro[1]],
    espessura: 0.1,
    externa: false,
  };
}

/** Porta (0,9 m) ou janela (1,2 m) nova, horizontal, centrada em `centro`. */
export function novaAbertura(
  d: DadosMaquete,
  pavimentoId: string,
  tipo: TipoAbertura,
  centro: Ponto = centroDaPlanta(d),
): Abertura {
  const meia = (tipo === "janela" || tipo === "porta_janela" ? 1.2 : 0.9) / 2;
  return {
    id: novoId("a-", d.aberturas),
    pavimento_id: pavimentoId,
    tipo,
    a: [centro[0] - meia, centro[1]],
    b: [centro[0] + meia, centro[1]],
  };
}

/** Móvel novo de 1 × 1 m centrado em `centro`. */
export function novoMovel(d: DadosMaquete, pavimentoId: string, tipo: TipoMovel, centro: Ponto = centroDaPlanta(d)): Movel {
  return {
    id: novoId("m-", d.moveis),
    pavimento_id: pavimentoId,
    tipo,
    centro: [centro[0], centro[1]],
    largura: 1,
    profundidade: 1,
    rotacao_graus: 0,
  };
}

export function adicionarItem<K extends Colecao>(d: DadosMaquete, colecao: K, item: ItemDe[K]): DadosMaquete {
  return { ...d, [colecao]: [...d[colecao], item] };
}

export interface FotoComComodo {
  id?: string;
  comodo_id: string | null;
}

/** Remove o item; ao remover um cômodo, devolve também os ids das fotos que vão para a bandeja. */
export function removerItem(
  d: DadosMaquete,
  colecao: Colecao,
  id: string,
  fotos: FotoComComodo[] = [],
): { dados: DadosMaquete; fotosParaBandeja: string[] } {
  const dados = { ...d, [colecao]: (d[colecao] as { id: string }[]).filter((x) => x.id !== id) } as DadosMaquete;
  const fotosParaBandeja =
    colecao === "comodos"
      ? fotos.filter((f) => f.comodo_id === id && f.id).map((f) => f.id as string)
      : [];
  return { dados, fotosParaBandeja };
}

export function renomearComodo(d: DadosMaquete, id: string, nome: string, tipo: TipoComodo): DadosMaquete {
  return mapearComodo(d, id, (c) => ({ ...c, nome, tipo }));
}

/** `ids` tem de ser exatamente o conjunto dos cômodos atuais; senão lança. */
export function reordenarComodos(d: DadosMaquete, ids: string[]): DadosMaquete {
  const porId = new Map(d.comodos.map((c) => [c.id, c]));
  if (ids.length !== d.comodos.length || new Set(ids).size !== ids.length || ids.some((i) => !porId.has(i))) {
    throw new Error("reordenarComodos: a lista de ids não corresponde aos cômodos atuais.");
  }
  return { ...d, comodos: ids.map((i) => porId.get(i) as Comodo) };
}

/** Foto sem cômodo, ou ligada a um cômodo que não existe mais: vai para a bandeja. */
export function fotosSemComodo<F extends FotoComComodo>(fotos: F[], d: DadosMaquete): F[] {
  const ids = new Set(d.comodos.map((c) => c.id));
  return fotos.filter((f) => f.comodo_id == null || !ids.has(f.comodo_id));
}

/** Id novo e único dentro da coleção (prefixo + sufixo curto aleatório). */
export function novoId(prefixo: string, existentes: { id: string }[]): string {
  const usados = new Set(existentes.map((e) => e.id));
  let id: string;
  do id = `${prefixo}${Math.random().toString(36).slice(2, 8)}`;
  while (usados.has(id));
  return id;
}

/** Foto da maquete no estado do editor; `chave` é estável mesmo antes de ter `id` no banco. */
export interface FotoLocal {
  chave: string;
  id?: string;
  comodo_id: string | null;
  url: string;
  origem: "construtora" | "ia";
}

/** Fotos a gravar: cômodo inexistente vira `null` e `ordem` segue a posição na lista. */
export function fotosParaGravar(fotos: FotoLocal[], d: DadosMaquete) {
  const ids = new Set(d.comodos.map((c) => c.id));
  return fotos.map((f, ordem) => ({
    ...(f.id ? { id: f.id } : {}),
    comodo_id: f.comodo_id && ids.has(f.comodo_id) ? f.comodo_id : null,
    url: f.url,
    origem: f.origem,
    ordem,
  }));
}

/** Assinatura das fotos sem `id` (que só nasce no banco): serve para detectar alteração. */
export function assinaturaFotos(fotos: FotoLocal[], d: DadosMaquete): string {
  return JSON.stringify(fotosParaGravar(fotos, d).map((f) => ({ c: f.comodo_id, u: f.url, o: f.origem })));
}
