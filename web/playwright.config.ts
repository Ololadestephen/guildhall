// E2E against local gnodev (chain "dev"). The app runs on the vite dev server
// with the dev-chain env baked in; artifacts go to notes/e2e/ (gitignored).

import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testIgnore: "**/live/**", // Onyx live run — playwright.live.config.ts only
  timeout: 90_000,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: "../notes/e2e/playwright-report", open: "never" }]],
  outputDir: "../notes/e2e/test-results",
  use: {
    baseURL: "http://127.0.0.1:4174",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    command: "npm run dev -- --port 4174 --strictPort --host 127.0.0.1",
    url: "http://127.0.0.1:4174",
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      VITE_CHAIN_ID: "dev",
      VITE_CHAIN_NAME: "gnodev local",
      VITE_RPC_URL: "http://127.0.0.1:26657",
      VITE_INDEXER_URL: "",
      VITE_REALM_PATH: "gno.land/r/nym-ololade001/guildhall/v2",
      VITE_PACKAGE_PATH: "gno.land/p/nym-ololade001/guild/v1",
      VITE_LEGACY_REALM_PATH: "gno.land/r/nym-ololade001/guildhall/v1",
      VITE_LEGACY_PACKAGE_PATH: "gno.land/p/nym-ololade001/guild/v0",
      VITE_GNOWEB_URL: "http://127.0.0.1:8888",
      VITE_AGENT_ADDRESS: "g1tea8n2u3myrhf9g4jjr2hvlzp48feevt6l6h7s",
      VITE_GITHUB_URL: "",
    },
  },
});
