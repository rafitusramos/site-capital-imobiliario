/**
 * Materiais do three.js não leem variáveis CSS. Estes valores espelham os tokens
 * do site (fonte: styles/lp.css e app/admin/admin.css; — `--bronze`, `--areia`,
 * `--marfim`, `--abissal`, `--branco`). Mudou o token, mude aqui.
 */
export const PALETA = {
  bronze: "#8a6c48",
  areia: "#c9bfac",
  marfim: "#f2efe7",
  abissal: "#0a241c",
  branco: "#fcfaf4",
  /** Tampa da parede (face de cima): areia mais escura, para o corte ler como seção. */
  tampa: "#a89d88",
  /** Face externa da mureta de varanda: alvenaria cinza-azulada. */
  mureta: "#8fa3ad",
  /** Topo da mureta: tom claro, para a borda ler contra o acabamento. */
  muretaTopo: "#e6e2d8",
  /** Guarda-corpo: vidro (translúcido) e corrimão metálico claro. */
  vidro: "#cfe3ea",
  corrimao: "#b9bfc2",
  /** Topo da laje-base: neutro claro, um tom abaixo do marfim, para os vãos entre cômodos não virarem buraco preto. */
  baseTopo: "#d6cfbf",
  /** Cores-base das texturas de piso (desenhadas em canvas, ver texturas.ts). */
  pisoMadeira: "#b98f5e",
  pisoMadeiraJunta: "#8f6a40",
  pisoCeramica: "#e4dfd3",
  pisoRejunte: "#f7f4ec",
  pisoDeck: "#a8815a",
  pisoDeckJunta: "#6f5237",
  pisoCimento: "#bdb8ae",
  pisoGrama: "#6f8f4e",
  /** Céu da luz hemisférica (branco quente). */
  ceuQuente: "#fff4e2",
  /** Sol da luz direcional (branco quente). */
  solQuente: "#fff4e2",
} as const;
