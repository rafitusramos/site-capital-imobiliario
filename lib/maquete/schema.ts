import { z } from "zod";
import "@/lib/validations/zod-config";
import { ACABAMENTOS, type Acabamento } from "./acabamentos";
import { TIPOS_MOVEL } from "./catalogo-moveis";

const num = z.number().finite();
const ponto = z.tuple([num, num]);
const id = z.string().min(1).max(40);

const TIPOS_COMODO = [
  "sala", "dormitorio", "suite", "banheiro", "cozinha", "servico",
  "varanda", "circulacao", "closet", "garagem", "externo", "outro",
] as const;
const TIPOS_ABERTURA = ["porta", "porta_correr", "janela", "porta_janela"] as const;
const TIPOS_MOVEL_LISTA = Object.keys(TIPOS_MOVEL) as [keyof typeof TIPOS_MOVEL, ...(keyof typeof TIPOS_MOVEL)[]];

export const dadosMaqueteSchema = z
  .object({
    versao: z.literal(1),
    imagem: z.object({ largura_px: num.positive(), altura_px: num.positive() }),
    escala: z.object({
      metros_por_px: num.positive(),
      fonte: z.enum(["area_tipologia", "manual", "ia"]),
    }),
    pavimentos: z
      .array(z.object({ id, nome: z.string().max(120), nivel: num, pe_direito: num.positive() }))
      .min(1)
      .max(10),
    comodos: z
      .array(
        z.object({
          id,
          pavimento_id: id,
          nome: z.string().max(120),
          tipo: z.enum(TIPOS_COMODO),
          poligono: z.array(ponto).min(3).max(200),
          piso: z.enum(ACABAMENTOS as [Acabamento, ...Acabamento[]]).optional(),
        }),
      )
      .max(200),
    paredes: z
      .array(
        z.object({
          id,
          pavimento_id: id,
          a: ponto,
          b: ponto,
          espessura: num.positive(),
          externa: z.boolean(),
          mureta: z.boolean().optional(),
        }),
      )
      .max(1000),
    aberturas: z
      .array(z.object({ id, pavimento_id: id, tipo: z.enum(TIPOS_ABERTURA), a: ponto, b: ponto }))
      .max(500),
    moveis: z
      .array(
        z.object({
          id,
          pavimento_id: id,
          tipo: z.enum(TIPOS_MOVEL_LISTA),
          centro: ponto,
          largura: num.positive(),
          profundidade: num.positive(),
          rotacao_graus: num,
        }),
      )
      .max(500),
  })
  .superRefine((d, ctx) => {
    const erro = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });

    const colecoes = ["pavimentos", "comodos", "paredes", "aberturas", "moveis"] as const;
    for (const nome of colecoes) {
      const vistos = new Set<string>();
      d[nome].forEach((item, i) => {
        if (vistos.has(item.id)) erro([nome, i, "id"], `id duplicado em ${nome}: ${item.id}`);
        vistos.add(item.id);
      });
    }

    const pavimentos = new Set(d.pavimentos.map((p) => p.id));
    for (const nome of ["comodos", "paredes", "aberturas", "moveis"] as const) {
      d[nome].forEach((item, i) => {
        if (!pavimentos.has(item.pavimento_id)) erro([nome, i, "pavimento_id"], "pavimento inexistente");
      });
    }

    const limite = Math.max(d.imagem.largura_px, d.imagem.altura_px) * d.escala.metros_por_px * 1.05;
    const fora = (p: readonly [number, number]) => p[0] < 0 || p[1] < 0 || p[0] > limite || p[1] > limite;
    d.comodos.forEach((c, i) => c.poligono.forEach((p) => fora(p) && erro(["comodos", i, "poligono"], "coordenada fora da planta")));
    d.paredes.forEach((w, i) => (fora(w.a) || fora(w.b)) && erro(["paredes", i], "coordenada fora da planta"));
    d.aberturas.forEach((a, i) => (fora(a.a) || fora(a.b)) && erro(["aberturas", i], "coordenada fora da planta"));
    d.moveis.forEach((m, i) => fora(m.centro) && erro(["moveis", i, "centro"], "coordenada fora da planta"));
  });
