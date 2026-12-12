import { describe, expect, test } from "vitest";
import { criarSupabaseFalso } from "@/tests/apoio/supabase-falso";

// O fake é a base de ~190 testes de server actions: se ele voltar a devolver
// resposta "de graça", consultas a mais passam despercebidas.
describe("Supabase falso (estrito)", () => {
  test("consome uma resposta por chamada, na ordem programada", async () => {
    const falso = criarSupabaseFalso();
    falso.programarResposta("posts", "select", { data: { id: 1 }, error: null });
    falso.programarResposta("posts", "select", { data: { id: 2 }, error: null });

    expect(await falso.cliente.from("posts").select("id").maybeSingle()).toEqual({ data: { id: 1 }, error: null });
    expect(await falso.cliente.from("posts").select("id").maybeSingle()).toEqual({ data: { id: 2 }, error: null });
  });

  test("chamada além da fila FALHA em vez de repetir a última resposta", async () => {
    const falso = criarSupabaseFalso();
    falso.programarResposta("posts", "select", { data: { id: 1 }, error: null });
    await falso.cliente.from("posts").select("id").maybeSingle();

    await expect(falso.cliente.from("posts").select("id").maybeSingle()).rejects.toThrow(/sem resposta programada \(posts\.select\)/);
    expect(falso.inesperadas).toEqual(["posts.select"]);
    falso.inesperadas.length = 0; // esperado neste teste; o afterEach global não deve reprovar
  });

  test("tabela nunca programada também FALHA (nada de data:null de graça)", async () => {
    const falso = criarSupabaseFalso();
    await expect(falso.cliente.from("leads").update({ a: 1 }).eq("id", "x")).rejects.toThrow(/leads\.update/);
    falso.inesperadas.length = 0;
  });

  test("rpc e upload sem resposta também falham", async () => {
    const falso = criarSupabaseFalso();
    await expect(falso.cliente.rpc("mover_lead_crm", {})).rejects.toThrow(/rpc mover_lead_crm/);
    await expect(falso.cliente.storage.from("b").upload("x", new Blob())).rejects.toThrow(/storage b\.upload/);
    expect(falso.inesperadas).toHaveLength(2);
    falso.inesperadas.length = 0;
  });

  test("programarPadrao é a forma explícita de repetir uma resposta", async () => {
    const falso = criarSupabaseFalso();
    falso.programarPadrao("crm_emails", "insert", { data: null, error: null });
    falso.programarRpcPadrao("x", { data: 1, error: null });
    await falso.cliente.from("crm_emails").insert({});
    await falso.cliente.from("crm_emails").insert({});
    expect(await falso.cliente.rpc("x", {})).toEqual({ data: 1, error: null });
    expect(falso.inesperadas).toEqual([]);
  });

  test("upsert, order e limit são registrados com as opções", async () => {
    const falso = criarSupabaseFalso();
    falso.programarResposta("t", "upsert", { data: [{ id: 1 }], error: null });
    falso.programarResposta("t", "select", { data: [], error: null });

    await falso.cliente.from("t").upsert({ id: 1 }, { onConflict: "id" }).select("id");
    await falso.cliente.from("t").select("ordem").order("ordem", { ascending: false }).limit(1);

    expect(falso.chamadas[0]).toMatchObject({ tabela: "t", operacao: "upsert", payload: { id: 1 }, opcoes: { onConflict: "id" } });
    expect(falso.chamadas[1].filtros.map((f) => f.metodo)).toEqual(["select", "order", "limit"]);
  });

  test("profiles.select continua devolvendo o papel padrão sem programar", async () => {
    const falso = criarSupabaseFalso();
    expect(await falso.cliente.from("profiles").select("role").eq("id", "u").maybeSingle()).toEqual({ data: { role: "admin" }, error: null });
    falso.definirPapel(null);
    expect(await falso.cliente.from("profiles").select("role").eq("id", "u").maybeSingle()).toEqual({ data: null, error: null });
  });
});
