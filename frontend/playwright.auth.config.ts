import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

if (process.env.JHEP_AUTH_LOCAL_CONFIRMED !== "1") {
  throw new Error("Run the local auth browser preflight before starting this suite.");
}
const backend = path.resolve(process.cwd(), "../backend");
const python = path.join(backend, ".venv/bin/python");
if (!existsSync(python)) throw new Error("Missing backend/.venv/bin/python.");

// Separate from the default Chromium suite. Never reuse an unrelated server.
export default defineConfig({
  testDir: "./e2e-auth",
  testMatch: "auth-browser.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  outputDir: "test-results/auth-browser",
  reporter: [["list"], ["html", { outputFolder: "playwright-report/auth-browser", open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:3040",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    serviceWorkers: "block",
  },
  projects: [
    { name: "auth-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "auth-firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "auth-webkit", use: { ...devices["Desktop Safari"] } },
    { name: "auth-iphone", use: { ...devices["iPhone 13"] } },
    { name: "auth-android", use: { ...devices["Pixel 7"] } },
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
