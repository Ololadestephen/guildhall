import { describe, expect, it } from "vitest";
import {
  estimateHeight,
  FALLBACK_BLOCK_SECONDS,
  observedBlockTime,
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
