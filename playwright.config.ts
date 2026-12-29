import { cpSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { hashPassword } from './apps/server/src/admin/password';

// The server gets its own copy of the catalogue, so a test can never change the real one.
// It also has its own ports, so a server you have running with `pnpm dev` is left alone.
const SERVER_URL = 'http://localhost:3201';
const WEB_URL = 'http://localhost:5273';
const data = path.resolve('test-results', 'e2e-data');
const isMainProcess = process.env.TEST_WORKER_INDEX === undefined;
if (isMainProcess) {
  mkdirSync(data, { recursive: true });
  cpSync('catalog/songs.json', path.join(data, 'songs.json'));
}
const password = (process.env.E2E_ADMIN_PASSWORD ??= 'only for browser tests');

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results/output', // cleared at each start, so it must not hold e2e-data
  timeout: 240_000,
  fullyParallel: true,
  workers: 3,
  reporter: [['list']],
  use: {
    baseURL: WEB_URL,
    actionTimeout: 15_000,
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @tune/server start',
      url: `${SERVER_URL}/health`,
      timeout: 60_000,
      env: {
        PORT: new URL(SERVER_URL).port,
        PUBLIC_BASE_URL: SERVER_URL,
        WEB_ORIGIN: WEB_URL,
        CATALOG_PATH: path.join(data, 'songs.json'),
        SOURCE_DIR: path.join(data, 'sources'),
        CLIP_DIR: path.resolve('catalog', 'clips'),
        CLIP_STORAGE: 'local',
        DATABASE_URL: '',
        TRUST_PROXY: 'true', // each test player has an address of its own
        ADMIN_PASSWORD_HASH: isMainProcess ? await hashPassword(password) : '',
      },
    },
    {
      command: `pnpm --filter @tune/web exec vite --port ${new URL(WEB_URL).port} --strictPort`,
      url: WEB_URL,
      timeout: 60_000,
      env: { VITE_SERVER_URL: SERVER_URL },
    },
  ],
});
