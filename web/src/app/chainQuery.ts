// Tiny data-fetching layer: module-level cache keyed by name, poll on an
// interval while the tab is visible, keep last data and mark stale on
// refetch failure (spec: preserve previous data + mark stale).

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReadState } from "../chain/types";
import { friendlyError } from "../wallet/errors";
import { emitToast } from "./toast";

type Entry = {
  state: ReadState<unknown>;
  listeners: Set<() => void>;
  inflight: Promise<void> | null;
  timer: ReturnType<typeof setInterval> | null;
  refs: number;
  failed: boolean;
};

const cache = new Map<string, Entry>();

function entry(key: string): Entry {
  let e = cache.get(key);
  if (!e) {
    e = { state: { kind: "loading" }, listeners: new Set(), inflight: null, timer: null, refs: 0, failed: false };
    cache.set(key, e);
  }
  return e;
}

async function run(e: Entry, fetcher: () => Promise<unknown>) {
  if (e.inflight) return e.inflight;
  e.inflight = (async () => {
    try {
      const data = await fetcher();
      e.state = { kind: "ok", data, stale: false };
      e.failed = false;
    } catch (err) {
      if (!e.failed) {
        // Transient notice once per resource — the page keeps its own
        // persistent error card / stale marking.
        e.failed = true;
        const f = friendlyError(err);
        emitToast({ title: f.title, hint: f.hint, kind: "error" });
      }
      const prev = e.state.kind === "ok" ? e.state.data : undefined;
      if (prev !== undefined) {
        e.state = { kind: "ok", data: prev, stale: true };
      } else {
        e.state = { kind: "error", message: (err as Error).message };
      }
    } finally {
      e.inflight = null;
      e.listeners.forEach((l) => l());
    }
  })();
  return e.inflight;
}

function schedule(e: Entry, fetcher: () => Promise<unknown>, pollMs: number) {
  if (e.timer) clearInterval(e.timer);
  e.timer = setInterval(() => {
    if (document.visibilityState === "visible") void run(e, fetcher);
  }, pollMs);
}

export interface QueryResult<T> {
  state: ReadState<T>;
  refresh: () => void;
}

/**
 * Subscribe to a cached resource. `key` uniquely names the resource; `pollMs`
 * sets the visible-tab refresh interval (0 = fetch once per mount).
 */
export function useChainQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  pollMs: number,
): QueryResult<T> {
  const e = entry(key);
  const [, setTick] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    const ent = entry(key);
    ent.refs += 1;
    const listener = () => setTick((t) => t + 1);
    ent.listeners.add(listener);
    void run(ent, () => fetcherRef.current());
    if (pollMs > 0) schedule(ent, () => fetcherRef.current(), pollMs);
    const onVis = () => {
      if (document.visibilityState === "visible") void run(ent, () => fetcherRef.current());
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      ent.listeners.delete(listener);
      ent.refs -= 1;
      document.removeEventListener("visibilitychange", onVis);
      if (ent.refs <= 0 && ent.timer) {
        clearInterval(ent.timer);
        ent.timer = null;
      }
    };
  }, [key, pollMs]);

  const refresh = useCallback(() => {
    void run(entry(key), () => fetcherRef.current());
  }, [key]);

  return { state: e.state as ReadState<T>, refresh };
}
