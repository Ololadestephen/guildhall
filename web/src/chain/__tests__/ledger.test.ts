import { describe, expect, it } from "vitest";
import { workerIndex } from "../ledger";
import { ContractStatus } from "../rules";
import type { ContestQuestViewV2, QuestView, SlotsQuestViewV2 } from "../types";

const A = "g1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const B = "g1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const C = "g1cccccccccccccccccccccccccccccccccccccc";
const D = "g1dddddddddddddddddddddddddddddddddddddd";

const baseQuest = {
  spec: "",
  poster: "g1posterposterposterposterposterposte",
  reviewBlocks: 100n,
  deadline: 10_000n,
  escrowed: 0n,
  history: [],
};

function slotsQuest(): SlotsQuestViewV2 {
  return {
    ...baseQuest,
    kind: "slots",
    id: 1n,
    phase: "done",
    title: "slots q",
    total: 6_000_000n,
    share: 2_000_000n,
    leaseBlocks: 100n,
    closed: true,
    slotCount: 3,
    slots: [
      { idx: 0, status: "paid", worker: A, leaseEnd: 0n, proofURL: "p", note: "", submittedAt: 50n, autoPaid: false },
      { idx: 1, status: "submitted", worker: B, leaseEnd: 0n, proofURL: "p", note: "", submittedAt: 60n, autoPaid: false },
      { idx: 2, status: "free", worker: "", leaseEnd: 0n, proofURL: "", note: "", submittedAt: 0n, autoPaid: false },
    ],
    history: [
      { height: 45n, actor: A, action: "claimed", detail: "" },
      { height: 80n, actor: "g1posterposterposterposterposterposte", action: "accepted", detail: "" },
    ],
  };
}

function contestQuest(): ContestQuestViewV2 {
  return {
    ...baseQuest,
    kind: "contest",
    id: 2n,
    phase: "split",
    title: "contest q",
    reward: 8_000_000n,
    maxEntries: 10,
    judgeEnd: 0n,
    state: "split",
    winner: -1,
    entries: [
      { idx: 0, worker: A, proofURL: "p", note: "", height: 70n, disqualified: false, reason: "" },
      { idx: 1, worker: C, proofURL: "p", note: "", height: 71n, disqualified: false, reason: "" },
      { idx: 2, worker: D, proofURL: "p", note: "", height: 72n, disqualified: true, reason: "off spec" },
    ],
    history: [],
  };
}

function legacyPaid(): QuestView {
  return {
    id: 3n,
    title: "legacy q",
    spec: "",
    poster: "g1posterposterposterposterposterposte",
    worker: A,
    reward: 5_000_000n,
    leaseBlocks: 100n,
    reviewBlocks: 100n,
    deadline: 10_000n,
    leaseEnd: 0n,
    status: ContractStatus.Paid,
    autoPaid: false,
    proofURL: "p",
    note: "",
    submittedAt: 40n,
    history: [{ height: 41n, actor: A, action: "submitted", detail: "" }],
  };
}

describe("workerIndex", () => {
  it("merges v1 + v2 payouts per worker and sorts by paid", () => {
    const rows = workerIndex([slotsQuest(), contestQuest()], [legacyPaid()], 200n);
    const a = rows.find((r) => r.address === A);
    // 2 GNOT slot + 4 GNOT split share + 5 GNOT v1 payout
    expect(a?.paid).toBe(11_000_000n);
    expect(a?.completed).toBe(3);
    expect(rows[0]?.address).toBe(A);
  });

  it("counts in-flight work as active, not paid", () => {
    const rows = workerIndex([slotsQuest()], [], 200n);
    const b = rows.find((r) => r.address === B);
    expect(b?.active).toBe(1);
    expect(b?.paid).toBe(0n);
    expect(b?.completed).toBe(0);
  });

  it("tracks the latest height the worker acted", () => {
    const rows = workerIndex([slotsQuest(), contestQuest()], [legacyPaid()], 200n);
    // slot submit at 50, history claim at 45, contest entry at 70, v1 at 41
    expect(rows.find((r) => r.address === A)?.lastActive).toBe(70n);
    expect(rows.find((r) => r.address === B)?.lastActive).toBe(60n);
  });

  it("lists a disqualified entrant with no payout", () => {
    const rows = workerIndex([contestQuest()], [], 200n);
    const d = rows.find((r) => r.address === D);
    expect(d).toBeDefined();
    expect(d?.paid).toBe(0n);
    expect(d?.completed).toBe(0);
    expect(d?.active).toBe(0);
    expect(d?.lastActive).toBe(72n);
    // the two valid entries split the reward
    expect(rows.find((r) => r.address === C)?.paid).toBe(4_000_000n);
  });

  it("returns an empty list when nobody has worked", () => {
    expect(workerIndex([], [], 0n)).toEqual([]);
  });
});
