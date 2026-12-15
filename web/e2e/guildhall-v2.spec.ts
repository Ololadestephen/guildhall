// Guildhall v2 e2e against local gnodev (chain "dev"): slots and contest
// quests through the real UI + injected window.adena signers.
// Serial: one chain, shared board.

import { expect, test, type Page } from "@playwright/test";
import { addressOf, advanceToHeight, balanceOf, chainHeight, questJson, seedQuest } from "./chain";
import { injectAdena } from "./adena";

async function openQuest(page: Page, id: number) {
  await page.goto(`/quests/${id}`);
  await expect(page.locator(".quest-topline .pill")).toBeVisible({ timeout: 20_000 });
}

async function signAndConfirm(page: Page, { ack = false }: { ack?: boolean } = {}) {
  const modal = page.locator(".modal");
  if (ack) {
    await modal.getByText("I’ve checked the quest and the amount.").click();
  }
  await modal.getByRole("button", { name: "Sign with Adena" }).click();
  await expect(modal.getByRole("heading", { name: "Confirmed on chain" })).toBeVisible({
    timeout: 30_000,
  });
  await modal.getByRole("button", { name: "Done" }).click();
}

async function workerClaimAndSubmit(page: Page, id: number, proof: string) {
  await openQuest(page, id);
  await page.locator(".action-area").getByRole("button", { name: "Claim a slot" }).click();
  await signAndConfirm(page);
  // A worker holding a claimed slot sees the Submit form directly.
  await expect(page.locator("#proof-form")).toBeVisible({ timeout: 20_000 });
  await page.locator("#proof-url").fill(proof);
  await page.locator("#proof-note").fill("e2e work");
  await page.getByRole("button", { name: "Submit proof" }).click();
  await signAndConfirm(page);
}

async function workerEnter(page: Page, id: number, proof: string) {
  await openQuest(page, id);
  // The entry form is hidden until the primary button is clicked.
  await expect(page.locator("#proof-form")).toHaveCount(0);
  await page
    .locator(".action-area")
    .getByRole("button", { name: /Enter this contest/ })
    .click();
  await expect(page.locator("#proof-form")).toBeVisible({ timeout: 10_000 });
  await page.locator("#proof-url").fill(proof);
  await page.locator("#proof-note").fill("e2e entry");
  await page.getByRole("button", { name: "File your entry" }).click();
  await signAndConfirm(page);
}

test.describe.configure({ mode: "serial" });

test("(a) slots: two workers claim+submit; poster accepts one, rejects the other", async ({
  browser,
}) => {
  // Post a 2-slot quest through the UI (kind toggle default = slots).
  const ctxP = await browser.newContext();
  const poster = await ctxP.newPage();
  await injectAdena(poster, "poster");
  await poster.goto("/post");
  await expect(poster.locator(".cost-summary")).toContainText("GNOT", { timeout: 15_000 });
  await poster.getByRole("radio", { name: /Several workers/ }).click();
  await poster.locator("#post-title").fill("E2E two-slot quest");
  await poster
    .locator("#post-desc")
    .fill("Two workers take a slot each; one gets accepted, the other rejected with a reason.");
  await poster.locator("#post-reward").fill("10");
  await poster.locator("#post-slots").fill("2");
  // Timing presets resolve to block counts at the observed block time.
  await poster
    .getByRole("radiogroup", { name: "Review window" })
    .getByRole("radio", { name: "3 days" })
    .click();
  await poster
    .getByRole("radiogroup", { name: "Claim lease" })
    .getByRole("radio", { name: "6 hours" })
    .click();
  await poster
    .getByRole("radiogroup", { name: "Quest deadline" })
    .getByRole("radio", { name: "14 days" })
    .click();
  const leaseBlocks = Number(
    /· ([\d,]+) blocks/.exec((await poster.locator("#post-lease-help").innerText()))![1].replace(
      /,/g,
      "",
    ),
  );
  const reviewBlocks = Number(
    /· ([\d,]+) blocks/.exec((await poster.locator("#post-review-help").innerText()))![1].replace(
      /,/g,
      "",
    ),
  );
  const deadlineBlock = Number(
    /· block ([\d,]+)/.exec((await poster.locator("#post-deadline-help").innerText()))![1].replace(
      /,/g,
      "",
    ),
  );
  await poster.locator("#post-ack").click();
  await poster.getByRole("button", { name: /Post quest/ }).click();
  const modal = poster.locator(".modal");
  await modal.getByText("I’ve checked the quest and the amount.").click();
  await modal.getByRole("button", { name: "Sign with Adena" }).click();
  await poster.waitForURL(/\/quests\/\d+/, { timeout: 30_000 });
  const id = Number(/\/quests\/(\d+)/.exec(poster.url())![1]);
  await expect(poster.locator(".kind-badge.slots")).toHaveText("2 SLOTS");
  // The presets landed on chain as the quest's timing args.
  const posted = await questJson(id);
  expect(Number(posted?.lease)).toBe(leaseBlocks);
  expect(Number(posted?.review)).toBe(reviewBlocks);
  expect(Math.abs(Number(posted?.deadline) - deadlineBlock)).toBeLessThanOrEqual(20);
  await expect(poster.locator(".reward-panel")).toContainText("5");

  // Two workers claim + submit through the UI.
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const workerA = await ctxA.newPage();
  const workerB = await ctxB.newPage();
  await injectAdena(workerA, "workerA");
  await injectAdena(workerB, "workerB");
  await workerClaimAndSubmit(workerA, id, "https://example.com/slot-one");
  await workerClaimAndSubmit(workerB, id, "https://example.com/slot-two");

  const addrA = await addressOf("workerA");
  const before = await balanceOf(addrA);

  // Poster: accept slot 1, reject slot 2 with a reason.
  await openQuest(poster, id);
  const slotRows = poster.locator(".slot-row");
  await expect(slotRows).toHaveCount(2);
  await slotRows.nth(0).getByRole("button", { name: /Accept & pay/ }).click();
  await signAndConfirm(poster, { ack: true });
  await slotRows.nth(1).getByRole("button", { name: "Reject" }).click();
  await poster.locator(".modal").locator("#reject-reason").fill("Proof link is a placeholder.");
  await poster.locator(".modal").getByRole("button", { name: "Sign with Adena" }).click();
  await expect(
    poster.locator(".modal").getByRole("heading", { name: "Confirmed on chain" }),
  ).toBeVisible({ timeout: 30_000 });
  await poster.locator(".modal").getByRole("button", { name: "Done" }).click();

  // Slot 1 paid (workerA +5 GNOT share), slot 2 reopened as free.
  await expect(poster.locator(".slot-row").nth(0).locator(".pill")).toHaveText("Paid", {
    timeout: 15_000,
  });
  await expect(poster.locator(".slot-row").nth(1).locator(".pill")).toHaveText("Open", {
    timeout: 15_000,
  });
  const after = await balanceOf(addrA);
  expect(after - before).toBeGreaterThanOrEqual(5_000_000n);
  expect(after - before).toBeLessThanOrEqual(5_000_000n + 1n);

  await ctxA.close();
  await ctxB.close();
  await ctxP.close();
});

test("(b) contest: two entries, disqualify one, award the other", async ({ browser }) => {
  // Post the contest through the UI (kind toggle).
  const ctxP = await browser.newContext();
  const poster = await ctxP.newPage();
  await injectAdena(poster, "poster");
  const h = await chainHeight();
  await poster.goto("/post");
  await expect(poster.locator(".cost-summary")).toContainText("GNOT", { timeout: 15_000 });
  await poster.getByRole("radio", { name: /^Contest/ }).click();
  await poster.locator("#post-title").fill("E2E contest quest");
  await poster
    .locator("#post-desc")
    .fill("Two entries come in; one is disqualified, the other takes the reward.");
  await poster.locator("#post-reward").fill("7");
  await poster.locator("#post-entries").fill("3");
  // Judging opens at the deadline — move the chain there, so a short custom block.
  await poster
    .getByRole("radiogroup", { name: "Quest deadline" })
    .getByRole("radio", { name: "Custom" })
    .click();
  await poster.locator("#post-deadline").fill(String(h + 300));
  await poster.locator("#post-ack").click();
  await poster.getByRole("button", { name: /Post quest/ }).click();
  const modal = poster.locator(".modal");
  await modal.getByText("I’ve checked the quest and the amount.").click();
  await modal.getByRole("button", { name: "Sign with Adena" }).click();
  await poster.waitForURL(/\/quests\/\d+/, { timeout: 30_000 });
  const id = Number(/\/quests\/(\d+)/.exec(poster.url())![1]);
  await expect(poster.locator(".kind-badge.contest")).toHaveText("CONTEST");

  // Two entrants file through the UI.
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const workerA = await ctxA.newPage();
  const workerB = await ctxB.newPage();
  await injectAdena(workerA, "workerA");
  await injectAdena(workerB, "workerB");
  await workerEnter(workerA, id, "https://example.com/entry-a");
  await workerEnter(workerB, id, "https://example.com/entry-b");

  const addrB = await addressOf("workerB");
  const before = await balanceOf(addrB);

  // Judging opens at the deadline — move the chain there.
  await advanceToHeight(h + 300);

  // Poster: disqualify entry 1, award entry 2.
  await openQuest(poster, id);
  await expect(poster.locator(".quest-topline .pill")).toHaveText("Judging", { timeout: 15_000 });
  const rows = poster.locator(".slot-row");
  await expect(rows).toHaveCount(2);
  await rows.nth(0).getByRole("button", { name: "Disqualify" }).click();
  await poster.locator(".modal").locator("#reject-reason").fill("Does not meet the brief.");
  await poster.locator(".modal").getByRole("button", { name: "Sign with Adena" }).click();
  await expect(
    poster.locator(".modal").getByRole("heading", { name: "Confirmed on chain" }),
  ).toBeVisible({ timeout: 30_000 });
  await poster.locator(".modal").getByRole("button", { name: "Done" }).click();
  await expect(rows.nth(0).locator(".pill")).toHaveText("Disqualified", { timeout: 15_000 });

  await rows.nth(1).getByRole("button", { name: /Award the reward/ }).click();
  await signAndConfirm(poster, { ack: true });
  await expect(poster.locator(".quest-topline .pill")).toHaveText("Awarded", { timeout: 15_000 });
  await expect(rows.nth(1).locator(".pill")).toHaveText("Winner");

  const after = await balanceOf(addrB);
  expect(after - before).toBeGreaterThanOrEqual(7_000_000n);

  await ctxA.close();
  await ctxB.close();
  await ctxP.close();
});

test("(c) board shows kind badges + occupancy; legacy page keeps v1 actions", async ({ page }) => {
  // Board: the quests posted above carry kind badges and occupancy.
  await page.goto("/quests?status=all");
  await expect(page.locator(".notice-grid .kind-badge.slots").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator(".notice-grid .kind-badge.contest").first()).toBeVisible();
  await expect(page.locator(".notice-grid").first()).toContainText("slots open");
  await expect(page.locator(".notice-grid").first()).toContainText("entries");

  // Quest activity rows render on both kinds once the section is in view
  // (full-page screenshots can show the section empty — this proves the
  // real scroll path reveals the AnimatedList items).
  for (const kind of ["slots", "contest"]) {
    const href = await page
      .locator(`.notice-card:has(.kind-badge.${kind})`)
      .first()
      .getAttribute("href");
    await page.goto(href!);
    await expect(page.locator(".quest-topline .pill")).toBeVisible({ timeout: 20_000 });
    await page.locator(".activity").scrollIntoViewIfNeeded();
    await expect(page.locator(".activity-row").first()).toBeVisible({ timeout: 10_000 });

    // Tidied layout: no connect banner, friendly breadcrumb, slim sidebar.
    await expect(page.locator(".banner")).toHaveCount(0);
    await expect(page.locator(".breadcrumb")).toContainText("Quest #");
    const panel = page.locator(".reward-panel");
    await expect(panel).not.toContainText("Network");
    await expect(panel).not.toContainText("Status");

    // Disconnected viewer: the primary button opens the connect dialog.
    const area = page.locator(".action-area");
    const primary = area
      .getByRole("button", { name: kind === "slots" ? /Claim a slot/ : /Enter this contest/ })
      .first();
    if (await primary.count()) {
      await primary.click();
      await expect(page.locator(".modal").getByRole("heading")).toBeVisible({ timeout: 10_000 });
      await page.getByRole("button", { name: "Keep browsing" }).click();
      await expect(page.locator(".modal")).toHaveCount(0);
      // The entry/claim form stays hidden for a disconnected viewer.
      await expect(page.locator("#proof-form")).toHaveCount(0);
    }

    await page.goBack();
    await expect(page.locator(".notice-grid").first()).toBeVisible({ timeout: 20_000 });
  }

  // Legacy v1 page still renders and offers the v1 actions.
  const h = await chainHeight();
  const lid = await seedQuest("poster", {
    title: "E2E legacy render",
    spec: "A v1 quest to confirm the legacy page and actions still work.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });
  await injectAdena(page, "poster");
  await page.goto(`/v1/quests/${lid}`);
  await expect(page.locator(".quest-topline .pill")).toHaveText("Open", { timeout: 20_000 });
  await expect(page.locator(".kind-badge")).toContainText("LEGACY V1");
  await expect(page.getByRole("button", { name: "Cancel & refund reward" })).toBeVisible();

  // Board legacy section links to the v1 route.
  await page.goto("/quests");
  const legacy = page.locator(".legacy-board");
  await expect(legacy.locator("summary")).toContainText("v1", { timeout: 20_000 });
  await legacy.locator("summary").click();
  await expect(legacy.getByRole("link").first()).toHaveAttribute("href", /\/v1\/quests\/\d+/);
});

test("(d) post page: kind cards, timing presets and the merged sidebar", async ({ page }) => {
  await page.goto("/post");
  await expect(page.locator(".cost-summary")).toBeVisible({ timeout: 15_000 });

  // No wallet banner — the submit button carries the connect prompt.
  await expect(page.locator(".banner")).toHaveCount(0);

  // Kind cards switch the reward section's second field.
  await expect(page.locator("#post-slots")).toBeVisible();
  await expect(page.locator("#post-entries")).toHaveCount(0);
  await page.getByRole("radio", { name: /^Contest/ }).click();
  await expect(page.locator("#post-entries")).toBeVisible();
  await expect(page.locator("#post-slots")).toHaveCount(0);
  await page.getByRole("radio", { name: /Several workers/ }).click();
  await expect(page.locator("#post-slots")).toBeVisible();

  // Defaults land on preset chips: review 1 day, lease 6 hours, deadline 7 days.
  await expect(
    page
      .getByRole("radiogroup", { name: "Review window" })
      .getByRole("radio", { name: "1 day" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    page
      .getByRole("radiogroup", { name: "Claim lease" })
      .getByRole("radio", { name: "6 hours" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    page
      .getByRole("radiogroup", { name: "Quest deadline" })
      .getByRole("radio", { name: "7 days" }),
  ).toHaveAttribute("aria-checked", "true");

  // Custom reveals the blocks input for a timing field.
  const deadline = page.getByRole("radiogroup", { name: "Quest deadline" });
  await expect(page.locator("#post-deadline")).toHaveCount(0);
  await deadline.getByRole("radio", { name: "Custom" }).click();
  await expect(page.locator("#post-deadline")).toBeVisible();
  await deadline.getByRole("radio", { name: "7 days" }).click();
  await expect(page.locator("#post-deadline")).toHaveCount(0);
  await expect(page.locator("#post-deadline-help")).toContainText("block ");

  // The 0.1 GNOT minimum blocks posting on both kinds: a submit attempt
  // stays on the page and shows the inline error. (Title and brief are
  // required by the browser, so fill them to reach the submit handler.)
  await page.locator("#post-title").fill("Minimum reward probe");
  await page.locator("#post-desc").fill("A brief long enough to satisfy the forty character minimum.");
  await page.locator("#post-reward").fill("0.05");
  await page.locator("button[type=submit]").click();
  await expect(page.locator("#post-reward-err")).toContainText("Each slot must pay at least 0.1 GNOT");
  await page.getByRole("radio", { name: /^Contest/ }).click();
  await page.locator("button[type=submit]").click();
  await expect(page.locator("#post-reward-err")).toContainText("The contest reward must be at least 0.1 GNOT");
  await page.locator("#post-reward").fill("0.1");
  await expect(page.locator("#post-reward-err")).toHaveCount(0);
  await page.getByRole("radio", { name: /Several workers/ }).click();

  // At 390px the merged preview card sits below the form.
  await page.setViewportSize({ width: 390, height: 900 });
  const formY = (await page.locator(".post-form").boundingBox())!.y;
  const sideY = (await page.locator(".post-preview").boundingBox())!.y;
  expect(sideY).toBeGreaterThan(formY);
  await expect(page.locator(".post-sidecard")).toBeVisible();
});

test("(e) skip link only appears on keyboard focus", async ({ page }) => {
  await page.goto("/quests");
  const href = await page.locator(".notice-card").first().getAttribute("href");
  await page.goto(href!);
  await expect(page.locator(".quest-topline .pill")).toBeVisible({ timeout: 20_000 });

  // Off-screen on a fresh load — a mouse click must not reveal it.
  await expect(page.locator(".skip")).not.toBeInViewport();
  await page.locator(".quest-title h1").click();
  await expect(page.locator(".skip")).not.toBeInViewport();

  // Fresh keyboard focus from the page start lands on it and reveals it.
  await page.reload();
  await expect(page.locator(".quest-topline .pill")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip")).toBeInViewport();

  // Clicking with the mouse moves focus off it again.
  await page.locator(".quest-title h1").click();
  await expect(page.locator(".skip")).not.toBeInViewport();
});
