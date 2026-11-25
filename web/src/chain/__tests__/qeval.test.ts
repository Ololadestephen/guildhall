import { afterEach, describe, expect, it, vi } from "vitest";
import { ChainError, qeval } from "../qeval";
import { REALM_PATH } from "../config";

afterEach(() => vi.unstubAllGlobals());

function stub(res: Partial<Response> | (() => never)) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      typeof res === "function" ? res : async () => res,
    ) as unknown as typeof fetch,
  );
}

describe("qeval error taxonomy", () => {
  it("kind=network when fetch rejects", async () => {
    stub(() => {
      throw new Error("socket hang up");
    });
    await expect(qeval(REALM_PATH, "1")).rejects.toMatchObject({
      kind: "network",
    });
  });

  it("kind=network on non-2xx", async () => {
    stub({ ok: false, status: 502 });
    await expect(qeval(REALM_PATH, "1")).rejects.toMatchObject({
      kind: "network",
    });
  });

  it("kind=network on JSON-RPC error envelope", async () => {
    stub({
      ok: true,
      json: async () => ({ error: { message: "bad query", data: "nope" } }),
    });
    await expect(qeval(REALM_PATH, "1")).rejects.toMatchObject({
      kind: "network",
    });
  });

  it("kind=qeval when ResponseBase.Error is set", async () => {
    stub({
      ok: true,
      json: async () => ({
        result: {
          response: {
            ResponseBase: { Error: { message: "name foo not declared" }, Data: null },
          },
        },
      }),
    });
    const err = await qeval(REALM_PATH, "foo").catch((e) => e);
    expect(err).toBeInstanceOf(ChainError);
    expect(err.kind).toBe("qeval");
    expect(err.message).toContain("qeval error");
  });

  it("kind=shape on missing ResponseBase / null Data", async () => {
    stub({ ok: true, json: async () => ({ result: {} }) });
    await expect(qeval(REALM_PATH, "1")).rejects.toMatchObject({
      kind: "shape",
    });
    stub({
      ok: true,
      json: async () => ({
        result: { response: { ResponseBase: { Error: null, Data: null } } },
      }),
    });
    await expect(qeval(REALM_PATH, "1")).rejects.toMatchObject({
      kind: "shape",
    });
  });

  it("returns the decoded repr on success", async () => {
    const repr = '("{\\"size\\":6}" string)';
    stub({
      ok: true,
      json: async () => ({
        result: {
          response: {
            ResponseBase: { Error: null, Data: btoa(repr) },
          },
        },
      }),
    });
    await expect(qeval(REALM_PATH, "1")).resolves.toBe(repr);
  });

  it("encodes <pkg>.<expr> as base64 data", async () => {
    stub({
      ok: true,
      json: async () => ({
        result: {
          response: { ResponseBase: { Error: null, Data: btoa("(1 int)") } },
        },
      }),
    });
    await qeval(REALM_PATH, "quests.Size()");
    const url = vi.mocked(fetch).mock.calls[0]![0] as string;
    const data = new URL(url).searchParams.get("data")!;
    expect(atob(data)).toBe(`${REALM_PATH}.quests.Size()`);
  });
});
