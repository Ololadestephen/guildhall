import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isWalletDisconnected, setWalletDisconnected } from "../wallet";

// Minimal in-memory localStorage — vitest runs in node, no DOM storage.
class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  clear() {
    this.m.clear();
  }
}

describe("wallet disconnect flag", () => {
  beforeEach(() => {
    (globalThis as { localStorage?: unknown }).localStorage = new MemStorage();
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it("defaults to not disconnected", () => {
    expect(isWalletDisconnected()).toBe(false);
  });

  it("persists an explicit disconnect", () => {
    setWalletDisconnected(true);
    expect(isWalletDisconnected()).toBe(true);
    // A fresh "page load" (new storage read) still sees it.
    expect(isWalletDisconnected()).toBe(true);
  });

  it("clears on connect", () => {
    setWalletDisconnected(true);
    setWalletDisconnected(false);
    expect(isWalletDisconnected()).toBe(false);
  });

  it("tolerates storage being unavailable", () => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
    expect(isWalletDisconnected()).toBe(false);
    expect(() => setWalletDisconnected(true)).not.toThrow();
  });
});
