// LIVE e2e against ONYX (chain onyx-1): real testnet txs from the two
// throwaway keys in notes/e2e-live/ (uiPoster, uiWorker), driven through the
// UI with the injected window.adena. Run with `npm run test:e2e:live` only —
// never part of the local suite. Screenshots land in notes/screens/w4/app/,
// tx hashes in notes/e2e-live/run.json.

import { expect, test, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { addressOf, balanceOf, chainHeight, CHAIN_ID } from "../chain";
import { injectAdena, type FakeAdena } from "../adena";

const SHOTS = fileURLToPath(new URL("../../../notes/screens/w4/app/", import.meta.url));
const RUN_FILE = fileURLToPath(new URL("../../../notes/e2e-live/run.json", import.meta.url));

// Prefill from a previous (possibly aborted) run so resume runs keep the
// tx hashes already committed to the chain.
const run: { step: string; hash: string; height: string }[] = [];
const meta: Record<string, string> = {};
if (existsSync(RUN_FILE)) {
  try {
    const prev = JSON.parse(readFileSync(RUN_FILE, "utf8")) as {
      steps?: typeof run;
      meta?: typeof meta;
    };
    run.push(...(prev.steps ?? []));
    Object.assign(meta, prev.meta ?? {});
  } catch {
    /* start fresh */
  }
}
function flush() {
  mkdirSync(dirname(RUN_FILE), { recursive: true });
  writeFileSync(RUN_FILE, JSON.stringify({ chainId: CHAIN_ID, steps: run, meta }, null, 2));
}
function record(step: string, adena: FakeAdena) {
  const t = adena.txs().at(-1);
  if (t) run.push({ step, ...t });
  flush();
}

async function shot(page: Page, name: string, bothWidths = false) {
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}${name}-1440.png`, fullPage: true });
  if (bothWidths) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${SHOTS}${name}-390.png`, fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  }
}

// Sign through the dialog, capturing review/awaiting/sent/confirmed states.
// `navigate: true` for Post — confirmation navigates to the new quest page, so
// the modal can vanish before "Confirmed on chain" is observable.
async function signAndConfirm(
  page: Page,
  tag: string,
  { ack = false, navigate = false }: { ack?: boolean; navigate?: boolean } = {},
) {
  const modal = page.locator(".modal");
  // Dialogs open after a fresh-height recheck — several Onyx round trips.
  await expect(modal).toBeVisible({ timeout: 30_000 });
  await shot(page, `dlg-${tag}-review`);
  if (ack) await modal.getByText("I’ve checked the quest and the amount.").click();
  // Hold the signer's reply so the "awaiting" phase is capturable.
  await page.evaluate(() => ((window as any).__ghDelayMs = 2500));
  await modal.getByRole("button", { name: "Sign with Adena" }).click();
  await expect(modal.getByRole("button", { name: "Approve in Adena…" })).toBeVisible();
  await shot(page, `dlg-${tag}-awaiting`);
  await page.evaluate(() => ((window as any).__ghDelayMs = 0));
  // Best-effort: the "sent — waiting for the next block" phase (2.5s poll window).
  try {
    await modal.getByText(/waiting for the next block/).waitFor({ timeout: 4_000 });
    await shot(page, `dlg-${tag}-sent`);
  } catch {
    /* confirmed faster than the shot — fine */
  }
  if (navigate) {
    await page.waitForURL(/\/quests\/\d+/, { timeout: 90_000 });
    return;
  }
  await expect(modal.getByRole("heading", { name: "Confirmed on chain" })).toBeVisible({
    timeout: 90_000,
  });
  await shot(page, `dlg-${tag}-confirmed`);
  await modal.getByRole("button", { name: "Done" }).click();
}

async function openQuest(page: Page, id: number) {
  await page.goto(`/quests/${id}`);
  await waitPill(page);
}

// Onyx RPC hiccups render the "board is taking a breather" error card — the
// app's retry affordance is real; click it instead of failing the run.
async function waitPill(page: Page, text?: string, attempts = 4) {
  const pill = page.locator(".quest-topline .pill");
  for (let i = 0; i < attempts; i++) {
    try {
      if (text !== undefined) await expect(pill).toHaveText(text, { timeout: 30_000 });
      else await expect(pill).toBeVisible({ timeout: 30_000 });
      return;
    } catch (e) {
      const retry = page.getByRole("button", { name: /Try again/ });
      if (i < attempts - 1 && (await retry.count()) > 0) {
        await retry.first().click();
        continue;
      }
      throw e;
    }
  }
}

// Fill + submit the post form; returns the new quest id.
async function postQuest(page: Page, adena: FakeAdena, tag: string, title: string, spec: string, review: string) {
  await page.goto("/post");
  await expect(page.locator(".cost-summary")).toContainText("GNOT", { timeout: 30_000 });
  await page.locator("#post-title").fill(title);
  await page.locator("#post-desc").fill(spec);
  await page.locator("#post-reward").fill("1");
  await page
    .getByRole("radiogroup", { name: "Review window" })
    .getByRole("radio", { name: "Custom" })
    .click();
  await page.locator("#post-review").fill(review);
  await page.locator("#post-ack").click();
  // The default deadline needs the first height read — wait for it so the
  // submit isn't a silent no-op (still-landing defaults are the fast-click race).
  await expect(page.locator("#post-deadline-help")).toContainText("block ", {
    timeout: 30_000,
  });
  await page.getByRole("button", { name: /Post quest/ }).click();
  // The pre-open eligibility/balance recheck does several Onyx RPC round trips.
  await expect(page.locator(".modal").getByRole("heading", { name: "Post quest" })).toBeVisible({
    timeout: 30_000,
  });
  await signAndConfirm(page, `${tag}-post`, { ack: true, navigate: true });
  record(`${tag}-post`, adena);
  return Number(/\/quests\/(\d+)/.exec(page.url())![1]);
}

test.describe.configure({ mode: "serial" });

test("live A: post → claim → submit → accept pays the worker", async ({ browser }) => {
  test.setTimeout(10 * 60_000);
  const ctxP = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxW = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const poster = await ctxP.newPage();
  const worker = await ctxW.newPage();
  const adenaP = await injectAdena(poster, "uiPoster", { chainId: CHAIN_ID });
  const adenaW = await injectAdena(worker, "uiWorker", { chainId: CHAIN_ID });
  const workerAddr = await addressOf("uiWorker");
  const before = await balanceOf(workerAddr);

  // LIVE_QUEST_A=<id> resumes a run whose post already committed on chain.
  const id = process.env.LIVE_QUEST_A
    ? Number(process.env.LIVE_QUEST_A)
    : await postQuest(
        poster,
        adenaP,
        "A",
        "UI live check: accept path",
        "Automated UI check on Onyx: post, claim, submit, accept. No real work needed; " +
          "the proof is a link to the claim tx on Gnoscan.",
        "100",
      );
  await openQuest(poster, id);
  await waitPill(poster, "Open");
  await expect(poster.locator(".reward-panel .amount")).toContainText("1");
  await shot(poster, `quest-${id}-open`, true);

  await openQuest(worker, id);
  await worker.getByRole("button", { name: "Claim this quest" }).click();
  await signAndConfirm(worker, "A-claim");
  record("A-claim", adenaW);
  await waitPill(worker, "Claimed");
  await shot(worker, `quest-${id}-claimed`, true);

  const claimTx = adenaW.txs().at(-1)!;
  await worker.locator("#proof-url").fill(
    `https://gnoscan.io/transactions/details?txhash=${encodeURIComponent(claimTx.hash)}&chainId=${CHAIN_ID}`,
  );
  await worker.locator("#proof-note").fill("claim tx on gnoscan");
  await worker.getByRole("button", { name: "Submit proof" }).click();
  await signAndConfirm(worker, "A-submit");
  record("A-submit", adenaW);
  await waitPill(worker, "In review");
  await shot(worker, `quest-${id}-inreview`, true);

  await openQuest(poster, id);
  await waitPill(poster, "In review");
  await poster.getByRole("button", { name: /Accept & pay/ }).click();
  await signAndConfirm(poster, "A-accept", { ack: true });
  record("A-accept", adenaP);
  await waitPill(poster, "Paid");
  await shot(poster, `quest-${id}-paid`, true);

  const after = await balanceOf(workerAddr);
  meta["A-worker-balance-delta-ugnot"] = String(after - before);
  flush();
  // +1,000,000 reward − two 1,000,000ugnot gas fees − Onyx storage deposits
  // (StorageDepositEvent, ~100ugnot/byte of new state; gnodev doesn't charge
  // it). Observed −1,164,700 for claim(713B)+submit(934B).
  expect(after - before).toBeGreaterThanOrEqual(-1_400_000n);
  expect(after - before).toBeLessThanOrEqual(-900_000n);

  await ctxP.close();
  await ctxW.close();
});

test("live C: auto-payout: ClaimPayout appears for the worker only, after ReviewEnd", async ({
  browser,
}) => {
  test.setTimeout(15 * 60_000);
  const ctxP = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxW = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const poster = await ctxP.newPage();
  const worker = await ctxW.newPage();
  const adenaP = await injectAdena(poster, "uiPoster", { chainId: CHAIN_ID });
  const adenaW = await injectAdena(worker, "uiWorker", { chainId: CHAIN_ID });

  const id = await postQuest(
    poster,
    adenaP,
    "C",
    "UI live check: auto-payout",
    "Automated UI check on Onyx: post, claim, submit, then the worker claims the " +
      "payout after the 100-block review window. No real work needed.",
    "100",
  );

  await openQuest(worker, id);
  await worker.getByRole("button", { name: "Claim this quest" }).click();
  await signAndConfirm(worker, "C-claim");
  record("C-claim", adenaW);
  await worker.locator("#proof-url").fill(
    "https://onyx.testnets.gno.land/r/nym-ololade001/guildhall/v1",
  );
  await worker.locator("#proof-note").fill("auto-payout check");
  await worker.getByRole("button", { name: "Submit proof" }).click();
  await signAndConfirm(worker, "C-submit");
  record("C-submit", adenaW);
  await waitPill(worker, "In review");

  const submittedAt = Number(adenaW.txs().at(-1)!.height);
  const reviewEnd = submittedAt + 100; // ReviewEnd = SubmittedAt + ReviewBlocks
  const payoutBtn = worker.getByRole("button", { name: /Claim .* GNOT payout/ });

  // Before ReviewEnd+1: the button must NOT be offered to the worker…
  await openQuest(worker, id);
  await expect(payoutBtn).toHaveCount(0);
  await shot(worker, `quest-${id}-inreview`, true);

  // …and never to the poster.
  await openQuest(poster, id);
  await expect(poster.getByRole("button", { name: /Claim .* GNOT payout/ })).toHaveCount(0);

  // Wait out the review window in real time while taking the static-route
  // screenshots on a third context (no wallet).
  const ctxS = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const shotsPage = await ctxS.newPage();
  const gotoWithRetry = async (route: string) => {
    await shotsPage.goto(route);
    await shotsPage.waitForTimeout(1500);
    const retry = shotsPage.getByRole("button", { name: /Try again/ });
    if ((await retry.count()) > 0) {
      await retry.first().click();
      await shotsPage.waitForTimeout(1500);
    }
  };
  const routes = ["/", "/quests", "/post", "/workers/g1tea8n2u3myrhf9g4jjr2hvlzp48feevt6l6h7s", "/about"];
  const names = ["landing", "board", "post", "ledger-agent", "about"];
  let i = 0;
  while ((await chainHeight()) <= reviewEnd) {
    if (i < routes.length) {
      await gotoWithRetry(routes[i]);
      await shot(shotsPage, names[i], true);
      i++;
    }
    await shotsPage.waitForTimeout(10_000);
  }
  // Remaining routes if the chain outran the loop.
  for (; i < routes.length; i++) {
    await gotoWithRetry(routes[i]);
    await shot(shotsPage, names[i], true);
  }
  await gotoWithRetry(`/workers/${await addressOf("uiWorker")}`);
  await shot(shotsPage, "ledger-uiworker", true);
  await ctxS.close();

  // Past ReviewEnd: still hidden for the poster…
  await openQuest(poster, id);
  await waitPill(poster, "In review");
  await expect(poster.getByRole("button", { name: /Claim .* GNOT payout/ })).toHaveCount(0);

  // …visible for the worker, who claims it.
  await openQuest(worker, id);
  await expect(payoutBtn).toBeVisible({ timeout: 30_000 });
  await payoutBtn.click();
  await signAndConfirm(worker, "C-claimpayout", { ack: true });
  record("C-claimpayout", adenaW);
  await waitPill(worker, "Paid");
  await expect(worker.locator(".paid-panel")).toContainText("automatically");
  await shot(worker, `quest-${id}-paid-auto`, true);

  await ctxP.close();
  await ctxW.close();
});

test("live: every recorded tx resolves on Gnoscan", async ({ browser }) => {
  test.setTimeout(5 * 60_000);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  for (const s of run.filter((s) => /^[A-Za-z0-9+/=]{20,}$/.test(s.hash))) {
    const url = `https://gnoscan.io/transactions/details?txhash=${encodeURIComponent(s.hash)}&chainId=${CHAIN_ID}`;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await expect(page.locator("body")).toContainText(/vm\.m_call|Success|AddPackage|Transfer/, {
      timeout: 45_000,
    });
  }
  await ctx.close();
});
