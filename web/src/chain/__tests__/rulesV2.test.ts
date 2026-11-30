// rulesV2: client-side mirrors of the p/guildv1 guards — every rule incl.
// boundary heights, plus post-form validation (split divisibility, the
// contest reward floor, deadline bounds for both kinds).

import { describe, expect, it } from "vitest";
import {
  MaxSlots,
  MaxEntries,
  canAcceptSlot,
  canAward,
  canCancelContest,
  canCancelSlots,
  canClaimSlot,
  canClaimSlotPayout,
  canDisqualify,
  canEnter,
  canRefundContest,
  canRefundSlots,
  canRejectSlot,
  canSubmitSlot,
  canTriggerSplit,
  claimSlotReason,
  reviewEndSlot,
  validEntries,
  validateContestArgs,
  validateSlotsArgs,
} from "../rulesV2";
import type { ContestQuestViewV2, SlotStatus, SlotViewV2, SlotsQuestViewV2 } from "../types";

const POSTER = "g1poster0000000000000000000000000000000x";
const W1 = "g1worker1000000000000000000000000000000x";
const W2 = "g1worker2000000000000000000000000000000x";

function slot(status: SlotStatus, over: Partial<SlotViewV2> = {}): SlotViewV2 {
  return {
    idx: 0,
    status,
    worker: "",
    leaseEnd: 0n,
    proofURL: "",
    note: "",
    submittedAt: 0n,
    autoPaid: false,
    ...over,
  };
}

function slotsQuest(slots: SlotViewV2[], over: Partial<SlotsQuestViewV2> = {}): SlotsQuestViewV2 {
  return {
    id: 1n,
    kind: "slots",
    phase: "open",
    title: "t",
    spec: "s",
    poster: POSTER,
    reviewBlocks: 100n,
    deadline: 10_000n,
    escrowed: 10_000_000n,
    total: 10_000_000n,
    share: 5_000_000n,
    leaseBlocks: 600n,
    closed: false,
    slotCount: slots.length,
    slots: slots.map((s, i) => ({ ...s, idx: i })),
    history: [],
    ...over,
  };
}

function contest(over: Partial<ContestQuestViewV2> = {}): ContestQuestViewV2 {
  return {
    id: 2n,
    kind: "contest",
    phase: "open",
    title: "t",
    spec: "s",
    poster: POSTER,
    reviewBlocks: 100n,
    deadline: 1_000n,
    escrowed: 9_000_000n,
    reward: 9_000_000n,
    maxEntries: 3,
    judgeEnd: 1_100n,
    state: "running",
    winner: -1,
    entries: [],
    history: [],
    ...over,
  };
}

// ── slots ────────────────────────────────────────────────────────────

describe("slots claim", () => {
  it("allows a stranger while a free slot exists before the deadline", () => {
    const q = slotsQuest([slot("free"), slot("free")]);
    expect(canClaimSlot(q, 100n, W1)).toBe(true);
  });
  it("blocks the poster", () => {
    expect(claimSlotReason(slotsQuest([slot("free")]), 100n, POSTER)).toMatch(/poster/);
  });
  it("blocks at the deadline (boundary: h == deadline)", () => {
    const q = slotsQuest([slot("free")]);
    expect(canClaimSlot(q, 9_999n, W1)).toBe(true);
    expect(canClaimSlot(q, 10_000n, W1)).toBe(false);
  });
  it("blocks a worker already holding a live slot (claimed/submitted/paid)", () => {
    for (const st of ["claimed", "submitted", "paid"] as const) {
      const q = slotsQuest([slot(st, { worker: W1 }), slot("free")]);
      expect(canClaimSlot(q, 100n, W1), st).toBe(false);
    }
  });
  it("lets a worker re-claim after a refunded slot", () => {
    const q = slotsQuest([slot("refunded", { worker: W1 }), slot("free")]);
    expect(canClaimSlot(q, 100n, W1)).toBe(true);
  });
  it("blocks when no free slot", () => {
    const q = slotsQuest([slot("claimed", { worker: W1, leaseEnd: 500n })]);
    expect(canClaimSlot(q, 100n, W2)).toBe(false);
  });
  it("blocks a closed quest", () => {
    const q = slotsQuest([slot("free")], { closed: true });
    expect(canClaimSlot(q, 100n, W1)).toBe(false);
  });
});

describe("slots submit / payout / review", () => {
  it("submits only on a claimed slot inside the lease (boundary h == leaseEnd)", () => {
    const q = slotsQuest([slot("claimed", { worker: W1, leaseEnd: 500n })]);
    expect(canSubmitSlot(q, 500n, W1)).toBe(true);
    expect(canSubmitSlot(q, 501n, W1)).toBe(false);
    expect(canSubmitSlot(q, 400n, W2)).toBe(false);
  });
  it("accept needs a submitted slot and the poster", () => {
    const s = slot("submitted", { worker: W1 });
    const q = slotsQuest([s]);
    expect(canAcceptSlot(q, POSTER, q.slots[0])).toBe(true);
    expect(canAcceptSlot(q, W2, q.slots[0])).toBe(false);
    expect(canAcceptSlot(q, POSTER, slot("claimed", { worker: W1 }))).toBe(false);
  });
  it("reject is bounded by the review window (h <= submittedAt + review)", () => {
    const s = slot("submitted", { worker: W1, submittedAt: 500n });
    const q = slotsQuest([s]); // review 100 → end 600
    expect(reviewEndSlot(q, q.slots[0])).toBe(600n);
    expect(canRejectSlot(q, 600n, POSTER, q.slots[0])).toBe(true);
    expect(canRejectSlot(q, 601n, POSTER, q.slots[0])).toBe(false);
  });
  it("claimPayout opens strictly after the review window (h > end)", () => {
    const s = slot("submitted", { worker: W1, submittedAt: 500n });
    const q = slotsQuest([s]);
    expect(canClaimSlotPayout(q, 600n, W1)).toBe(false);
    expect(canClaimSlotPayout(q, 601n, W1)).toBe(true);
    expect(canClaimSlotPayout(q, 601n, W2)).toBe(false);
  });
  it("cancel: poster while not closed", () => {
    const q = slotsQuest([slot("free")]);
    expect(canCancelSlots(q, POSTER)).toBe(true);
    expect(canCancelSlots(q, W1)).toBe(false);
    expect(canCancelSlots(slotsQuest([slot("free")], { closed: true }), POSTER)).toBe(false);
  });
  it("refund: poster, h >= deadline, a free slot remains", () => {
    const q = slotsQuest([slot("free"), slot("submitted", { worker: W1 })]);
    expect(canRefundSlots(q, 9_999n, POSTER)).toBe(false);
    expect(canRefundSlots(q, 10_000n, POSTER)).toBe(true);
    expect(canRefundSlots(q, 10_000n, W1)).toBe(false);
    expect(canRefundSlots(slotsQuest([slot("paid", { worker: W1 })]), 10_000n, POSTER)).toBe(false);
  });
});

// ── contest ──────────────────────────────────────────────────────────

const entry = (worker: string, over: object = {}) => ({
  idx: 0,
  worker,
  proofURL: "https://p",
  note: "",
  height: 100n,
  disqualified: false,
  reason: "",
  ...over,
});

describe("contest enter", () => {
  it("allows a stranger while running and under capacity", () => {
    expect(canEnter(contest(), 500n, W1)).toBe(true);
  });
  it("blocks the poster, repeats, a full contest and h >= deadline", () => {
    expect(canEnter(contest(), 500n, POSTER)).toBe(false);
    expect(canEnter(contest({ entries: [entry(W1)] }), 500n, W1)).toBe(false);
    expect(canEnter(contest({ entries: [entry("g1a"), entry("g1b"), entry("g1c")] }), 500n, W1)).toBe(false);
    expect(canEnter(contest(), 999n, W1)).toBe(true);
    expect(canEnter(contest(), 1_000n, W1)).toBe(false); // boundary
  });
});

describe("contest judging", () => {
  const withEntries = () =>
    contest({ entries: [entry(W1), entry(W2), entry("g1c", { disqualified: true })] });

  it("disqualify: poster, running, h <= judgeEnd, not already dq'd", () => {
    const q = withEntries();
    expect(canDisqualify(q, 1_100n, POSTER, 0)).toBe(true);
    expect(canDisqualify(q, 1_101n, POSTER, 0)).toBe(false); // lapsed
    expect(canDisqualify(q, 500n, W1, 0)).toBe(false);
    expect(canDisqualify(q, 500n, POSTER, 2)).toBe(false); // already dq'd
  });
  it("award: poster, deadline <= h <= judgeEnd, valid entry", () => {
    const q = withEntries();
    expect(canAward(q, 999n, POSTER, 0)).toBe(false); // before deadline
    expect(canAward(q, 1_000n, POSTER, 0)).toBe(true); // boundary
    expect(canAward(q, 1_100n, POSTER, 0)).toBe(true); // boundary
    expect(canAward(q, 1_101n, POSTER, 0)).toBe(false); // lapsed
    expect(canAward(q, 1_050n, POSTER, 2)).toBe(false); // disqualified
    expect(canAward(q, 1_050n, W1, 0)).toBe(false);
    expect(canAward(contest({ state: "awarded" }), 1_050n, POSTER, 0)).toBe(false);
  });
  it("split: anyone, running, h > judgeEnd, needs a valid entry", () => {
    const q = withEntries();
    expect(canTriggerSplit(q, 1_100n)).toBe(false);
    expect(canTriggerSplit(q, 1_101n)).toBe(true);
    const allDq = contest({ entries: [entry(W1, { disqualified: true })] });
    expect(canTriggerSplit(allDq, 1_101n)).toBe(false);
    const closed = contest({ state: "split" });
    expect(canTriggerSplit(closed, 1_101n)).toBe(false);
  });
  it("refund: poster, running, h >= deadline, zero valid entries", () => {
    const allDq = contest({ entries: [entry(W1, { disqualified: true })] });
    expect(canRefundContest(allDq, 999n, POSTER)).toBe(false);
    expect(canRefundContest(allDq, 1_000n, POSTER)).toBe(true);
    expect(canRefundContest(allDq, 1_000n, W1)).toBe(false);
    expect(canRefundContest(withEntries(), 1_000n, POSTER)).toBe(false); // valid entries exist
    expect(canRefundContest(contest(), 1_000n, POSTER)).toBe(true); // no entries at all
  });
  it("cancel: poster, running, h < deadline, no entries ever", () => {
    expect(canCancelContest(contest(), 999n, POSTER)).toBe(true);
    expect(canCancelContest(contest(), 1_000n, POSTER)).toBe(false);
    expect(canCancelContest(contest({ entries: [entry(W1, { disqualified: true })] }), 999n, POSTER)).toBe(false);
    expect(canCancelContest(contest(), 999n, W1)).toBe(false);
  });
});

// ── post-form validation ─────────────────────────────────────────────

const base = {
  title: "A real quest",
  spec: "x".repeat(50),
  height: 1_000n,
};

describe("validateSlotsArgs", () => {
  const ok = { ...base, rewardUgnot: 10_000_000n, slots: 2, lease: 600n, review: 1200n, deadline: 50_000n };
  it("accepts a divisible reward", () => {
    expect(validateSlotsArgs(ok)).toEqual({});
  });
  it("rejects a non-divisible reward (reward % slots != 0)", () => {
    expect(validateSlotsArgs({ ...ok, rewardUgnot: 10_000_001n }).reward).toMatch(/evenly/);
  });
  it("bounds slots to 1..10", () => {
    expect(validateSlotsArgs({ ...ok, slots: 0 }).slots).toBeTruthy();
    expect(validateSlotsArgs({ ...ok, slots: MaxSlots + 1 }).slots).toBeTruthy();
    expect(validateSlotsArgs({ ...ok, slots: MaxSlots }).slots).toBeUndefined();
  });
  it("requires deadline > h + lease (boundary)", () => {
    // h=1000 + lease 600 → deadline must be > 1600
    expect(validateSlotsArgs({ ...ok, deadline: 1_600n }).deadline).toBeTruthy();
    expect(validateSlotsArgs({ ...ok, deadline: 1_601n }).deadline).toBeUndefined();
  });
  it("byte-limits title and spec", () => {
    expect(validateSlotsArgs({ ...ok, title: "é".repeat(80) }).title).toBeTruthy(); // 160 bytes
    expect(validateSlotsArgs({ ...ok, spec: "x".repeat(2001) }).spec).toBeTruthy();
  });
});

describe("validateContestArgs", () => {
  const ok = { ...base, rewardUgnot: 20n, maxEntries: 20, review: 1200n, deadline: 5_000n };
  it("accepts reward == maxEntries (the floor)", () => {
    expect(validateContestArgs(ok)).toEqual({});
  });
  it("rejects reward < maxEntries (zero-share protection)", () => {
    expect(validateContestArgs({ ...ok, rewardUgnot: 19n }).reward).toMatch(/per possible entry/);
  });
  it("bounds maxEntries to 1..20", () => {
    expect(validateContestArgs({ ...ok, maxEntries: 0 }).maxEntries).toBeTruthy();
    expect(validateContestArgs({ ...ok, maxEntries: MaxEntries + 1 }).maxEntries).toBeTruthy();
  });
  it("requires deadline > h + MinBlocks (no lease on a contest)", () => {
    expect(validateContestArgs({ ...ok, deadline: 1_100n }).deadline).toBeTruthy();
    expect(validateContestArgs({ ...ok, deadline: 1_101n }).deadline).toBeUndefined();
  });
});

it("validEntries filters disqualified", () => {
  const q = contest({ entries: [entry("a"), entry("b", { disqualified: true }), entry("c")] });
  expect(validEntries(q).map((e) => e.worker)).toEqual(["a", "c"]);
});
