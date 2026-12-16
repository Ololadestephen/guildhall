// establish(): Adena answers ALREADY_CONNECTED when the site is already
// trusted; that is a successful connection, not an error.

import { afterEach, describe, expect, it } from "vitest";
import { adenaProvider, WalletError } from "../adena";

const g = globalThis as unknown as { window?: { adena?: unknown } };

function withAdena(res: unknown) {
  g.window = { adena: { AddEstablish: async () => res } };
}

afterEach(() => {
  delete g.window;
});

describe("adenaProvider.establish", () => {
  it("resolves on success", async () => {
    withAdena({ status: "success", code: 0, type: "CONNECTION_SUCCESS", message: "", data: {} });
    await expect(adenaProvider().establish("Guildhall")).resolves.toBeUndefined();
  });

  it("treats ALREADY_CONNECTED as connected", async () => {
    withAdena({ status: "failure", code: 4000, type: "ALREADY_CONNECTED", message: "Already connected", data: {} });
    await expect(adenaProvider().establish("Guildhall")).resolves.toBeUndefined();
  });

  it("still throws on rejection", async () => {
    withAdena({ status: "failure", code: 4000, type: "CONNECTION_REJECTED", message: "Rejected", data: {} });
    await expect(adenaProvider().establish("Guildhall")).rejects.toBeInstanceOf(WalletError);
  });
});
