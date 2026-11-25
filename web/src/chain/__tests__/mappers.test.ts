import { describe, expect, it } from "vitest";
import { decodeQevalString } from "../gnoString";
import { toProfileView, toQuestList, toQuestView, toTotals } from "../mappers";
import totalsFixture from "../__fixtures__/qeval-totals.json";
import questsFixture from "../__fixtures__/qeval-quests-1-6.json";
import quest2Fixture from "../__fixtures__/qeval-quest-2.json";
import profileAgentFixture from "../__fixtures__/qeval-profile-agent.json";
import profileMissingFixture from "../__fixtures__/qeval-profile-missing.json";

// All fixtures are real Onyx abci_query responses captured 2026-11.

interface AbciFixture {
  result: { response: { ResponseBase: { Data: string } } };
}

/** Raw abci JSON -> Gno repr -> decoded inner string. */
function reprOf(fx: AbciFixture): string {
  return atob(fx.result.response.ResponseBase.Data);
}
function payloadOf(fx: AbciFixture): unknown {
  const s = decodeQevalString(reprOf(fx));
  if (s === null) throw new Error("no string in repr: " + reprOf(fx));
  return JSON.parse(s);
}

describe("totals payload (real Onyx fixture)", () => {
  it("decodes and maps", () => {
    const t = toTotals(payloadOf(totalsFixture) as Record<string, unknown>);
    expect(t.size).toBe(6);
    expect(t.escrow).toBe(3_000_000n);
    expect(t.paid).toBe(16_000_000n);
  });
});

describe("quest payload (real Onyx fixture)", () => {
  it("maps all fields with bigint for money/heights", () => {
    const q = toQuestView(payloadOf(quest2Fixture) as Record<string, unknown>);
    expect(q.id).toBe(2n);
    expect(q.title).toBe("Slugify package in Gno");
    expect(q.spec).toContain("gno test");
    expect(q.poster).toBe("g1jtytswezq4yvdcd4cf4fgl430j39yqmpqylc07");
    expect(q.worker).toBe("g1tea8n2u3myrhf9g4jjr2hvlzp48feevt6l6h7s");
    expect(q.reward).toBe(5_000_000n);
    expect(q.leaseBlocks).toBe(600n);
    expect(q.reviewBlocks).toBe(1200n);
    expect(q.deadline).toBe(1_418_740n);
    expect(q.status).toBe(3); // Paid
    expect(q.autoPaid).toBe(false);
    expect(q.proofURL).toMatch(/^https:\/\/gist\.github\.com\//);
    expect(q.history.length).toBeGreaterThanOrEqual(4);
    expect(q.history[0]!.action).toBe("posted");
    expect(typeof q.history[0]!.height).toBe("bigint");
  });

  it("maps a full range of 6 quests", () => {
    const list = toQuestList(payloadOf(questsFixture));
    expect(list).toHaveLength(6);
    expect(list.map((q) => Number(q.id))).toEqual([1, 2, 3, 4, 5, 6]);
    // q/3 and q/4 still open and unclaimed
    const q3 = list[2]!;
    expect(q3.status).toBe(0);
    expect(q3.worker).toBe("");
    expect(q3.history[0]!.action).toBe("posted");
  });
});

describe("profile payload (real Onyx fixture)", () => {
  it("maps an existing profile", () => {
    const p = toProfileView(payloadOf(profileAgentFixture) as Record<string, unknown>);
    expect(p.exists).toBe(true);
    expect(p.paid).toBe(3);
    expect(p.accepted).toBe(3);
    expect(p.auto).toBe(0);
    expect(p.earned).toBe(15_000_000n);
    expect(p.spent).toBe(0n);
    expect(p.paidIDs).toEqual([2, 5, 6]);
    expect(p.postedIDs).toEqual([]);
  });

  it("maps a missing profile to exists:false + zeros", () => {
    const p = toProfileView(payloadOf(profileMissingFixture) as Record<string, unknown>);
    expect(p.exists).toBe(false);
    expect(p.earned).toBe(0n);
    expect(p.paidIDs).toEqual([]);
  });
});
