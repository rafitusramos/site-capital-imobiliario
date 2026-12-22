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
} as const;
