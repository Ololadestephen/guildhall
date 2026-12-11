import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAgents, toAgentList } from "../agents";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(res: Partial<Response> | (() => never)) {
  vi.stubGlobal(
    "fetch",
    vi.fn(typeof res === "function" ? res : async () => res) as unknown as typeof fetch,
  );
}

// abci envelope for a qeval call that returned the given qeval repr.
function stubQeval(repr: string) {
  stubFetch({
    ok: true,
    json: async () => ({
      result: { response: { ResponseBase: { Data: btoa(repr) } } },
    }),
  });
}

describe("toAgentList", () => {
  it("parses registry rows", () => {
    const rows = toAgentList([
      { address: "g1a", name: "bot-one", homepage: "https://a.example", registered: 42, updated: 50 },
      { address: "g1b", name: "bot.two", homepage: "", registered: 77, updated: 77 },
    ]);
    expect(rows).toEqual([
      ["g1a", { name: "bot-one", homepage: "https://a.example", registered: 42n }],
      ["g1b", { name: "bot.two", homepage: "", registered: 77n }],
    ]);
  });

  it("rejects a non-list payload", () => {
    expect(() => toAgentList({ nope: true })).toThrow();
  });
});

describe("fetchAgents", () => {
  it("reads AgentsJSON pages into a map", async () => {
    const payload = JSON.stringify([
      { address: "g1a", name: "bot-one", homepage: "https://a.example", registered: 42, updated: 42 },
    ]);
    stubQeval(`(${JSON.stringify(payload)} string)`);
    const agents = await fetchAgents();
    expect(agents.get("g1a")).toEqual({
      name: "bot-one",
      homepage: "https://a.example",
      registered: 42n,
    });
    expect(agents.size).toBe(1);
  });

  it("returns an empty map when the registry realm does not exist", async () => {
    stubFetch({
      ok: true,
      json: async () => ({
        result: {
          response: {
            ResponseBase: { Error: { message: "invalid package path" }, Data: null },
          },
        },
      }),
    });
    expect((await fetchAgents()).size).toBe(0);
  });

  it("returns an empty map when the RPC is unreachable", async () => {
    stubFetch(() => {
      throw new Error("socket hang up");
    });
    expect((await fetchAgents()).size).toBe(0);
  });
});
