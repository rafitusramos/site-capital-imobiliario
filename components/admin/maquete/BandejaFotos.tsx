"use client";

import type { DadosMaquete } from "@/lib/maquete/tipos";
import { fotosSemComodo, type FotoLocal } from "./edicao";

interface BandejaFotosProps {
  dados: DadosMaquete;
  fotos: FotoLocal[];
  onAtribuir: (chave: string, comodoId: string) => void;
  onRemover: (chave: string) => void;
}

/** Fotos sem cômodo (nunca ligadas, ou cujo cômodo foi removido/não casou ao gerar de novo). */
export function BandejaFotos({ dados, fotos, onAtribuir, onRemover }: BandejaFotosProps) {
  const soltas = fotosSemComodo(fotos, dados);
  if (soltas.length === 0) return null;

  return (
    <section aria-labelledby="bandeja-titulo" className="rounded-md border border-[var(--aviso)] bg-white p-3">
      <h2 id="bandeja-titulo" className="text-sm font-semibold text-[var(--abissal)]">
        Fotos sem cômodo ({soltas.length})
      </h2>
      <p className="mb-3 text-xs text-neutral-600">
        Nada foi apagado. Escolha o cômodo de cada foto; elas só aparecem na maquete depois disso.
      </p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {soltas.map((f, i) => (
          <li key={f.chave} className="flex gap-3 rounded-md border border-neutral-200 p-2">
            <img src={f.url} alt={`Foto sem cômodo ${i + 1}`} className="h-16 w-20 shrink-0 rounded object-cover" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <select
                aria-label={`Cômodo da foto sem cômodo ${i + 1}`}
                value=""
                onChange={(e) => e.target.value && onAtribuir(f.chave, e.target.value)}
                className="w-full rounded-md border border-neutral-300 px-2 py-2 text-sm focus:border-[var(--jade)] focus:outline-none focus:ring-1 focus:ring-[var(--jade)]"
              >
                <option value="">Atribuir a um cômodo…</option>
                {dados.comodos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome || "Cômodo sem nome"}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onRemover(f.chave)}
                className="self-start py-1 text-xs font-semibold text-[var(--erro)] hover:underline"
              >
                Remover da maquete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
