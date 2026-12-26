/**
 * Imagem gerada por IA (fotos da maquete 3D, fase 2) leva o prefixo `ia-` no
 * nome do arquivo, nos dois buckets. É o marcador que liga o aviso "Imagem
 * ilustrativa" no upload e no backfill, sem tabela nem coluna nova.
 */
export const PREFIXO_ILUSTRATIVA = "ia-";

/** True se o último segmento do caminho (sem query/hash) começa com `ia-`. */
export function ehArquivoIlustrativo(urlOuNome: string): boolean {
  const semQuery = urlOuNome.split(/[?#]/)[0] ?? "";
  const ultimo = semQuery.split("/").pop() ?? "";
  return ultimo.startsWith(PREFIXO_ILUSTRATIVA);
}
