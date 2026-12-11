// Node-side chain helpers for e2e: funded signers on local gnodev, MsgCall
// broadcast for the injected window.adena, plus small RPC read helpers.
// Test mnemonics live in notes/e2e/ (gitignored) — never logged.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";

// Env overrides let playwright.live.config.ts point the same helpers at Onyx.
export const RPC = process.env.E2E_RPC ?? "http://127.0.0.1:26657";
export const REALM = process.env.E2E_REALM ?? "gno.land/r/nym-ololade001/guildhall/v2";
export const LEGACY_REALM =
  process.env.E2E_LEGACY_REALM ?? "gno.land/r/nym-ololade001/guildhall/v1";
export const AGENTS_REALM =
  process.env.E2E_AGENTS_REALM ?? "gno.land/r/nym-ololade001/agents/v0";
export const CHAIN_ID = process.env.E2E_CHAIN_ID ?? "dev";

// gnodev's default deployer (contribs/gnodev → integration.DefaultAccount_*).
const TEST1_MNEMONIC =
  "source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast";

const E2E_DIR = process.env.E2E_KEY_DIR ?? fileURLToPath(new URL("../../notes/e2e/", import.meta.url));

export type Identity = "poster" | "workerA" | "workerB" | "uiPoster" | "uiWorker";

// Persisted per-clone so a rerun reuses the same funded accounts. Missing
// files are generated; only the derived addresses are ever printed (see
// `npm run e2e:keys` — those go into gnodev's -add-account flags).
function loadOrCreateMnemonic(name: string): string {
  const path = E2E_DIR + name + ".mnemonic";
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    mkdirSync(E2E_DIR, { recursive: true });
    const mnemonic = generateMnemonic(wordlist, 256);
    writeFileSync(path, mnemonic + "\n", { mode: 0o600 });
    return mnemonic;
  }
}

// Live Onyx keys are pre-funded throwaways (notes/e2e-live/): never generate a
// replacement — a missing file is an error, not a new unfunded key.
function loadMnemonic(name: string): string {
  const path = E2E_DIR + name + ".mnemonic";
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    throw new Error(`missing mnemonic file ${path}`);
  }
}

const MNEMONICS: Record<Identity, () => string> = {
  poster: () => TEST1_MNEMONIC,
  workerA: () => loadOrCreateMnemonic("workerA"),
  workerB: () => loadOrCreateMnemonic("workerB"),
  uiPoster: () => loadMnemonic("uiPoster"),
  uiWorker: () => loadMnemonic("uiWorker"),
};

// Same gas the CLI uses: 50M wanted, 1 GNOT flat fee.
const FEE = { gas_wanted: 50_000_000n, gas_fee: "1000000ugnot" };

let provider: GnoJSONRPCProvider | null = null;
const wallets = new Map<Identity, Promise<GnoWallet>>();

async function getProvider(): Promise<GnoJSONRPCProvider> {
  return (provider ??= await GnoJSONRPCProvider.create(RPC));
}

export function walletFor(id: Identity): Promise<GnoWallet> {
  let p = wallets.get(id);
  if (!p) {
    p = (async () => {
      const w = await GnoWallet.fromMnemonic(MNEMONICS[id]());
      w.connect(await getProvider());
      return w;
    })();
    wallets.set(id, p);
  }
  return p;
}

export async function addressOf(id: Identity): Promise<string> {
  return (await walletFor(id)).getAddress();
}

export interface ContractTx {
  messages: { type: string; value: Record<string, unknown> }[];
}

function parseSend(send: unknown): Map<string, number> | undefined {
  const m = /^(\d+)ugnot$/.exec(String(send ?? ""));
  return m ? new Map([["ugnot", Number(m[1])]]) : undefined;
}

/** Broadcast an app's ContractTx as `id`; returns the base-64 tx hash. */
export async function callAs(id: Identity, tx: ContractTx): Promise<{ hash: string; height: string }> {
  const w = await walletFor(id);
  const caller = await addressOf(id);
  let out = { hash: "", height: "" };
  for (const msg of tx.messages) {
    if (msg.type !== "/vm.m_call") throw new Error(`unsupported msg type ${msg.type}`);
    const v = msg.value as {
      caller?: string;
      send?: string;
      pkg_path: string;
      func: string;
      args?: string[];
    };
    if (v.caller && v.caller !== caller) {
      throw new Error(`tx caller ${v.caller} != signer ${caller}`);
    }
    const res = await w.callMethod(
      v.pkg_path,
      v.func,
      v.args ?? [],
      TransactionEndpoint.BROADCAST_TX_COMMIT,
      parseSend(v.send),
      undefined,
      FEE,
    );
    const rb = (res.deliver_tx as { ResponseBase?: { Error?: { value?: { Error?: string } }; Log?: string } })
      ?.ResponseBase;
    if (rb?.Error) {
      throw new Error(`deliver_tx failed: ${rb.Log ?? JSON.stringify(rb.Error)}`);
    }
    let hash = res.hash;
    if (/^[0-9A-Fa-f]{64}$/.test(hash)) {
      hash = Buffer.from(hash, "hex").toString("base64");
    }
    out = { hash, height: String(res.height) };
  }
  return out;
}

export async function balanceOf(address: string): Promise<bigint> {
  const res = await fetch(`${RPC}/abci_query?path=${encodeURIComponent(`bank/balances/${address}`)}`);
  const j = (await res.json()) as {
    result?: { response?: { ResponseBase?: { Data?: string } } };
  };
  const b64 = j.result?.response?.ResponseBase?.Data;
  if (!b64) return 0n;
  const s = Buffer.from(b64, "base64").toString();
  const m = /(\d+)ugnot/.exec(s);
  return m ? BigInt(m[1]) : 0n;
}

export async function chainHeight(): Promise<number> {
  const j = (await (await fetch(`${RPC}/status`)).json()) as {
    result: { sync_info: { latest_block_height: string } };
  };
  return Number(j.result.sync_info.latest_block_height);
}

async function qeval(expr: string, realm: string = REALM): Promise<string> {
  const url =
    `${RPC}/abci_query?path=${encodeURIComponent("vm/qeval")}` +
    `&data=${encodeURIComponent(Buffer.from(`${realm}.${expr}`).toString("base64"))}`;
  const j = (await (await fetch(url)).json()) as {
    result?: { response?: { ResponseBase?: { Data?: string } } };
  };
  const b64 = j.result?.response?.ResponseBase?.Data;
  return b64 ? Buffer.from(b64, "base64").toString() : "";
}

export async function questJson(id: number): Promise<Record<string, unknown> | null> {
  const s = await qeval(`QuestJSON(${id})`);
  // qeval returns ("<json>" string) — the quoted part is a JSON string literal.
  const m = /\(("(?:[^"\\]|\\.)*") string\)/s.exec(s);
  if (!m) return null;
  const inner = JSON.parse(m[1]) as string;
  const parsed: unknown = JSON.parse(inner);
  return parsed === null ? null : (parsed as Record<string, unknown>);
}

export async function questCount(): Promise<number> {
  const s = await qeval("TotalsJSON()");
  const m = /\\"size\\":(\d+)/.exec(s);
  return m ? Number(m[1]) : 0;
}

export async function legacyQuestCount(): Promise<number> {
  const s = await qeval("quests.Size()", LEGACY_REALM);
  const m = /\((\d+)\s+int\)/.exec(s);
  return m ? Number(m[1]) : 0;
}

/** Advance the chain by broadcasting 1-ugnot self-sends until `target`. */
export async function advanceToHeight(target: number): Promise<void> {
  const w = await walletFor("poster");
  const me = await addressOf("poster");
  while ((await chainHeight()) < target) {
    await w.transferFunds(me, new Map([["ugnot", 1]]), TransactionEndpoint.BROADCAST_TX_COMMIT, FEE);
  }
}

/** Post a legacy v1 quest directly on chain; returns the new quest id. */
export async function seedQuest(
  as: Identity,
  q: { title: string; spec: string; lease: number; review: number; deadline: number; rewardUgnot: number },
): Promise<number> {
  const id = (await legacyQuestCount()) + 1;
  await callAs(as, {
    messages: [
      {
        type: "/vm.m_call",
        value: {
          caller: await addressOf(as),
          send: `${q.rewardUgnot}ugnot`,
          pkg_path: LEGACY_REALM,
          func: "Post",
          args: [q.title, q.spec, String(q.lease), String(q.review), String(q.deadline)],
        },
      },
    ],
  });
  return id;
}

/** Post a v2 slots quest on chain; returns the new quest id. */
export async function seedSlotsQuest(
  as: Identity,
  q: { title: string; spec: string; slots: number; lease: number; review: number; deadline: number; rewardUgnot: number },
): Promise<number> {
  const id = (await questCount()) + 1;
  await callAs(as, {
    messages: [
      {
        type: "/vm.m_call",
        value: {
          caller: await addressOf(as),
          send: `${q.rewardUgnot}ugnot`,
          pkg_path: REALM,
          func: "PostSlots",
          args: [q.title, q.spec, String(q.slots), String(q.lease), String(q.review), String(q.deadline)],
        },
      },
    ],
  });
  return id;
}

/** Post a v2 contest on chain; returns the new quest id. */
export async function seedContest(
  as: Identity,
  q: { title: string; spec: string; maxEntries: number; review: number; deadline: number; rewardUgnot: number },
): Promise<number> {
  const id = (await questCount()) + 1;
  await callAs(as, {
    messages: [
      {
        type: "/vm.m_call",
        value: {
          caller: await addressOf(as),
          send: `${q.rewardUgnot}ugnot`,
          pkg_path: REALM,
          func: "PostContest",
          args: [q.title, q.spec, String(q.maxEntries), String(q.review), String(q.deadline)],
        },
      },
    ],
  });
  return id;
}
