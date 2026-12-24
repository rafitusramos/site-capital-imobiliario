import { vi } from "vitest";

/**
 * Builder de client Supabase falso para os testes de server actions
 * (tests/acoes/*). Não é um ORM completo — cobre só os encadeamentos que o
 * código de produção de fato usa: from().select().eq().single()/maybeSingle(),
 * from().insert().select().single(), from().update().eq(), from().upsert().select(),
 * from().delete().eq()/.in(), .order()/.limit(), rpc(), auth.getUser()/signOut(),
 * storage.from().upload()/.getPublicUrl().
 *
 * ESTRITO: cada chamada consome UMA resposta programada (FIFO). Chamada sem
 * resposta na fila FALHA: lança e fica registrada em `inesperadas`, e o afterEach
 * de tests/apoio/preparar-falso.ts reprova o teste mesmo que a action engula a
 * exceção. Antes, o fake devolvia `{ data: null, error: null }` para tabela nunca
 * programada e repetia a última resposta da fila para sempre — isso escondia
 * consultas a mais. Quando a repetição for mesmo o desejado, use `programarPadrao`/
 * `programarRpcPadrao` (explícito; vale só para o que a fila não cobrir).
 *
 * Uso típico num teste:
 *   const falso = criarSupabaseFalso();
 *   falso.definirUsuario({ id: "user-1" });
 *   falso.programarResposta("posts", "insert", { data: { id: "post-1" }, error: null });
 *   vi.mocked(createClient).mockResolvedValue(falso.cliente as never);
 *   ...
 *   expect(falso.chamadas[0]).toMatchObject({ tabela: "posts", operacao: "insert" });
 */

export type RespostaFalsa<T = unknown> = { data: T; error: unknown };

export type Operacao = "select" | "insert" | "update" | "upsert" | "delete";

export interface Filtro {
  metodo: string;
  args: unknown[];
}

export interface ChamadaRegistrada {
  tabela: string;
  operacao: Operacao | null;
  /** Payload de insert/update/upsert, quando houver. */
  payload?: unknown;
  /** Opções do upsert (ex.: `{ onConflict: "lead_id" }`), quando houver. */
  opcoes?: unknown;
  filtros: Filtro[];
}

export interface ChamadaRpc {
  nome: string;
  params: unknown;
}

export interface ChamadaStorage {
  bucket: string;
  metodo: "upload" | "download" | "getPublicUrl";
  args: unknown[];
}

function chaveTabela(tabela: string, operacao: Operacao) {
  return `${tabela}:${operacao}`;
}

/** Registro dos fakes criados no teste corrente, para o afterEach conferir `inesperadas`. */
const falsosCriados: Array<{ inesperadas: string[] }> = [];

/** Lança se algum fake recebeu chamada sem resposta programada (mesmo que a action tenha engolido o erro). */
export function verificarChamadasInesperadas() {
  const todas = falsosCriados.flatMap((f) => f.inesperadas);
  falsosCriados.length = 0;
  if (todas.length > 0) {
    throw new Error(`Supabase falso recebeu chamada sem resposta programada: ${[...new Set(todas)].join("; ")}`);
  }
}

export function criarSupabaseFalso() {
  const chamadas: ChamadaRegistrada[] = [];
  const chamadasRpc: ChamadaRpc[] = [];
  const chamadasStorage: ChamadaStorage[] = [];

  const respostasTabela = new Map<string, RespostaFalsa[]>();
  const respostasRpc = new Map<string, RespostaFalsa[]>();
  const respostasUpload = new Map<string, RespostaFalsa[]>();
  const respostasDownload = new Map<string, RespostaFalsa[]>();
  const respostasPublicUrl = new Map<string, string>();
  // Respostas explícitas "para qualquer número de chamadas" (ver programarPadrao).
  const padroesTabela = new Map<string, RespostaFalsa>();
  const padroesRpc = new Map<string, RespostaFalsa>();
  const inesperadas: string[] = [];
  falsosCriados.push({ inesperadas });

  const RESPOSTA_SEM_OPERACAO: RespostaFalsa = { data: null, error: null };

  /** Próxima resposta da fila; sem ela, o padrão explícito; sem nenhum dos dois, falha. */
  function consumir(
    fila: RespostaFalsa[] | undefined,
    padrao: RespostaFalsa | undefined,
    descricao: string,
  ): RespostaFalsa {
    if (fila && fila.length > 0) return fila.shift() as RespostaFalsa;
    if (padrao) return padrao;
    inesperadas.push(descricao);
    throw new Error(`Supabase falso: chamada sem resposta programada (${descricao}). Programe a resposta no teste.`);
  }

  let usuarioAtual: { id: string; [chave: string]: unknown } | null = null;
  // Papel devolvido por `profiles.select` quando o teste não programou resposta
  // (exigirAdmin lê o perfil em toda action de conteúdo). Padrão "admin".
  let papelAtual: string | null = "admin";

  function programarResposta(tabela: string, operacao: Operacao, resposta: RespostaFalsa) {
    const chave = chaveTabela(tabela, operacao);
    const fila = respostasTabela.get(chave) ?? [];
    fila.push(resposta);
    respostasTabela.set(chave, fila);
  }

  /** Resposta para TODA chamada que a fila não cobrir (uso explícito e raro). */
  function programarPadrao(tabela: string, operacao: Operacao, resposta: RespostaFalsa) {
    padroesTabela.set(chaveTabela(tabela, operacao), resposta);
  }

  function programarRpc(nome: string, resposta: RespostaFalsa) {
    const fila = respostasRpc.get(nome) ?? [];
    fila.push(resposta);
    respostasRpc.set(nome, fila);
  }

  function programarRpcPadrao(nome: string, resposta: RespostaFalsa) {
    padroesRpc.set(nome, resposta);
  }

  function programarUpload(bucket: string, resposta: RespostaFalsa) {
    const fila = respostasUpload.get(bucket) ?? [];
    fila.push(resposta);
    respostasUpload.set(bucket, fila);
  }

  function programarDownload(bucket: string, resposta: RespostaFalsa) {
    const fila = respostasDownload.get(bucket) ?? [];
    fila.push(resposta);
    respostasDownload.set(bucket, fila);
  }

  function programarPublicUrl(bucket: string, url: string) {
    respostasPublicUrl.set(bucket, url);
  }

  /** Papel do usuário logado em profiles; null simula perfil inexistente. */
  function definirPapel(papel: string | null) {
    papelAtual = papel;
  }

  function definirUsuario(user: { id: string; [chave: string]: unknown } | null) {
    usuarioAtual = user;
  }

  function criarThenable(obter: () => RespostaFalsa) {
    return {
      then(resolve: (valor: RespostaFalsa) => unknown, reject?: (erro: unknown) => unknown) {
        // `.then(obter)` transforma a exceção de "chamada sem resposta" em rejeição.
        return Promise.resolve().then(obter).then(resolve, reject);
      },
    };
  }

  function criarQueryBuilder(tabela: string) {
    let operacao: Operacao | null = null;
    let payload: unknown;
    let opcoes: unknown;
    const filtros: Filtro[] = [];
    let registrada = false;

    function registrar() {
      if (registrada) return;
      registrada = true;
      chamadas.push({ tabela, operacao, payload, opcoes, filtros: [...filtros] });
    }

    function resposta(): RespostaFalsa {
      registrar();
      if (!operacao) return RESPOSTA_SEM_OPERACAO;
      const chave = chaveTabela(tabela, operacao);
      if (tabela === "profiles" && operacao === "select" && !respostasTabela.get(chave)?.length) {
        return { data: papelAtual ? { role: papelAtual } : null, error: null };
      }
      return consumir(respostasTabela.get(chave), padroesTabela.get(chave), `${tabela}.${operacao}`);
    }

    const builder: Record<string, unknown> = {
      select: vi.fn((...args: unknown[]) => {
        if (!operacao) operacao = "select";
        filtros.push({ metodo: "select", args });
        return builder;
      }),
      insert: vi.fn((valores: unknown) => {
        operacao = "insert";
        payload = valores;
        return builder;
      }),
      update: vi.fn((valores: unknown) => {
        operacao = "update";
        payload = valores;
        return builder;
      }),
      upsert: vi.fn((valores: unknown, opcoesUpsert?: unknown) => {
        operacao = "upsert";
        payload = valores;
        opcoes = opcoesUpsert;
        return builder;
      }),
      delete: vi.fn(() => {
        operacao = "delete";
        return builder;
      }),
      eq: vi.fn((...args: unknown[]) => {
        filtros.push({ metodo: "eq", args });
        return builder;
      }),
      in: vi.fn((...args: unknown[]) => {
        filtros.push({ metodo: "in", args });
        return builder;
      }),
      // Filtros e ordenação que o código usa mas não mudam a resposta programada:
      // só ficam registrados em `filtros` para o teste conferir.
      neq: vi.fn((...args: unknown[]) => {
        filtros.push({ metodo: "neq", args });
        return builder;
      }),
      or: vi.fn((...args: unknown[]) => {
        filtros.push({ metodo: "or", args });
        return builder;
      }),
      order: vi.fn((...args: unknown[]) => {
        filtros.push({ metodo: "order", args });
        return builder;
      }),
      limit: vi.fn((...args: unknown[]) => {
        filtros.push({ metodo: "limit", args });
        return builder;
      }),
      single: vi.fn(() => criarThenable(resposta)),
      maybeSingle: vi.fn(() => criarThenable(resposta)),
      then(resolve: (valor: RespostaFalsa) => unknown, reject?: (erro: unknown) => unknown) {
        return Promise.resolve().then(resposta).then(resolve, reject);
      },
    };

    return builder;
  }

  const cliente = {
    from: vi.fn((tabela: string) => criarQueryBuilder(tabela)),

    rpc: vi.fn((nome: string, params: unknown) => {
      chamadasRpc.push({ nome, params });
      return criarThenable(() => consumir(respostasRpc.get(nome), padroesRpc.get(nome), `rpc ${nome}`));
    }),

    auth: {
      getUser: vi.fn(async () => ({ data: { user: usuarioAtual }, error: null })),
      signOut: vi.fn(async () => ({ error: null })),
    },

    storage: {
      from: vi.fn((bucket: string) => ({
        upload: vi.fn(async (...args: unknown[]) => {
          chamadasStorage.push({ bucket, metodo: "upload", args });
          return consumir(respostasUpload.get(bucket), undefined, `storage ${bucket}.upload`);
        }),
        download: vi.fn(async (...args: unknown[]) => {
          chamadasStorage.push({ bucket, metodo: "download", args });
          return consumir(respostasDownload.get(bucket), undefined, `storage ${bucket}.download`);
        }),
        getPublicUrl: vi.fn((...args: unknown[]) => {
          chamadasStorage.push({ bucket, metodo: "getPublicUrl", args });
          const url = respostasPublicUrl.get(bucket) ?? `https://fake.supabase.co/storage/v1/object/public/${bucket}/${args[0]}`;
          return { data: { publicUrl: url } };
        }),
      })),
    },
  };

  return {
    cliente,
    chamadas,
    chamadasRpc,
    chamadasStorage,
    inesperadas,
    programarResposta,
    programarPadrao,
    programarRpc,
    programarRpcPadrao,
    programarUpload,
    programarDownload,
    programarPublicUrl,
    definirUsuario,
    definirPapel,
  };
}

export type SupabaseFalso = ReturnType<typeof criarSupabaseFalso>;
