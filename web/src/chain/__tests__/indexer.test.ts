import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchRealmTxs, gnoscanTxUrl, payoutTxFor, questIdFor, txAtHeight } from "../indexer";
import indexerFixture from "../__fixtures__/indexer-txs.json";
import { CHAIN_ID, LEGACY_REALM_PATH, REALM_PATH } from "../config";
import type { RealmTx } from "../types";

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
    // The fixture was captured on the v1 realm — scope the query there.
    const txs = await fetchRealmTxs(LEGACY_REALM_PATH);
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

describe("history event -> tx mapping (live q/9 Onyx data)", () => {
  // Real q/9 on Onyx: Post 1402693, Claim 1402698, Submit 1402703,
  // ClaimPayout 1402810. Action names come from p/guild appendEvent and
  // differ from func names (auto-accepted <- ClaimPayout), so events are
  // matched to txs by block height within the quest's tx list.
  const realmTx = (over: Partial<RealmTx>): RealmTx => ({
    hash: "",
    height: 0,
    success: true,
    func: "",
    args: [],
    caller: "",
    send: "",
    questId: 9,
    events: [],
    ...over,
  });
  const q9Txs: RealmTx[] = [
    realmTx({ hash: "fesxiEGsp+MFODnsW4ComELSvjY2zhLBTtkWmBF+GDE=", height: 1402693, func: "Post" }),
    realmTx({ hash: "y7XMVEfGdzMJ4QgAP0Ti+pu1Qg78fMwXeHPrSOgYtms=", height: 1402698, func: "Claim" }),
    realmTx({ hash: "yW0+1J88LW80iViaxTr/Xt9TbTMZ4S4gCgYppBlj824=", height: 1402703, func: "Submit" }),
    realmTx({ hash: "dBsb3hq14VYR4Tsbayc1BbrSuLHUi5+FO0EcLnFiodU=", height: 1402810, func: "ClaimPayout" }),
    // tx from another quest sharing the realm — filtered out upstream
    realmTx({ hash: "JOuO1DDM/QcjzIjdJv7n86kd5u3zZcUaammi40nD7vU=", height: 1402676, func: "Accept", questId: 8 }),
  ];
  const q9History = [
    { action: "posted", height: 1402693n, actor: "", detail: "" },
    { action: "claimed", height: 1402698n, actor: "", detail: "" },
    { action: "submitted", height: 1402703n, actor: "", detail: "" },
    { action: "auto-accepted", height: 1402810n, actor: "", detail: "" },
  ];

  it("maps every history event to its tx by height", () => {
    const questTxs = q9Txs.filter((t) => t.questId === 9);
    const found = q9History.map((e) => txAtHeight(questTxs, e.height));
    expect(found.map((t) => t?.func)).toEqual(["Post", "Claim", "Submit", "ClaimPayout"]);
    expect(found[3]?.hash).toBe("dBsb3hq14VYR4Tsbayc1BbrSuLHUi5+FO0EcLnFiodU=");
  });

  it("payoutTxFor resolves auto-accepted to the ClaimPayout tx", () => {
    const questTxs = q9Txs.filter((t) => t.questId === 9);
    const tx = payoutTxFor({ history: q9History }, questTxs);
    expect(tx?.func).toBe("ClaimPayout");
    expect(tx?.hash).toBe("dBsb3hq14VYR4Tsbayc1BbrSuLHUi5+FO0EcLnFiodU=");
  });

  it("payoutTxFor resolves accepted to the Accept tx", () => {
    const history = [
      { action: "posted", height: 1401710n, actor: "", detail: "" },
      { action: "accepted", height: 1402676n, actor: "", detail: "" },
    ];
    const q8Tx = realmTx({
      hash: "JOuO1DDM/QcjzIjdJv7n86kd5u3zZcUaammi40nD7vU=",
      height: 1402676,
      func: "Accept",
      questId: 8,
    });
    expect(payoutTxFor({ history }, [q8Tx])?.func).toBe("Accept");
  });

  it("returns undefined while the indexer lags (tx not indexed yet)", () => {
    const staleTxs = q9Txs.filter((t) => t.questId === 9 && t.height < 1402810);
    expect(payoutTxFor({ history: q9History }, staleTxs)).toBeUndefined();
    expect(txAtHeight(staleTxs, 1402810n)).toBeUndefined();
  });
});
