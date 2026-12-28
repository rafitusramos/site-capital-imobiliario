import { descreverOrigem } from "@/lib/crm/origem-anuncio";

/** De onde o lead veio (anúncio, campanha), somente leitura. Sem utm não ocupa espaço nenhum no modal. */
export function OrigemAnuncio({ utm }: { utm: Record<string, unknown> | null }) {
  const descricao = descreverOrigem(utm);
  if (!descricao) return null;
  return (
    <p className="break-words text-sm text-[var(--tinta)]">
      <span className="font-medium text-[var(--abissal)]">Origem do contato:</span> {descricao}
    </p>
  );
}
