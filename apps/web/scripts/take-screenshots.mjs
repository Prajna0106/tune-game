// Usage: start `pnpm --filter @tune/web dev`, then `node apps/web/scripts/take-screenshots.mjs`.
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const BASE = process.env.WEB_URL ?? 'http://localhost:5173';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'screenshots');
const SETTLE_MS = 900;

const shots = [
  { name: 'home', scene: 'home' },
  { name: 'lobby-host', scene: 'Lobby (host)' },
  { name: 'lobby-guest', scene: 'Lobby (guest)' },
  { name: 'round', scene: 'Round playing' },
  { name: 'round-got-it', scene: 'You got it' },
  { name: 'round-loading', scene: 'Loading clip' },
  { name: 'round-blocked', scene: 'Sound blocked' },
  { name: 'round-failed', scene: 'Clip failed' },
  { name: 'round-lost', scene: 'Lost connection' },
  { name: 'reveal', scene: 'Reveal' },
  { name: 'results', scene: 'Results (host)' },
];
const views = [
  { tag: 'desktop', viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' },
  { tag: 'mobile', viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference', isMobile: true, hasTouch: true },
  { tag: 'mobile-reduced', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true },
];
const only = process.argv.slice(2);

const browser = await chromium.launch();
for (const v of views) {
  const context = await browser.newContext({
    viewport: v.viewport,
    reducedMotion: v.reducedMotion,
    isMobile: v.isMobile ?? false,
    hasTouch: v.hasTouch ?? false,
  });
  const page = await context.newPage();
  for (const s of shots) {
    if (only.length && !only.includes(s.name)) continue;
    if (v.tag === 'mobile-reduced' && !['round', 'home'].includes(s.name)) continue;
    await page.goto(`${BASE}/?fake=1`);
    await page.waitForSelector('[data-testid="state-switcher"]');
    if (s.scene !== 'home') {
      await page.locator('summary', { hasText: 'Dev: states' }).click();
      await page.getByRole('button', { name: s.scene, exact: true }).click();
      await page.locator('summary', { hasText: 'Dev: states' }).click();
    }
    await page.waitForTimeout(SETTLE_MS);
    await page.screenshot({ path: path.join(OUT, `${s.name}-${v.tag}.png`) });
  }
  await context.close();
}
await browser.close();
