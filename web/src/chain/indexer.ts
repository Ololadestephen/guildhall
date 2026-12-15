// Tx-indexer GraphQL client. The current schema's nested MsgCall filter
// (getTransactions where.messages.value.MsgCall) validates but does not filter
// on this deployment, so we use the still-served legacy `transactions(filter:)`
// field — the same query gnomcp's gno_history issues (verified live 2026-11).

import { INDEXER_URL, REALM_PATH } from "./config";
import { ChainError } from "./qeval";
import type { RealmTx } from "./types";

const TX_QUERY = `query T($filter: TransactionFilter!) {
  transactions(filter: $filter) {
    hash
    block_height
    success
    messages {
      typeUrl
      value {
        __typename
        ... on MsgCall { caller send pkg_path func args }
      }
    }
    response {
      events {
        __typename
        ... on GnoEvent { type attrs { key value } }
      }
    }
  }
}`;

interface GqlTx {
  hash: string;
  block_height: number;
  success?: boolean;
  messages: {
    typeUrl: string;
    value: {
      __typename: string;
      caller?: string;
      send?: string;
      pkg_path?: string;
      func?: string;
      args?: string[] | null;
    };
  }[];
  response?: {
    events?: {
      __typename: string;
      type?: string;
      attrs?: { key: string; value: string }[] | null;
    }[] | null;
  } | null;
}

/** All successful MsgCall transactions that touched the realm, oldest first. */
export async function fetchRealmTxs(realmPath: string = REALM_PATH): Promise<RealmTx[]> {
  // No indexer configured (local gnodev) is not an outage: history still
  // renders from the realm, only the per-tx links go missing.
  if (!INDEXER_URL) return [];
  const filter = {
    success: true,
    message: [
      { route: "vm", vm_param: { exec: { pkg_path: realmPath } } },
    ],
  };
  let res: Response;
  try {
    res = await fetch(INDEXER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: TX_QUERY, variables: { filter } }),
    });
  } catch (e) {
    throw new ChainError(`indexer unreachable: ${(e as Error).message}`, "network");
  }
  if (!res.ok) throw new ChainError(`indexer HTTP ${res.status}`, "network");
  const body = (await res.json()) as {
    data?: { transactions?: GqlTx[] };
    errors?: { message?: string }[];
  };
  if (body.errors?.length) {
    throw new ChainError(
      `indexer error: ${body.errors[0]?.message ?? "unknown"}`,
      "network",
    );
  }
  const txs = body.data?.transactions ?? [];
  const out: RealmTx[] = [];
  for (const t of txs) {
    for (const m of t.messages) {
      if (m.value?.__typename !== "MsgCall") continue;
      if (m.value.pkg_path !== realmPath) continue;
      const events = (t.response?.events ?? [])
        .filter((e) => e.__typename === "GnoEvent" && e.type)
        .map((e) => ({
          type: String(e.type),
          attrs: Object.fromEntries(
            (e.attrs ?? []).map((a) => [a.key, a.value]),
          ),
        }));
      const evtId = events[0]?.attrs.id;
      out.push({
        hash: t.hash,
        height: t.block_height,
        success: t.success !== false,
        func: String(m.value.func ?? ""),
        args: m.value.args ?? [],
        caller: String(m.value.caller ?? ""),
        send: String(m.value.send ?? ""),
        questId: questIdFor(String(m.value.func ?? ""), m.value.args ?? [], evtId),
        events,
      });
    }
  }
  return out.sort((a, b) => a.height - b.height);
}

// Map a realm call to its quest id. Every contract event carries an `id`
// attribute; Post's QuestPosted id is authoritative for new quests. Other
// calls take the id from args[0].
export function questIdFor(
  func: string,
  args: string[],
  eventId?: string,
): number | null {
  if (eventId !== undefined && /^\d+$/.test(eventId)) return Number(eventId);
  // Post-family calls mint a new id that only exists in the event.
  if (func === "Post" || func === "PostSlots" || func === "PostContest") return null;
  const a = args[0];
  if (a !== undefined && /^\d+$/.test(a)) return Number(a);
  return null;
}

/**
 * A history event is appended inside the tx that caused it, so event height ==
 * tx block_height. `txs` should already be scoped to the quest.
 */
export function txAtHeight(
  txs: RealmTx[],
  height: bigint | number,
): RealmTx | undefined {
  const h = Number(height);
  return txs.find((t) => t.height === h);
}

// History action -> realm func that wrote it: accepted <- Accept,
// auto-accepted <- ClaimPayout (guild.gno appendEvent sites).
/**
 * The tx that paid the quest, found via the last "accepted"/"auto-accepted"
 * history event. Undefined while the indexer lags or the event is absent.
 */
export function payoutTxFor(
  quest: { history: { action: string; height: bigint }[] },
  txs: RealmTx[],
): RealmTx | undefined {
  const ev = [...quest.history]
    .reverse()
    .find((e) => e.action === "accepted" || e.action === "auto-accepted");
  return ev ? txAtHeight(txs, ev.height) : undefined;
}

// Verified mainnet gnoscan URL shapes (2026-12, all return real pages):
//   /account/<addr>            singular — /accounts/<addr> is a 404
//   /transactions/details?txhash=<base64>
//   /realms/details?path=<realm path>
export function gnoscanTxUrl(hashBase64: string): string {
  return `https://gnoscan.io/transactions/details?txhash=${encodeURIComponent(hashBase64)}`;
}

export function gnoscanRealmUrl(realmPath: string = REALM_PATH): string {
  return `https://gnoscan.io/realms/details?path=${encodeURIComponent(realmPath)}`;
}

export function gnoscanAccountUrl(address: string): string {
  return `https://gnoscan.io/account/${encodeURIComponent(address)}`;
}
