import { describe, expect, test } from "vitest";
import {
  LIMITE_REFERENCIAS,
  VISTA_MAX_BYTES,
  lerDataUrl,
  ROTULO_ABERTURA,
  ROTULO_TIPO,
  aberturasDoComodo,
  descreverPlanta,
  lerImagemDaInteracao,
  montarPromptPlantaHumanizada,
  proporcaoMaisProxima,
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
  const pontoDeVista = 'A foto é tirada do canto inferior direito do ambiente "Suíte master", na altura dos olhos (1,6 m), olhando para a janela que dá para o exterior.';
  const base = { nome: "Suíte master", tipo: "suite" as const, piso: "madeira" as const, moveis: ["cama_casal"], pontoDeVista, comReferencias: true };
  test("traz nome, ponto de vista, imagens 1 e 2, marcação fora da foto, sem pessoas e sem texto", () => {
    const p = montarPromptFoto(base);
    expect(p).toContain("Suíte master");
    expect(p).toContain(pontoDeVista);
    expect(p).toMatch(/imagem 1/i);
    expect(p).toMatch(/imagem 2/i);
    expect(p).toMatch(/marcação[^.]*não deve aparecer na foto/i);
    expect(p).toContain("sem pessoas");
    expect(p).toContain("sem texto");
  });
  test("pede enquadramento horizontal e proíbe inventar janelas ou portas", () => {
    const p = montarPromptFoto(base);
    expect(p).toContain("enquadramento horizontal");
    expect(p).toContain("Não invente janelas nem portas");
  });
  test("lista as aberturas do cômodo; sem aberturas, omite a linha", () => {
    const p = montarPromptFoto({ ...base, aberturas: [{ tipo: "porta", levaA: "Sala" }, { tipo: "janela", levaA: null }] });
    expect(p).toContain('Aberturas: porta para "Sala", janela para o exterior.');
    expect(montarPromptFoto({ ...base, aberturas: [] })).not.toContain("Aberturas:");
    expect(montarPromptFoto(base)).not.toContain("Aberturas:");
  });
  test("sem referências não fala de imagens de referência de estilo; com elas, cita as demais", () => {
    expect(montarPromptFoto({ ...base, comReferencias: false })).not.toMatch(/referência/i);
    const p = montarPromptFoto(base);
    expect(p).toMatch(/demais imagens/i);
    expect(p).toMatch(/estilo/i);
  });
});

describe("lerImagemDaInteracao", () => {
  test("pega a última imagem de model_output e ignora thought", () => {
    const json = {
      steps: [
        { type: "thought", content: [{ type: "image", mime_type: "image/png", data: "PENSA" }] },
        { type: "model_output", content: [{ type: "text", text: "ok" }, { type: "image", mime_type: "image/png", data: "A1" }, { type: "image", data: "A2" }] },
      ],
    };
    expect(lerImagemDaInteracao(json)).toEqual({ mime: "image/jpeg", base64: "A2" });
  });
  test("só thought, vazio, null ou formato estranho → null", () => {
    expect(lerImagemDaInteracao({ steps: [{ type: "thought", content: [{ type: "image", data: "X" }] }] })).toBeNull();
    expect(lerImagemDaInteracao({ steps: [{ type: "model_output", content: [{ type: "image", data: "" }] }] })).toBeNull();
    expect(lerImagemDaInteracao({})).toBeNull();
    expect(lerImagemDaInteracao(null)).toBeNull();
    expect(lerImagemDaInteracao("x")).toBeNull();
    expect(lerImagemDaInteracao({ steps: "x" })).toBeNull();
    expect(lerImagemDaInteracao({ steps: [null, { type: "model_output", content: null }] })).toBeNull();
  });
  test("aceita também outputs[] com type image", () => {
    expect(lerImagemDaInteracao({ outputs: [{ type: "image", mime_type: "image/png", data: "B" }] })).toEqual({ mime: "image/png", base64: "B" });
  });
  test("aceita mimeType em camelCase", () => {
    expect(lerImagemDaInteracao({ outputs: [{ type: "image", mimeType: "image/webp", data: "C" }] })).toEqual({ mime: "image/webp", base64: "C" });
  });
});

describe("proporcaoMaisProxima", () => {
  test("escolhe a proporção suportada mais próxima", () => {
    expect(proporcaoMaisProxima(1920, 1700)).toBe("5:4");
    expect(proporcaoMaisProxima(1000, 1000)).toBe("1:1");
    expect(proporcaoMaisProxima(1600, 900)).toBe("16:9");
    expect(proporcaoMaisProxima(900, 1600)).toBe("9:16");
  });
});

describe("planta para a IA", () => {
  const sala: Comodo = { id: "s", pavimento_id: "p", nome: "Sala", tipo: "sala", poligono: [[0, 0], [4, 0], [4, 3], [0, 3]] };
  const quintal: Comodo = { id: "q", pavimento_id: "p", nome: "Quintal", tipo: "externo", piso: "grama", poligono: [[0, 3], [4, 3], [4, 6], [0, 6]] };
  const dados = {
    comodos: [sala, quintal],
    paredes: [],
    aberturas: [
      { id: "a1", pavimento_id: "p", tipo: "porta_correr", a: [1, 3], b: [3, 3] },
      { id: "a2", pavimento_id: "p", tipo: "janela", a: [0, 1], b: [0, 2] },
      { id: "a3", pavimento_id: "outro", tipo: "porta", a: [1, 3], b: [3, 3] },
    ],
    moveis: [{ id: "m1", pavimento_id: "p", tipo: "sofa", centro: [2, 1], largura: 2, profundidade: 1, rotacao_graus: 0 }],
  } as unknown as DadosMaquete;

  test("aberturasDoComodo identifica o vizinho de cada lado da abertura", () => {
    expect(aberturasDoComodo(dados, quintal)).toEqual([{ tipo: "porta_correr", levaA: "Sala" }]);
    const daSala = aberturasDoComodo(dados, sala);
    expect(daSala).toHaveLength(2);
    expect(daSala).toEqual(expect.arrayContaining([{ tipo: "porta_correr", levaA: "Quintal" }, { tipo: "janela", levaA: null }]));
  });

  test("descreverPlanta lista cada cômodo com tipo, piso, móveis e aberturas", () => {
    const d = descreverPlanta(dados);
    expect(d).toContain("Cômodos da planta:");
    expect(d).toContain('- "Quintal" (área externa): piso gramado');
    expect(d).toContain('porta de correr para "Sala"');
    expect(d).toContain("janela para o exterior");
    expect(d).toContain("móveis: sofa");
    expect(d).toContain("móveis: nenhum");
  });

  test("montarPromptPlantaHumanizada", () => {
    const p = montarPromptPlantaHumanizada({ descricao: "DESC", comAnterior: false });
    expect(p).toContain("axonométrica");
    expect(p).toContain("DESC");
    expect(p).toMatch(/sem textos?/i);
    expect(p).not.toMatch(/imagem 2/i);
    const c = montarPromptPlantaHumanizada({ descricao: "DESC", comAnterior: true, correcao: "a suíte vai até o muro" });
    expect(c).toContain("a suíte vai até o muro");
    expect(c).toMatch(/imagem 2/i);
  });

  test("rótulos exportados", () => {
    expect(ROTULO_TIPO.sala).toBe("sala de estar");
    expect(ROTULO_ABERTURA).toEqual({ porta: "porta", porta_correr: "porta de correr", janela: "janela", porta_janela: "porta-janela" });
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
