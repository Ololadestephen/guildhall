// LIVE cleanup against ONYX: cancel an open leftover quest through the UI as
// its poster (uiPoster throwaway key). One-off maintenance — run explicitly:
//   LIVE_CANCEL_QUEST=7 npm run test:e2e:live -- cancel.spec.ts

import { expect, test } from "@playwright/test";
import { CHAIN_ID } from "../chain";
import { injectAdena, type FakeAdena } from "../adena";

const QUEST = process.env.LIVE_CANCEL_QUEST;

test("cleanup: cancel an open quest as its poster", async ({ browser }) => {
  test.skip(!QUEST, "set LIVE_CANCEL_QUEST=<quest id>");
  test.setTimeout(5 * 60_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const adena: FakeAdena = await injectAdena(page, "uiPoster", { chainId: CHAIN_ID });

  await page.goto(`/quests/${QUEST}`);
  const pill = page.locator(".quest-topline .pill");
  for (let i = 0; i < 4; i++) {
    try {
      await expect(pill).toHaveText("Open", { timeout: 30_000 });
      break;
    } catch (e) {
      const retry = page.getByRole("button", { name: /Try again/ });
      if (i < 3 && (await retry.count()) > 0) {
        await retry.first().click();
        continue;
      }
      throw e;
    }
  }

  await page.getByRole("button", { name: /Cancel.*refund reward/ }).click();
  const modal = page.locator(".modal");
  await expect(modal.getByRole("heading", { name: "Cancel & refund" })).toBeVisible({
    timeout: 30_000,
  });
  await modal.getByText("I’ve checked the quest and the amount.").click();
  await modal.getByRole("button", { name: "Sign with Adena" }).click();
  await expect(modal.getByRole("heading", { name: "Confirmed on chain" })).toBeVisible({
    timeout: 90_000,
  });
  await modal.getByRole("button", { name: "Done" }).click();
  await expect(pill).toHaveText("Cancelled", { timeout: 60_000 });
  console.log("cancel tx:", JSON.stringify(adena.txs().at(-1)));
  await ctx.close();
});
