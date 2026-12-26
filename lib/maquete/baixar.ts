import "server-only";

/**
 * Download de imagem de referência (fotos do bucket, planta de origem) para o Gemini.
 * Compartilhado pelas rotas `foto-ia` e `planta-humanizada`. Nunca lança: falha vira `null`
 * com `console.error`.
 */
const REFERENCIA_TEMPO_MS = 10_000;
const REFERENCIA_MAX_BYTES = 10 * 1024 * 1024;

const MIME_POR_EXTENSAO: Record<string, string> = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };

const MIMES_ACEITOS = new Set(["image/png", "image/jpeg", "image/webp"]);

/** Só png/jpeg/webp seguem ao Gemini; outro tipo (svg, gif…) devolve `null` e a referência é ignorada. */
function mimeDaImagem(contentType: string | null, url: string): string | null {
  const ct = contentType?.split(";")[0].trim().toLowerCase();
  let mime: string;
  if (ct && ct.startsWith("image/")) mime = ct;
  else {
    const ext = new URL(url).pathname.split(".").pop()?.toLowerCase() ?? "";
    mime = MIME_POR_EXTENSAO[ext] ?? "image/jpeg";
  }
  return MIMES_ACEITOS.has(mime) ? mime : null;
}

/** Lê o corpo em fluxo e aborta ao passar do teto (não confia só no content-length). */
async function lerCorpoLimitado(r: Response, max: number): Promise<Uint8Array> {
  const declarado = Number(r.headers.get("content-length"));
  if (Number.isFinite(declarado) && declarado > max) {
    await r.body?.cancel().catch(() => {});
    throw new Error("tamanho fora do limite");
  }
  if (!r.body) throw new Error("sem corpo");
  const leitor = r.body.getReader();
  const pedacos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await leitor.cancel().catch(() => {});
      throw new Error("tamanho fora do limite");
    }
    pedacos.push(value);
  }
  const dados = new Uint8Array(total);
  let pos = 0;
  for (const p of pedacos) {
    dados.set(p, pos);
    pos += p.byteLength;
  }
  return dados;
}

export async function baixarReferencia(url: string): Promise<{ mime: string; dados: Uint8Array } | null> {
  try {
    // `redirect: "error"`: o predicado de URL só vale para a URL inicial; redirect poderia levar a outro host.
    const r = await fetch(url, { signal: AbortSignal.timeout(REFERENCIA_TEMPO_MS), redirect: "error" });
    if (!r.ok) throw new Error(`status ${r.status}`);
    const dados = await lerCorpoLimitado(r, REFERENCIA_MAX_BYTES);
    if (dados.byteLength === 0) throw new Error("corpo vazio");
    const mime = mimeDaImagem(r.headers.get("content-type"), url);
    if (!mime) throw new Error("tipo de imagem não aceito");
    return { mime, dados };
  } catch (e) {
    console.error("[maquete] referência de foto IA ignorada:", e instanceof Error ? e.message || e.name : "erro");
    return null;
  }
}
