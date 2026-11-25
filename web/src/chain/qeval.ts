// abci_query client for `vm/qeval`. Evaluates an expression in the realm's
// package scope. The `data` param is base64-encoded bytes of
// `<realmPath>.<expr>`; `path` is plain text (URL-encoded).

import { RPC_URL } from "./config";
import { b64ToUtf8 } from "./gnoString";

export class ChainError extends Error {
  constructor(
    message: string,
    readonly kind: "network" | "qeval" | "shape" = "network",
  ) {
    super(message);
    this.name = "ChainError";
  }
}

interface AbciResponse {
  result?: {
    response?: {
      ResponseBase?: {
        Error: unknown;
        Data: string | null;
      };
    };
  };
  error?: { message?: string; data?: string };
}

/** Evaluate `expr` in the given package scope; returns the raw repr, e.g. `("…" string)` or `(6 int)`. */
export async function qeval(pkgPath: string, expr: string): Promise<string> {
  const data = btoa(`${pkgPath}.${expr}`);
  const url = `${RPC_URL}/abci_query?path=${encodeURIComponent("vm/qeval")}&data=${encodeURIComponent(data)}`;
  let res: Response;
  try {
    res = await fetch(url);
  } catch (e) {
    throw new ChainError(`RPC unreachable: ${(e as Error).message}`, "network");
  }
  if (!res.ok) {
    throw new ChainError(`RPC HTTP ${res.status}`, "network");
  }
  const body = (await res.json()) as AbciResponse;
  if (body.error) {
    throw new ChainError(
      `RPC error: ${body.error.data ?? body.error.message ?? "unknown"}`,
      "network",
    );
  }
  const base = body.result?.response?.ResponseBase;
  if (!base) throw new ChainError("unexpected RPC response shape", "shape");
  if (base.Error) {
    throw new ChainError(
      `qeval error: ${typeof base.Error === "string" ? base.Error : JSON.stringify(base.Error)}`,
      "qeval",
    );
  }
  if (base.Data == null) throw new ChainError("empty qeval result", "shape");
  return b64ToUtf8(base.Data);
}
