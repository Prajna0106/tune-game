import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 240_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'pnpm --filter @tune/server start', url: 'http://localhost:3001/health', reuseExistingServer: true, timeout: 60_000 },
    { command: 'pnpm --filter @tune/web dev', url: 'http://localhost:5173', reuseExistingServer: true, timeout: 60_000 },
  ],
});
