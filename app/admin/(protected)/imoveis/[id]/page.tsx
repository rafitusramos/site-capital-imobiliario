import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getImovelByIdAdmin } from "@/lib/queries/admin-imoveis";
import { getTiposEFases } from "@/lib/queries/imoveis";
import { getMaquetesDoImovelAdmin } from "@/lib/queries/maquetes";
import { ImovelEditor } from "@/components/admin/ImovelEditor";

export const metadata: Metadata = { title: "Editar imóvel · Admin" };

type PaginaEditarImovelProps = {
  params: Promise<{ id: string }>;
};

export default async function EditarImovelPage({ params }: PaginaEditarImovelProps) {
  const { id } = await params;
  const [imovel, { tipos, fases }, maquetes] = await Promise.all([
    getImovelByIdAdmin(id),
    getTiposEFases(),
    getMaquetesDoImovelAdmin(id),
  ]);

  if (!imovel) notFound();

  return (
    <div>
      <h1 className="mb-6 text-lg font-semibold text-[var(--abissal)]">Editar imóvel</h1>
      <ImovelEditor imovel={imovel} modalidade={imovel.modalidade} tipos={tipos} fases={fases} maquetes={maquetes.itens} maquetesDisponivel={maquetes.disponivel} />
    </div>
  );
}
