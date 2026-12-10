// Balance + transaction confirmation reads over the plain RPC.

import { RPC_URL } from "./config";
import { ChainError } from "./qeval";
import { b64ToUtf8 } from "./gnoString";

interface AbciData {
  result?: {
    response?: {
      ResponseBase?: { Data?: string | null; Error?: unknown };
    };
  };
  error?: { message?: string; data?: string };
}

async function abciData(path: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${RPC_URL}/abci_query?path=${encodeURIComponent(path)}`);
  } catch (e) {
    throw new ChainError(`RPC unreachable: ${(e as Error).message}`, "network");
  }
  if (!res.ok) throw new ChainError(`RPC HTTP ${res.status}`, "network");
  const body = (await res.json()) as AbciData;
  if (body.error) throw new ChainError(`RPC error: ${body.error.data ?? body.error.message}`, "network");
  const data = body.result?.response?.ResponseBase?.Data;
  if (data == null) throw new ChainError("empty abci result", "shape");
  return b64ToUtf8(data);
}

/** ugnot balance for an address ("0" when the account doesn't exist yet). */
export async function fetchBalance(address: string): Promise<bigint> {
  // abci_query bank/balances returns a quoted coin string like "64389936ugnot"
  const raw = await abciData(`bank/balances/${address}`);
  const m = raw.match(/"(\d+)ugnot"/);
  return m ? BigInt(m[1]) : 0n;
}

// ── Tx confirmation ─────────────────────────────────────────────────────────

export interface TxEvent {
  type: string;
  attrs: Record<string, string>;
}

export interface TxOutcome {
  height: bigint;
  success: boolean;
  log: string;
  gasUsed: bigint;
  events: TxEvent[];
}

interface TxResponse {
  result?: {
    height?: string;
    tx_result?: {
      ResponseBase?: {
        Error?: unknown;
        Log?: string;
        Events?: {
          "@type"?: string;
          type?: string;
          attrs?: { key: string; value: string }[] | null;
        }[] | null;
      };
      GasUsed?: string;
    };
  };
  error?: { code?: number; message?: string; data?: string };
}

/**
 * Wallet tx hash -> the base64 form the RPC, indexer and Gnoscan use.
 * Current Adena returns a 64-char hex hash; older builds returned base64.
 */
export function normalizeTxHash(hash: string): string {
  const h = hash.trim().replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(h)) return hash.trim();
  let bin = "";
  for (let i = 0; i < 64; i += 2) bin += String.fromCharCode(parseInt(h.slice(i, i + 2), 16));
  return btoa(bin);
}

/** base64 tx hash (indexer/Adena form) -> uppercase hex for /tx. */
export function hashBase64ToHex(b64: string): string {
  const bin = atob(b64);
  let hex = "";
  for (let i = 0; i < bin.length; i++) {
    hex += bin.charCodeAt(i).toString(16).padStart(2, "0").toUpperCase();
  }
  return hex;
}

/**
 * One /tx lookup. Returns null when the hash isn't found yet (still in the
 * mempool / not yet indexed by the node) — callers poll on a timer.
 */
export async function fetchTxOutcome(hashBase64: string): Promise<TxOutcome | null> {
  const hex = hashBase64ToHex(hashBase64);
  let res: Response;
  try {
    res = await fetch(`${RPC_URL}/tx?hash=0x${hex}`);
  } catch (e) {
    throw new ChainError(`RPC unreachable: ${(e as Error).message}`, "network");
  }
  if (!res.ok) throw new ChainError(`RPC HTTP ${res.status}`, "network");
  const body = (await res.json()) as TxResponse;
  if (body.error) {
    // "tx not found" is an RPC error envelope, not a failed tx
    const msg = body.error.data ?? body.error.message ?? "";
    // gno answers "Could not find tx result for hash" before inclusion
    if (/not found|could not find/i.test(msg)) return null;
    throw new ChainError(`RPC error: ${msg}`, "network");
  }
  const tr = body.result?.tx_result;
  if (!tr) return null;
  const base = tr.ResponseBase ?? {};
  const failed = base.Error != null;
  const events: TxEvent[] = (base.Events ?? [])
    .filter((e) => e["@type"] === "/tm.Event" && e.type)
    .map((e) => ({
      type: String(e.type),
      attrs: Object.fromEntries((e.attrs ?? []).map((a) => [a.key, a.value])),
    }));
  return {
    height: BigInt(body.result?.height ?? "0"),
    success: !failed,
    log: base.Log ?? (failed ? JSON.stringify(base.Error) : ""),
    gasUsed: BigInt(tr.GasUsed ?? "0"),
    events,
  };
}

/** Extract the new quest id from a confirmed Post tx's QuestPosted event. */
export function postedQuestId(outcome: TxOutcome): bigint | null {
  for (const e of outcome.events) {
    if (e.type === "QuestPosted" && /^\d+$/.test(e.attrs.id ?? "")) {
      return BigInt(e.attrs.id);
    }
  }
  return null;
}
