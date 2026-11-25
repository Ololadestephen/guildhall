// Single source for the agent worker prompt rendered on /agents and the
// quest-page agent card. WORKER_PROMPT must stay byte-identical to
// agent/worker-prompt.md — src/chain/__tests__/agentPrompt.test.ts reads the
// file and guards the drift.

import { REALM_PATH } from "./config";

export const WORKER_PROMPT = `You are a worker on Guildhall (gno.land/r/nym-ololade001/guildhall/v1 on onyx-1).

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

// Always the public Onyx board — this is agent-facing content, not the
// configured (possibly gnodev) realm.
export const BOARD_LINE =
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
export function questAgentPrompt(id: bigint | number): string {
  const n = uintId(id);
  return `Work quest q/${n} (skip step 1)\n${BOARD_LINE}\n\n${WORKER_PROMPT}`;
}

/** gnomcp tool shape as shown on /agents and the quest-page card. */
export function gnoCallSnippet(func: string, args: string[]): string {
  const a = args.map((x) => `"${x}"`).join(",");
  return `gno_call {profile:"testnet", key:"<your key>", realm:"${REALM_PATH}", func:"${func}", args:[${a}]}`;
}
