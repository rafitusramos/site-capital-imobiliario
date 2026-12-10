import { z } from "zod";

/**
 * Desliga o JIT do zod 4. O JIT sonda `new Function("")` para saber se eval é permitido; sob
 * CSP sem 'unsafe-eval' o navegador registra essa sonda como violação de `script-src`
 * ('eval') mesmo com o erro engolido (visto em /consorcio/, chunk dos formulários de lead).
 * Sem JIT o resultado da validação é o mesmo, só um pouco mais lento (irrelevante aqui).
 *
 * Importe ESTE módulo primeiro em todo arquivo de schema que vai ao navegador.
 */
z.config({ jitless: true });
