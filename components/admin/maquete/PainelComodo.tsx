"use client";

import { useId, useState, type ChangeEvent, type Ref } from "react";
import { uploadImagemImovel } from "@/app/actions/admin-imoveis";
import { ACABAMENTOS, ROTULOS_ACABAMENTO, acabamentoDoPiso, type Acabamento } from "@/lib/maquete/acabamentos";
import { areaPoligono } from "@/lib/maquete/calibrar";
import { prepararImagem } from "@/lib/imoveis/redimensionar";
import type { Comodo, TipoComodo } from "@/lib/maquete/tipos";
import type { ImovelImagemGrupo } from "@/types/database";
import { useToast } from "@/lib/admin/toast";
import { fotoIaTravada } from "@/lib/maquete/vista";
import type { FotoLocal } from "./edicao";

export const ROTULOS_TIPO: Record<TipoComodo, string> = {
  sala: "Sala",
  dormitorio: "Dormitório",
  suite: "Suíte",
  banheiro: "Banheiro",
  cozinha: "Cozinha",
  servico: "Área de serviço",
  varanda: "Varanda",
  circulacao: "Circulação",
  closet: "Closet",
  garagem: "Garagem",
  externo: "Área externa",
  outro: "Outro",
};

const ROTULOS_GRUPO: Record<ImovelImagemGrupo, string> = {
  empreendimento: "Empreendimento",
  decorado: "Decorado",
  planta: "Plantas",
  implantacao: "Implantação",
};

export interface ImagemDoImovel {
  id: string;
  url: string;
  ambiente: string | null;
  grupo: ImovelImagemGrupo;
}

interface PainelComodoProps {
  comodo: Comodo;
  /** Fotos ligadas a este cômodo, na ordem de exibição. */
  fotos: FotoLocal[];
  imagens: ImagemDoImovel[];
  onRenomear: (nome: string, tipo: TipoComodo) => void;
  /** `undefined` = automático pelo tipo. */
  onDefinirPiso: (piso: Acabamento | undefined) => void;
  onRemoverComodo: () => void;
  onAdicionarFoto: (url: string) => void;
  onMoverFoto: (chave: string, delta: -1 | 1) => void;
  onRemoverFoto: (chave: string) => void;
  onOrigem: (chave: string, origem: FotoLocal["origem"]) => void;
  /** Pede a imagem à IA a partir do ponto de vista do cômodo (prévia no `DialogoFotoIa`). */
  onGerarIa: () => void;
  gerandoIa: boolean;
  /** Não nulo = botão travado, com o motivo logo abaixo. */
  motivoSemIa: string | null;
  /** O diálogo de prévia devolve o foco a este botão. */
  botaoIaRef?: Ref<HTMLButtonElement>;
  /** Modo "Escolher ponto de vista" da planta 2D (a câmera da foto por IA). */
  modoPontoDeVista: boolean;
  onAlternarPontoDeVista: () => void;
  botaoPontoDeVistaRef?: Ref<HTMLButtonElement>;
}

const TITULO_ORIGEM_TRAVADA = "Imagem gerada por IA, com o aviso “Imagem ilustrativa” na própria foto: a origem não pode mudar.";

const CAMPO =
  "w-full rounded-md border border-neutral-300 px-2 py-2 text-sm focus:border-[var(--jade)] focus:outline-none focus:ring-1 focus:ring-[var(--jade)]";
const BOTAO_PEQUENO =
  "inline-flex min-h-9 min-w-9 items-center justify-center rounded-md border border-neutral-300 px-2 text-xs font-semibold text-[var(--abissal)] transition hover:border-[var(--abissal)] disabled:opacity-40";

export function PainelComodo({
  comodo,
  fotos,
  imagens,
  onRenomear,
  onDefinirPiso,
  onRemoverComodo,
  onAdicionarFoto,
  onMoverFoto,
  onRemoverFoto,
  onOrigem,
  onGerarIa,
  gerandoIa,
  motivoSemIa,
  botaoIaRef,
  modoPontoDeVista,
  onAlternarPontoDeVista,
  botaoPontoDeVistaRef,
}: PainelComodoProps) {
  const idMotivoIa = useId();
  const [escolhendo, setEscolhendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const { mostrarToast } = useToast();
  const area = areaPoligono(comodo.poligono);
  const usadas = new Set(fotos.map((f) => f.url));
  const grupos = (Object.keys(ROTULOS_GRUPO) as ImovelImagemGrupo[])
    .map((g) => ({ grupo: g, itens: imagens.filter((i) => i.grupo === g) }))
    .filter((g) => g.itens.length > 0);

  async function aoEnviar(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    setEnviando(true);
    try {
      const preparado = await prepararImagem(arquivo);
      const formData = new FormData();
      formData.append("arquivo", preparado);
      const r = await uploadImagemImovel(formData);
      if (!r.sucesso || !r.url) {
        mostrarToast("erro", r.erro ?? "Não foi possível enviar a foto.");
        return;
      }
      onAdicionarFoto(r.url);
    } catch (erro) {
      console.error("[PainelComodo] envio de foto", erro);
      mostrarToast("erro", "Não foi possível enviar a foto.");
    } finally {
      setEnviando(false);
      e.target.value = "";
    }
  }

  return (
    <section aria-label={`Cômodo ${comodo.nome}`} className="space-y-4 rounded-md border border-neutral-200 bg-white p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-neutral-700">
          Nome
          <input
            value={comodo.nome}
            maxLength={120}
            onChange={(e) => onRenomear(e.target.value, comodo.tipo)}
            className={`${CAMPO} mt-1`}
          />
        </label>
        <label className="text-xs font-medium text-neutral-700">
          Tipo
          <select
            value={comodo.tipo}
            onChange={(e) => onRenomear(comodo.nome, e.target.value as TipoComodo)}
            className={`${CAMPO} mt-1`}
          >
            {(Object.keys(ROTULOS_TIPO) as TipoComodo[]).map((t) => (
              <option key={t} value={t}>
                {ROTULOS_TIPO[t]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-xs font-medium text-neutral-700 sm:max-w-[50%]">
        Piso
        <select
          value={comodo.piso ?? "auto"}
          onChange={(e) => onDefinirPiso(e.target.value === "auto" ? undefined : (e.target.value as Acabamento))}
          className={`${CAMPO} mt-1`}
        >
          <option value="auto">Automático ({ROTULOS_ACABAMENTO[acabamentoDoPiso(comodo.tipo)]})</option>
          {ACABAMENTOS.map((a) => (
            <option key={a} value={a}>
              {ROTULOS_ACABAMENTO[a]}
            </option>
          ))}
        </select>
      </label>
      <p className="text-sm text-neutral-700">
        Área: <strong className="font-semibold tabular-nums">{area.toFixed(1).replace(".", ",")} m²</strong>
        <span className="text-neutral-500"> · {comodo.poligono.length} vértices</span>
      </p>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-[var(--abissal)]">Fotos do cômodo ({fotos.length})</h3>
        {fotos.length === 0 ? (
          <p className="mb-2 text-xs text-neutral-500">Nenhuma foto ligada a este cômodo.</p>
        ) : (
          <ul className="mb-3 space-y-2">
            {fotos.map((f, i) => (
              <li key={f.chave} className="flex items-center gap-3 rounded-md border border-neutral-200 p-2">
                <img src={f.url} alt={`Foto ${i + 1} de ${comodo.nome}`} className="h-14 w-[4.5rem] shrink-0 rounded object-cover" />
                <label className="min-w-0 flex-1 text-xs text-neutral-700">
                  Origem
                  <select
                    value={f.origem}
                    disabled={fotoIaTravada(f)}
                    title={fotoIaTravada(f) ? TITULO_ORIGEM_TRAVADA : undefined}
                    onChange={(e) => onOrigem(f.chave, e.target.value as FotoLocal["origem"])}
                    className={`${CAMPO} mt-1 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-600`}
                  >
                    <option value="construtora">Construtora</option>
                    <option value="ia">Gerada por IA (imagem ilustrativa)</option>
                  </select>
                </label>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    aria-label={`Subir foto ${i + 1}`}
                    disabled={i === 0}
                    onClick={() => onMoverFoto(f.chave, -1)}
                    className={BOTAO_PEQUENO}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Descer foto ${i + 1}`}
                    disabled={i === fotos.length - 1}
                    onClick={() => onMoverFoto(f.chave, 1)}
                    className={BOTAO_PEQUENO}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover foto ${i + 1}`}
                    onClick={() => onRemoverFoto(f.chave)}
                    className={`${BOTAO_PEQUENO} text-[var(--erro)]`}
                  >
                    Remover
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-expanded={escolhendo}
            onClick={() => setEscolhendo((v) => !v)}
            className={BOTAO_PEQUENO}
          >
            {escolhendo ? "Fechar fotos do imóvel" : "Escolher entre as fotos do imóvel"}
          </button>
          <label className={`${BOTAO_PEQUENO} cursor-pointer ${enviando ? "pointer-events-none opacity-50" : ""}`}>
            {enviando ? "Enviando…" : "Enviar nova"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={enviando}
              onChange={aoEnviar}
              className="sr-only"
            />
          </label>
          <button
            ref={botaoIaRef}
            type="button"
            disabled={gerandoIa || motivoSemIa !== null}
            aria-describedby={motivoSemIa ? idMotivoIa : undefined}
            onClick={onGerarIa}
            className={BOTAO_PEQUENO}
          >
            {gerandoIa ? "Gerando imagem… pode levar alguns minutos" : "Gerar imagem por IA"}
          </button>
          <button
            ref={botaoPontoDeVistaRef}
            type="button"
            aria-pressed={modoPontoDeVista}
            onClick={onAlternarPontoDeVista}
            className={`${BOTAO_PEQUENO} ${modoPontoDeVista ? "border-[var(--ouro)] bg-[var(--marfim)]" : ""}`}
          >
            Escolher ponto de vista
          </button>
        </div>
        {modoPontoDeVista ? (
          <p className="mt-1 text-xs text-neutral-700">Clique onde fica a câmera e arraste para onde ela olha.</p>
        ) : null}
        {motivoSemIa ? (
          <p id={idMotivoIa} className="mt-1 text-xs text-[var(--bronze)]">
            {motivoSemIa}
          </p>
        ) : null}

        {escolhendo ? (
          <div className="mt-3 space-y-3 rounded-md bg-[var(--marfim)] p-3">
            {grupos.length === 0 ? (
              <p className="text-xs text-neutral-600">Este imóvel ainda não tem fotos na galeria.</p>
            ) : (
              grupos.map(({ grupo, itens }) => (
                <div key={grupo}>
                  <h4 className="mb-1 text-xs font-semibold text-neutral-700">{ROTULOS_GRUPO[grupo]}</h4>
                  <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {itens.map((img) => {
                      const jaUsada = usadas.has(img.url);
                      return (
                        <li key={img.id}>
                          <button
                            type="button"
                            disabled={jaUsada}
                            onClick={() => onAdicionarFoto(img.url)}
                            aria-label={`Usar ${img.ambiente || "foto"} (${ROTULOS_GRUPO[grupo]})${jaUsada ? " — já usada" : ""}`}
                            className="block w-full overflow-hidden rounded border border-neutral-300 transition hover:border-[var(--jade)] disabled:opacity-40"
                          >
                            <img src={img.url} alt={img.ambiente ?? ""} className="aspect-[4/3] w-full object-cover" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>

      <button type="button" onClick={onRemoverComodo} className="text-sm font-semibold text-[var(--erro)] hover:underline">
        Remover cômodo (as fotos vão para “Fotos sem cômodo”)
      </button>
    </section>
  );
}
