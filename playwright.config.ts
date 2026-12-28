import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "tests",
  testMatch: "browser.spec.ts",
  workers: 1,
  timeout: 90_000,
  use: {
    locale: "zh-CN",
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:5177",
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge",
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    actionTimeout: 8000,
  },
})
