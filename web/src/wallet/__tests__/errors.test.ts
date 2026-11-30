// Error mapping tests: Adena codes/types, chain errors and guild.Err* log
// strings all map to friendly { title, hint, detail } — never raw codes or
// stack text in the headline.

import { describe, expect, it } from "vitest";
import { WalletError } from "../adena";
import { CHAIN_NAME } from "../../chain/config";
import { ChainError } from "../../chain/qeval";
import { friendlyError, isRejection, realmErrorCopy, type FriendlyError } from "../errors";

// Friendly copy must read like a human wrote it: no "Error:", no error-code
// dumps, no hex blobs, no "undefined".
const FORBIDDEN = /error:|code\s*\d|\bcode\b|\b0x[0-9a-f]+\b|undefined|[0-9a-f]{24,}/i;

function checkFriendly(f: FriendlyError) {
  expect(f.title).toBeTruthy();
  expect(f.title).not.toMatch(FORBIDDEN);
  if (f.hint) expect(f.hint).not.toMatch(FORBIDDEN);
}

describe("isRejection", () => {
  it("treats *REJECTED types as neutral user choice", () => {
    for (const t of [
      "TRANSACTION_REJECTED",
      "SIGN_REJECTED",
      "CONNECTION_REJECTED",
      "SWITCH_NETWORK_REJECTED",
      "ADD_NETWORK_REJECTED",
    ]) {
      expect(isRejection(new WalletError("no", 4000, t))).toBe(true);
    }
  });
  it("does not treat failures or plain errors as rejections", () => {
    expect(isRejection(new WalletError("no", 4001, "TRANSACTION_FAILED"))).toBe(false);
    expect(isRejection(new Error("nope"))).toBe(false);
    expect(isRejection("nope")).toBe(false);
  });
});

describe("friendlyError (wallet)", () => {
  it("maps documented codes to headline + what to do", () => {
    expect(friendlyError(new WalletError("x", 1000, "NOT_CONNECTED")).title).toMatch(
      /isn’t connected/,
    );
    expect(friendlyError(new WalletError("x", 1001, "UNRESOLVED_TRANSACTION_EXISTS"))).toEqual({
      title: "Adena already has a request open.",
      hint: "Finish or close it, then try again.",
    });
    expect(friendlyError(new WalletError("x", 2000, "WALLET_LOCKED")).title).toMatch(/locked/);
    expect(friendlyError(new WalletError("x", 3002, "NO_ACCOUNT")).title).toMatch(/No account/);
  });
  it("prefers type copy over code copy and keeps rejections neutral", () => {
    expect(friendlyError(new WalletError("x", 4000, "TRANSACTION_REJECTED")).title).toBe(
      "No worries — nothing was sent.",
    );
    expect(friendlyError(new WalletError("x", 4000, "SIGN_REJECTED")).title).toBe(
      "No worries — nothing was sent.",
    );
    expect(friendlyError(new WalletError("x", 4001, "NETWORK_TIMEOUT")).title).toMatch(/timed out/);
  });
  it("keeps raw detail out of the headline for unmapped errors", () => {
    const f = friendlyError(new WalletError("vm panic 0xdeadbeef code 42", 12345, "UNKNOWN_TYPE"));
    expect(f.title).toBe("The wallet request failed.");
    expect(f.detail).toBe("vm panic 0xdeadbeef code 42");
    checkFriendly(friendlyError(new Error("TypeError: undefined is not a function")));
    expect(friendlyError(42).title).toBeTruthy();
  });
  it("maps chain errors to the keep-trying copy", () => {
    const f = friendlyError(new ChainError("fetch failed: ECONNREFUSED", "network"));
    expect(f.title).toBe(`Can’t reach ${CHAIN_NAME} right now.`);
    expect(f.hint).toBe("We’ll keep trying.");
    checkFriendly(f);
  });
  it("every mapped adena code/type is friendly", () => {
    const cases = [
      [1000, "NOT_CONNECTED"], [1001, "UNRESOLVED_TRANSACTION_EXISTS"], [1002, "INVALID_FORMAT"],
      [2000, "WALLET_LOCKED"], [3001, "ACCOUNT_MISMATCH"], [3002, "NO_ACCOUNT"],
      [4000, "SIGN_REJECTED"], [4001, "TRANSACTION_FAILED"], [4005, "UNSUPPORTED"], [9000, "UNEXPECTED"],
    ] as const;
    for (const [code, type] of cases) checkFriendly(friendlyError(new WalletError("x", code, type)));
  });
});

describe("realmErrorCopy (guild.Err* log strings)", () => {
  it("maps the common guard failures", () => {
    expect(realmErrorCopy("guild: quest is not open")!.title).toBe(
      "Someone else got there first — this quest is no longer open.",
    );
    expect(realmErrorCopy("guild: caller is not the poster")!.title).toMatch(/poster/);
    expect(realmErrorCopy("guild: poster cannot claim their own quest")!.title).toMatch(/own quest/);
    expect(realmErrorCopy("guild: deadline has passed")!.title).toMatch(/deadline/);
    expect(realmErrorCopy("guild: lease has expired")!.title).toMatch(/open again/);
    expect(realmErrorCopy("guild: review window is still open")!.title).toMatch(/hasn’t ended/);
    expect(realmErrorCopy("guild: review window has closed")!.title).toMatch(/has closed/);
    expect(realmErrorCopy("guild: there is a pending submission")!.title).toMatch(/pending submission/);
    expect(realmErrorCopy("guild: proof URL exceeds 300 bytes")!.title).toMatch(/300 bytes/);
    expect(realmErrorCopy("guild: reason exceeds 500 bytes")!.title).toMatch(/500 bytes/);
  });
  it("points insufficient funds at the faucet", () => {
    expect(realmErrorCopy("insufficient coins for storage deposit")!.title).toBe(
      "Not enough GNOT for this.",
    );
    expect(realmErrorCopy("insufficient coins for storage deposit")!.hint).toMatch(/faucet/);
    expect(realmErrorCopy("out of gas")!.title).toBe("Not enough GNOT for this.");
  });
  it("returns null for unknown strings so raw text goes to Details", () => {
    expect(realmErrorCopy("vm: panic: something entirely new")).toBeNull();
    expect(realmErrorCopy("")).toBeNull();
  });
  it("every mapped guild error is friendly", () => {
    const logs = [
      "guild: invalid poster", "guild: title is required", "guild: title exceeds 80 bytes",
      "guild: spec exceeds 2000 bytes", "guild: reward must be positive",
      "guild: lease blocks out of range", "guild: review blocks out of range",
      "guild: deadline must be later", "guild: quest is not open",
      "guild: quest is not claimed", "guild: quest is not submitted",
      "guild: caller is not the poster", "guild: caller is not the worker",
      "guild: poster cannot claim their own quest", "guild: deadline has passed",
      "guild: lease has expired", "guild: review window is still open",
      "guild: review window has closed", "guild: deadline has not passed",
      "guild: there is a pending submission", "guild: proof URL is required",
      "guild: proof URL exceeds 300 bytes", "guild: note exceeds 500 bytes",
      "guild: reason exceeds 500 bytes", "insufficient coins", "out of gas",
    ];
    for (const log of logs) {
      const f = realmErrorCopy(log);
      expect(f, log).not.toBeNull();
      checkFriendly(f!);
    }
  });
});
