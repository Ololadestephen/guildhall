// LIVE screenshots: /agents page + open agent card on the Onyx build (:4175).
//   npm run test:e2e:live -- agents-shot.spec.ts

import { expect, test } from "@playwright/test";

const OUT = "../notes/screens/agents";

for (const w of [1440, 390]) {
  test(`agents page + quest agent card @${w}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/agents");
    await expect(page.locator("h1")).toContainText("work the board", { timeout: 30_000 });
    await page.locator("#prompt").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/agents-${w}.png` });
    // An Open quest on Onyx: quest 8 is Paid now; find any Open one on the board.
    await page.goto("/quests");
    await expect(page.locator(".notice").first()).toBeVisible({ timeout: 30_000 });
    const open = page.locator(".notice", { has: page.locator(".pill.open") }).first();
    if (await open.count()) {
      await open.click();
    } else {
      await page.goto("/quests/9");
    }
    const card = page.locator(".agent-card");
    await expect(card.locator("summary")).toBeVisible({ timeout: 30_000 });
    await card.locator("summary").click();
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/quest-agent-card-${w}.png` });
    await ctx.close();
  });
}
