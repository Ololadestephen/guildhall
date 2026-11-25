// LIVE e2e against ONYX (chain onyx-1) — real testnet txs from the two
// throwaway keys in notes/e2e-live/. Not part of `npm test` / `test:e2e`;
// run explicitly with `npm run test:e2e:live`.
// Env vars below MUST be set before spec files import e2e/chain.ts — this
// config module is loaded first in every Playwright worker.

import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

process.env.E2E_RPC = "https://rpc.onyx.testnets.gno.land:443";
process.env.E2E_CHAIN_ID = "onyx-1";
process.env.E2E_KEY_DIR = fileURLToPath(new URL("../notes/e2e-live/", import.meta.url));

export default defineConfig({
  testDir: "./e2e/live",
  timeout: 15 * 60_000, // the auto-payout flow waits ~100 real Onyx blocks
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: "../notes/e2e-live/report", open: "never" }]],
  outputDir: "../notes/e2e-live/test-results",
  use: {
    baseURL: "http://localhost:4175",
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    // Serves the Onyx build (vite.onyx.config.ts → dist-onyx/). Start it
    // yourself to keep it running, or let Playwright spawn it.
    command: "npx vite preview --config vite.onyx.config.ts --port 4175 --strictPort",
    url: "http://localhost:4175",
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
