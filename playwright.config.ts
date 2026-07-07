import { defineConfig, devices } from "@playwright/test";

// Real-browser E2E for the paint-boundary flash bugs that jsdom + fake timers cannot catch.
// Drives the existing Storybook stories (5 adapters) and inspects DOM-mutation timelines.
// See tests-e2e/README.md for the strategy.
export default defineConfig({
  testDir: "./tests-e2e/specs",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? "line" : "list",
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:6006",
    trace: "on-first-retry",
    // We assert on our own MutationObserver timeline, not screenshots — keep real motion.
    actionTimeout: 10_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm exec storybook dev -p 6006 --ci --quiet",
    url: "http://localhost:6006/index.json",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
