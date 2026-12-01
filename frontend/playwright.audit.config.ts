import { defineConfig, devices } from "@playwright/test";

// Isolated UI contract suite: API responses are intercepted in the browser.
// No database migrations, seed accounts, or backend services are used here.
// Actual authorization and transaction guarantees remain covered by backend tests.
export default defineConfig({
  testDir: "./e2e-audit",
  testMatch: "admin-audit.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  outputDir: "test-results/audit-log",
  reporter: [["list"], ["html", { outputFolder: "playwright-report/audit-log", open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:3055",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    serviceWorkers: "block",
  },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "chromium-mobile-320", use: { ...devices["Desktop Chrome"], viewport: { width: 320, height: 720 }, hasTouch: true } },
    { name: "chromium-tablet-768", use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 900 } } },
    { name: "firefox-desktop", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } },
    { name: "webkit-mobile-375", use: { ...devices["iPhone 13"], viewport: { width: 375, height: 812 } } },
  ],
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3055",
    cwd: ".",
    url: "http://127.0.0.1:3055/login",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
