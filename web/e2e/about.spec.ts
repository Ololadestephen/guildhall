// /about page: in-page nav must target real sections and scroll to them.

import { expect, test } from "@playwright/test";

test("about nav links hit existing sections and scroll", async ({ page }) => {
  await page.goto("/about");
  await expect(page.locator(".about-hero h1")).toBeVisible({ timeout: 20_000 });
  const nav = page.locator(".about-nav");
  const hrefs = await nav.locator("a").evaluateAll((els) =>
    els.map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? ""),
  );
  expect(hrefs.length).toBeGreaterThanOrEqual(15);
  for (const href of hrefs) {
    expect(href).toMatch(/^#/);
    const id = href.slice(1);
    await expect(page.locator(`#${id}`), `section ${id} exists`).toHaveCount(1);
  }
  // Click through a few: each must scroll its section to the viewport top.
  for (const href of ["#lifecycle", "#money", "#glossary"]) {
    await nav.locator(`a[href="${href}"]`).click();
    const id = href.slice(1);
    await expect
      .poll(async () => {
        const top = await page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);
        return top;
      })
      .toBeLessThan(300);
  }
});
