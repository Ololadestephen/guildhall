import { describe, expect, it } from "vitest";
import {
  byteLen,
  canAccept,
  canCancel,
  canClaim,
  canClaimPayout,
  canRefund,
  canReject,
  canSubmit,
  ContractStatus,
  MaxBlocks,
  MinBlocks,
  reviewEnd,
  statusAt,
  validatePost,
  type Quest,
} from "../rules";

const POSTER = "g1poster";
const WORKER = "g1worker";
const OTHER = "g1other";

function quest(over: Partial<Quest> = {}): Quest {
  return {
    id: 1n,
    poster: POSTER,
    title: "t",
    spec: "s",
    reward: 5_000_000n,
    leaseBlocks: 600n,
    reviewBlocks: 1200n,
    deadline: 100_000n,
    status: ContractStatus.Open,
    worker: "",
    leaseEnd: 0n,
    proofURL: "",
    note: "",
    submittedAt: 0n,
    autoPaid: false,
    history: [],
    ...over,
  };
}

describe("statusAt — stale claims read as Open", () => {
  const claimed = quest({
    status: ContractStatus.Claimed,
    worker: WORKER,
    leaseEnd: 50_000n,
  });
  it("reads Claimed at leaseEnd (boundary is strict h > leaseEnd)", () => {
    expect(statusAt(claimed, 50_000n)).toBe(ContractStatus.Claimed);
  });
  it("reads Open one block after leaseEnd", () => {
    expect(statusAt(claimed, 50_001n)).toBe(ContractStatus.Open);
  });
  it("never rewrites non-Claimed statuses", () => {
    for (const s of [
      ContractStatus.Open,
      ContractStatus.Submitted,
      ContractStatus.Paid,
      ContractStatus.Refunded,
      ContractStatus.Cancelled,
    ]) {
      expect(statusAt(quest({ status: s, leaseEnd: 1n }), 9_999_999n)).toBe(s);
    }
  });
});

describe("canClaim", () => {
  it("allows a stranger on an open quest before deadline", () => {
    expect(canClaim(quest(), 99_999n, WORKER)).toBe(true);
  });
  it("allows claiming a stale claim (effective Open)", () => {
    const q = quest({ status: ContractStatus.Claimed, worker: OTHER, leaseEnd: 10n });
    expect(canClaim(q, 11n, WORKER)).toBe(true);
  });
  it("rejects the poster", () => {
    expect(canClaim(quest(), 1n, POSTER)).toBe(false);
  });
  it("rejects at the deadline (strict h < deadline)", () => {
    expect(canClaim(quest(), 100_000n, WORKER)).toBe(false);
    expect(canClaim(quest(), 100_001n, WORKER)).toBe(false);
  });
  it("rejects a live claim", () => {
    const q = quest({ status: ContractStatus.Claimed, worker: WORKER, leaseEnd: 50_000n });
    expect(canClaim(q, 40_000n, OTHER)).toBe(false);
  });
});

describe("canSubmit", () => {
  const claimed = quest({ status: ContractStatus.Claimed, worker: WORKER, leaseEnd: 50_000n });
  it("allows the worker at leaseEnd (inclusive)", () => {
    expect(canSubmit(claimed, 50_000n, WORKER)).toBe(true);
  });
  it("rejects one block after leaseEnd", () => {
    expect(canSubmit(claimed, 50_001n, WORKER)).toBe(false);
  });
  it("rejects anyone but the worker", () => {
    expect(canSubmit(claimed, 1n, OTHER)).toBe(false);
    expect(canSubmit(claimed, 1n, POSTER)).toBe(false);
  });
  it("rejects an expired (stale) claim — stored status rules, not effective", () => {
    // A stale claim reads Open; the worker can no longer submit.
    const q = quest({ status: ContractStatus.Claimed, worker: WORKER, leaseEnd: 10n });
    expect(canSubmit(q, 11n, WORKER)).toBe(false);
  });
});

describe("canAccept / canReject / canClaimPayout around reviewEnd", () => {
  const submitted = quest({
    status: ContractStatus.Submitted,
    worker: WORKER,
    submittedAt: 60_000n,
    reviewBlocks: 1200n,
  });
  // reviewEnd = 61200
  it("reviewEnd = submittedAt + reviewBlocks", () => {
    expect(reviewEnd(submitted)).toBe(61_200n);
  });
  it("poster can Accept at any height while Submitted", () => {
    expect(canAccept(submitted, POSTER)).toBe(true);
    expect(canAccept(submitted, WORKER)).toBe(false);
    expect(canAccept(quest({ status: ContractStatus.Open }), POSTER)).toBe(false);
  });
  it("poster can Reject AT reviewEnd (inclusive)", () => {
    expect(canReject(submitted, 61_200n, POSTER)).toBe(true);
    expect(canReject(submitted, 61_201n, POSTER)).toBe(false);
    expect(canReject(submitted, 61_200n, OTHER)).toBe(false);
  });
  it("worker can ClaimPayout only AFTER reviewEnd (strict)", () => {
    expect(canClaimPayout(submitted, 61_200n, WORKER)).toBe(false);
    expect(canClaimPayout(submitted, 61_201n, WORKER)).toBe(true);
    expect(canClaimPayout(submitted, 61_201n, POSTER)).toBe(false);
  });
});

describe("canRefund / canCancel", () => {
  it("refund requires effective Open + poster + h >= deadline", () => {
    const q = quest();
    expect(canRefund(q, 100_000n, POSTER)).toBe(true); // AT deadline: inclusive
    expect(canRefund(q, 99_999n, POSTER)).toBe(false);
    expect(canRefund(q, 200_000n, OTHER)).toBe(false);
  });
  it("refund is impossible while Submitted", () => {
    const q = quest({ status: ContractStatus.Submitted, worker: WORKER });
    expect(canRefund(q, 999_999n, POSTER)).toBe(false);
  });
  it("refund works on a stale claim (effective Open)", () => {
    const q = quest({ status: ContractStatus.Claimed, worker: WORKER, leaseEnd: 10n });
    expect(canRefund(q, 100_000n, POSTER)).toBe(true);
  });
  it("cancel: poster only, effective Open, any height", () => {
    expect(canCancel(quest(), 1n, POSTER)).toBe(true);
    expect(canCancel(quest(), 1n, WORKER)).toBe(false);
    const stale = quest({ status: ContractStatus.Claimed, worker: WORKER, leaseEnd: 10n });
    expect(canCancel(stale, 11n, POSTER)).toBe(true);
    expect(canCancel(stale, 10n, POSTER)).toBe(false); // live claim blocks cancel
    const sub = quest({ status: ContractStatus.Submitted });
    expect(canCancel(sub, 1n, POSTER)).toBe(false);
  });
});

describe("validatePost", () => {
  const ok = {
    title: "Slugify package",
    spec: "do the thing",
    rewardUgnot: 5_000_000n,
    leaseBlocks: 600n,
    reviewBlocks: 1200n,
    deadline: 200_000n,
    height: 100_000n,
  };
  it("accepts a valid post", () => {
    expect(validatePost(ok)).toBeNull();
  });
  it("byteLen counts UTF-8 bytes, not chars", () => {
    expect(byteLen("abc")).toBe(3);
    expect(byteLen("é")).toBe(2);
    expect(byteLen("☁")).toBe(3);
  });
  it("rejects empty/whitespace title", () => {
    expect(validatePost({ ...ok, title: "   " })).toMatch(/title is required/);
  });
  it("rejects title over 80 bytes (bytes, not chars)", () => {
    expect(validatePost({ ...ok, title: "x".repeat(81) })).toMatch(/80 bytes/);
    // 40 × 'é' = 80 bytes — exactly at the limit, valid
    expect(validatePost({ ...ok, title: "é".repeat(40) })).toBeNull();
    // 41 × 'é' = 82 bytes — over
    expect(validatePost({ ...ok, title: "é".repeat(41) })).toMatch(/80 bytes/);
  });
  it("rejects spec over 2000 bytes", () => {
    expect(validatePost({ ...ok, spec: "x".repeat(2000) })).toBeNull();
    expect(validatePost({ ...ok, spec: "x".repeat(2001) })).toMatch(/2000 bytes/);
  });
  it("rejects non-positive reward", () => {
    expect(validatePost({ ...ok, rewardUgnot: 0n })).toMatch(/positive/);
  });
  it("enforces lease/review bounds 100..500000 inclusive", () => {
    expect(validatePost({ ...ok, leaseBlocks: BigInt(MinBlocks) })).toBeNull();
    expect(validatePost({ ...ok, leaseBlocks: BigInt(MinBlocks) - 1n })).toMatch(/lease must/);
    expect(validatePost({ ...ok, reviewBlocks: BigInt(MaxBlocks) })).toBeNull();
    expect(validatePost({ ...ok, reviewBlocks: BigInt(MaxBlocks) + 1n })).toMatch(/review window/);
  });
  it("deadline must exceed height + lease (strict)", () => {
    expect(validatePost({ ...ok, deadline: 100_600n })).toMatch(/deadline must/);
    expect(validatePost({ ...ok, deadline: 100_601n })).toBeNull();
  });
});
