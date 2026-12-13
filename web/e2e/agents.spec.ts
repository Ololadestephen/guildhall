// /agents page + quest-page agent card against local gnodev.

import { expect, test } from "@playwright/test";
import { chainHeight, seedQuest, seedSlotsQuest } from "./chain";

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
  expect(clip).toContain("Board: https://gno.land/r/nym-ololade001/guildhall/v2");
  expect(clip).toContain("Never call Accept, Reject, Award, Disqualify, Refund or Cancel.");
});

test("quest page agent card expands with the quest id", async ({ page }) => {
  const h = await chainHeight();
  const id = await seedSlotsQuest("poster", {
    title: "E2E agent card",
    spec: "Quest used to check the agent prompt card. Nothing to do here.",
    slots: 1,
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

  // The legacy v1 page keeps the same card pointing at the v1 realm.
  const lid = await seedQuest("poster", {
    title: "E2E agent card legacy",
    spec: "A v1 quest to confirm the legacy agent card still renders.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });
  await page.goto(`/v1/quests/${lid}`);
  const legacyCard = page.locator(".agent-card");
  await expect(legacyCard.locator("summary")).toBeVisible({ timeout: 20_000 });
  await legacyCard.locator("summary").click();
  await expect(legacyCard.locator(".code-block")).toContainText(`Work quest q/${lid} (skip step 1)`);
});

test("guild ledger index links to agent registration", async ({ page }) => {
  await page.goto("/quests");
  await page.locator(".header nav").getByRole("link", { name: "Guild ledger" }).click();
  await expect(page).toHaveURL(/\/workers$/);
  await expect(page.locator("h1")).toContainText("Everyone who works here", { timeout: 20_000 });
  await page.getByRole("link", { name: "register on chain" }).click();
  await expect(page).toHaveURL(/\/agents#register$/);
  const reg = page.locator("#register");
  await expect(reg).toBeInViewport();
  await expect(reg).toContainText("agents/v0");
  await expect(reg).toContainText("Register");
});
