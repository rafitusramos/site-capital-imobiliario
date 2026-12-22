/**
 * Catálogo fixo de móveis: altura em metros e cor-base na maquete. O desenho vem de
 * `pecas-moveis.ts`; o chuveiro tem 2 m porque é o box de vidro que ocupa essa altura.
 */
export const TIPOS_MOVEL = {
  cama_casal: { altura: 0.5, cor: "#d9cfc1" },
  cama_solteiro: { altura: 0.5, cor: "#d9cfc1" },
  sofa: { altura: 0.8, cor: "#a89a86" },
  poltrona: { altura: 0.8, cor: "#a89a86" },
  mesa_jantar: { altura: 0.75, cor: "#8a6f4d" },
  cadeira: { altura: 0.9, cor: "#8a6f4d" },
  mesa_centro: { altura: 0.4, cor: "#8a6f4d" },
  rack: { altura: 0.5, cor: "#6b5a45" },
  armario: { altura: 2.1, cor: "#c8bba6" },
  escrivaninha: { altura: 0.75, cor: "#8a6f4d" },
  bancada: { altura: 0.9, cor: "#bdb5a8" },
  pia: { altura: 0.9, cor: "#cfd3d4" },
  fogao: { altura: 0.9, cor: "#9a9da0" },
  geladeira: { altura: 1.8, cor: "#c9cccd" },
  maquina_lavar: { altura: 0.9, cor: "#dcdedf" },
  vaso_sanitario: { altura: 0.4, cor: "#eeeeee" },
  lavatorio: { altura: 0.85, cor: "#eeeeee" },
  chuveiro: { altura: 2.0, cor: "#cfd3d4" },
  banheira: { altura: 0.55, cor: "#eeeeee" },
  planta: { altura: 0.8, cor: "#6f8a5e" },
  outro: { altura: 0.6, cor: "#b8b0a2" },
} as const satisfies Record<string, { altura: number; cor: string }>;
