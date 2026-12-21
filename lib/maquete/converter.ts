import { TIPOS_MOVEL } from "./catalogo-moveis";
import type {
  Abertura, Comodo, DadosMaquete, Movel, Parede, Pavimento, Ponto, RespostaGemini,
  TipoAbertura, TipoComodo, TipoMovel,
} from "./tipos";

const PE_DIREITO = 2.6;
const ESPESSURA_EXTERNA = 0.15;
const ESPESSURA_INTERNA = 0.1;
/** Sem escala válida da IA, assume que a largura da imagem cobre 12 m. */
const LARGURA_PADRAO_M = 12;

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

function tipoDoComodo(tipo: string, nome: string): TipoComodo {
  const t = semAcento(tipo);
  const n = semAcento(nome);
  const s = `${t} ${n}`;
  if (/banheiro|lavabo|\bwc\b/.test(s)) return "banheiro";
  if (/closet/.test(s)) return "closet";
  if (/suite/.test(s)) return "suite";
  if (/dormitorio|quarto/.test(s)) return "dormitorio";
  if (/cozinha/.test(s)) return "cozinha";
  if (/servico|lavanderia/.test(s)) return "servico";
  if (/varanda|sacada|terraco/.test(s)) return "varanda";
  if (/circulacao|corredor|\bhall\b/.test(s)) return "circulacao";
  if (/garagem|vaga/.test(s)) return "garagem";
  if (/externo|jardim|quintal|piscina/.test(s)) return "externo";
  if (/sala|estar|jantar|living/.test(s)) return "sala";
  return "outro";
}

function tipoDaAbertura(tipo: string): TipoAbertura {
  const t = semAcento(tipo).replace(/[\s-]+/g, "_");
  if (t === "porta_janela") return "porta_janela";
  if (t === "porta_correr") return "porta_correr";
  if (t.includes("janela")) return "janela";
  if (t.includes("correr")) return "porta_correr";
  return "porta";
}

function tipoDoMovel(tipo: string): TipoMovel {
  const t = semAcento(tipo).replace(/[\s-]+/g, "_");
  if (t in TIPOS_MOVEL) return t as TipoMovel;
  if (/cama.*casal|casal/.test(t)) return "cama_casal";
  if (/cama/.test(t)) return "cama_solteiro";
  if (/vaso|sanitario/.test(t)) return "vaso_sanitario";
  if (/maquina|lavar/.test(t)) return "maquina_lavar";
  if (/sofa/.test(t)) return "sofa";
  if (/geladeira/.test(t)) return "geladeira";
  if (/fogao/.test(t)) return "fogao";
  return "outro";
}

const NOME_MAX = 120;
const COMPRIMENTO_MIN = 0.05;
const nomeSeguro = (n: unknown, padrao: string) =>
  (typeof n === "string" ? n.trim().slice(0, NOME_MAX).trim() : "") || padrao;
const compr = (a: Ponto, b: Ponto) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const limitar = (v: number) => Math.min(1000, Math.max(0, v));

const lista = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
type PavGemini = RespostaGemini["pavimentos"][number];

/**
 * `opcoes.prefixo` identifica a geração: com ele os ids dos cômodos saem `c<prefixo>-N`, para que um
 * "gerar de novo" nunca reaproveite o id de um cômodo antigo (as fotos apontam para o id do cômodo).
 */
export function converterRespostaGemini(
  r: RespostaGemini,
  imagem: { largura_px: number; altura_px: number },
  opcoes: { prefixo?: string } = {},
): { dados: DadosMaquete } | { erro: "PLANTA_DE_PAVIMENTO" | "SEM_GEOMETRIA" } {
  if (r?.tipo_de_imagem === "pavimento_com_varias_unidades") return { erro: "PLANTA_DE_PAVIMENTO" };
  if (!Array.isArray(r?.pavimentos)) return { erro: "SEM_GEOMETRIA" };
  const prefixo = opcoes.prefixo ?? "";
  const idComodo = (n: number) => (prefixo ? `c${prefixo}-${n}` : `c${n}`);

  const { largura_px, altura_px } = imagem;
  const mpu = r.escala?.metros_por_unidade;
  const mpuValida = typeof mpu === "number" && Number.isFinite(mpu) && mpu > 0;
  const metrosPorPx = mpuValida ? (mpu * 1000) / largura_px : LARGURA_PADRAO_M / largura_px;

  const px = (x: number): number => (limitar(x) / 1000) * largura_px * metrosPorPx;
  const py = (y: number): number => (limitar(y) / 1000) * altura_px * metrosPorPx;
  const pt = (x: number, y: number): Ponto => [px(x), py(y)];

  const pavimentos: Pavimento[] = [];
  const comodos: Comodo[] = [];
  const paredes: Parede[] = [];
  const aberturas: Abertura[] = [];
  const moveis: Movel[] = [];

  r.pavimentos.forEach((pav, i) => {
    if (!pav || typeof pav !== "object") return;
    const pid = `pv${i + 1}`;
    pavimentos.push({ id: pid, nome: nomeSeguro(pav.nome, `Pavimento ${i + 1}`), nivel: i, pe_direito: PE_DIREITO });

    for (const c of lista<PavGemini["comodos"][number]>(pav.comodos)) {
      if (!c || typeof c.tipo !== "string") continue;
      const poligono = lista<number[]>(c.poligono)
        .filter((p) => Array.isArray(p) && p.length >= 2 && p.every((n) => Number.isFinite(n)))
        .map((p) => pt(p[0], p[1]));
      if (poligono.length < 3) continue;
      comodos.push({
        id: idComodo(comodos.length + 1),
        pavimento_id: pid,
        nome: nomeSeguro(c.nome, `Cômodo ${comodos.length + 1}`),
        tipo: tipoDoComodo(c.tipo, typeof c.nome === "string" ? c.nome : ""),
        poligono,
      });
    }
    for (const w of lista<PavGemini["paredes"][number]>(pav.paredes)) {
      if (!w || ![w.x1, w.y1, w.x2, w.y2].every(Number.isFinite)) continue;
      const wa = pt(w.x1, w.y1);
      const wb = pt(w.x2, w.y2);
      if (compr(wa, wb) < COMPRIMENTO_MIN) continue;
      paredes.push({
        id: `p${paredes.length + 1}`,
        pavimento_id: pid,
        a: wa,
        b: wb,
        espessura: w.externa ? ESPESSURA_EXTERNA : ESPESSURA_INTERNA,
        externa: !!w.externa,
      });
    }
    for (const a of lista<PavGemini["aberturas"][number]>(pav.aberturas)) {
      if (!a || typeof a.tipo !== "string" || ![a.x1, a.y1, a.x2, a.y2].every(Number.isFinite)) continue;
      const oa = pt(a.x1, a.y1);
      const ob = pt(a.x2, a.y2);
      if (compr(oa, ob) < COMPRIMENTO_MIN) continue;
      aberturas.push({
        id: `a${aberturas.length + 1}`,
        pavimento_id: pid,
        tipo: tipoDaAbertura(a.tipo),
        a: oa,
        b: ob,
      });
    }
    for (const m of lista<PavGemini["moveis"][number]>(pav.moveis)) {
      if (!m || typeof m.tipo !== "string" || !Array.isArray(m.caixa) || m.caixa.length !== 4 || !m.caixa.every(Number.isFinite)) continue;
      const [x1, y1, x2, y2] = m.caixa;
      const [ax, ay] = pt(Math.min(x1, x2), Math.min(y1, y2));
      const [bx, by] = pt(Math.max(x1, x2), Math.max(y1, y2));
      const largura = bx - ax;
      const profundidade = by - ay;
      if (largura <= 0 || profundidade <= 0) continue;
      moveis.push({
        id: `m${moveis.length + 1}`,
        pavimento_id: pid,
        tipo: tipoDoMovel(m.tipo),
        centro: [(ax + bx) / 2, (ay + by) / 2],
        largura,
        profundidade,
        rotacao_graus: Number.isFinite(m.rotacao_graus) ? (m.rotacao_graus as number) : 0,
      });
    }
  });

  if (comodos.length === 0) return { erro: "SEM_GEOMETRIA" };

  return {
    dados: {
      versao: 1,
      imagem: { largura_px, altura_px },
      escala: { metros_por_px: metrosPorPx, fonte: "ia" },
      pavimentos,
      comodos,
      paredes,
      aberturas,
      moveis,
    },
  };
}
