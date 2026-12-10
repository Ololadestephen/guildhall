import { describe, expect, it } from "vitest";
import {
  blocksToDuration,
  blockToTime,
  estimateHeight,
  FALLBACK_BLOCK_SECONDS,
  formatLocalTime,
  observedBlockTime,
  relativeBlocks,
  secondsToBlocks,
  windowedBlockTime,
  type ChainTime,
} from "../height";

function sample(height: bigint, at: string, fetchedAt: number): ChainTime {
  return { height, at: new Date(at), fetchedAt };
}

describe("estimateHeight", () => {
  it("projects forward by elapsed / blockSeconds", () => {
    const s = sample(100n, "2026-11-25T00:00:00Z", 1_000_000);
    const now = 1_000_000 + 33_000; // 33 s later at 3.3 s/block = 10 blocks
    viSpyNow(now);
    expect(estimateHeight(s, 3.3)).toBe(110n);
  });
  it("never goes backwards", () => {
    const s = sample(100n, "2026-11-25T00:00:00Z", 1_000_000);
    viSpyNow(1_000_000);
    expect(estimateHeight(s, 3.3)).toBe(100n);
  });
  it("returns 0 without a sample", () => {
    expect(estimateHeight(null, 3.3)).toBe(0n);
  });
});

function viSpyNow(t: number) {
  vi.spyOn(Date, "now").mockReturnValue(t);
}
import { vi } from "vitest";

describe("observedBlockTime", () => {
  it("derives seconds/block from two samples", () => {
    const a = sample(100n, "2026-11-25T00:00:00Z", 0);
    const b = sample(110n, "2026-11-25T00:00:33Z", 0);
    expect(observedBlockTime(a, b)).toBeCloseTo(3.3);
  });
  it("falls back with no previous or non-advancing height", () => {
    const a = sample(100n, "2026-11-25T00:00:00Z", 0);
    expect(observedBlockTime(null, a)).toBe(FALLBACK_BLOCK_SECONDS);
    expect(observedBlockTime(a, sample(100n, "2026-11-25T00:00:10Z", 0))).toBe(
      FALLBACK_BLOCK_SECONDS,
    );
    expect(observedBlockTime(a, sample(90n, "2026-11-25T00:00:10Z", 0))).toBe(
      FALLBACK_BLOCK_SECONDS,
    );
  });
  it("rejects implausible estimates", () => {
    const a = sample(100n, "2026-11-25T00:00:00Z", 0);
    // 0.01 s/block — too fast, fallback
    expect(observedBlockTime(a, sample(110n, "2026-11-25T00:00:00.1Z", 0))).toBe(
      FALLBACK_BLOCK_SECONDS,
    );
    // 100 s/block — too slow, fallback
    expect(observedBlockTime(a, sample(101n, "2026-11-25T00:01:40Z", 0))).toBe(
      FALLBACK_BLOCK_SECONDS,
    );
  });
});

describe("windowedBlockTime", () => {
  const anchor = sample(1_000_000n, "2026-12-10T00:00:00Z", 0);
  it("falls back until the span is wide enough", () => {
    expect(windowedBlockTime(null, anchor)).toBe(FALLBACK_BLOCK_SECONDS);
    expect(windowedBlockTime(anchor, sample(1_000_050n, "2026-12-10T00:05:00Z", 0))).toBe(
      FALLBACK_BLOCK_SECONDS,
    );
  });
  it("keeps far-off dates steady when recent blocks jitter", () => {
    // Two polls 15 s apart: 5 blocks in 10 s, then 5 blocks in 25 s. A
    // poll-to-poll estimate swings 2 s -> 5 s per block; the window doesn't.
    const a = sample(1_002_000n, "2026-12-10T01:50:00Z", 0);
    const b = sample(1_002_005n, "2026-12-10T01:50:25Z", 0);
    const target = 1_590_000n;
    const da = blockToTime(target, a, windowedBlockTime(anchor, a)).getTime();
    const db = blockToTime(target, b, windowedBlockTime(anchor, b)).getTime();
    expect(Math.abs(da - db)).toBeLessThan(2 * 3600 * 1000);
    expect(windowedBlockTime(anchor, a)).toBeCloseTo(3.3);
  });
});

describe("blocksToDuration", () => {
  it("formats minutes, hours and days with a floor of one", () => {
    expect(blocksToDuration(12, 3.3)).toBe("~1 min");
    expect(blocksToDuration(1100, 3.3)).toBe("~61 min"); // 90-min cutoff stays minutes
    expect(blocksToDuration(1100, 6)).toBe("~2 h");
    expect(blocksToDuration(26182, 3.3)).toBe("~1 day");
    expect(blocksToDuration(26182 * 3, 3.3)).toBe("~3 days");
  });
  it("accepts bigint and clamps negative spans", () => {
    expect(blocksToDuration(0n, 3.3)).toBe("~1 min");
    expect(blocksToDuration(-50, 3.3)).toBe("~1 min");
  });
});

describe("blockToTime + formatLocalTime", () => {
  it("projects a future height onto the sample's clock", () => {
    const s = sample(1000n, "2026-11-25T12:00:00Z", 0);
    const t = blockToTime(1010n, s, 3.3); // 33 s later
    expect(t.toISOString()).toBe("2026-11-25T12:00:33.000Z");
    const past = blockToTime(990n, s, 3.3);
    expect(past.toISOString()).toBe("2026-11-25T11:59:27.000Z");
  });
  it("renders 'Mon d, ~HH:MM' local time", () => {
    const s = sample(1000n, "2026-11-25T12:00:00Z", 0);
    const t = blockToTime(1000n, s, 3.3);
    expect(formatLocalTime(t)).toMatch(/Nov 25, ~\d{2}:\d{2}/);
  });
});

describe("relativeBlocks", () => {
  it("phrases future targets as 'in ~…' and past as '~… ago'", () => {
    expect(relativeBlocks(2400n, 1000n, 3.3)).toBe("in ~77 min");
    expect(relativeBlocks(1000n, 3400n, 3.3)).toBe("~2 h ago");
    expect(relativeBlocks(1000n, 1000n, 3.3)).toBe("~1 min ago");
  });
});

describe("secondsToBlocks", () => {
  it("converts preset durations at the observed block time", () => {
    expect(secondsToBlocks(3600, 3.3)).toBe(1091n);
    expect(secondsToBlocks(86400, 3.3)).toBe(26182n);
    expect(secondsToBlocks(604800, 1)).toBe(604800n);
    expect(secondsToBlocks(10, 60)).toBe(1n); // never below one block
  });
});
