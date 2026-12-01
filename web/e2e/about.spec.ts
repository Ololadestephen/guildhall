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

test("chrome: header drops About, footer columns land on About sections", async ({ page }) => {
  await page.goto("/quests");
  await expect(page.locator(".board-count, .notice-card").first()).toBeVisible({
    timeout: 20_000,
  });

  // Desktop nav keeps three links; About lives in the footer now.
  const nav = page.locator('.header nav[aria-label="Main navigation"]');
  await expect(nav.getByRole("link")).toHaveCount(3);
  await expect(nav.getByRole("link", { name: "About" })).toHaveCount(0);

  // Shared footer columns on a standard page.
  const footer = page.locator("footer");
  await expect(footer.locator(".footer-col")).toHaveCount(3);
  await expect(footer.locator(".footer-col .eyebrow")).toHaveText(["Work", "Learn", "On chain"]);

  // Hash links land on the right About sections after a route change.
  await footer.getByRole("link", { name: "How payout works" }).click();
  await expect(page).toHaveURL(/\/about#money$/);
  await expect(page.locator("#money")).toBeInViewport({ timeout: 15_000 });
  await footer.getByRole("link", { name: "FAQ" }).click();
  await expect(page).toHaveURL(/\/about#questions$/);
  await expect(page.locator("#questions")).toBeInViewport({ timeout: 15_000 });
});

test("chrome: landing shows the same footer; mobile menu drops About", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 20_000 });

  // The cloud footer shares the column structure.
  const footer = page.locator("footer.cloud-footer");
  await expect(footer.locator(".footer-col")).toHaveCount(3);
  await expect(footer.locator(".footer-col .eyebrow")).toHaveText(["Work", "Learn", "On chain"]);

  // Mobile menu: four links, no About.
  await page.locator(".menu-btn").click();
  const mnav = page.locator(".mobile-nav");
  await expect(mnav.locator("a")).toHaveCount(4);
  await expect(mnav.getByRole("link", { name: /About/ })).toHaveCount(0);
});
