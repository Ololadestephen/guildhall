import { test } from "@playwright/test";
import { fileURLToPath } from "node:url";
const SHOTS = fileURLToPath(new URL("../../../notes/screens/hero/", import.meta.url));
test("hero at all widths", async ({ page }) => {
  test.setTimeout(90_000);
  for (const w of [390, 1024, 1440, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1400);
    await page.screenshot({ path: `${SHOTS}hero-${w}.png` });
  }
});
