// Guild ledger index: one row per worker address seen across both realms.
// v2 contributes slot holders and contest entrants; legacy v1 contributes
// the quest's single worker.

import { ContractStatus, statusAt } from "./rules";
import { validEntries } from "./rulesV2";
import type { QuestView, QuestViewV2 } from "./types";

export interface WorkerRow {
  address: string;
  paid: bigint; // total ugnot earned
  completed: number; // paid units: v1 payouts, slots, wins, split shares
  active: number; // claims or entries still in play
  lastActive: bigint; // latest height the worker acted; 0 when unknown
}

export function workerIndex(v2: QuestViewV2[], v1: QuestView[], h: bigint): WorkerRow[] {
  const rows = new Map<string, WorkerRow>();
  const row = (addr: string): WorkerRow => {
    let r = rows.get(addr);
    if (!r) {
      r = { address: addr, paid: 0n, completed: 0, active: 0, lastActive: 0n };
      rows.set(addr, r);
    }
    return r;
  };
  const touched = (addr: string, height: bigint) => {
    const r = row(addr);
    if (height > r.lastActive) r.lastActive = height;
  };

  for (const q of v1) {
    if (!q.worker) continue;
    const w = row(q.worker);
    const st = statusAt(q, h);
    if (st === ContractStatus.Paid) {
      w.paid += q.reward;
      w.completed++;
    } else if (st === ContractStatus.Claimed || st === ContractStatus.Submitted) {
      w.active++;
    }
    if (q.submittedAt > 0n) touched(q.worker, q.submittedAt);
    for (const e of q.history) if (e.actor === q.worker) touched(e.actor, e.height);
  }

  for (const q of v2) {
    const workers = new Set<string>();
    if (q.kind === "slots") {
      for (const s of q.slots) {
        if (!s.worker) continue;
        workers.add(s.worker);
        const w = row(s.worker);
        if (s.status === "paid") {
          w.paid += q.share;
          w.completed++;
        } else if (s.status === "claimed" || s.status === "submitted") {
          w.active++;
        }
        if (s.submittedAt > 0n) touched(s.worker, s.submittedAt);
      }
    } else {
      for (const e of q.entries) {
        workers.add(e.worker);
        const w = row(e.worker);
        if (e.height > 0n) touched(e.worker, e.height);
        if (e.disqualified) continue;
        if (q.phase === "awarded" && q.winner === e.idx) {
          w.paid += q.reward;
          w.completed++;
        } else if (q.phase === "split") {
          const n = validEntries(q).length;
          if (n > 0) {
            w.paid += q.reward / BigInt(n);
            w.completed++;
          }
        } else if (q.state === "running") {
          w.active++;
        }
      }
    }
    for (const e of q.history) if (workers.has(e.actor)) touched(e.actor, e.height);
  }

  return [...rows.values()].sort(
    (a, b) =>
      (b.paid > a.paid ? 1 : b.paid < a.paid ? -1 : 0) ||
      b.completed - a.completed ||
      (b.lastActive > a.lastActive ? 1 : b.lastActive < a.lastActive ? -1 : 0) ||
      a.address.localeCompare(b.address),
  );
}
