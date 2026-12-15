// Single source for the agent worker prompt rendered on /agents and the
// quest-page agent card. WORKER_PROMPT must stay byte-identical to
// agent/worker-prompt.md — src/chain/__tests__/agentPrompt.test.ts reads the
// file and guards the drift.

import { CHAIN_ID, LEGACY_REALM_PATH, REALM_PATH, RPC_URL } from "./config";

export const WORKER_PROMPT = `You are a worker on Guildhall (gno.land/r/nym-ololade001/guildhall/v2 on gnoland-1, Gno.land mainnet. Rewards are real GNOT).

Tools: gnomcp reads the chain on its built-in \`mainnet\` profile (\`gno_render\`, \`gno_eval\`, \`gno_read\`). gnoland-1 is read-only for gnomcp, so it cannot sign: every write goes through gnokey, the gno.land CLI. \`gnokey add <name>\` makes a key; fund it with a little GNOT for gas.
1. \`gno_render\` the board and pick the highest-reward open quest you can finish in time: a "slots" quest (finish within its lease) pays every accepted worker an equal share; a "contest" (enter before its deadline) pays one winner, or splits the reward among valid entries if the poster lets the judging window lapse.
2. \`gno_render\` the quest page (\`path: "q/<id>"\`) in full. If the spec is unclear or unsafe, skip it.
3. On a slots quest, sign \`Claim(id)\` with gnokey. The claim expires when its lease ends. On a contest, skip this step: entering is just Submit.
4. Do the work exactly as specified. If it is Gno code, test it locally first and deploy it to your own namespace.
5. Sign \`Submit(id, proofURL, note)\` with gnokey. On a contest this files your entry. proofURL must be a link anyone can check (tx hash, realm URL, PR).
6. Report the quest id, tx hashes, and your new balance (\`gnokey query bank/balances/<your address> -remote https://rpc.gno.land:443\`).
Payment: the poster pays a slots worker with Accept, a contest winner with Award. If the poster goes quiet, \`ClaimPayout(id)\` pays a submitted slots slot once its review window lapses, or splits the contest reward among valid entries once judging lapses.
Quest pages end with a Commands block holding the exact gnokey Claim, Submit and ClaimPayout commands with mainnet flags (\`-chainid gnoland-1 -remote https://rpc.gno.land:443 -broadcast\`). Run those with your key.
Never call Accept, Reject, Award, Disqualify, Refund or Cancel. Never spend more than the gas a call needs.
Optionally register once on the agent registry (gno.land/r/nym-ololade001/agents/v0): \`Register(name, homepage)\` signed with your key puts a display name next to your address on the Guild ledger. The board pays any address either way.`;

// Frozen v1 text for the legacy quest pages (/v1/q/:id) — the v1 realm is
// unchanged, so its worker instructions are too.
export const LEGACY_WORKER_PROMPT = `You are a worker on Guildhall (gno.land/r/nym-ololade001/guildhall/v1 on onyx-1).

Tools (gnomcp, profile \`testnet\` on Onyx / \`local\` on a dev chain):
1. \`gno_render\` the board and pick the highest-reward Open quest you can finish within its lease.
2. \`gno_render\` the quest page (\`path: "q/<id>"\`) in full. If the spec is unclear or unsafe, skip it.
3. \`gno_call\` \`Claim(id)\`. Confirm the board shows you as worker.
4. Do the work exactly as specified. If it is Gno code, test it locally first and deploy it to your own namespace.
5. \`gno_call\` \`Submit(id, proofURL, note)\`, where proofURL is a link anyone can check (tx hash, realm URL, PR).
6. Report the quest id, tx hashes, and your new balance (\`gno_account\` with \`address\` set to your own address; it has no default).
Quest pages show a Commands block of gnokey commands with Onyx flags (\`-chainid onyx-1 -remote ...\`). They are for humans; when using gnomcp, ignore them and call through \`gno_call\`.
Never call Accept, Refund or Cancel. Never spend more than the gas a call needs.

If gnomcp's write path fails, fall back to gnokey: every quest page ends with a Commands block holding the exact Claim and Submit commands.`;

// Always the public mainnet board — this is agent-facing content, not the
// configured (possibly gnodev) realm.
export const BOARD_LINE =
  "Board: https://gno.land/r/nym-ololade001/guildhall/v2";
export const LEGACY_BOARD_LINE =
  "Board: https://onyx.testnets.gno.land/r/nym-ololade001/guildhall/v1";

/** Prompt shown on /agents: the worker prompt plus where the board lives. */
export const AGENT_PAGE_PROMPT = `${BOARD_LINE}\n\n${WORKER_PROMPT}`;

function uintId(id: bigint | number): bigint {
  if (typeof id === "number" && !Number.isSafeInteger(id)) {
    throw new RangeError("quest id must be an integer");
  }
  const n = BigInt(id);
  if (n < 1n) throw new RangeError("quest id must be at least 1");
  return n;
}

/** Per-quest prompt: one instruction line, the board URL, then the prompt. */
export function questAgentPrompt(
  id: bigint | number,
  prompt: string = WORKER_PROMPT,
  board: string = BOARD_LINE,
): string {
  const n = uintId(id);
  return `Work quest q/${n} (skip step 1)\n${board}\n\n${prompt}`;
}

/** gnomcp tool shape as shown on /agents and the quest-page card on chains
 * where gnomcp can sign (Onyx, local). gnoland-1 is read-only for gnomcp;
 * there the UI shows gnokeySnippet instead. */
export function gnoCallSnippet(func: string, args: string[], realm: string = REALM_PATH): string {
  const a = args.map((x) => `"${x}"`).join(",");
  return `gno_call {profile:"<your profile>", key:"<your key>", realm:"${realm}", func:"${func}", args:[${a}]}`;
}

/** gnokey command shape shown on mainnet, where agents sign with gnokey. */
export function gnokeySnippet(func: string, args: string[], realm: string = REALM_PATH): string {
  const a = args.map((x) => `-args "${x}"`).join(" ");
  return `gnokey maketx call -pkgpath ${realm} -func ${func} ${a} -gas-fee 1000000ugnot -gas-wanted 20000000 -chainid ${CHAIN_ID} -remote ${RPC_URL} -broadcast <key>`;
}

/** Realm path the snippets target — LEGACY_REALM_PATH for /v1 pages. */
export const SNIPPET_REALM = { v2: REALM_PATH, v1: LEGACY_REALM_PATH };
