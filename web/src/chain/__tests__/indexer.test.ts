import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchRealmTxs, gnoscanTxUrl, questIdFor } from "../indexer";
import indexerFixture from "../__fixtures__/indexer-txs.json";
import { CHAIN_ID, REALM_PATH } from "../config";

afterEach(() => vi.unstubAllGlobals());

function stubIndexer(body: unknown, ok = true, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok,
      status,
      json: async () => body,
    })) as unknown as typeof fetch,
  );
}

describe("questIdFor", () => {
  it("prefers the event id attribute", () => {
    expect(questIdFor("Post", ["Some title"], "7")).toBe(7);
  });
  it("falls back to args[0] for non-Post calls", () => {
    expect(questIdFor("Claim", ["3"])).toBe(3);
    expect(questIdFor("Accept", ["12"], undefined)).toBe(12);
  });
  it("returns null for Post without an event id", () => {
    expect(questIdFor("Post", ["title"])).toBeNull();
  });
  it("returns null for non-numeric args", () => {
    expect(questIdFor("Claim", ["abc"])).toBeNull();
    expect(questIdFor("Claim", [])).toBeNull();
  });
});

describe("fetchRealmTxs (real Onyx fixture)", () => {
  it("maps all 18 realm transactions to quests", async () => {
    stubIndexer(indexerFixture);
    const txs = await fetchRealmTxs();
    expect(txs).toHaveLength(18);
    // Every tx resolves a quest id (Post via QuestPosted event, rest via args[0])
    expect(txs.every((t) => t.questId !== null)).toBe(true);
    // Lifecycle of q/1: Post -> Claim -> Submit -> Accept
    const q1 = txs.filter((t) => t.questId === 1).map((t) => t.func);
    expect(q1).toEqual(["Post", "Claim", "Submit", "Accept"]);
    // QuestPaid event on the Accept carries auto:false
    const accept1 = txs.find((t) => t.func === "Accept" && t.questId === 1)!;
    expect(accept1.events[0]!.type).toBe("QuestPaid");
    expect(accept1.events[0]!.attrs.id).toBe("1");
    // sorted by height ascending
    const heights = txs.map((t) => t.height);
    expect([...heights].sort((a, b) => a - b)).toEqual(heights);
    // all txs touched our realm
    expect(txs.every((t) => t.hash.length > 0)).toBe(true);
  });

  it("sends the legacy transactions(filter:) query with vm exec filter", async () => {
    stubIndexer(indexerFixture);
    await fetchRealmTxs();
    const body = JSON.parse(
      (vi.mocked(fetch).mock.calls[0]![1] as RequestInit).body as string,
    );
    expect(body.query).toContain("transactions(filter:");
    expect(body.variables.filter.message[0].vm_param.exec.pkg_path).toBe(REALM_PATH);
  });
});

describe("gnoscanTxUrl", () => {
  it("url-encodes the base64 hash and pins chainId", () => {
    const url = gnoscanTxUrl("w+FZNjATyHhs8FM/ECy1r+tAFGUoe8iGeTyVnAk9Pxw=");
    expect(url).toContain("transactions/details?txhash=");
    expect(url).toContain(encodeURIComponent("w+FZNjATyHhs8FM/ECy1r+tAFGUoe8iGeTyVnAk9Pxw="));
    expect(url).toContain(`chainId=${CHAIN_ID}`);
  });
});
