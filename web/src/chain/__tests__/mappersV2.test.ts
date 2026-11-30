// v2 mappers: real QuestJSON/ProfileJSON wire shapes (r/guildhallv2/json.gno)
// → typed views. Amounts and heights arrive as JSON strings.

import { describe, expect, it } from "vitest";
import {
  toActiveIDs,
  toProfileViewV2,
  toQuestListV2,
  toQuestViewV2,
  toTotalsV2,
} from "../mappers";

// Captured shape of QuestsJSON output for a slots quest (two claimed slots).
const SLOTS_WIRE = {
  id: 3,
  kind: "slots",
  phase: "in progress",
  title: "Write the guide",
  spec: "A full guide with examples.",
  poster: "g1poster0000000000000000000000000000000x",
  review: "1200",
  deadline: "90000",
  escrowed: "10000000",
  total: "10000000",
  share: "5000000",
  lease: "600",
  closed: false,
  slot_count: 2,
  slots: [
    {
      idx: 0,
      status: "submitted",
      worker: "g1worker0000000000000000000000000000000x",
      lease_end: "70500",
      proof: "https://example.com/proof",
      note: "done",
      submitted_at: "70200",
      auto: false,
    },
    {
      idx: 1,
      status: "free",
      // worker omitted entirely when unset — realm only emits it when set
      lease_end: "0",
      proof: "",
      note: "",
      submitted_at: "0",
      auto: false,
    },
  ],
  history: [
    { height: "70000", actor: "g1poster0000000000000000000000000000000x", action: "posted", detail: "" },
  ],
};

const CONTEST_WIRE = {
  id: 4,
  kind: "contest",
  phase: "judging",
  title: "Best logo",
  spec: "SVG only.",
  poster: "g1poster0000000000000000000000000000000x",
  review: "1200",
  deadline: "80000",
  escrowed: "7000000",
  reward: "7000000",
  max_entries: 3,
  judge_end: "81200",
  state: "running",
  winner: -1,
  entries: [
    {
      idx: 0,
      worker: "g1w1",
      proof: "https://a",
      note: "",
      height: "70500",
      disqualified: true,
      reason: "off brief",
    },
    {
      idx: 1,
      worker: "g1w2",
      proof: "https://b",
      note: "v2",
      height: "70600",
      disqualified: false,
      reason: "",
    },
  ],
  history: [],
};

describe("toQuestViewV2", () => {
  it("maps a slots quest with bigint amounts and slot views", () => {
    const q = toQuestViewV2(SLOTS_WIRE);
    expect(q.kind).toBe("slots");
    if (q.kind !== "slots") return;
    expect(q.id).toBe(3n);
    expect(q.total).toBe(10_000_000n);
    expect(q.share).toBe(5_000_000n);
    expect(q.leaseBlocks).toBe(600n);
    expect(q.reviewBlocks).toBe(1200n);
    expect(q.deadline).toBe(90_000n);
    expect(q.escrowed).toBe(10_000_000n);
    expect(q.slotCount).toBe(2);
    expect(q.closed).toBe(false);
    expect(q.slots[0].status).toBe("submitted");
    expect(q.slots[0].submittedAt).toBe(70_200n);
    expect(q.slots[1].status).toBe("free");
    expect(q.slots[1].worker).toBe(""); // unset worker omitted on the wire
    expect(q.history[0].height).toBe(70_000n);
  });

  it("maps a contest quest with entries, judge end and winner idx", () => {
    const q = toQuestViewV2(CONTEST_WIRE);
    expect(q.kind).toBe("contest");
    if (q.kind !== "contest") return;
    expect(q.reward).toBe(7_000_000n);
    expect(q.maxEntries).toBe(3);
    expect(q.judgeEnd).toBe(81_200n);
    expect(q.state).toBe("running");
    expect(q.winner).toBe(-1);
    expect(q.entries).toHaveLength(2);
    expect(q.entries[0].disqualified).toBe(true);
    expect(q.entries[0].reason).toBe("off brief");
    expect(q.entries[1].height).toBe(70_600n);
  });
});

describe("toQuestListV2 / toTotalsV2 / toActiveIDs", () => {
  it("maps a mixed list", () => {
    const list = toQuestListV2([SLOTS_WIRE, CONTEST_WIRE]);
    expect(list.map((q) => q.kind)).toEqual(["slots", "contest"]);
  });
  it("rejects a non-list payload", () => {
    expect(() => toQuestListV2({})).toThrow();
  });
  it("maps totals with height", () => {
    const t = toTotalsV2({ size: 4, escrow: "16000000", paid: "8000009", height: "345" });
    expect(t).toEqual({ size: 4, escrow: 16_000_000n, paid: 8_000_009n, height: 345n });
  });
  it("maps active ids", () => {
    expect(toActiveIDs([1, 3, 7])).toEqual([1, 3, 7]);
    expect(toActiveIDs("null")).toEqual([]);
  });
});

describe("toProfileViewV2", () => {
  it("maps a profile with string amounts and id lists", () => {
    const p = toProfileViewV2({
      address: "g1x",
      posted: 2,
      paid: 5,
      accepted: 3,
      auto_accepted: 1,
      splits: 1,
      earned: "12000000",
      spent: "15000000",
      posted_ids: [1, 4],
      paid_ids: [2, 3, 5],
    });
    expect(p.earned).toBe(12_000_000n);
    expect(p.splits).toBe(1);
    expect(p.paidIDs).toEqual([2, 3, 5]);
  });
});
