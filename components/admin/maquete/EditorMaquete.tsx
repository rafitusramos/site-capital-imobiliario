"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  definirPlantaHumanizada,
  despublicarMaquete,
  excluirMaquete,
  publicarMaquete,
  salvarFotosMaquete,
  salvarMaquete,
} from "@/app/actions/admin-maquetes";
import { uploadImagemImovel } from "@/app/actions/admin-imoveis";
import { prepararImagem } from "@/lib/imoveis/redimensionar";
import {
  arquivoDaDataUrl,
  motivoSemIa as calcularMotivoSemIa,
  motivoSemPlantaHumanizada,
  pontoDeVistaPadrao,
} from "@/lib/maquete/vista";
import { validarPontoDeVista, type PontoDeVista } from "@/lib/maquete/ponto-de-vista";
import { ConfirmarAcao } from "@/components/admin/ConfirmarAcao";
import { useGuardaAlteracoes } from "@/components/admin/useGuardaAlteracoes";
import { useToast } from "@/lib/admin/toast";
import { areaTotalComodos, calibrarEscala } from "@/lib/maquete/calibrar";
import { ehMureta } from "@/lib/maquete/mureta";
import { dadosMaqueteSchema } from "@/lib/maquete/schema";
import { TIPOS_MOVEL } from "@/lib/maquete/catalogo-moveis";
import type { DadosMaquete, TipoAbertura, TipoMovel } from "@/lib/maquete/tipos";
import type { MaqueteAdminCompleta } from "@/lib/queries/maquetes";
import { BandejaFotos } from "./BandejaFotos";
import { DialogoFotoIa } from "./DialogoFotoIa";
import { DialogoPlantaHumanizada } from "./DialogoPlantaHumanizada";
import {
  adicionarItem,
  assinaturaFotos,
  definirMureta,
  definirPiso,
  fotosParaGravar,
  novaAbertura,
  novaParede,
  novoId,
  novoMovel,
  removerItem,
  renomearComodo,
  reordenarComodos,
  type FotoLocal,
  type ItemSelecionado,
} from "./edicao";
import { PainelComodo, type ImagemDoImovel } from "./PainelComodo";
import { Planta2D } from "./Planta2D";

// O 3D só entra no navegador, depois da hidratação (nada de three no HTML do admin).
const CenaMaquete = dynamic(() => import("@/components/maquete/CenaMaquete").then((m) => m.CenaMaquete), {
  ssr: false,
  loading: () => <p className="p-4 text-sm text-neutral-500">Carregando a pré-visualização 3D…</p>,
});

const BOTAO_SECUNDARIO =
  "min-h-10 rounded-md border border-neutral-300 px-4 py-2 text-sm font-semibold text-[var(--abissal)] transition hover:border-[var(--abissal)] disabled:cursor-not-allowed disabled:opacity-50";
const BOTAO_PRIMARIO =
  "min-h-10 rounded-md bg-[var(--jade)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#175840] disabled:cursor-not-allowed disabled:opacity-50";

export interface EditorMaqueteProps {
  imovel: { id: string; titulo: string };
  tipologia: { id: string; nome: string; area: number | null; planta_url: string | null };
  maquete: MaqueteAdminCompleta | null;
  imagens: ImagemDoImovel[];
}

const NOMES_MOVEL: Record<TipoMovel, string> = {
  cama_casal: "Cama de casal", cama_solteiro: "Cama de solteiro", sofa: "Sofá", poltrona: "Poltrona",
  mesa_jantar: "Mesa de jantar", cadeira: "Cadeira", mesa_centro: "Mesa de centro", rack: "Rack",
  armario: "Armário", escrivaninha: "Escrivaninha", bancada: "Bancada", pia: "Pia", fogao: "Fogão",
  geladeira: "Geladeira", maquina_lavar: "Máquina de lavar", vaso_sanitario: "Vaso sanitário",
  lavatorio: "Lavatório", chuveiro: "Chuveiro", banheira: "Banheira", planta: "Planta", outro: "Outro",
};
const TIPOS_MOVEL_LISTA = Object.keys(TIPOS_MOVEL) as TipoMovel[];
const ROTULO_COLECAO = { paredes: "parede", aberturas: "abertura", moveis: "móvel" } as const;

const fmt = (n: number) => n.toFixed(1).replace(".", ",");

/** dd/mm/aaaa no fuso de São Paulo (o servidor é UTC: sem o fuso o SSR diverge do cliente). */
const formatarDia = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));

/** POST na rota de geração; no sucesso recarrega a página (o servidor traz a maquete nova). */
function useGerar(tipologiaId: string) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function gerar(substituir: boolean) {
    setGerando(true);
    setErro(null);
    try {
      const resposta = await fetch("/api/admin/maquete/gerar/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipologiaId, substituir }),
      });
      const corpo = (await resposta.json().catch(() => ({}))) as {
        erro?: string;
        aviso?: string | null;
        avisoFotos?: string | null;
      };
      if (!resposta.ok) {
        setErro(corpo.erro ?? "Não foi possível gerar a maquete.");
        return;
      }
      mostrarToast("sucesso", [corpo.aviso, corpo.avisoFotos].filter(Boolean).join(" ") || "Maquete gerada. Revise antes de publicar.");
      router.refresh();
    } catch (e) {
      console.error("[EditorMaquete] gerar", e);
      setErro("Não foi possível gerar a maquete. Verifique a conexão e tente de novo.");
    } finally {
      setGerando(false);
    }
  }
  return { gerando, erro, gerar };
}

function EstadoVazio({ imovel, tipologia }: Pick<EditorMaqueteProps, "imovel" | "tipologia">) {
  const { gerando, erro, gerar } = useGerar(tipologia.id);
  return (
    <div className="max-w-xl space-y-3 rounded-md border border-neutral-200 bg-white p-6">
      <h2 className="text-base font-semibold text-[var(--abissal)]">Esta tipologia ainda não tem maquete</h2>
      <p className="text-sm text-neutral-700">
        A IA reconhece os cômodos na planta de “{tipologia.nome}” e monta um rascunho, que você ajusta aqui antes de
        publicar. Leva até 1 minuto.
      </p>
      <button type="button" disabled={gerando || !tipologia.planta_url} onClick={() => gerar(false)} className={BOTAO_PRIMARIO}>
        {gerando ? "Reconhecendo a planta… (até 1 minuto)" : "Gerar maquete com IA"}
      </button>
      {!tipologia.planta_url ? (
        <p className="text-sm text-[var(--erro)]">Envie a planta desta tipologia na aba Tipologias antes de gerar.</p>
      ) : null}
      <p role="alert" className="text-sm text-[var(--erro)]">
        {erro}
      </p>
      <Link href={`/admin/imoveis/${imovel.id}`} className="inline-block text-sm font-semibold text-[var(--jade)] hover:underline">
        Voltar ao imóvel
      </Link>
    </div>
  );
}

export function EditorMaquete(props: EditorMaqueteProps) {
  const { maquete } = props;
  if (!maquete) return <EstadoVazio imovel={props.imovel} tipologia={props.tipologia} />;
  const parse = dadosMaqueteSchema.safeParse(maquete.dados);
  if (!parse.success) {
    return <DadosInvalidos {...props} />;
  }
  return (
    <EditorComMaquete
      // Só gerar de novo troca a maquete inteira; salvar não remonta e preserva a edição em curso.
      key={`${maquete.id}:${maquete.gerado_em}`}
      {...props}
      maquete={maquete}
      dadosIniciais={parse.data as DadosMaquete}
    />
  );
}

function DadosInvalidos({ imovel, tipologia }: EditorMaqueteProps) {
  const { gerando, erro, gerar } = useGerar(tipologia.id);
  return (
    <div className="max-w-xl space-y-3 rounded-md border border-[var(--erro)] bg-white p-6">
      <h2 className="text-base font-semibold text-[var(--erro)]">Os dados desta maquete estão inválidos</h2>
      <p className="text-sm text-neutral-700">Não dá para editar. Gere a maquete de novo a partir da planta.</p>
      <button type="button" disabled={gerando} onClick={() => gerar(true)} className={BOTAO_SECUNDARIO}>
        {gerando ? "Reconhecendo a planta… (até 1 minuto)" : "Gerar de novo"}
      </button>
      <p role="alert" className="text-sm text-[var(--erro)]">
        {erro}
      </p>
      <Link href={`/admin/imoveis/${imovel.id}`} className="inline-block text-sm font-semibold text-[var(--jade)] hover:underline">
        Voltar ao imóvel
      </Link>
    </div>
  );
}

let contadorFoto = 0;
const chaveNova = () => `n${Date.now().toString(36)}${(contadorFoto++).toString(36)}`;

function EditorComMaquete({
  imovel,
  tipologia,
  maquete,
  imagens,
  dadosIniciais,
}: EditorMaqueteProps & { maquete: MaqueteAdminCompleta; dadosIniciais: DadosMaquete }) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const { gerando, erro: erroGerar, gerar } = useGerar(tipologia.id);

  const [dados, setDados] = useState<DadosMaquete>(dadosIniciais);
  const [fotos, setFotos] = useState<FotoLocal[]>(() =>
    maquete.fotos.map((f) => ({ chave: f.id, id: f.id, comodo_id: f.comodo_id, url: f.url, origem: f.origem })),
  );
  const [baseDados, setBaseDados] = useState(() => JSON.stringify(dadosIniciais));
  const [baseFotos, setBaseFotos] = useState(() => assinaturaFotos(fotos, dadosIniciais));
  const [status, setStatus] = useState(maquete.status);
  const [pavimentoId, setPavimentoId] = useState(dadosIniciais.pavimentos[0].id);
  const [selecionadoId, setSelecionadoIdBruto] = useState<string | null>(null);
  const [itemSel, setItemSel] = useState<ItemSelecionado | null>(null);
  const [tipoMovelNovo, setTipoMovelNovo] = useState<TipoMovel>("sofa");
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"salvar" | "publicar" | "excluir" | null>(null);
  const [confirmando, setConfirmando] = useState<"gerar" | "excluir" | null>(null);
  const [semWebGL, setSemWebGL] = useState(false);
  // Ponto de vista da foto por IA: transitório (não vai para `dados`, não suja a maquete).
  const [pontosDeVista, setPontosDeVista] = useState<Record<string, PontoDeVista>>({});
  const [modoPontoDeVista, setModoPontoDeVista] = useState(false);
  const botaoPontoDeVistaRef = useRef<HTMLButtonElement>(null);
  const botaoIaRef = useRef<HTMLButtonElement>(null);
  const pedidoIa = useRef<AbortController | null>(null);
  const [fotoIa, setFotoIa] = useState<{ comodoId: string; imagem: string } | null>(null);
  const [gerandoIa, setGerandoIa] = useState(false);
  const [aceitandoIa, setAceitandoIa] = useState(false);
  // Coluna ausente (migration 045 não rodou): o bloco da planta humanizada nem aparece.
  const plantaDisponivel = "planta_humanizada_url" in maquete;
  const botaoPlantaRef = useRef<HTMLButtonElement>(null);
  const pedidoPlanta = useRef<AbortController | null>(null);
  const [plantaHumanizada, setPlantaHumanizada] = useState<{ url: string; em: string } | null>(() =>
    maquete.planta_humanizada_url
      ? { url: maquete.planta_humanizada_url, em: maquete.planta_humanizada_em ?? "" }
      : null,
  );
  const [previaPlanta, setPreviaPlanta] = useState<string | null>(null);
  const [gerandoPlanta, setGerandoPlanta] = useState(false);
  const [aceitandoPlanta, setAceitandoPlanta] = useState(false);

  const fotosGravar = useMemo(() => fotosParaGravar(fotos, dados), [fotos, dados]);
  const chaveFotos = assinaturaFotos(fotos, dados);
  const dadosMudaram = JSON.stringify(dados) !== baseDados;
  const fotosMudaram = chaveFotos !== baseFotos;
  const sujo = dadosMudaram || fotosMudaram;
  // Só a geometria bloqueia a IA: o servidor monta o pedido a partir de `dados` do banco.
  const motivoSemIa = calcularMotivoSemIa({ dadosMudaram, temPlantaHumanizada: plantaHumanizada !== null });
  const motivoSemPlanta = motivoSemPlantaHumanizada({ dadosMudaram });
  const { saidaPendente, confirmarSaida, cancelarSaida } = useGuardaAlteracoes(sujo);

  const selecionado = dados.comodos.find((c) => c.id === selecionadoId) ?? null;
  const areaCalculada = areaTotalComodos(dados);
  const avisoEscala =
    aviso ?? (dados.escala.fonte === "ia" ? "Escala estimada pela IA: confira as medidas ou recalibre pela área." : null);
  const ocupadoQualquer = ocupado !== null || gerando;

  // Cômodo e item (parede/abertura/móvel) são seleções exclusivas.
  function setSelecionadoId(id: string | null) {
    if (id !== selecionadoId) setModoPontoDeVista(false);
    setSelecionadoIdBruto(id);
    if (id) setItemSel(null);
  }

  function adicionarNaPlanta(
    colecao: "paredes" | "aberturas" | "moveis",
    item: DadosMaquete["paredes"][number] | DadosMaquete["aberturas"][number] | DadosMaquete["moveis"][number],
  ) {
    setDados((atual) => adicionarItem(atual, colecao, item as never));
    setSelecionadoIdBruto(null);
    setModoPontoDeVista(false);
    setItemSel({ colecao, id: item.id });
  }

  const paredeSel = itemSel?.colecao === "paredes" ? dados.paredes.find((w) => w.id === itemSel.id) : undefined;
  const valorMureta = paredeSel?.mureta === undefined ? "auto" : paredeSel.mureta ? "sim" : "nao";

  function excluirItemSelecionado() {
    if (!itemSel) return;
    setDados(removerItem(dados, itemSel.colecao, itemSel.id).dados);
    setItemSel(null);
  }

  const fotosDoComodo = (id: string) => fotos.filter((f) => f.comodo_id === id);

  function recalibrar() {
    const r = calibrarEscala(dados, tipologia.area);
    setDados(r.dados);
    setAviso(r.aviso ?? "Escala recalibrada pela área da tipologia.");
  }

  async function salvar() {
    setOcupado("salvar");
    try {
      if (dadosMudaram) {
        const r = await salvarMaquete(maquete.id, dados);
        if (!r.sucesso) {
          mostrarToast("erro", r.erro ?? "Não foi possível salvar a maquete.");
          return;
        }
        setBaseDados(JSON.stringify(dados));
      }
      if (fotosMudaram) {
        const r = await salvarFotosMaquete(maquete.id, fotosGravar);
        if (!r.sucesso) {
          mostrarToast("erro", r.erro ?? "Não foi possível salvar as fotos.");
          return;
        }
        setBaseFotos(chaveFotos);
      }
      mostrarToast("sucesso", "Rascunho salvo.");
    } catch (e) {
      console.error("[EditorMaquete] salvar", e);
      mostrarToast("erro", "Não foi possível concluir. Tente de novo.");
    } finally {
      setOcupado(null);
    }
  }

  /** Pede a imagem à rota com o ponto de vista do cômodo (escolhido ou padrão) e abre (ou atualiza) a prévia. */
  async function gerarFotoIa(comodoId: string) {
    const comodo = dados.comodos.find((c) => c.id === comodoId);
    if (!comodo) return;
    const ponto = pontosDeVista[comodoId] ?? pontoDeVistaPadrao(comodo);
    const invalido = validarPontoDeVista(dados, comodo, ponto);
    if (invalido) {
      mostrarToast("erro", invalido);
      return;
    }
    pedidoIa.current?.abort();
    const controle = new AbortController();
    pedidoIa.current = controle;
    setGerandoIa(true);
    try {
      const resposta = await fetch("/api/admin/maquete/foto-ia/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maqueteId: maquete.id, comodoId, camera: ponto.camera, alvo: ponto.alvo }),
        signal: controle.signal,
      });
      const corpo = (await resposta.json().catch(() => ({}))) as { imagem?: string; erro?: string };
      if (controle.signal.aborted) return;
      if (!resposta.ok || !corpo.imagem) {
        mostrarToast("erro", corpo.erro ?? "Não foi possível gerar a imagem.");
        return;
      }
      setFotoIa({ comodoId, imagem: corpo.imagem });
    } catch (e) {
      if (controle.signal.aborted) return;
      console.error("[EditorMaquete] foto por IA", e);
      mostrarToast("erro", "Não foi possível gerar a imagem. Verifique a conexão e tente de novo.");
    } finally {
      if (pedidoIa.current === controle) {
        pedidoIa.current = null;
        setGerandoIa(false);
      }
    }
  }

  function descartarFotoIa() {
    pedidoIa.current?.abort();
    pedidoIa.current = null;
    setGerandoIa(false);
    setFotoIa(null);
  }

  /** Aceitar = mesmo upload das fotos do admin, com o aviso "Imagem ilustrativa" queimado. */
  async function aceitarFotoIa() {
    if (!fotoIa) return;
    setAceitandoIa(true);
    try {
      const arquivo = arquivoDaDataUrl(fotoIa.imagem, "foto-ia");
      if (!arquivo) {
        mostrarToast("erro", "A imagem gerada veio num formato inválido. Gere outra.");
        return;
      }
      const formData = new FormData();
      formData.append("arquivo", await prepararImagem(arquivo));
      formData.append("ilustrativa", "1");
      const r = await uploadImagemImovel(formData);
      if (!r.sucesso || !r.url) {
        mostrarToast("erro", r.erro ?? "Não foi possível enviar a imagem.");
        return;
      }
      const url = r.url;
      setFotos((atual) => [...atual, { chave: chaveNova(), comodo_id: fotoIa.comodoId, url, origem: "ia" }]);
      setFotoIa(null);
      mostrarToast("sucesso", "Imagem aceita. Salve o rascunho para gravá-la na maquete.");
    } catch (e) {
      console.error("[EditorMaquete] aceitar foto por IA", e);
      mostrarToast("erro", "Não foi possível enviar a imagem.");
    } finally {
      setAceitandoIa(false);
    }
  }

  /** Pede a planta à rota. Com `correcao` envia também a prévia atual; sem ela, gera do zero. */
  async function gerarPlantaHumanizada(correcao: string) {
    pedidoPlanta.current?.abort();
    const controle = new AbortController();
    pedidoPlanta.current = controle;
    setGerandoPlanta(true);
    try {
      const resposta = await fetch("/api/admin/maquete/planta-humanizada/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          correcao && previaPlanta
            ? { maqueteId: maquete.id, correcao, anterior: previaPlanta }
            : { maqueteId: maquete.id },
        ),
        signal: controle.signal,
      });
      const corpo = (await resposta.json().catch(() => ({}))) as { imagem?: string; erro?: string };
      if (controle.signal.aborted) return;
      if (!resposta.ok || !corpo.imagem) {
        mostrarToast("erro", corpo.erro ?? "Não foi possível gerar a planta humanizada.");
        return;
      }
      setPreviaPlanta(corpo.imagem);
    } catch (e) {
      if (controle.signal.aborted) return;
      console.error("[EditorMaquete] planta humanizada", e);
      mostrarToast("erro", "Não foi possível gerar a planta humanizada. Verifique a conexão e tente de novo.");
    } finally {
      if (pedidoPlanta.current === controle) {
        pedidoPlanta.current = null;
        setGerandoPlanta(false);
      }
    }
  }

  function descartarPlanta() {
    pedidoPlanta.current?.abort();
    pedidoPlanta.current = null;
    setGerandoPlanta(false);
    setPreviaPlanta(null);
  }

  /** Aceitar = upload com "Imagem ilustrativa" + gravação na maquete. Não mexe em `dados`. */
  async function aceitarPlanta() {
    if (!previaPlanta) return;
    setAceitandoPlanta(true);
    try {
      const arquivo = arquivoDaDataUrl(previaPlanta, "planta-humanizada");
      if (!arquivo) {
        mostrarToast("erro", "A imagem gerada veio num formato inválido. Gere outra.");
        return;
      }
      const formData = new FormData();
      formData.append("arquivo", await prepararImagem(arquivo));
      formData.append("ilustrativa", "1");
      const r = await uploadImagemImovel(formData);
      if (!r.sucesso || !r.url || !r.original) {
        mostrarToast("erro", r.erro ?? "Não foi possível enviar a imagem.");
        return;
      }
      const g = await definirPlantaHumanizada(maquete.id, r.url, r.original);
      if (!g.sucesso) {
        mostrarToast("erro", g.erro ?? "Não foi possível guardar a planta humanizada.");
        return;
      }
      setPlantaHumanizada({ url: r.url, em: new Date().toISOString() });
      setPreviaPlanta(null);
      mostrarToast("sucesso", "Planta humanizada aceita.");
    } catch (e) {
      console.error("[EditorMaquete] aceitar planta humanizada", e);
      mostrarToast("erro", "Não foi possível guardar a planta humanizada.");
    } finally {
      setAceitandoPlanta(false);
    }
  }

  async function alternarPublicacao() {
    setOcupado("publicar");
    const publicando = status !== "publicada";
    try {
      const r = await (publicando ? publicarMaquete(maquete.id) : despublicarMaquete(maquete.id));
      if (!r.sucesso) {
        mostrarToast("erro", r.erro ?? "Não foi possível alterar a publicação.");
        return;
      }
      setStatus(publicando ? "publicada" : "rascunho");
      mostrarToast("sucesso", publicando ? "Publicada." : "Despublicada — voltou para rascunho.");
    } catch (e) {
      console.error("[EditorMaquete] publicação", e);
      mostrarToast("erro", "Não foi possível concluir. Tente de novo.");
    } finally {
      setOcupado(null);
    }
  }

  async function excluir() {
    setConfirmando(null);
    setOcupado("excluir");
    try {
      const r = await excluirMaquete(maquete.id);
      if (!r.sucesso) {
        setOcupado(null);
        mostrarToast("erro", r.erro ?? "Não foi possível excluir a maquete.");
        return;
      }
      // Navegação por código: a guarda de alterações não intercepta.
      router.push(`/admin/imoveis/${imovel.id}`);
    } catch (e) {
      console.error("[EditorMaquete] excluir", e);
      setOcupado(null);
      mostrarToast("erro", "Não foi possível concluir. Tente de novo.");
    }
  }

  function adicionarComodo() {
    const { largura_px: W, altura_px: H } = dados.imagem;
    const mpp = dados.escala.metros_por_px;
    const lado = Math.min(3, (Math.min(W, H) * mpp) / 4);
    const x = (W * mpp) / 2 - lado / 2;
    const y = (H * mpp) / 2 - lado / 2;
    const id = novoId("c-", dados.comodos);
    setDados(
      adicionarItem(dados, "comodos", {
        id,
        pavimento_id: pavimentoId,
        nome: "Novo cômodo",
        tipo: "outro",
        poligono: [[x, y], [x + lado, y], [x + lado, y + lado], [x, y + lado]],
      }),
    );
    setSelecionadoId(id);
  }

  function removerComodo(id: string) {
    setDados(removerItem(dados, "comodos", id, fotos).dados);
    setFotos((atual) => atual.map((f) => (f.comodo_id === id ? { ...f, comodo_id: null } : f)));
    setSelecionadoId(null);
  }

  function moverComodo(id: string, delta: -1 | 1) {
    const ids = dados.comodos.map((c) => c.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setDados(reordenarComodos(dados, ids));
  }

  function moverFoto(chave: string, delta: -1 | 1) {
    setFotos((atual) => {
      const alvo = atual.find((f) => f.chave === chave);
      if (!alvo) return atual;
      const doComodo = atual.filter((f) => f.comodo_id === alvo.comodo_id);
      const vizinha = doComodo[doComodo.indexOf(alvo) + delta];
      if (!vizinha) return atual;
      const copia = [...atual];
      const a = copia.indexOf(alvo);
      const b = copia.indexOf(vizinha);
      [copia[a], copia[b]] = [copia[b], copia[a]];
      return copia;
    });
  }

  const pavimentos = dados.pavimentos;

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-md border border-neutral-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div>
            <Link href={`/admin/imoveis/${imovel.id}`} className="text-xs font-semibold text-[var(--jade)] hover:underline">
              Voltar ao imóvel
            </Link>
            <h2 className="text-base font-semibold text-[var(--abissal)]">
              {tipologia.nome || "Tipologia sem nome"}
              <span
                className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${
                  status === "publicada" ? "bg-[var(--jade)] text-white" : "bg-neutral-200 text-neutral-700"
                }`}
              >
                {status === "publicada" ? "Publicada" : "Rascunho"}
              </span>
            </h2>
          </div>
          <p className="text-sm text-neutral-700">
            Cômodos: <strong className="tabular-nums">{fmt(areaCalculada)} m²</strong> · Cadastrada:{" "}
            <strong className="tabular-nums">{tipologia.area != null ? `${fmt(tipologia.area)} m²` : "não informada"}</strong>
          </p>
        </div>

        <p role="status" className="min-h-5 text-sm text-[var(--bronze)]">
          {avisoEscala}
        </p>

        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={ocupadoQualquer} onClick={recalibrar} className={BOTAO_SECUNDARIO}>
            Recalibrar pela área
          </button>
          <button type="button" disabled={ocupadoQualquer} onClick={() => setConfirmando("gerar")} className={BOTAO_SECUNDARIO}>
            {gerando ? "Reconhecendo a planta… (até 1 minuto)" : "Gerar de novo"}
          </button>
          <button type="button" disabled={ocupadoQualquer || !sujo} onClick={salvar} className={BOTAO_PRIMARIO}>
            {ocupado === "salvar" ? "Salvando…" : "Salvar rascunho"}
          </button>
          <button
            type="button"
            disabled={ocupadoQualquer || (status !== "publicada" && sujo)}
            onClick={alternarPublicacao}
            className={BOTAO_SECUNDARIO}
          >
            {status === "publicada" ? "Despublicar" : "Publicar"}
          </button>
          <button
            type="button"
            disabled={ocupadoQualquer}
            onClick={() => setConfirmando("excluir")}
            className="min-h-10 rounded-md px-4 py-2 text-sm font-semibold text-[var(--erro)] hover:underline disabled:opacity-50"
          >
            Excluir maquete
          </button>
        </div>
        {sujo ? <p className="text-xs text-neutral-600">Há alterações não salvas. Salve o rascunho para poder publicar.</p> : null}
        <p role="alert" className="text-sm text-[var(--erro)]">
          {erroGerar}
        </p>
      </div>

      {plantaDisponivel ? (
        <section aria-label="Planta humanizada" className="space-y-2 rounded-md border border-neutral-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-[var(--abissal)]">Planta humanizada</h3>
          {plantaHumanizada ? (
            <div className="flex items-center gap-3">
              {/* URL do bucket do admin; miniatura pequena, sem otimizador. */}
              <img
                src={plantaHumanizada.url}
                alt="Planta humanizada aceita"
                className="h-20 w-auto rounded-md border border-neutral-200 object-contain"
              />
              {plantaHumanizada.em ? (
                <p className="text-sm text-neutral-700">Gerada em {formatarDia(plantaHumanizada.em)}</p>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <button
              ref={botaoPlantaRef}
              type="button"
              disabled={gerandoPlanta || previaPlanta !== null || motivoSemPlanta !== null}
              title={motivoSemPlanta ?? undefined}
              onClick={() => void gerarPlantaHumanizada("")}
              className={BOTAO_SECUNDARIO}
            >
              Gerar planta humanizada
            </button>
            {gerandoPlanta && previaPlanta === null ? (
              <p role="status" className="text-sm text-neutral-700">
                Gerando… pode levar alguns minutos
              </p>
            ) : null}
            {motivoSemPlanta ? <p className="text-xs text-neutral-600">{motivoSemPlanta}</p> : null}
          </div>
        </section>
      ) : null}

      {pavimentos.length > 1 ? (
        <div role="tablist" aria-label="Pavimentos" className="flex flex-wrap gap-2">
          {pavimentos.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === pavimentoId}
              onClick={() => {
                setPavimentoId(p.id);
                setSelecionadoId(null);
                setItemSel(null);
              }}
              className={`min-h-10 rounded-md border px-3 text-sm font-semibold ${
                p.id === pavimentoId ? "border-[var(--abissal)] bg-[var(--abissal)] text-white" : "border-neutral-300 text-[var(--abissal)]"
              }`}
            >
              {p.nome || `Pavimento ${p.nivel}`}
            </button>
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-2">
          <Planta2D
            dados={dados}
            pavimentoId={pavimentoId}
            imagemUrl={maquete.planta_origem_url}
            selecionadoId={selecionadoId}
            onSelecionar={setSelecionadoId}
            itemSelecionado={itemSel}
            onSelecionarItem={setItemSel}
            onMudar={setDados}
            pontoDeVista={selecionado ? (pontosDeVista[selecionado.id] ?? pontoDeVistaPadrao(selecionado)) : null}
            modoPontoDeVista={modoPontoDeVista && selecionado !== null}
            onPontoDeVista={(v) => selecionado && setPontosDeVista((atual) => ({ ...atual, [selecionado.id]: v }))}
            onSairPontoDeVista={() => {
              setModoPontoDeVista(false);
              // O svg perde o tabIndex ao sair do modo: devolve o foco ao botão que o liga.
              setTimeout(() => botaoPontoDeVistaRef.current?.focus(), 0);
            }}
          />
          <p className="text-xs text-neutral-600">
            Clique num cômodo, parede, abertura ou móvel para editar. Arraste os pontos (ou use as setas: 0,05 m; com Shift,
            0,5 m). O ponto pequeno no meio de cada lado cria um vértice; Delete remove o vértice ou o item selecionado.
          </p>
          <div role="group" aria-label="Itens da planta" className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => adicionarNaPlanta("paredes", novaParede(dados, pavimentoId))} className={BOTAO_SECUNDARIO}>
              + Parede
            </button>
            {(["porta", "janela"] as TipoAbertura[]).map((tipo) => (
              <button
                key={tipo}
                type="button"
                onClick={() => adicionarNaPlanta("aberturas", novaAbertura(dados, pavimentoId, tipo))}
                className={BOTAO_SECUNDARIO}
              >
                {tipo === "porta" ? "+ Porta" : "+ Janela"}
              </button>
            ))}
            <label className="sr-only" htmlFor="tipo-movel-novo">
              Tipo do móvel novo
            </label>
            <select
              id="tipo-movel-novo"
              value={tipoMovelNovo}
              onChange={(e) => setTipoMovelNovo(e.target.value as TipoMovel)}
              className="min-h-10 rounded-md border border-neutral-300 px-2 text-sm"
            >
              {TIPOS_MOVEL_LISTA.map((t) => (
                <option key={t} value={t}>
                  {NOMES_MOVEL[t]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => adicionarNaPlanta("moveis", novoMovel(dados, pavimentoId, tipoMovelNovo))}
              className={BOTAO_SECUNDARIO}
            >
              + Móvel
            </button>
            {itemSel?.colecao === "paredes" ? (
              <>
                <label className="text-sm font-semibold text-[var(--abissal)]" htmlFor="mureta-varanda">
                  Mureta de varanda
                </label>
                <select
                  id="mureta-varanda"
                  value={valorMureta}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDados(definirMureta(dados, itemSel.id, v === "sim" ? true : v === "nao" ? false : undefined));
                  }}
                  className="min-h-10 rounded-md border border-neutral-300 px-2 text-sm"
                >
                  <option value="auto">Automático{paredeSel && ehMureta({ ...paredeSel, mureta: undefined }, dados) ? " (mureta)" : ""}</option>
                  <option value="sim">Sim</option>
                  <option value="nao">Não</option>
                </select>
              </>
            ) : null}
            <button
              type="button"
              disabled={!itemSel}
              onClick={excluirItemSelecionado}
              className="min-h-10 rounded-md px-3 py-2 text-sm font-semibold text-[var(--erro)] hover:underline disabled:opacity-40"
            >
              {itemSel ? `Excluir ${ROTULO_COLECAO[itemSel.colecao]}` : "Excluir item"}
            </button>
          </div>
        </div>
        <div
          className="relative h-[22rem] overflow-hidden rounded-md border border-neutral-300 bg-[var(--marfim)] lg:sticky lg:top-4 lg:h-[30rem]"
          aria-label="Pré-visualização 3D da maquete"
        >
          {semWebGL ? (
            <p className="p-4 text-sm text-neutral-700">Este navegador não conseguiu abrir o 3D. A edição 2D continua funcionando.</p>
          ) : (
            <CenaMaquete
              dados={dados}
              estado={{ modo: "visao_geral", pavimentoId }}
              destacadoId={selecionadoId}
              onSelecionar={setSelecionadoId}
              onSemWebGL={() => setSemWebGL(true)}
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[18rem_1fr]">
        <section aria-label="Cômodos" className="space-y-2">
          <h3 className="text-sm font-semibold text-[var(--abissal)]">Cômodos</h3>
          <ul className="space-y-1">
            {dados.comodos.map((c, i) => (
              <li key={c.id} className="flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={c.id === selecionadoId}
                  onClick={() => {
                    setSelecionadoId(c.id);
                    setPavimentoId(c.pavimento_id);
                  }}
                  className={`min-h-10 flex-1 truncate rounded-md border px-3 text-left text-sm ${
                    c.id === selecionadoId ? "border-[var(--ouro)] bg-[var(--marfim)] font-semibold" : "border-neutral-200"
                  }`}
                >
                  {c.nome || "Cômodo sem nome"}
                </button>
                <button
                  type="button"
                  aria-label={`Subir ${c.nome}`}
                  disabled={i === 0}
                  onClick={() => moverComodo(c.id, -1)}
                  className="min-h-10 min-w-10 rounded-md border border-neutral-200 text-xs disabled:opacity-40"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Descer ${c.nome}`}
                  disabled={i === dados.comodos.length - 1}
                  onClick={() => moverComodo(c.id, 1)}
                  className="min-h-10 min-w-10 rounded-md border border-neutral-200 text-xs disabled:opacity-40"
                >
                  ↓
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={adicionarComodo} className={BOTAO_SECUNDARIO}>
            + Adicionar cômodo
          </button>
          <p className="text-xs text-neutral-600">A ordem da lista é a ordem do “próximo/anterior” no visualizador público.</p>
        </section>

        {selecionado ? (
          <PainelComodo
            comodo={selecionado}
            fotos={fotosDoComodo(selecionado.id)}
            imagens={imagens}
            onRenomear={(nome, tipo) => setDados(renomearComodo(dados, selecionado.id, nome, tipo))}
            onDefinirPiso={(piso) => setDados(definirPiso(dados, selecionado.id, piso))}
            onRemoverComodo={() => removerComodo(selecionado.id)}
            onAdicionarFoto={(url) =>
              setFotos((atual) => [...atual, { chave: chaveNova(), comodo_id: selecionado.id, url, origem: "construtora" }])
            }
            onMoverFoto={moverFoto}
            onRemoverFoto={(chave) => setFotos((atual) => atual.filter((f) => f.chave !== chave))}
            onOrigem={(chave, origem) => setFotos((atual) => atual.map((f) => (f.chave === chave ? { ...f, origem } : f)))}
            onGerarIa={() => void gerarFotoIa(selecionado.id)}
            gerandoIa={gerandoIa}
            motivoSemIa={motivoSemIa}
            botaoIaRef={botaoIaRef}
            botaoPontoDeVistaRef={botaoPontoDeVistaRef}
            modoPontoDeVista={modoPontoDeVista}
            onAlternarPontoDeVista={() => setModoPontoDeVista((m) => !m)}
          />
        ) : (
          <p className="rounded-md border border-dashed border-neutral-300 p-4 text-sm text-neutral-600">
            Selecione um cômodo na planta ou na lista para editar nome, tipo e fotos.
          </p>
        )}
      </div>

      <BandejaFotos
        dados={dados}
        fotos={fotos}
        onAtribuir={(chave, comodoId) =>
          setFotos((atual) => {
            const f = atual.find((x) => x.chave === chave);
            return f ? [...atual.filter((x) => x.chave !== chave), { ...f, comodo_id: comodoId }] : atual;
          })
        }
        onRemover={(chave) => setFotos((atual) => atual.filter((f) => f.chave !== chave))}
      />

      <DialogoFotoIa
        imagem={fotoIa?.imagem ?? null}
        nomeComodo={dados.comodos.find((c) => c.id === fotoIa?.comodoId)?.nome ?? ""}
        gerando={gerandoIa}
        aceitando={aceitandoIa}
        devolverFocoA={botaoIaRef}
        onAceitar={() => void aceitarFotoIa()}
        onGerarOutra={() => fotoIa && void gerarFotoIa(fotoIa.comodoId)}
        onDescartar={descartarFotoIa}
      />
      <DialogoPlantaHumanizada
        imagem={previaPlanta}
        gerando={gerandoPlanta}
        aceitando={aceitandoPlanta}
        devolverFocoA={botaoPlantaRef}
        onAceitar={() => void aceitarPlanta()}
        onGerarDeNovo={(correcao) => void gerarPlantaHumanizada(correcao)}
        onDescartar={descartarPlanta}
      />
      <ConfirmarAcao
        aberto={confirmando === "gerar"}
        titulo="Gerar de novo?"
        descricao="Os ajustes de forma serão perdidos; as fotos serão religadas aos cômodos. A maquete volta para rascunho e sai do site até ser publicada de novo."
        rotuloConfirmar="Gerar de novo"
        variante="perigo"
        onConfirmar={() => {
          setConfirmando(null);
          void gerar(true);
        }}
        onCancelar={() => setConfirmando(null)}
      />
      <ConfirmarAcao
        aberto={confirmando === "excluir"}
        titulo="Excluir maquete?"
        descricao="A maquete e as fotos ligadas a ela serão apagadas. As fotos da galeria do imóvel não são afetadas. Essa ação não pode ser desfeita."
        rotuloConfirmar="Excluir maquete"
        variante="perigo"
        onConfirmar={excluir}
        onCancelar={() => setConfirmando(null)}
      />
      <ConfirmarAcao
        aberto={saidaPendente}
        titulo="Descartar alterações?"
        descricao="Há alterações não salvas nesta maquete. Se sair agora, elas serão perdidas."
        rotuloConfirmar="Descartar e sair"
        rotuloCancelar="Continuar editando"
        variante="perigo"
        onConfirmar={confirmarSaida}
        onCancelar={cancelarSaida}
      />
    </div>
  );
}
