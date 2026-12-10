"use client";

import { useEffect, useRef } from "react";
import {
  LeadFormShell,
  type LeadFormShellHandle,
  type ValoresFormulario,
} from "@/components/leads/LeadFormShell";
import {
  OBJETIVOS_POR_SEGMENTO,
  ROTULOS_SEGMENTO_CONSORCIO,
  SEGMENTOS_CONSORCIO,
  type SegmentoConsorcio,
} from "@/lib/validations/lead";
import { mascaraMoeda, mascaraTelefone } from "@/lib/mascaras";
import { digitos, telefoneValido } from "@/lib/financeiro";
import { LIMITES_CAMPO_LEAD } from "@/lib/validations/limites-lead";

// Faixas de prazo oferecidas. O formulário envia o teto da faixa (meses), que é o
// que a coluna `lead_consorcio.prazo_meses` guarda. Mesmos valores do schema do servidor.
const FAIXAS_PRAZO = [
  { valor: "60", rotulo: "Até 60 meses (5 anos)" },
  { valor: "120", rotulo: "Até 120 meses (10 anos)" },
  { valor: "180", rotulo: "Até 180 meses (15 anos)" },
  { valor: "240", rotulo: "Até 240 meses (20 anos)" },
] as const;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function campoClasse(erros: Set<string>, id: string): string {
  return `campo${erros.has(id) ? " invalido" : ""}`;
}

function validarCampo(campo: string, valores: ValoresFormulario): boolean {
  switch (campo) {
    case "c-segmento":
      return (SEGMENTOS_CONSORCIO as readonly string[]).includes(String(valores.segmento));
    case "c-objetivo":
      return Boolean(valores.objetivo);
    case "c-carta":
      return digitos(valores.valorCarta) > 0;
    case "c-prazo":
      return Boolean(valores.prazoMeses);
    case "c-possui":
      return valores.jaPossuiConsorcio === "sim" || valores.jaPossuiConsorcio === "nao";
    case "c-nome":
      return String(valores.nome ?? "").trim().length >= 3;
    case "c-tel":
      return telefoneValido(String(valores.telefone ?? ""));
    case "c-email":
      return EMAIL_REGEX.test(String(valores.email ?? "").trim());
    default:
      return true;
  }
}

function montarDados(valores: ValoresFormulario) {
  return {
    nome: valores.nome,
    email: valores.email,
    telefone: valores.telefone,
    segmento: valores.segmento,
    objetivo: valores.objetivo,
    valorCarta: digitos(valores.valorCarta),
    prazoMeses: Number(valores.prazoMeses),
    jaPossuiConsorcio: valores.jaPossuiConsorcio === "sim",
  };
}

/**
 * Modal de lead da landing /consorcio/. Reaproveita o LeadFormShell (mesmo visual, foco preso,
 * consentimento e honeypot das outras landings). Abre por clique em qualquer `[data-abrir-lead]`
 * da página, que continua um Server Component.
 */
export function LeadConsorcioModal() {
  const modalRef = useRef<LeadFormShellHandle>(null);

  useEffect(() => {
    const aoClicar = (e: MouseEvent) => {
      const alvo = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-abrir-lead]");
      if (!alvo) return;
      e.preventDefault();
      modalRef.current?.abrir();
    };
    document.addEventListener("click", aoClicar);
    return () => document.removeEventListener("click", aoClicar);
  }, []);

  return (
    <LeadFormShell
      ref={modalRef}
      tipo="consorcio"
      tituloModal="Quero conhecer o consórcio"
      validarCampo={validarCampo}
      montarDados={montarDados}
      textoSucesso={{
        titulo: "Solicitação recebida.",
        corpo:
          "Entraremos em contato em até 1 dia útil para entender o seu objetivo e explicar como o consórcio funciona.\n\nAs condições dependem da administradora e do grupo escolhido; nada aqui é oferta ou garantia de contemplação.",
        whatsappHref:
          "https://wa.me/5519997834187?text=Ol%C3%A1%2C%20acabei%20de%20enviar%20minha%20solicita%C3%A7%C3%A3o%20sobre%20cons%C3%B3rcio%20e%20gostaria%20de%20conversar%20agora.",
      }}
      etapas={[
        {
          nome: "Etapa 1 de 3 · Seu objetivo",
          camposObrigatorios: ["c-segmento", "c-objetivo", "c-carta"],
          render: ({ valores, setValor, erros }) => {
            const segmento = String(valores.segmento ?? "") as SegmentoConsorcio | "";
            const objetivos = segmento ? OBJETIVOS_POR_SEGMENTO[segmento] : [];
            return (
            <>
              <div className={campoClasse(erros, "c-segmento")} id="c-segmento">
                <label htmlFor="f-segmento">O que você quer comprar?</label>
                <select
                  id="f-segmento"
                  name="segmento"
                  value={segmento}
                  onChange={(e) => {
                    setValor("segmento", e.target.value);
                    // O objetivo depende do segmento: trocar o segmento zera a escolha anterior.
                    setValor("objetivo", "");
                  }}
                  required
                >
                  <option value="" disabled>
                    Selecione
                  </option>
                  {SEGMENTOS_CONSORCIO.map((s) => (
                    <option key={s} value={s}>
                      {ROTULOS_SEGMENTO_CONSORCIO[s]}
                    </option>
                  ))}
                </select>
                <span className="msg-erro">Selecione o que você quer comprar.</span>
              </div>
              <div className={campoClasse(erros, "c-objetivo")} id="c-objetivo">
                <label htmlFor="f-objetivo">Para que você quer a carta de crédito?</label>
                <select
                  id="f-objetivo"
                  name="objetivo"
                  value={String(valores.objetivo ?? "")}
                  onChange={(e) => setValor("objetivo", e.target.value)}
                  disabled={!segmento}
                  required
                >
                  <option value="" disabled>
                    {segmento ? "Selecione" : "Escolha antes o que quer comprar"}
                  </option>
                  {objetivos.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
                <span className="msg-erro">Selecione o objetivo.</span>
              </div>
              <div className={campoClasse(erros, "c-carta")} id="c-carta">
                <label htmlFor="f-carta">Valor da carta desejado</label>
                <input
                  id="f-carta"
                  name="valorCarta"
                  type="text"
                  inputMode="numeric"
                  placeholder="R$ 300.000"
                  value={String(valores.valorCarta ?? "")}
                  onChange={(e) => setValor("valorCarta", mascaraMoeda(e.target.value))}
                  required
                />
                <span className="msg-erro">Informe o valor da carta desejado.</span>
              </div>
            </>
            );
          },
        },
        {
          nome: "Etapa 2 de 3 · Prazo e experiência",
          camposObrigatorios: ["c-prazo", "c-possui"],
          render: ({ valores, setValor, erros }) => (
            <>
              <div className={campoClasse(erros, "c-prazo")} id="c-prazo">
                <label htmlFor="f-prazo">Prazo de pagamento</label>
                <select
                  id="f-prazo"
                  name="prazoMeses"
                  value={String(valores.prazoMeses ?? "")}
                  onChange={(e) => setValor("prazoMeses", e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Selecione
                  </option>
                  {FAIXAS_PRAZO.map((f) => (
                    <option key={f.valor} value={f.valor}>
                      {f.rotulo}
                    </option>
                  ))}
                </select>
                <span className="msg-erro">Selecione o prazo.</span>
              </div>
              <div className={campoClasse(erros, "c-possui")} id="c-possui">
                <label htmlFor="f-possui">Você já tem um consórcio?</label>
                <select
                  id="f-possui"
                  name="jaPossuiConsorcio"
                  value={String(valores.jaPossuiConsorcio ?? "")}
                  onChange={(e) => setValor("jaPossuiConsorcio", e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Selecione
                  </option>
                  <option value="nao">Não, seria o primeiro</option>
                  <option value="sim">Sim, já tenho</option>
                </select>
                <span className="msg-erro">Informe se você já tem consórcio.</span>
              </div>
            </>
          ),
        },
        {
          nome: "Etapa 3 de 3 · Dados de contato",
          camposObrigatorios: ["c-nome", "c-tel", "c-email"],
          render: ({ valores, setValor, erros }) => (
            <>
              <div className={campoClasse(erros, "c-nome")} id="c-nome">
                <label htmlFor="f-nome">Nome completo</label>
                <input
                  id="f-nome"
                  name="nome"
                  maxLength={LIMITES_CAMPO_LEAD.nome}
                  type="text"
                  autoComplete="name"
                  value={String(valores.nome ?? "")}
                  onChange={(e) => setValor("nome", e.target.value)}
                  required
                />
                <span className="msg-erro">Informe seu nome completo.</span>
              </div>
              <div className={campoClasse(erros, "c-tel")} id="c-tel">
                <label htmlFor="f-tel">Telefone (WhatsApp)</label>
                <input
                  id="f-tel"
                  name="telefone"
                  maxLength={LIMITES_CAMPO_LEAD.telefone}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="(19) 90000-0000"
                  value={String(valores.telefone ?? "")}
                  onChange={(e) => setValor("telefone", mascaraTelefone(e.target.value))}
                  required
                />
                <span className="msg-erro">Informe um telefone válido com DDD.</span>
              </div>
              <div className={campoClasse(erros, "c-email")} id="c-email">
                <label htmlFor="f-email">E-mail</label>
                <input
                  id="f-email"
                  name="email"
                  maxLength={LIMITES_CAMPO_LEAD.email}
                  type="email"
                  autoComplete="email"
                  value={String(valores.email ?? "")}
                  onChange={(e) => setValor("email", e.target.value)}
                  required
                />
                <span className="msg-erro">Informe um e-mail válido.</span>
              </div>
            </>
          ),
        },
      ]}
    />
  );
}
