import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Standalone suite: never reuse arbitrary dev servers or seed shared demo admins.
// The package runner preflights local PostgreSQL and builds this exact checkout.
if (process.env.JHEP200_LOCAL_CONFIRMED !== "1") {
  throw new Error("Run the checkpoint-3 check.py with --confirm-local first.");
}
const backend = path.resolve(process.cwd(), "../backend");
const python = process.env.JHEP200_BACKEND_PYTHON;
if (!python || !path.isAbsolute(python) || !existsSync(python)) {
  throw new Error("The checkpoint runner must provide an existing backend Python interpreter.");
}

export default defineConfig({
  testDir: "./e2e-journal",
  testMatch: "answer-journal.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  outputDir: "test-results/journal",
  reporter: [["list"], ["html", { outputFolder: "playwright-report/journal", open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:3040",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    serviceWorkers: "block",
  },
  projects: [
    { name: "journal-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "journal-mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: `${JSON.stringify(python)} -m uvicorn app.main:app --host 127.0.0.1 --port 8020`,
      cwd: backend,
      url: "http://127.0.0.1:8020/health",
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 3040",
      cwd: ".",
      url: "http://127.0.0.1:3040/login",
      env: { BACKEND_PROXY_TARGET: "http://127.0.0.1:8020" },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
