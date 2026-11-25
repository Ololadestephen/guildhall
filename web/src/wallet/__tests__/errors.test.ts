// Error mapping tests: Adena codes/types and guild.Err* log strings.

import { describe, expect, it } from "vitest";
import { WalletError } from "../adena";
import { isRejection, realmErrorCopy, walletErrorCopy } from "../errors";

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

describe("walletErrorCopy", () => {
  it("maps documented codes", () => {
    expect(walletErrorCopy(new WalletError("x", 1000, "NOT_CONNECTED"))).toMatch(/isn’t connected/);
    expect(walletErrorCopy(new WalletError("x", 1001, "UNRESOLVED_TRANSACTION_EXISTS"))).toMatch(
      /already waiting/,
    );
    expect(walletErrorCopy(new WalletError("x", 2000, "WALLET_LOCKED"))).toMatch(/locked/);
    expect(walletErrorCopy(new WalletError("x", 3002, "NO_ACCOUNT"))).toMatch(/No account/);
  });
  it("prefers type copy over code copy", () => {
    // 4000 is shared — the type discriminates.
    expect(walletErrorCopy(new WalletError("x", 4000, "TRANSACTION_REJECTED"))).toMatch(/Rejected/);
    expect(walletErrorCopy(new WalletError("x", 4001, "NETWORK_TIMEOUT"))).toMatch(/timed out/);
  });
  it("falls back to the error message, then generic copy", () => {
    expect(walletErrorCopy(new WalletError("odd thing", 12345, "UNKNOWN_TYPE"))).toBe("odd thing");
    expect(walletErrorCopy(new Error("boom"))).toBe("boom");
    expect(walletErrorCopy(42)).toMatch(/failed/);
  });
});

describe("realmErrorCopy (guild.Err* log strings)", () => {
  it("maps the common guard failures", () => {
    expect(realmErrorCopy("guild: quest is not open")!).toMatch(/no longer open/);
    expect(realmErrorCopy("guild: caller is not the poster")!).toMatch(/poster/);
    expect(realmErrorCopy("guild: poster cannot claim their own quest")!).toMatch(/own quest/);
    expect(realmErrorCopy("guild: deadline has passed")!).toMatch(/deadline/);
    expect(realmErrorCopy("guild: lease has expired")!).toMatch(/open again/);
    expect(realmErrorCopy("guild: review window is still open")!).toMatch(/hasn’t ended/);
    expect(realmErrorCopy("guild: review window has closed")!).toMatch(/claim the payout/);
    expect(realmErrorCopy("guild: there is a pending submission")!).toMatch(/pending submission/);
    expect(realmErrorCopy("guild: proof URL exceeds 300 bytes")!).toMatch(/300 bytes/);
    expect(realmErrorCopy("guild: reason exceeds 500 bytes")!).toMatch(/500 bytes/);
  });
  it("returns null for unknown strings so raw text is shown", () => {
    expect(realmErrorCopy("vm: panic: something entirely new")).toBeNull();
    expect(realmErrorCopy("")).toBeNull();
  });
});
