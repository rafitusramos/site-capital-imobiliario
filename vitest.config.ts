import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  // tsconfig usa jsx "preserve" (Next compila); sem isto o Vitest não lê .tsx.
  // Necessário para importar o módulo de página em tests/unidade.
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globals: false,
    // Reprova teste com chamada sem resposta programada no Supabase falso.
    setupFiles: ["./tests/apoio/preparar-falso.ts"],
    // Cobertura (npm run test:cobertura): só a lógica de servidor testável, `lib/` e as server
    // actions. Componentes, páginas e rotas ficam de fora (cobertos pelo E2E). Os limites travam
    // o piso medido: o objetivo é não regredir, não perseguir um número.
    coverage: {
      provider: "v8",
      include: ["lib/**/*.{ts,tsx}", "app/actions/**/*.ts"],
      // Bytes embutidos em base64 (selo, fontes do PDF): não são lógica.
      exclude: ["**/*-asset.ts", "**/*.d.ts"],
      reporter: ["text-summary", "json-summary"],
      reportsDirectory: "coverage",
      // Piso = linha de base medida em 2026-12-12 (77,36 / 75,96 / 80,04 / 79,42), arredondada
      // para baixo. Suba junto quando a cobertura subir; nunca baixe para fazer um PR passar.
      thresholds: { statements: 77, branches: 75, functions: 80, lines: 79 },
    },
  },
  resolve: {
    alias: {
      // Mesmo alias do tsconfig.json — os módulos importam "@/lib/...".
      "@": raiz,
      // O pacote `server-only` lança ao ser importado fora de um React Server
      // Component. Os módulos sob teste o importam só como guarda de build;
      // aqui ele vira um módulo vazio.
      "server-only": fileURLToPath(new URL("./tests/apoio/server-only.ts", import.meta.url)),
    },
  },
});
