"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin, idSchema } from "@/lib/admin/auth";
import { dadosMaqueteSchema } from "@/lib/maquete/schema";
import {
  ERRO_MAQUETE_NAO_ENCONTRADA,
  fotosMaqueteSchema,
  gravarFotosMaquete,
  type FotoMaqueteInput,
} from "@/lib/maquete/fotos";
import { ehImagemOtimizavel } from "@/lib/imoveis/imagem-otimizada";
import { ehArquivoIlustrativo } from "@/lib/imoveis/ilustrativa";
import type { AcaoResultado } from "@/app/actions/admin-imoveis";

const ERRO_ID_INVALIDO = "Maquete inválida.";

/** Embed do slug do imóvel, para revalidar a página certa sem consulta extra. */
const SELECT_COM_SLUG = "id, imovel:imoveis(slug)";

function slugDoRetorno(linha: unknown): string | null {
  const imovel = (linha as { imovel?: { slug?: string } | { slug?: string }[] | null } | undefined)?.imovel;
  const obj = Array.isArray(imovel) ? imovel[0] : imovel;
  return obj?.slug ?? null;
}

function revalidarMaquete(maqueteId: string, slug: string | null) {
  if (slug) revalidatePath(`/imoveis/${slug}`);
  revalidatePath(`/api/imoveis/maquete/${maqueteId}`);
}

async function comAdmin(maqueteId: string) {
  const { supabase, user, erro } = await exigirAdmin();
  if (erro || !user) return { supabase, falha: { sucesso: false, erro } as AcaoResultado };
  if (!idSchema.safeParse(maqueteId).success) {
    return { supabase, falha: { sucesso: false, erro: ERRO_ID_INVALIDO } as AcaoResultado };
  }
  return { supabase, falha: null };
}

/** Grava `dados` revisados. UPDATE sem linha também é "sucesso" no Postgres: confere com `.select()`. */
export async function salvarMaquete(maqueteId: string, dados: unknown): Promise<AcaoResultado> {
  const { supabase, falha } = await comAdmin(maqueteId);
  if (falha) return falha;

  const validado = dadosMaqueteSchema.safeParse(dados);
  if (!validado.success) {
    return { sucesso: false, erro: validado.error.issues[0]?.message ?? "Dados da maquete inválidos." };
  }

  const { data, error } = await supabase
    .from("imovel_maquetes")
    .update({ dados: validado.data, revisado_em: new Date().toISOString() })
    .eq("id", maqueteId)
    .select(SELECT_COM_SLUG);
  if (error) {
    console.error("[salvarMaquete]", error);
    return { sucesso: false, erro: "Não foi possível salvar a maquete." };
  }
  if (!data || data.length === 0) return { sucesso: false, erro: ERRO_MAQUETE_NAO_ENCONTRADA };

  revalidarMaquete(maqueteId, slugDoRetorno(data[0]));
  return { sucesso: true, id: maqueteId };
}

async function alterarStatus(
  acao: string,
  maqueteId: string,
  valores: { status: "publicada"; publicado_em: string } | { status: "rascunho"; publicado_em: null },
  erroGenerico: string,
): Promise<AcaoResultado> {
  const { supabase, falha } = await comAdmin(maqueteId);
  if (falha) return falha;

  const { data, error } = await supabase
    .from("imovel_maquetes")
    .update(valores)
    .eq("id", maqueteId)
    .select(SELECT_COM_SLUG);
  if (error) {
    console.error(`[${acao}]`, error);
    return { sucesso: false, erro: erroGenerico };
  }
  if (!data || data.length === 0) return { sucesso: false, erro: ERRO_MAQUETE_NAO_ENCONTRADA };

  revalidarMaquete(maqueteId, slugDoRetorno(data[0]));
  return { sucesso: true, id: maqueteId };
}

export async function publicarMaquete(maqueteId: string): Promise<AcaoResultado> {
  return alterarStatus(
    "publicarMaquete",
    maqueteId,
    { status: "publicada", publicado_em: new Date().toISOString() },
    "Não foi possível publicar a maquete.",
  );
}

export async function despublicarMaquete(maqueteId: string): Promise<AcaoResultado> {
  return alterarStatus(
    "despublicarMaquete",
    maqueteId,
    { status: "rascunho", publicado_em: null },
    "Não foi possível despublicar a maquete.",
  );
}

export async function salvarFotosMaquete(maqueteId: string, itens: FotoMaqueteInput[]): Promise<AcaoResultado> {
  const { supabase, falha } = await comAdmin(maqueteId);
  if (falha) return falha;

  const validado = fotosMaqueteSchema.safeParse(itens);
  if (!validado.success) {
    return { sucesso: false, erro: validado.error.issues[0]?.message ?? "Fotos inválidas." };
  }

  const { erro } = await gravarFotosMaquete(supabase, maqueteId, validado.data);
  if (erro) return { sucesso: false, erro };

  revalidatePath(`/api/imoveis/maquete/${maqueteId}`);
  return { sucesso: true, id: maqueteId };
}

export async function excluirMaquete(maqueteId: string): Promise<AcaoResultado> {
  const { supabase, falha } = await comAdmin(maqueteId);
  if (falha) return falha;

  const { data, error } = await supabase.from("imovel_maquetes").delete().eq("id", maqueteId).select(SELECT_COM_SLUG);
  if (error) {
    console.error("[excluirMaquete]", error);
    return { sucesso: false, erro: "Não foi possível excluir a maquete." };
  }
  if (!data || data.length === 0) return { sucesso: false, erro: ERRO_MAQUETE_NAO_ENCONTRADA };

  revalidarMaquete(maqueteId, slugDoRetorno(data[0]));
  return { sucesso: true };
}

const ERRO_PLANTA_INVALIDA = "Imagem da planta humanizada inválida.";
const NOME_ORIGINAL = /^ia-([0-9a-f-]{36})\.(jpg|png|webp|gif)$/;

/** Grava a planta humanizada aceita (URL publicada + original sem selo + data). Não revalida: não vai ao ar. */
export async function definirPlantaHumanizada(maqueteId: string, url: string, original: string): Promise<AcaoResultado> {
  const { supabase, falha } = await comAdmin(maqueteId);
  if (falha) return falha;

  // `url` tem de ser do bucket público e do tipo IA (`ia-<uuid>.webp`); `original` casa o mesmo UUID no bucket privado.
  const nomeUrl = typeof url === "string" ? (url.split(/[?#]/)[0] ?? "").split("/").pop() ?? "" : "";
  const uuidUrl = /^ia-([0-9a-f-]{36})\.webp$/.exec(nomeUrl)?.[1];
  const uuidOriginal = typeof original === "string" ? NOME_ORIGINAL.exec(original)?.[1] : undefined;
  if (!ehImagemOtimizavel(url) || !ehArquivoIlustrativo(url) || !uuidUrl || !uuidOriginal || uuidUrl !== uuidOriginal) {
    return { sucesso: false, erro: ERRO_PLANTA_INVALIDA };
  }

  const { data, error } = await supabase
    .from("imovel_maquetes")
    .update({
      planta_humanizada_url: url,
      planta_humanizada_original: original,
      planta_humanizada_em: new Date().toISOString(),
    })
    .eq("id", maqueteId)
    .select("id");
  if (error) {
    console.error("[definirPlantaHumanizada]", error);
    return { sucesso: false, erro: "Não foi possível guardar a planta humanizada." };
  }
  if (!data || data.length === 0) return { sucesso: false, erro: ERRO_MAQUETE_NAO_ENCONTRADA };
  return { sucesso: true, id: maqueteId };
}
