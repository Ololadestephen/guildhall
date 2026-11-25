// Module-level transaction watcher: survives the TransactionDialog closing,
// so a broadcast tx stays observable via the shell's pending bar and is never
// re-sent.

import { useSyncExternalStore } from "react";
import { fetchTxOutcome, type TxOutcome } from "../chain/txStatus";

export type TxPhase = "broadcast" | "confirmed" | "failed" | "unknown";

export interface WatchedTx {
  hash: string;
  label: string;
  phase: TxPhase;
  outcome: TxOutcome | null;
  log: string;
}

const txs = new Map<string, WatchedTx>();
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setInterval>>();
let snapshot: WatchedTx[] = [];

function notify() {
  snapshot = [...txs.values()];
  listeners.forEach((l) => l());
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getTx(hash: string): WatchedTx | null {
  return txs.get(hash) ?? null;
}

export function allTxs(): WatchedTx[] {
  return snapshot;
}

const POLL_MS = 2500;
const TIMEOUT_MS = 60_000;

/** Start watching a broadcast hash. Safe to call twice — re-uses the record. */
export function watchTx(hash: string, label: string): void {
  if (!hash) return;
  const existing = txs.get(hash);
  if (existing && timers.has(hash)) return;
  txs.set(hash, existing ?? { hash, label, phase: "broadcast", outcome: null, log: "" });
  notify();
  const started = Date.now();
  const timer = setInterval(async () => {
    const w = txs.get(hash);
    if (!w) return;
    try {
      const outcome = await fetchTxOutcome(hash);
      if (outcome) {
        w.outcome = outcome;
        w.phase = outcome.success ? "confirmed" : "failed";
        w.log = outcome.log;
        clearInterval(timer);
        timers.delete(hash);
        notify();
        return;
      }
    } catch {
      // transient RPC error — keep polling until the timeout
    }
    if (Date.now() - started > TIMEOUT_MS) {
      w.phase = "unknown";
      w.log = "Confirmation took too long — check the tx on Gnoscan before retrying.";
      clearInterval(timer);
      timers.delete(hash);
      notify();
    }
  }, POLL_MS);
  timers.set(hash, timer);
}

/** Drop a tx from the watch list (final states only need the shell bar). */
export function dismissTx(hash: string): void {
  const t = timers.get(hash);
  if (t) {
    clearInterval(t);
    timers.delete(hash);
  }
  if (txs.delete(hash)) notify();
}

export function useWatchedTxs(): WatchedTx[] {
  return useSyncExternalStore(subscribe, allTxs, allTxs);
}

export function useWatchedTx(hash: string | null): WatchedTx | null {
  return useSyncExternalStore(
    subscribe,
    () => (hash ? getTx(hash) : null),
    () => (hash ? getTx(hash) : null),
  );
}
