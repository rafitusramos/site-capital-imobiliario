import { afterEach } from "vitest";
import { verificarChamadasInesperadas } from "./supabase-falso";

// Registrado como setupFile (vitest.config.ts): todo teste que usa o Supabase falso
// é reprovado se alguma chamada ficou sem resposta programada, mesmo que a action
// tenha capturado a exceção e devolvido uma mensagem amigável.
afterEach(() => {
  verificarChamadasInesperadas();
});
