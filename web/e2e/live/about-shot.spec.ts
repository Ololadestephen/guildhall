// LIVE screenshots: full /about page on the Onyx build (:4175).
//   npm run test:e2e:live -- about-shot.spec.ts

import { expect, test } from "@playwright/test";

const OUT = "../notes/screens/about";

for (const w of [1440, 390]) {
  test(`about full page @${w}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/about");
    await expect(page.locator(".about-hero h1")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#glossary")).toBeVisible();
    await page.screenshot({ path: `${OUT}/about-${w}.png`, fullPage: true });
    await ctx.close();
  });
}
