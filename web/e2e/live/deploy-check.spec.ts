// Production deploy smoke: routes render + live Onyx data, horizontal-fit.
//   DEPLOY_URL=https://guildhall-beryl.vercel.app npm run test:e2e:live -- deploy-check.spec.ts

import { expect, test } from "@playwright/test";

const BASE = process.env.DEPLOY_URL ?? "https://guildhall-beryl.vercel.app";
const ROUTES = ["/", "/quests", "/quests/3", "/agents", "/about", "/me"];

test.describe("production deploy", () => {
  for (const route of ROUTES) {
    test(`${route} loads and renders`, async ({ page }) => {
      const res = await page.goto(`${BASE}${route}`);
      expect(res?.status()).toBe(200);
      await expect(page.locator("main#main")).toBeVisible({ timeout: 30_000 });
      // app actually rendered (not an empty SPA shell)
      await expect(page.locator("h1, .notice, .page-title").first()).toBeVisible({ timeout: 30_000 });
    });
  }

  test("board shows live Onyx data", async ({ page }) => {
    await page.goto(`${BASE}/quests`);
    await expect(page.locator(".notice").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".pill").first()).toBeVisible();
  });

  test("no horizontal overflow at 390 and 1440", async ({ browser }) => {
    for (const w of [390, 1440]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
      const page = await ctx.newPage();
      for (const route of ROUTES) {
        await page.goto(`${BASE}${route}`);
        await page.waitForSelector("h1, .quest-title, .about-hero", { timeout: 30_000 });
        const m = await page.evaluate(() => ({
          vw: document.documentElement.clientWidth,
          sw: document.documentElement.scrollWidth,
        }));
        expect(m.sw, `${route} @${w}`).toBeLessThanOrEqual(m.vw);
      }
      await ctx.close();
    }
  });
});
