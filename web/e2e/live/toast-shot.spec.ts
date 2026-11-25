// One-off screenshot helper: rejection toast on the live Onyx build (:4175).

import { test } from "@playwright/test";
import { injectAdena } from "../adena";
import { CHAIN_ID } from "../chain";

const OUT = process.env.SHOT_DIR ?? "../notes/screens/w4/app/";
const QUEST = Number(process.env.SHOT_QUEST ?? "4");

test("shot: rejection toast at 1440 and 390", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await injectAdena(page, "uiWorker", { chainId: CHAIN_ID });
  await page.goto(`/quests/${QUEST}`, { waitUntil: "networkidle" });
  await page.locator(".quest-topline .pill").waitFor({ timeout: 30_000 });
  console.log("pill:", await page.locator(".quest-topline .pill").textContent());
  const claimBtn = page.getByRole("button", { name: "Claim this quest" });
  const connectBtn = page.getByRole("button", { name: "Connect to claim" });
  await connectBtn.or(claimBtn).first().waitFor({ timeout: 30_000 });
  if (await connectBtn.isVisible().catch(() => false)) await connectBtn.click();
  await claimBtn.waitFor({ timeout: 30_000 });
  console.log("connected");
  await page.evaluate(() => ((window as any).__ghRejectOnce = true));
  await page.getByRole("button", { name: "Claim this quest" }).click();
  const modal = page.locator(".modal");
  await modal.waitFor({ timeout: 30_000 });
  console.log("modal open:", (await modal.getByRole("heading").allTextContents()).join("|"));
  await modal.getByRole("button", { name: "Sign with Adena" }).click();
  await page.locator(".modal", { hasText: "Nothing was sent" }).waitFor({ timeout: 30_000 });
  console.log("rejected phase");
  await page.locator(".toast").waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + "toast-rejected-1440.png", fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + "toast-rejected-390.png", fullPage: false });
  console.log("shots done");
});
