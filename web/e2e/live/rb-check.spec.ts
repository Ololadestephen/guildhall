import { test, expect } from "@playwright/test";
test("activity rows reveal on scroll", async ({ page }) => {
  await page.goto("http://localhost:4175/quests/9", { waitUntil: "networkidle" });
  await page.locator(".activity").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  const rows = await page.locator(".activity .activity-row").count();
  const vis = await page.locator(".activity .animated-list__item").evaluateAll(
    (els) => els.filter((el) => getComputedStyle(el).opacity === "1").length,
  );
  console.log("activity rows:", rows, "visible items:", vis);
  expect(vis).toBe(rows);
});
