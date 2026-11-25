// MsgCall builder tests: exact /vm.m_call shape, string args, send string.

import { describe, expect, it } from "vitest";
import { REALM_PATH } from "../../chain/config";
import {
  buildAccept,
  buildCancel,
  buildClaim,
  buildClaimPayout,
  buildPost,
  buildRefund,
  buildReject,
  buildSubmit,
  msgCall,
} from "../tx";

const CALLER = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";

function singleMessage(tx: { messages: { type: string; value: Record<string, unknown> }[] }) {
  expect(tx.messages).toHaveLength(1);
  const m = tx.messages[0]!;
  expect(m.type).toBe("/vm.m_call");
  return m.value;
}

describe("msgCall shape", () => {
  it("produces a single /vm.m_call with caller, pkg_path, func, args, send", () => {
    const m = msgCall(CALLER, "Claim", ["3"]);
    expect(m).toEqual({
      type: "/vm.m_call",
      value: {
        caller: CALLER,
        send: "",
        pkg_path: REALM_PATH,
        func: "Claim",
        args: ["3"],
      },
    });
  });
});

describe("realm call builders", () => {
  it("Post sends the reward as '<ugnot>ugnot' with all args as strings", () => {
    const v = singleMessage(
      buildPost(CALLER, {
        title: "Slugify in Gno",
        spec: "see brief",
        leaseBlocks: 600n,
        reviewBlocks: 1200n,
        deadline: 1418740n,
        rewardUgnot: 5_000_000n,
      }),
    );
    expect(v.func).toBe("Post");
    expect(v.args).toEqual(["Slugify in Gno", "see brief", "600", "1200", "1418740"]);
    expect(v.send).toBe("5000000ugnot");
  });

  it("Claim/Accept/ClaimPayout/Refund/Cancel send nothing and pass the id as a string", () => {
    for (const [fn, name] of [
      [buildClaim, "Claim"],
      [buildAccept, "Accept"],
      [buildClaimPayout, "ClaimPayout"],
      [buildRefund, "Refund"],
      [buildCancel, "Cancel"],
    ] as const) {
      const v = singleMessage(fn(CALLER, 42n));
      expect(v.func).toBe(name);
      expect(v.args).toEqual(["42"]);
      expect(v.send).toBe("");
    }
  });

  it("Submit passes id, proofURL, note", () => {
    const v = singleMessage(buildSubmit(CALLER, 7n, "https://example.com/p", "done"));
    expect(v.func).toBe("Submit");
    expect(v.args).toEqual(["7", "https://example.com/p", "done"]);
  });

  it("Reject passes id and reason", () => {
    const v = singleMessage(buildReject(CALLER, 7n, "needs more tests"));
    expect(v.func).toBe("Reject");
    expect(v.args).toEqual(["7", "needs more tests"]);
  });
});
