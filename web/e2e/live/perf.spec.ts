// Perf measurement against the Onyx build on :4175. Records LCP, CLS,
// long tasks, JS bytes, RPC request count in the first 10 s, and
// long-animation-frame entries while scrolling + hovering cards.
import { test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../../../notes/perf-after.json", import.meta.url));

const INIT = `
window.__p = { lcp: 0, cls: 0, longtasks: [], loafs: [] };
new PerformanceObserver((l) => {
  const e = l.getEntries().at(-1); if (e) window.__p.lcp = e.startTime;
}).observe({ type: 'largest-contentful-paint', buffered: true });
new PerformanceObserver((l) => {
  for (const e of l.getEntries()) if (!e.hadRecentInput) window.__p.cls += e.value;
}).observe({ type: 'layout-shift', buffered: true });
new PerformanceObserver((l) => {
  for (const e of l.getEntries()) window.__p.longtasks.push(Math.round(e.duration));
}).observe({ type: 'longtask', buffered: true });
try {
  new PerformanceObserver((l) => {
    for (const e of l.getEntries())
      window.__p.loafs.push({ d: Math.round(e.duration), b: Math.round(e.blockingDuration || 0) });
  }).observe({ type: 'long-animation-frame', buffered: true });
} catch (e) {}
`;

test("perf baseline", async ({ page }) => {
  test.setTimeout(180_000);
  const results: Record<string, unknown> = {};
  for (const route of ["/", "/quests", "/quests/9"]) {
    await page.addInitScript(INIT);
    let rpc = 0;
    const onReq = (r: { url: () => string }) => {
      if (r.url().includes("rpc.onyx") || r.url().includes("/tx?")) rpc++;
    };
    page.on("request", onReq);
    const t0 = Date.now();
    await page.goto(`http://localhost:4175${route}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(10_000); // first 10s: count RPC, let LCP/CLS settle
    // scroll the page + hover over cards to exercise rAF paths
    for (let i = 0; i < 8; i++) {
      await page.mouse.move(200 + i * 150, 400 + (i % 3) * 100, { steps: 4 });
      await page.evaluate((y) => window.scrollTo(0, y), i * 500);
      await page.waitForTimeout(250);
    }
    const card = page.locator(".notice, .reward-panel").first();
    if (await card.count()) {
      const b = await card.boundingBox();
      if (b) await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
      await page.waitForTimeout(600);
    }
    const p = await page.evaluate(`window.__p`);
    const js = await page.evaluate(`
      performance.getEntriesByType('resource')
        .filter((r) => /\\.js($|\\?)/.test(r.name))
        .map((r) => ({ n: r.name.split('/').pop(), t: r.transferSize, d: Math.round(r.duration) }))
    `);
    page.off("request", onReq);
    results[route] = { ...p as object, rpc10s: rpc, js, elapsed: Date.now() - t0 };
    await page.removeInitScript?.(INIT as never);
  }
  writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
});
