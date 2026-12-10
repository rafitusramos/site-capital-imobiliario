/**
 * Tamanho máximo dos campos de texto do lead público, fonte única para o schema
 * (`lib/validations/lead.ts`, que é quem de fato protege o servidor) e para o
 * `maxLength` dos formulários do site (financiamento, home equity, consórcio e imóvel),
 * que só evita a pessoa descobrir o limite no envio.
 *
 * Módulo sem dependências de propósito: os formulários são client components e não
 * devem puxar o zod para o pacote só por causa destes números.
 */
export const LIMITES_CAMPO_LEAD = {
  nome: 120,
  email: 254,
  /** Com máscara; folga para "+55 (19) 99999-9999". */
  telefone: 30,
  /** Com máscara "000.000.000-00". */
  cpf: 20,
  cidade: 80,
  numero: 20,
  /** Com máscara "00000-000". */
  cep: 12,
} as const;
