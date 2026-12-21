import { afterEach, describe, expect, test, vi } from "vitest";
import sharp from "sharp";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/maquete/config", () => ({ configGemini: vi.fn() }));
vi.mock("@/lib/maquete/gemini", () => ({ reconhecerPlanta: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { configGemini } from "@/lib/maquete/config";
import { reconhecerPlanta } from "@/lib/maquete/gemini";
import { POST } from "@/app/api/admin/maquete/gerar/route";
import type { RespostaGemini } from "@/lib/maquete/tipos";

const TIP = "11111111-1111-4111-8111-111111111111";
const IMOVEL = "22222222-2222-4222-8222-222222222222";
const URL_PLANTA = "https://fake.supabase.co/storage/v1/object/public/imovel-images/planta.webp";

const pedido = (corpo: unknown) =>
  new Request("https://site.test/api/admin/maquete/gerar/", { method: "POST", body: JSON.stringify(corpo) });

const quad = (x1: number, y1: number, x2: number, y2: number) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
const respostaUnidade = (over: Partial<RespostaGemini> = {}): RespostaGemini => ({
  tipo_de_imagem: "unidade",
  escala: { metros_por_unidade: 0.02, como_estimou: "porta" },
  pavimentos: [
    {
      nome: "Unidade",
      comodos: [
        { nome: "Sala", tipo: "sala", poligono: quad(100, 100, 500, 500) },
        { nome: "Suíte", tipo: "suite", poligono: quad(500, 100, 900, 500) },
      ],
      paredes: [{ x1: 100, y1: 100, x2: 900, y2: 100, externa: true }],
      aberturas: [],
      moveis: [],
    },
  ],
  ...over,
});

function preparar(opts: { papel?: string | null; usuario?: boolean } = {}) {
  const falso = criarSupabaseFalso();
  falso.definirUsuario(opts.usuario === false ? null : { id: "u1" });
  if (opts.papel !== undefined) falso.definirPapel(opts.papel);
  vi.mocked(createClient).mockResolvedValue(falso.cliente as never);
  vi.mocked(configGemini).mockReturnValue({ chave: "k", modelo: "gemini-pro-latest" });
  return falso;
}

async function pngFalso() {
  return sharp({ create: { width: 200, height: 100, channels: 3, background: "#fff" } }).png().toBuffer();
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("POST /api/admin/maquete/gerar/", () => {
  test("403 para quem não é admin, sem tocar em tabela nenhuma", async () => {
    const falso = preparar({ papel: "corretor" });
    const r = await POST(pedido({ tipologiaId: TIP }));
    expect(r.status).toBe(403);
    expect(falso.chamadas.filter((c) => c.tabela !== "profiles")).toEqual([]);
    expect(reconhecerPlanta).not.toHaveBeenCalled();
  });

  test("403 para POST de outra origem, antes de qualquer leitura", async () => {
    const falso = preparar();
    const r = await POST(
      new Request("https://site.test/api/admin/maquete/gerar/", {
        method: "POST",
        headers: { origin: "https://evil.test" },
        body: JSON.stringify({ tipologiaId: TIP, substituir: true }),
      }),
    );
    expect(r.status).toBe(403);
    expect(falso.chamadas).toEqual([]);
    expect(reconhecerPlanta).not.toHaveBeenCalled();
  });

  test("400 para id inválido", async () => {
    preparar();
    const r = await POST(pedido({ tipologiaId: "nao-e-uuid" }));
    expect(r.status).toBe(400);
  });

  test("503 sem chave do Gemini", async () => {
    preparar();
    vi.mocked(configGemini).mockReturnValue(null);
    const r = await POST(pedido({ tipologiaId: TIP }));
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ erro: "Configure GEMINI_API_KEY na Vercel para gerar maquetes." });
  });

  test("404 quando a tipologia não tem planta_url", async () => {
    const falso = preparar();
    falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: null }, error: null });
    const r = await POST(pedido({ tipologiaId: TIP }));
    expect(r.status).toBe(404);
  });

  test("409 JA_EXISTE quando há maquete e substituir não é true", async () => {
    const falso = preparar();
    falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: URL_PLANTA }, error: null });
    falso.programarResposta("imovel_maquetes", "select", { data: { id: "m1" }, error: null });
    const r = await POST(pedido({ tipologiaId: TIP }));
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ erro: "JA_EXISTE" });
    expect(reconhecerPlanta).not.toHaveBeenCalled();
  });

  test("422 com a mensagem exata na recusa de pavimento", async () => {
    const falso = preparar();
    falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: URL_PLANTA }, error: null });
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png" } })));
    vi.mocked(reconhecerPlanta).mockResolvedValue({ resposta: respostaUnidade({ tipo_de_imagem: "pavimento_com_varias_unidades" }) });
    const r = await POST(pedido({ tipologiaId: TIP }));
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ erro: "Esta planta mostra o pavimento inteiro. Envie a planta de uma unidade." });
  });

  test("504 quando o Gemini estoura o tempo", async () => {
    const falso = preparar();
    falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: URL_PLANTA }, error: null });
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png" } })));
    vi.mocked(reconhecerPlanta).mockResolvedValue({ erro: "GEMINI_TEMPO" });
    const r = await POST(pedido({ tipologiaId: TIP }));
    expect(r.status).toBe(504);
  });

  test("422 genérico quando o resultado não passa no schema", async () => {
    const falso = preparar();
    falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: URL_PLANTA }, error: null });
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png" } })));
    const pav = respostaUnidade().pavimentos[0];
    vi.mocked(reconhecerPlanta).mockResolvedValue({ resposta: respostaUnidade({ pavimentos: Array.from({ length: 11 }, () => pav) }) });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await POST(pedido({ tipologiaId: TIP }));
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ erro: "Não foi possível reconhecer a planta." });
    expect(log).toHaveBeenCalled();
  });

  test("200 grava rascunho com escala da área da tipologia e imovel_id vindo do banco", async () => {
    const falso = preparar();
    falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: URL_PLANTA }, error: null });
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: null });
    falso.programarResposta("imovel_maquetes", "upsert", { data: { id: "m-novo" }, error: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png" } })));
    vi.mocked(reconhecerPlanta).mockResolvedValue({ resposta: respostaUnidade() });

    const r = await POST(pedido({ tipologiaId: TIP, imovelId: "ignorado" }));
    expect(r.status).toBe(200);
    const corpo = await r.json();
    expect(corpo.maqueteId).toBe("m-novo");
    expect("aviso" in corpo).toBe(true);

    const up = falso.chamadas.find((c) => c.tabela === "imovel_maquetes" && c.operacao === "upsert")!;
    const p = up.payload as { status: string; imovel_id: string; tipologia_id: string; planta_origem_url: string; dados: { escala: { fonte: string }; imagem: unknown }; rascunho_ia: unknown; modelo_ia: string; gerado_em: unknown };
    expect(p.status).toBe("rascunho");
    expect(p.imovel_id).toBe(IMOVEL);
    expect(p.tipologia_id).toBe(TIP);
    expect(p.planta_origem_url).toBe(URL_PLANTA);
    expect(p.dados.escala.fonte).toBe("area_tipologia");
    expect(p.rascunho_ia).toEqual(p.dados);
    expect(p.modelo_ia).toBe("gemini-pro-latest");
    expect(typeof p.gerado_em).toBe("string");
    expect(up.opcoes).toEqual({ onConflict: "tipologia_id" });
    expect(p.dados.imagem).toEqual({ largura_px: 200, altura_px: 100 });
  });

  test("com substituir true não consulta maquete existente e grava", async () => {
    const falso = preparar();
    falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: null, planta_url: URL_PLANTA }, error: null });
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: null });
    falso.programarResposta("imovel_maquetes", "upsert", { data: { id: "m1" }, error: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png" } })));
    vi.mocked(reconhecerPlanta).mockResolvedValue({ resposta: respostaUnidade() });
    const r = await POST(pedido({ tipologiaId: TIP, substituir: true }));
    expect(r.status).toBe(200);
    expect((await r.json()).aviso).toBeTruthy();
    expect(falso.chamadasRpc).toEqual([]);
  });

  test("substituir religa as fotos aos cômodos novos, sem apagar nenhuma", async () => {
    const falso = preparar();
    falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: URL_PLANTA }, error: null });
    const poli = (x1: number, y1: number, x2: number, y2: number) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
    falso.programarResposta("imovel_maquetes", "select", {
      data: {
        id: "m1",
        dados: {
          comodos: [
            { id: "velho-suite", pavimento_id: "p", nome: "Suite", tipo: "suite", poligono: poli(0, 0, 4, 4) },
            { id: "velho-cozinha", pavimento_id: "p", nome: "Cozinha", tipo: "cozinha", poligono: poli(0, 0, 4, 4) },
          ],
        },
      },
      error: null,
    });
    const foto = (id: string, comodo_id: string | null, ordem: number) => ({ id, comodo_id, url: `https://x.test/${id}.webp`, origem: "ia", ordem });
    falso.programarResposta("imovel_maquete_fotos", "select", {
      data: [foto("f1", "velho-suite", 0), foto("f2", "velho-cozinha", 1), foto("f3", null, 2)],
      error: null,
    });
    falso.programarResposta("imovel_maquetes", "upsert", { data: { id: "m1" }, error: null });
    falso.programarRpc("salvar_maquete_fotos", { data: null, error: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png" } })));
    vi.mocked(reconhecerPlanta).mockResolvedValue({ resposta: respostaUnidade() });

    const r = await POST(pedido({ tipologiaId: TIP, substituir: true }));
    expect(r.status).toBe(200);
    expect("avisoFotos" in (await r.json())).toBe(false);

    expect(falso.chamadasRpc).toHaveLength(1);
    const { nome, params } = falso.chamadasRpc[0] as { nome: string; params: { p_maquete_id: string; p_itens: { id: string; comodo_id: string | null; url: string }[] } };
    expect(nome).toBe("salvar_maquete_fotos");
    expect(params.p_maquete_id).toBe("m1");
    expect(params.p_itens.map((i) => i.id)).toEqual(["f1", "f2", "f3"]);
    const up = falso.chamadas.find((c) => c.operacao === "upsert")!.payload as { dados: { comodos: { id: string; tipo: string }[] } };
    const suite = up.dados.comodos.find((c) => c.tipo === "suite")!;
    expect(params.p_itens[0].comodo_id).toBe(suite.id); // "Suite" → "Suíte", mesmo tipo
    expect(params.p_itens[1].comodo_id).toBeNull(); // cozinha sumiu → bandeja
    expect(params.p_itens[2].comodo_id).toBeNull();
    expect(params.p_itens[0].url).toBe("https://x.test/f1.webp");
  });

  test("ids dos cômodos levam o prefixo da geração (nunca reaproveitam c1, c2)", async () => {
    const falso = preparar();
    falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: URL_PLANTA }, error: null });
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: null });
    falso.programarResposta("imovel_maquetes", "upsert", { data: { id: "m1" }, error: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png" } })));
    vi.mocked(reconhecerPlanta).mockResolvedValue({ resposta: respostaUnidade() });
    await POST(pedido({ tipologiaId: TIP }));
    const up = falso.chamadas.find((c) => c.operacao === "upsert")!.payload as { dados: { comodos: { id: string }[] } };
    for (const c of up.dados.comodos) expect(c.id).toMatch(/^c[0-9a-z]+-\d+$/);
  });

  describe("substituir uma maquete publicada", () => {
    async function substituirCom(status: string) {
      const falso = preparar();
      falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: URL_PLANTA }, error: null });
      falso.programarResposta("imovel_maquetes", "select", { data: { id: "m1", status, dados: { comodos: [] }, imovel: { slug: "jabo-studio" } }, error: null });
      falso.programarResposta("imovel_maquete_fotos", "select", { data: [], error: null });
      falso.programarResposta("imovel_maquetes", "upsert", { data: { id: "m1" }, error: null });
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png" } })));
      vi.mocked(reconhecerPlanta).mockResolvedValue({ resposta: respostaUnidade() });
      const r = await POST(pedido({ tipologiaId: TIP, substituir: true }));
      return { r, falso };
    }

    test("publicada: volta para rascunho e revalida a página e a rota pública", async () => {
      const { r, falso } = await substituirCom("publicada");
      expect(r.status).toBe(200);
      const p = falso.chamadas.find((c) => c.operacao === "upsert")!.payload as { status: string };
      expect(p.status).toBe("rascunho");
      expect(revalidatePath).toHaveBeenCalledWith("/imoveis/jabo-studio");
      expect(revalidatePath).toHaveBeenCalledWith("/api/imoveis/maquete/m1");
    });

    test("rascunho: não revalida nada", async () => {
      const { r } = await substituirCom("rascunho");
      expect(r.status).toBe(200);
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe("download da planta", () => {
    function programarBase() {
      const falso = preparar();
      falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: URL_PLANTA }, error: null });
      falso.programarResposta("imovel_maquetes", "select", { data: null, error: null });
      return falso;
    }

    test("passa um sinal de tempo ao baixar a planta", async () => {
      programarBase();
      const f = vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png" } }));
      vi.stubGlobal("fetch", f);
      vi.mocked(reconhecerPlanta).mockResolvedValue({ erro: "GEMINI_TEMPO" });
      await POST(pedido({ tipologiaId: TIP }));
      expect((f.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
    });

    test("estouro do tempo do download vira 502, sem chamar o Gemini", async () => {
      programarBase();
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError")));
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const r = await POST(pedido({ tipologiaId: TIP }));
      expect(r.status).toBe(502);
      expect(log).toHaveBeenCalled();
      expect(reconhecerPlanta).not.toHaveBeenCalled();
    });

    test("422 quando o content-length passa de 15 MB", async () => {
      programarBase();
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png", "content-length": String(16 * 1024 * 1024) } })));
      const r = await POST(pedido({ tipologiaId: TIP }));
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ erro: "A planta é grande demais (máx. 15 MB)." });
      expect(reconhecerPlanta).not.toHaveBeenCalled();
    });

    test("422 quando o corpo lido passa de 15 MB mesmo sem content-length", async () => {
      programarBase();
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new Uint8Array(15 * 1024 * 1024 + 1), { headers: { "content-type": "image/png" } })));
      const r = await POST(pedido({ tipologiaId: TIP }));
      expect(r.status).toBe(422);
      expect(reconhecerPlanta).not.toHaveBeenCalled();
    });
  });

  test("422 quando a resposta do Gemini vem fora de forma", async () => {
    const falso = preparar();
    falso.programarResposta("imovel_tipologias", "select", { data: { id: TIP, imovel_id: IMOVEL, area: 60, planta_url: URL_PLANTA }, error: null });
    falso.programarResposta("imovel_maquetes", "select", { data: null, error: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(await pngFalso(), { headers: { "content-type": "image/png" } })));
    vi.mocked(reconhecerPlanta).mockResolvedValue({ resposta: { tipo_de_imagem: "unidade", pavimentos: "x" } as never });
    const r = await POST(pedido({ tipologiaId: TIP }));
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ erro: "Não foi possível reconhecer a planta." });
  });
});
