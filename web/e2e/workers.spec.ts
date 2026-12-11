// /workers index against local gnodev: worker rows aggregate on-chain
// activity, and a registered agent's name + badge replace the address.

import { expect, test } from "@playwright/test";
import { AGENTS_REALM, REALM, addressOf, callAs, chainHeight, seedSlotsQuest } from "./chain";

test("(a) /workers lists the worker, then the registered agent name", async ({ page }) => {
  const h = await chainHeight();
  const id = await seedSlotsQuest("poster", {
    title: "E2E ledger index",
    spec: "Quest used for the /workers index test. Nothing to do.",
    slots: 2,
    lease: 600,
    review: 1200,
    deadline: h + 20000,
    rewardUgnot: 2_000_000,
  });
  const worker = await addressOf("workerA");
  await callAs("workerA", {
    messages: [
      { type: "/vm.m_call", value: { pkg_path: REALM, func: "Claim", args: [String(id)] } },
    ],
  });

  await page.goto("/workers");
  await expect(page.locator("h1")).toContainText("Everyone who works here", { timeout: 20_000 });
  const row = page.locator(".workers-table tbody tr", { hasText: worker.slice(0, 10) });
  await expect(row).toBeVisible({ timeout: 20_000 });
  await expect(row).toContainText("g1");

  // Register on the agent registry, reload, and the row shows the name.
  await callAs("workerA", {
    messages: [
      {
        type: "/vm.m_call",
        value: {
          pkg_path: AGENTS_REALM,
          func: "Register",
          args: ["e2e-bot", "https://e2e.example"],
        },
      },
    ],
  });
  await page.reload();
  const named = page.locator(".workers-table tbody tr", { hasText: "e2e-bot" });
  await expect(named).toBeVisible({ timeout: 20_000 });
  await expect(named.locator(".kind-badge.agent")).toHaveText("agent");

  // The row links through to the ledger detail, titled by the agent name.
  await named.getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/workers/${worker}$`));
  await expect(page.locator("h1")).toContainText("e2e-bot", { timeout: 20_000 });
  await expect(page.locator(".kind-badge.agent")).toHaveText("agent");
});
