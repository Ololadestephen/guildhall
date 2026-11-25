// LIVE screenshot: connected wallet menu open, on the Onyx build at :4175.
//   npm run test:e2e:live -- header-shot.spec.ts

import { expect, test } from "@playwright/test";
import { CHAIN_ID } from "../chain";
import { injectAdena } from "../adena";

const OUT = "../notes/screens/header";

for (const w of [1440, 390]) {
  test(`wallet menu open @${w}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const page = await ctx.newPage();
    await injectAdena(page, "uiPoster", { chainId: CHAIN_ID });
    await page.goto("/about");
    const btn = page.locator(".header .wallet-btn").first();
    const connect = page.getByRole("button", { name: "Connect wallet" }).first();
    await expect(btn.or(connect)).toBeVisible({ timeout: 30_000 });
    if (await connect.isVisible()) await connect.click();
    await expect(btn).toContainText("g1", { timeout: 30_000 });
    await btn.click();
    await expect(page.getByRole("menu", { name: "Wallet" })).toBeVisible();
    await page.screenshot({ path: `${OUT}/wallet-menu-${w}.png` });
    await ctx.close();
  });
}
