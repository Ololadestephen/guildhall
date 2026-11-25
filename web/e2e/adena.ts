// Injected window.adena for e2e: the page talks to a fake extension that
// forwards DoContract to Node, which signs + broadcasts on local gnodev.
// Set window.__ghRejectOnce = true in the page to make the next DoContract
// return a signature rejection.

import type { Page } from "@playwright/test";
import { addressOf, callAs, CHAIN_ID, type Identity } from "./chain.ts";

export interface FakeAdena {
  /** How many DoContract calls reached the broadcaster. */
  broadcasts(): number;
  /** Hash + height of every committed tx (base64 hash). */
  txs(): { hash: string; height: string }[];
}

export async function injectAdena(
  page: Page,
  who: Identity,
  opts: { chainId?: string; delayMs?: number } = {},
): Promise<FakeAdena> {
  let calls = 0;
  const txs: { hash: string; height: string }[] = [];
  await page.exposeFunction("__ghBroadcast", async (paramsJson: string) => {
    calls++;
    try {
      const res = await callAs(who, JSON.parse(paramsJson));
      txs.push(res);
      return { code: 0, status: "success", type: "TRANSACTION_SUCCESS", message: "", data: res };
    } catch (e) {
      return {
        code: 4001,
        status: "failure",
        type: "TRANSACTION_FAILED",
        message: e instanceof Error ? e.message : String(e),
      };
    }
  });
  await page.addInitScript(
    ({ address, chainId, delayMs }: { address: string; chainId: string; delayMs: number }) => {
      let cid = chainId;
      const listeners: Record<string, ((v: string) => void)[]> = {};
      const ok = (type: string, data: Record<string, unknown> = {}) =>
        Promise.resolve({ code: 0, status: "success", type, message: "", data });
      const fail = (code: number, type: string, message: string) =>
        Promise.resolve({ code, status: "failure", type, message });
      const install = () => {
        (window as unknown as { adena: unknown }).adena = {
        AddEstablish: () => ok("ADD_ESTABLISH"),
        GetAccount: () =>
          ok("GET_ACCOUNT", {
            address,
            coins: "100000000000ugnot",
            chainId: cid,
            account_number: "0",
            sequence: "0",
          }),
        DoContract: async (params: unknown) => {
          const w = window as unknown as {
            __ghRejectOnce?: boolean;
            __ghDelayMs?: number;
            __ghBroadcast: (s: string) => Promise<unknown>;
          };
          if (w.__ghRejectOnce) {
            w.__ghRejectOnce = false;
            return fail(4000, "TRANSACTION_REJECTED", "the user rejected the transaction");
          }
          if (w.__ghDelayMs) await new Promise((r) => setTimeout(r, w.__ghDelayMs));
          return await w.__ghBroadcast(JSON.stringify(params));
        },
        SwitchNetwork: (id: string) => {
          cid = id;
          (listeners["changedNetwork"] ?? []).forEach((f) => f(id));
          return ok("SWITCH_NETWORK");
        },
        AddNetwork: () => ok("ADD_NETWORK"),
        On: (ev: string, cb: (v: string) => void) => {
          (listeners[ev] ??= []).push(cb);
        },
      };
      };
      // delayMs > 0 mimics the real extension injecting after page scripts run.
      if (delayMs > 0) setTimeout(install, delayMs);
      else install();
    },
    {
      address: await addressOf(who),
      chainId: opts.chainId ?? CHAIN_ID,
      delayMs: opts.delayMs ?? 0,
    },
  );
  return { broadcasts: () => calls, txs: () => txs };
}
