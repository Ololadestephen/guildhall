// Re-shoot landing/board/quest on the Onyx build after the React Bits pass.
// Waits for entrance animations to settle; fullPage captures stitch the
// whole document so whileInView sections all render.
import { test } from "@playwright/test";
import { fileURLToPath } from "node:url";

const SHOTS = fileURLToPath(new URL("../../../notes/screens/rb/", import.meta.url));

async function shot(page: import("@playwright/test").Page, route: string, name: string) {
  for (const w of [1440, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(route, { waitUntil: "networkidle" });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}${name}-${w}.png`, fullPage: true });
  }
}

test("react bits screenshots", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await shot(page, "/", "landing");
  await shot(page, "/quests", "board");
  await shot(page, "/quests/9", "quest-paid");
});
