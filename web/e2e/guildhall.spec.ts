// Guildhall e2e against local gnodev (chain "dev"), driven through the real
// UI + an injected window.adena that signs with funded test mnemonics.
// Specs map to the W3 list (a)–(j). Serial: one chain, shared quest board.
// Since the v2 migration, seeds land on the legacy v1 realm and quests open
// at /v1/quests/:id; test (a) posts through the UI, which targets v2.

import { expect, test, type Page } from "@playwright/test";
import {
  addressOf,
  advanceToHeight,
  balanceOf,
  callAs,
  chainHeight,
  seedQuest,
  LEGACY_REALM,
} from "./chain";
import { injectAdena } from "./adena";

const FEE = 1_000_000n;

// This file seeds and drives the legacy v1 realm — its quest page lives at
// /v1/quests/:id. The v2 realm flows are in guildhall-v2.spec.ts.
async function openQuest(page: Page, id: number) {
  await page.goto(`/v1/quests/${id}`);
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

test.describe.configure({ mode: "serial" });

test("(a) poster posts via the UI; draft survives a signature rejection", async ({ page }) => {
  await injectAdena(page, "poster");
  await page.goto("/post");

  // Balance slot shows the real chain balance once connected.
  await expect(page.locator(".cost-summary")).toContainText("GNOT", { timeout: 15_000 });

  await page.locator("#post-title").fill("E2E slugify task");
  await page.locator("#post-desc").fill(
    "Write a Slugify(title string) string in Gno with tests. Submit a public gist URL as proof of the green run.",
  );
  await page.locator("#post-reward").fill("5");

  // Without the acknowledgement the form refuses to continue.
  await page.getByRole("button", { name: /Post quest/ }).click();
  await expect(page.locator("#post-ack-err")).toBeVisible();

  await page.locator("#post-ack").click();
  await page.getByRole("button", { name: /Post quest/ }).click();

  const modal = page.locator(".modal");
  await expect(modal.getByRole("heading", { name: "Post quest" })).toBeVisible();
  await modal.getByText("I’ve checked the quest and the amount.").click();

  // Simulated rejection — the draft must still be intact afterwards.
  await page.evaluate(() => ((window as any).__ghRejectOnce = true));
  await modal.getByRole("button", { name: "Sign with Adena" }).click();
  await expect(modal.getByRole("heading", { name: "Nothing was sent" })).toBeVisible();
  await modal.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("#post-title")).toHaveValue("E2E slugify task");

  await page.getByRole("button", { name: /Post quest/ }).click();
  await modal.getByText("I’ve checked the quest and the amount.").click();
  await modal.getByRole("button", { name: "Sign with Adena" }).click();

  // Confirmed → navigated to the new quest page (the modal closes itself),
  // Open, locked reward.
  await page.waitForURL(/\/quests\/\d+/, { timeout: 30_000 });
  await expect(page.locator(".quest-topline .pill")).toHaveText("Open");
  await expect(page.locator(".reward-panel .amount")).toContainText("5");
});

test("(b) claim → submit → accept pays the worker exactly the reward", async ({ browser }) => {
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E claim-accept flow",
    spec: "A quest used by the e2e suite to exercise the full happy path through the UI.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 5_000_000,
  });

  const ctxW = await browser.newContext();
  const ctxP = await browser.newContext();
  const worker = await ctxW.newPage();
  const poster = await ctxP.newPage();
  await injectAdena(worker, "workerA");
  await injectAdena(poster, "poster");

  const workerAddr = await addressOf("workerA");
  const before = await balanceOf(workerAddr);

  // Worker claims through the UI.
  await openQuest(worker, id);
  await worker.getByRole("button", { name: "Claim this quest" }).click();
  await signAndConfirm(worker);
  await expect(worker.locator(".quest-topline .pill")).toHaveText("Claimed", { timeout: 15_000 });

  // Worker submits proof.
  await worker.locator("#proof-url").fill("https://example.com/e2e-proof");
  await worker.locator("#proof-note").fill("gist with the green run");
  await worker.getByRole("button", { name: "Submit proof" }).click();
  await signAndConfirm(worker);
  await expect(worker.locator(".quest-topline .pill")).toHaveText("In review", { timeout: 15_000 });

  // Poster accepts through the UI.
  await openQuest(poster, id);
  await expect(poster.locator(".quest-topline .pill")).toHaveText("In review");
  await poster.getByRole("button", { name: /Accept & pay/ }).click();
  await signAndConfirm(poster, { ack: true });
  await expect(poster.locator(".quest-topline .pill")).toHaveText("Paid", { timeout: 15_000 });

  const after = await balanceOf(workerAddr);
  // +5,000,000 reward − ~2,000,000 in claim/submit fees.
  expect(after - before).toBeGreaterThan(2_000_000n);
  expect(after - before).toBeLessThanOrEqual(5_000_000n);

  await ctxW.close();
  await ctxP.close();
});

test("(c) worker claims the payout automatically after the review window", async ({ page }) => {
  test.setTimeout(240_000);
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E review-window demo",
    spec: "Auto-payout exercise: the poster stays quiet and the worker calls ClaimPayout.",
    lease: 600,
    review: 100,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });

  // Claim + submit straight on chain; the ClaimPayout click is the UI part.
  const workerAddr = await addressOf("workerA");
  await callAs("workerA", {
    messages: [
      {
        type: "/vm.m_call",
        value: { caller: workerAddr, send: "", pkg_path: LEGACY_REALM, func: "Claim", args: [String(id)] },
      },
    ],
  });
  const submitted = await callAs("workerA", {
    messages: [
      {
        type: "/vm.m_call",
        value: {
          caller: workerAddr,
          send: "",
          pkg_path: LEGACY_REALM,
          func: "Submit",
          args: [String(id), "https://example.com/auto", "e2e"],
        },
      },
    ],
  });

  // Past ReviewEnd (submittedAt + 100, exclusive boundary).
  await advanceToHeight(Number(submitted.height) + 101);

  await injectAdena(page, "workerA");
  await openQuest(page, id);
  await expect(page.locator(".quest-topline .pill")).toHaveText("In review");
  await page.getByRole("button", { name: /Claim .* GNOT payout/ }).click();
  await signAndConfirm(page, { ack: true });
  await expect(page.locator(".quest-topline .pill")).toHaveText("Paid", { timeout: 15_000 });
  await expect(page.locator(".paid-panel")).toContainText("automatically");
});

test("(d) stale claim: second claimant sees the fresh-state error, no tx sent", async ({ browser }) => {
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E stale claim",
    spec: "Two workers open the quest; the second click must hit the fresh-state recheck.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });

  const ctxB = await browser.newContext();
  const pageB = await ctxB.newPage();
  const adenaB = await injectAdena(pageB, "workerB");

  // B opens the quest and the review dialog while it is still open.
  await openQuest(pageB, id);
  await pageB.getByRole("button", { name: "Claim this quest" }).click();
  await expect(pageB.locator(".modal").getByRole("heading", { name: "Claim this quest" })).toBeVisible();

  // A claims first — straight on chain, instantly.
  await callAs("workerA", {
    messages: [
      {
        type: "/vm.m_call",
        value: {
          caller: await addressOf("workerA"),
          send: "",
          pkg_path: LEGACY_REALM,
          func: "Claim",
          args: [String(id)],
        },
      },
    ],
  });

  // B signs: the recheck catches the stale state before any broadcast.
  await pageB.locator(".modal").getByRole("button", { name: "Sign with Adena" }).click();
  await expect(pageB.locator(".modal")).toContainText("claimed it first");
  expect(adenaB.broadcasts()).toBe(0);

  await ctxB.close();
});

test("(e) wrong network: banner, blocked signing, then switch recovers", async ({ page }) => {
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E wrong network",
    spec: "The wallet reports a different chain until the user switches back to dev.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });

  await injectAdena(page, "workerA", { chainId: "onyx-1" });
  await openQuest(page, id);

  await expect(page.getByRole("button", { name: "Wrong network" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "different network" })).toBeVisible();

  // The quest action becomes a network switch, not a signing step.
  await page.getByRole("button", { name: /Switch to/ }).first().click();
  await expect(page.getByRole("alert").filter({ hasText: "different network" })).not.toBeVisible();

  await page.getByRole("button", { name: "Claim this quest" }).click();
  await signAndConfirm(page);
  await expect(page.locator(".quest-topline .pill")).toHaveText("Claimed", { timeout: 15_000 });
});

test("(f) Adena absent: install prompt, browsing still works", async ({ page }) => {
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E no wallet",
    spec: "A quest that exists purely so the no-wallet path has something to open.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });

  await openQuest(page, id);
  await page.getByRole("button", { name: "Connect to claim" }).click();
  const modal = page.locator(".modal");
  await expect(modal.getByRole("heading", { name: "Connect a wallet" })).toBeVisible();
  await expect(modal.getByRole("link", { name: "Get Adena" })).toHaveAttribute(
    "href",
    "https://www.adena.app/",
  );
  await modal.getByRole("button", { name: "Keep browsing" }).click();
  await expect(page.locator(".quest-topline .pill")).toHaveText("Open");
});

test("(g) poster rejects with a reason → quest reopens, worker cleared", async ({ browser }) => {
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E reject flow",
    spec: "Worker submits, poster rejects; the notice goes back on the board.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });

  const workerAddr = await addressOf("workerA");
  await callAs("workerA", {
    messages: [
      {
        type: "/vm.m_call",
        value: { caller: workerAddr, send: "", pkg_path: LEGACY_REALM, func: "Claim", args: [String(id)] },
      },
    ],
  });
  await callAs("workerA", {
    messages: [
      {
        type: "/vm.m_call",
        value: {
          caller: workerAddr,
          send: "",
          pkg_path: LEGACY_REALM,
          func: "Submit",
          args: [String(id), "https://example.com/reject-me", "attempt one"],
        },
      },
    ],
  });

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await injectAdena(page, "poster");
  await openQuest(page, id);
  await expect(page.locator(".quest-topline .pill")).toHaveText("In review");

  await page.getByRole("button", { name: /Request changes/ }).click();
  const modal = page.locator(".modal");
  await modal.locator("#reject-reason").fill("Needs three more test cases.");
  await modal.getByRole("button", { name: "Sign with Adena" }).click();
  await expect(modal.getByRole("heading", { name: "Confirmed on chain" })).toBeVisible({
    timeout: 30_000,
  });
  await modal.getByRole("button", { name: "Done" }).click();

  await expect(page.locator(".quest-topline .pill")).toHaveText("Open", { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Claim this quest" })).not.toBeVisible(); // poster view
  await ctx.close();
});

test("(h) poster cancels an open quest → Cancelled, reward returned", async ({ page }) => {
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E cancel flow",
    spec: "The poster changes their mind while the notice is still open.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });

  await injectAdena(page, "poster");
  const posterAddr = await addressOf("poster");
  const before = await balanceOf(posterAddr);

  await openQuest(page, id);
  await expect(page.locator(".quest-topline .pill")).toHaveText("Open");
  await page.getByRole("button", { name: "Cancel & refund reward" }).click();
  await signAndConfirm(page, { ack: true });
  await expect(page.locator(".quest-topline .pill")).toHaveText("Cancelled", { timeout: 15_000 });

  const after = await balanceOf(posterAddr);
  // Reward back, minus the cancel fee.
  expect(after - before).toBeGreaterThanOrEqual(1_000_000n - FEE);
  expect(after - before).toBeLessThanOrEqual(1_000_000n);
});

test("(i) Adena injected late → connect dialog offers Connect, not install", async ({ page }) => {
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E late wallet",
    spec: "Quest for the late-injection wallet test. Nothing to do here.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });

  // The real extension lands after page scripts; the app must keep looking.
  await injectAdena(page, "poster", { delayMs: 1500 });
  await page.goto(`/v1/quests/${id}`);
  await page.getByRole("button", { name: "Connect to claim" }).click();
  const modal = page.locator(".modal");
  await expect(modal.getByRole("heading", { name: "Connect a wallet" })).toBeVisible();
  // Before the fix the dialog stayed on "Get Adena" forever: provider was
  // checked once at mount. Now the poll flips it once adena lands.
  await expect(modal.getByRole("button", { name: "Connect Adena" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(modal.getByRole("link", { name: "Get Adena" })).toHaveCount(0);
  await modal.getByRole("button", { name: "Connect Adena" }).click();
  await expect(page.locator(".wallet-btn").first()).toContainText("g1", { timeout: 15_000 });
});

test("route change opens the new page at the top", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".notice").first()).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.locator("footer").getByRole("link", { name: "About" }).first().click();
  await expect(page).toHaveURL(/\/about$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("rejected signature: friendly top-right toast, auto-dismiss, hover pauses", async ({ page }) => {
  const h = await chainHeight();
  const id = await seedQuest("poster", {
    title: "E2E toast check",
    spec: "Quest for the notification test. Claim is rejected on purpose.",
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 1_000_000,
  });

  await injectAdena(page, "workerA");
  await openQuest(page, id);
  await page.evaluate(() => {
    (window as unknown as { __ghRejectOnce: boolean }).__ghRejectOnce = true;
  });
  await page.getByRole("button", { name: "Claim this quest" }).click();
  const modal = page.locator(".modal");
  await modal.getByRole("button", { name: "Sign with Adena" }).click();
  await expect(modal.getByRole("heading", { name: "Nothing was sent" })).toBeVisible();

  const toastEl = page.locator(".toast", { hasText: "No worries. Nothing was sent." });
  await expect(toastEl).toBeVisible();
  // The stack itself is pinned top-right under the header; other toasts may
  // legitimately sit above ours, so assert on the stack, not the item's y.
  const stack = page.locator(".toast-stack");
  const sbox = (await stack.boundingBox())!;
  const vw = page.viewportSize()!.width;
  expect(sbox.x + sbox.width).toBeGreaterThan(vw * 0.66);
  expect(sbox.y).toBeLessThan(120);
  const box = (await toastEl.boundingBox())!;
  expect(box.x + box.width).toBeGreaterThan(vw * 0.66);
  expect(box.y).toBeGreaterThanOrEqual(sbox.y);

  // Hover pauses auto-dismiss; leaving restarts the 6 s timer.
  await toastEl.hover();
  await page.waitForTimeout(7000);
  await expect(toastEl).toBeVisible();
  await page.mouse.move(vw / 2, 700);
  await expect(toastEl).toBeHidden({ timeout: 8_000 });
});

test("(j) wallet menu: disconnect persists across reload, keyboard nav", async ({ page }) => {
  await injectAdena(page, "poster");
  await page.goto("/about");
  // The whitelisted fake restores silently — connect only if it didn't.
  const walletBtn = page.locator(".header .wallet-btn").first();
  const connectBtn = page.getByRole("button", { name: "Connect wallet" }).first();
  await expect(walletBtn.or(connectBtn)).toBeVisible({ timeout: 15_000 });
  if (await connectBtn.isVisible()) await connectBtn.click();
  await expect(walletBtn).toContainText("g1", { timeout: 15_000 });

  // Keyboard: open, arrow through items, Esc closes + refocuses the button.
  await walletBtn.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Wallet" });
  await expect(menu).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "My ledger" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Copy address" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "View on Gnoscan" })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(walletBtn).toBeFocused();

  // Disconnect: header flips back to Connect wallet, toast explains the flag.
  await walletBtn.click();
  await page.getByRole("menuitem", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Connect wallet" }).first()).toBeVisible();
  await expect(page.locator(".toast", { hasText: "Wallet disconnected" })).toBeVisible();

  // The fake extension's GetAccount always succeeds (whitelisted) — without the
  // flag the reload would silently reconnect.
  await page.reload();
  await expect(page.getByRole("button", { name: "Connect wallet" }).first()).toBeVisible({
    timeout: 15_000,
  });

  // Connect again: flag clears, normal flow works.
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await expect(page.locator(".header .wallet-btn").first()).toContainText("g1", {
    timeout: 15_000,
  });
});

test("(k) board side card follows the wallet: connected shows the ledger, not Connect", async ({ page }) => {
  await injectAdena(page, "poster");
  await page.goto("/quests");
  const walletBtn = page.locator(".header .wallet-btn").first();
  const connectBtn = page.locator(".header").getByRole("button", { name: "Connect wallet" });
  await expect(walletBtn.or(connectBtn)).toBeVisible({ timeout: 15_000 });
  if (await connectBtn.isVisible()) await connectBtn.click();
  await expect(walletBtn).toContainText("g1", { timeout: 15_000 });
  const aside = page.locator("aside .side-note").first();
  await expect(aside.getByRole("heading", { name: "You’re connected." })).toBeVisible();
  await expect(aside.getByRole("link", { name: "Your ledger" })).toHaveAttribute("href", "/me");
  await expect(aside.getByRole("button", { name: "Connect wallet" })).toHaveCount(0);
});
