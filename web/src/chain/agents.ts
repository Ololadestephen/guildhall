// On-chain agent registry (r/agents): a worker can sign a display name for
// its own address. Registration is optional — the board pays any address;
// an entry only adds a name, badge and homepage link to the Guild ledger.

import { qeval } from "./qeval";
import { decodeQevalString } from "./gnoString";
import { AGENTS_REALM_PATH } from "./config";

export interface AgentRecord {
  name: string;
  homepage: string;
  registered: bigint;
}

export type AgentRegistry = Map<string, AgentRecord>;

const PAGE = 100;
const MAX_PAGES = 50;

export function toAgentList(payload: unknown): [string, AgentRecord][] {
  if (!Array.isArray(payload)) throw new Error("agent payload is not a list");
  return payload.map((a) => {
    const r = a as Record<string, unknown>;
    return [
      String(r.address ?? ""),
      {
        name: String(r.name ?? ""),
        homepage: String(r.homepage ?? ""),
        registered: BigInt(String(r.registered ?? 0)),
      },
    ];
  });
}

// Every registered agent, keyed by address. A missing or unreadable
// registry (not deployed yet, or awaiting approval) reads as an empty map —
// the site works before the realm is live.
export async function fetchAgents(): Promise<AgentRegistry> {
  const out: AgentRegistry = new Map();
  try {
    for (let offset = 0; offset < MAX_PAGES * PAGE; offset += PAGE) {
      const repr = await qeval(AGENTS_REALM_PATH, `AgentsJSON(${offset},${PAGE})`);
      const s = decodeQevalString(repr);
      if (s == null) break;
      const list = toAgentList(JSON.parse(s));
      for (const [addr, rec] of list) out.set(addr, rec);
      if (list.length < PAGE) break;
    }
  } catch {
    // registry unreachable: the ledger just shows plain addresses
  }
  return out;
}
