// No horizontal page scroll: every route must fit the viewport at 390 and
// 1440 (the code blocks on /agents and the quest agent card were the first
// offenders — long mono lines inside grid/flex children).

import { expect, test, type Page } from "@playwright/test";
import { addressOf, chainHeight, seedQuest } from "./chain";

async function expectNoHScroll(page: Page, route: string, w: number) {
  const m = await page.evaluate(() => {
    const de = document.documentElement;
    const wide: string[] = [];
    for (const el of document.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.right > de.clientWidth + 1 && r.width > 4) {
        const c = typeof el.className === "string" ? el.className.split(" ")[0] : "";
        wide.push(`${el.tagName}.${c}`);
      }
    }
    return { vw: de.clientWidth, sw: de.scrollWidth, wide: wide.slice(0, 10) };
  });
  expect(m.sw, `${route} @${w}: scrollWidth ${m.sw} > viewport ${m.vw}; culprits: ${m.wide.join(", ")}`).toBeLessThanOrEqual(
    m.vw,
  );
}

test("no horizontal overflow on any route", async ({ browser }) => {
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E overflow check",
    spec: "Quest used for the horizontal-overflow layout test. Nothing to do.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });
  const worker = await addressOf("workerA");
  const routes = ["/", "/quests", `/quests/${id}`, "/post", "/me", `/workers/${worker}`, "/about", "/agents"];

  for (const w of [390, 1440]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, hasTouch: w === 390 });
    const page = await ctx.newPage();
    for (const route of routes) {
      await page.goto(route);
      await page.locator("h1, .quest-title, .about-hero").first().waitFor({ timeout: 30_000 });
      // let lazy content settle, then measure at top and mid-scroll
      await page.waitForTimeout(400);
      await expectNoHScroll(page, route, w);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
      await page.waitForTimeout(150);
      await expectNoHScroll(page, `${route} (mid)`, w);
      // horizontal drag must not reveal a gap (mobile pan)
      if (w === 390) {
        const x0 = await page.evaluate(() => window.scrollX);
        expect(x0, `${route}: scrollX ${x0}`).toBe(0);
      }
    }
    await ctx.close();
  }
});
