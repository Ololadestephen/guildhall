// Shared chain clock: current height + observed block time.
// Polls /status every 3 s while any countdown (ReviewHourglass) is mounted,
// otherwise every 15 s. Pauses when the tab is hidden; refetches on return.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  BLOCK_TIME_WINDOW,
  estimateHeight,
  FALLBACK_BLOCK_SECONDS,
  fetchBlockSample,
  fetchChainTime,
  windowedBlockTime,
  type ChainTime,
} from "../chain/height";

interface Clock {
  sample: ChainTime | null;
  blockSeconds: number;
  /** Estimated current height from the last sample + block time. */
  heightNow: () => bigint;
  refresh: () => void;
  /** Register a live countdown; returns an unregister fn. */
  watchCountdown: () => () => void;
}

const Ctx = createContext<Clock>({
  sample: null,
  blockSeconds: FALLBACK_BLOCK_SECONDS,
  heightNow: () => 0n,
  refresh: () => {},
  watchCountdown: () => () => {},
});

export function ChainTimeProvider({ children }: { children: ReactNode }) {
  const [sample, setSample] = useState<ChainTime | null>(null);
  const [blockSeconds, setBlockSeconds] = useState(FALLBACK_BLOCK_SECONDS);
  const watchers = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const anchor = useRef<ChainTime | null>(null);

  const tick = useCallback(async () => {
    try {
      const next = await fetchChainTime();
      if (!anchor.current) {
        // A block far back gives a stable estimate from the first read; if it
        // can't be fetched, this session's first sample becomes the anchor.
        const back = next.height - BLOCK_TIME_WINDOW;
        anchor.current = back > 0n ? await fetchBlockSample(back).catch(() => next) : next;
      }
      setBlockSeconds(windowedBlockTime(anchor.current, next));
      setSample(next);
    } catch {
      // keep the last sample; countdowns just stop advancing
    }
  }, []);

  const arm = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    const ms = watchers.current > 0 ? 3000 : 15000;
    timer.current = setInterval(() => {
      if (document.visibilityState === "visible") void tick();
    }, ms);
  }, [tick]);

  useEffect(() => {
    void tick();
    arm();
    const onVis = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      if (timer.current) clearInterval(timer.current);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [tick, arm]);

  const watchCountdown = useCallback(() => {
    watchers.current += 1;
    arm();
    void tick();
    let off = false;
    return () => {
      if (off) return;
      off = true;
      watchers.current = Math.max(0, watchers.current - 1);
      arm();
    };
  }, [arm, tick]);

  const heightNow = useCallback(
    () => estimateHeight(sample, blockSeconds),
    [sample, blockSeconds],
  );

  return (
    <Ctx.Provider value={{ sample, blockSeconds, heightNow, refresh: tick, watchCountdown }}>
      {children}
    </Ctx.Provider>
  );
}

export function useChainClock(): Clock {
  return useContext(Ctx);
}
