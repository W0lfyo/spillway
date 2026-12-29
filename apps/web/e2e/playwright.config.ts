/**
 * Browser tests of the app against Stellar testnet: `npm run test:e2e`.
 *
 * They run a local build, or the page at `SPILLWAY_URL` (the published site,
 * for example). They depend on a public network, so they are not part of the
 * checks of every push.
 */
import { defineConfig, devices } from "@playwright/test";

const LOCAL_URL = "http://localhost:4173/";
const url = process.env.SPILLWAY_URL ?? LOCAL_URL;

export default defineConfig({
  testDir: ".",
  // A redemption waits a minute for the issuer, and testnet can be slow.
  timeout: 6 * 60_000,
  expect: { timeout: 60_000 },
  retries: process.env.CI ? 2 : 0,
  workers: 2,
  fullyParallel: true,
  reporter: "list",
  outputDir: "../node_modules/.cache/playwright",
  use: { baseURL: url, trace: "retain-on-failure", actionTimeout: 60_000 },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  ...(url === LOCAL_URL && {
    webServer: {
      command: "npm run build && npm run preview -- --port 4173 --strictPort",
      cwd: "..",
      url,
      reuseExistingServer: true,
      timeout: 120_000,
    },
  }),
});
