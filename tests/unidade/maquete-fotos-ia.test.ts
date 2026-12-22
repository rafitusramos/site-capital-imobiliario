import { describe, expect, test } from "vitest";
import {
  LIMITE_REFERENCIAS,
  VISTA_MAX_BYTES,
  lerDataUrl,
  lerImagemDaResposta,
  montarPromptFoto,
  moveisDoComodo,
  selecionarReferencias,
  type FotoRef,
} from "@/lib/maquete/fotos-ia";
import type { Comodo, DadosMaquete } from "@/lib/maquete/tipos";

const b64 = (bytes: number[]) => Buffer.from(bytes).toString("base64");

describe("lerDataUrl", () => {
  test("png válido devolve mime e bytes", () => {
    const r = lerDataUrl(`data:image/png;base64,${b64([1, 2, 3])}`);
    expect(r?.mime).toBe("image/png");
    expect(Array.from(r!.bytes)).toEqual([1, 2, 3]);
  });
  test("tipo que não é imagem aceita → null", () => {
    expect(lerDataUrl(`data:text/plain;base64,${b64([1])}`)).toBeNull();
  });
  test("sem prefixo data: → null", () => {
    expect(lerDataUrl(b64([1, 2]))).toBeNull();
  });
  test("acima de VISTA_MAX_BYTES → null", () => {
    const grande = Buffer.alloc(VISTA_MAX_BYTES + 1).toString("base64");
    expect(lerDataUrl(`data:image/jpeg;base64,${grande}`)).toBeNull();
  });
  test("vazio → null", () => {
    expect(lerDataUrl("data:image/png;base64,")).toBeNull();
  });
});

const comodo = (id: string, tipo: Comodo["tipo"]): Comodo => ({
  id,
  pavimento_id: "p",
  nome: id,
  tipo,
  poligono: [[0, 0], [1, 0], [1, 1], [0, 1]],
});
const dados = {
  comodos: [comodo("d1", "dormitorio"), comodo("d2", "dormitorio"), comodo("s", "sala")],
} as unknown as DadosMaquete;
const f = (comodo_id: string | null, url: string, origem: "construtora" | "ia" = "construtora"): FotoRef => ({ comodo_id, url, origem });
const todas = () => true;

describe("selecionarReferencias", () => {
  const fotos = [f("s", "sala"), f("d2", "dorm2"), f("d1", "dorm1")];
  test("próprio cômodo, depois mesmo tipo, depois outros, depois decorado", () => {
    expect(selecionarReferencias({ comodoId: "d1", dados, fotos, decorado: ["dec1", "dec2"], permitida: todas })).toEqual(["dorm1", "dorm2", "sala"]);
    expect(LIMITE_REFERENCIAS).toBe(3);
  });
  test("decorado entra quando faltam fotos", () => {
    expect(selecionarReferencias({ comodoId: "d1", dados, fotos: [f("d1", "dorm1")], decorado: ["dec1", "dec2", "dec3"], permitida: todas })).toEqual(["dorm1", "dec1", "dec2"]);
  });
  test("foto de IA nunca entra", () => {
    expect(selecionarReferencias({ comodoId: "d1", dados, fotos: [f("d1", "ia", "ia")], decorado: [], permitida: todas })).toEqual([]);
  });
  test("URL recusada por permitida é ignorada", () => {
    expect(selecionarReferencias({ comodoId: "d1", dados, fotos, decorado: [], permitida: (u) => u !== "dorm1" })).toEqual(["dorm2", "sala"]);
  });
  test("URL repetida aparece uma vez", () => {
    expect(selecionarReferencias({ comodoId: "d1", dados, fotos: [f("d1", "x"), f("s", "x")], decorado: ["x"], permitida: todas })).toEqual(["x"]);
  });
  test("limite 1 devolve só a do próprio cômodo", () => {
    expect(selecionarReferencias({ comodoId: "d1", dados, fotos, decorado: ["dec1"], permitida: todas, limite: 1 })).toEqual(["dorm1"]);
  });
  test("sem fotos e sem decorado → []", () => {
    expect(selecionarReferencias({ comodoId: "d1", dados, fotos: [], decorado: [], permitida: todas })).toEqual([]);
  });
  test("foto sem cômodo (bandeja) só conta como 'outros'", () => {
    expect(selecionarReferencias({ comodoId: "d1", dados, fotos: [f(null, "solta")], decorado: [], permitida: todas })).toEqual(["solta"]);
  });
});

describe("montarPromptFoto", () => {
  const base = { nome: "Suíte master", tipo: "suite" as const, piso: "madeira" as const, moveis: ["cama_casal"], comReferencias: true };
  test("traz nome, imagem 1 como layout, sem pessoas e sem texto", () => {
    const p = montarPromptFoto(base);
    expect(p).toContain("Suíte master");
    expect(p).toMatch(/imagem 1/i);
    expect(p).toMatch(/layout/i);
    expect(p).toContain("sem pessoas");
    expect(p).toContain("sem texto");
  });
  test("pede enquadramento horizontal e proíbe inventar janelas ou portas", () => {
    const p = montarPromptFoto(base);
    expect(p).toContain("enquadramento horizontal");
    expect(p).toContain("invente janelas nem portas que não existem na imagem 1");
  });
  test("sem referências não fala de imagens de referência de estilo", () => {
    expect(montarPromptFoto({ ...base, comReferencias: false })).not.toMatch(/referência/i);
    expect(montarPromptFoto(base)).toMatch(/referência/i);
  });
});

describe("lerImagemDaResposta", () => {
  const parte = (p: unknown) => ({ candidates: [{ content: { parts: p } }] });
  test("ignora parte thought e devolve inlineData", () => {
    const r = lerImagemDaResposta(parte([{ thought: true, inlineData: { mimeType: "image/png", data: "PENSANDO" } }, { inlineData: { mimeType: "image/png", data: "AAA" } }]));
    expect(r).toEqual({ mime: "image/png", base64: "AAA" });
  });
  test("aceita inline_data", () => {
    expect(lerImagemDaResposta(parte([{ inline_data: { mime_type: "image/jpeg", data: "BBB" } }]))).toEqual({ mime: "image/jpeg", base64: "BBB" });
  });
  test("só texto → null", () => {
    expect(lerImagemDaResposta(parte([{ text: "oi" }]))).toBeNull();
  });
  test("{} e null → null", () => {
    expect(lerImagemDaResposta({})).toBeNull();
    expect(lerImagemDaResposta(null)).toBeNull();
  });
});

describe("moveisDoComodo", () => {
  test("só móveis do mesmo pavimento com o centro dentro do polígono", () => {
    const c: Comodo = { id: "c", pavimento_id: "p", nome: "S", tipo: "sala", poligono: [[0, 0], [4, 0], [4, 4], [0, 4]] };
    const m = (tipo: string, pav: string, centro: [number, number]) => ({ id: tipo, pavimento_id: pav, tipo, centro, largura: 1, profundidade: 1, rotacao_graus: 0 });
    const d = { comodos: [c], moveis: [m("sofa", "p", [1, 1]), m("cama_casal", "p", [9, 9]), m("mesa_jantar", "outro", [1, 1])] } as unknown as DadosMaquete;
    expect(moveisDoComodo(d, c)).toEqual(["sofa"]);
  });
});
