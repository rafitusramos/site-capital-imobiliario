import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EditorMaquete } from "@/components/admin/maquete/EditorMaquete";
import { getImovelByIdAdmin } from "@/lib/queries/admin-imoveis";
import { getMaqueteAdminPorTipologia } from "@/lib/queries/maquetes";

export const metadata: Metadata = { title: "Maquete 3D · Admin" };

type PaginaMaqueteProps = {
  params: Promise<{ id: string; tipologiaId: string }>;
};

export default async function MaquetePage({ params }: PaginaMaqueteProps) {
  const { id, tipologiaId } = await params;
  const imovel = await getImovelByIdAdmin(id);
  if (!imovel || imovel.modalidade === "pronto") notFound();

  const tipologia = imovel.tipologias.find((t) => t.id === tipologiaId);
  if (!tipologia) notFound();

  // Sem a migration 044 a consulta devolve null (com log): a página cai no estado vazio.
  const maquete = await getMaqueteAdminPorTipologia(tipologiaId);

  return (
    <div>
      <h1 className="mb-1 text-lg font-semibold text-[var(--abissal)]">Maquete 3D</h1>
      <p className="mb-6 text-sm text-neutral-600">{imovel.titulo}</p>
      <EditorMaquete
        imovel={{ id: imovel.id, titulo: imovel.titulo }}
        tipologia={{ id: tipologia.id, nome: tipologia.nome, area: tipologia.area, planta_url: tipologia.planta_url }}
        maquete={maquete}
        imagens={imovel.imagens.map((i) => ({ id: i.id, url: i.url, ambiente: i.ambiente, grupo: i.grupo }))}
      />
    </div>
  );
}
