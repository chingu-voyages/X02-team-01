import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// Do not attach to an existing server or use the normal development database.
if (!/^jhep194_qa_\d+$/.test(process.env.POSTGRES_DB ?? "")) {
  throw new Error("Set POSTGRES_DB to a dedicated jhep194_qa_<digits> database");
}
if (!["127.0.0.1", "localhost", "::1"].includes(process.env.POSTGRES_HOST ?? "")) {
  throw new Error("Set POSTGRES_HOST to a loopback address");
}
const activation = "2000-01-01T00:00:00Z";

export default defineConfig({
  ...base,
  testDir: "./e2e-ai",
  testMatch: "**/*.e2e.ts",
  globalSetup: undefined,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  outputDir: "test-results/ai",
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report/ai" }]],
  use: { ...base.use, serviceWorkers: "block" },
  webServer: [
    {
      command: ".venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8010",
      cwd: "../backend", url: "http://127.0.0.1:8010/health", reuseExistingServer: false,
      timeout: 120_000,
      env: { AI_SHORT_ANSWER_ENABLED: "true", AI_SHORT_ANSWER_START_AT: activation, OPENAI_API_KEY: "", EMAIL_DELIVERY: "console" },
    },
    {
      command: "npm run dev -- --port 3030",
      cwd: ".", url: "http://localhost:3030/login", reuseExistingServer: false,
      timeout: 120_000,
      env: { BACKEND_PROXY_TARGET: "http://127.0.0.1:8010", OPENAI_API_KEY: "" },
    },
  ],
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "chromium-phone", use: { ...devices["Pixel 7"] } },
    { name: "chromium-tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: "chromium-320", use: { ...devices["Desktop Chrome"], viewport: { width: 320, height: 740 } } },
    { name: "firefox-desktop", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit-desktop", use: { ...devices["Desktop Safari"] } },
    { name: "webkit-phone", use: { ...devices["iPhone 13"] } },
  ],
});
