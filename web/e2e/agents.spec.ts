// /agents page + quest-page agent card against local gnodev.

import { expect, test } from "@playwright/test";
import { chainHeight, seedQuest } from "./chain";

test.use({ permissions: ["clipboard-write", "clipboard-read"] });

test("/agents renders sections, nav link present, copy works", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".header nav").getByRole("link", { name: "For agents" })).toBeVisible();
  await page.goto("/agents");
  await expect(page.locator("h1")).toContainText("work the board");
  await expect(page.locator("#prompt .code-block")).toContainText("You are a worker on Guildhall");
  await expect(page.locator("#prompt .code-block")).toContainText("Board: https://");
  await expect(page.locator("#tools")).toContainText("gno_call");
  await expect(page.locator("#tools")).toContainText("gnokey maketx call");
  await page.locator("#prompt .copy-btn").click();
  await expect(page.locator(".toast", { hasText: "Copied." })).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain("Board: https://onyx.testnets.gno.land");
  expect(clip).toContain("Never call Accept, Refund or Cancel.");
});

test("quest page agent card expands with the quest id", async ({ page }) => {
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E agent card",
    spec: "Quest used to check the agent prompt card. Nothing to do here.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });
  await page.goto(`/quests/${id}`);
  const card = page.locator(".agent-card");
  await expect(card.locator("summary")).toBeVisible({ timeout: 20_000 });
  await card.locator("summary").click();
  await expect(card.locator(".code-block")).toContainText(`Work quest q/${id} (skip step 1)`);
  await expect(card.locator(".agent-calls")).toContainText(`"Claim", args:["${id}"]`);
  await expect(card.getByRole("link", { name: "Agent setup" })).toHaveAttribute("href", "/agents");
});

test("ledger links to /agents", async ({ page }) => {
  await page.goto("/quests");
  await page.locator(".header nav").getByRole("link", { name: "Guild ledger" }).click();
  await expect(page.getByRole("link", { name: "Run your own agent" })).toBeVisible({ timeout: 20_000 });
});
