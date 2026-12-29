// Usage: start `pnpm --filter @tune/web dev`, then `node apps/web/scripts/take-screenshots.mjs [name ...]`.
// WEB_URL sets another address. SHOTS_DIR writes the pictures somewhere else.
// CHROMIUM_PATH uses a browser that is already on this computer instead of the one Playwright downloads.
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const BASE = process.env.WEB_URL ?? 'http://localhost:5173';
const OUT = process.env.SHOTS_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'screenshots');
const SETTLE_MS = 900;
const DJ_ROUND_MS = 11_800; // a picked song has to load and start, and then someone has to get it
const KEYBOARD_VISIBLE_PX = 480; // what a phone keyboard leaves of an 844 px screen

const shots = [
  { name: 'home', scene: 'home' },
  { name: 'lobby-host', scene: 'Lobby (host)' },
  { name: 'lobby-guest', scene: 'Lobby (guest)' },
  { name: 'lobby-dj', scene: 'Lobby (DJ mode)' },
  { name: 'lobby-few-songs', scene: 'Lobby (old pack, few songs)' },
  { name: 'picking-dj', scene: 'Picking (you are the DJ)' },
  { name: 'picking-guesser', scene: 'Picking (someone else)' },
  { name: 'round', scene: 'Round playing' },
  { name: 'round-dj', scene: 'You are the DJ', settle: DJ_ROUND_MS },
  { name: 'round-dj-game-picked', scene: 'DJ: the game picked' },
  { name: 'round-knows', scene: 'You already know this one' },
  { name: 'round-streaks', scene: 'Streaks, ties, long name' },
  { name: 'round-artist', scene: 'Artist bonus: title done' },
  { name: 'round-artist-done', scene: 'Artist bonus: both done' },
  { name: 'round-votes', scene: 'Votes in progress' },
  { name: 'round-reactions', scene: 'Reactions' },
  { name: 'round-long-word', scene: 'Very long word' },
  { name: 'round-long-title', scene: 'Long title' },
  { name: 'round-long-hindi', scene: 'Long Hindi title' },
  { name: 'round-long-own', scene: 'Long title, you got it' },
  { name: 'round-got-it', scene: 'You got it' },
  { name: 'round-loading', scene: 'Loading clip' },
  { name: 'round-blocked', scene: 'Sound blocked' },
  { name: 'round-failed', scene: 'Clip failed' },
  { name: 'round-lost', scene: 'Lost connection' },
  { name: 'round-other-tab', scene: 'Open in another tab' },
  { name: 'reveal', scene: 'Reveal' },
  { name: 'reveal-last', scene: 'Reveal (last song, tie)' },
  { name: 'results', scene: 'Results (host)' },
  { name: 'results-tie', scene: 'Results (tie)' },
  { name: 'dialog-player', scene: 'Votes in progress', click: ['Options for Ravi'] },
  { name: 'dialog-report', scene: 'Round playing', click: ['Options for Ravi', 'Report'] },
  { name: 'dialog-report-song', scene: 'Reveal', click: ['Report song'] },
];
const reducedShots = ['round', 'home'];
const keyboardShots = ['round', 'round-artist', 'round-artist-done', 'round-long-word', 'round-long-title'];
const narrowShots = ['home', 'round-long-title', 'round-long-own', 'round-other-tab', 'round-streaks', 'reveal-last', 'results-tie', 'round-votes', 'round-long-word', 'lobby-host', 'picking-dj'];
const views = [
  { tag: 'desktop', viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' },
  { tag: 'mobile', viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference', isMobile: true, hasTouch: true },
  { tag: 'mobile-reduced', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true, only: reducedShots },
  { tag: 'mobile-keyboard', viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference', isMobile: true, hasTouch: true, only: keyboardShots, visibleHeight: KEYBOARD_VISIBLE_PX },
  { tag: 'narrow', viewport: { width: 320, height: 640 }, reducedMotion: 'no-preference', isMobile: true, hasTouch: true, only: narrowShots },
];
const only = process.argv.slice(2);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
for (const v of views) {
  const context = await browser.newContext({
    viewport: v.viewport,
    reducedMotion: v.reducedMotion,
    isMobile: v.isMobile ?? false,
    hasTouch: v.hasTouch ?? false,
  });
  if (v.visibleHeight) {
    // Chromium has no on-screen keyboard here, so report the smaller visible area a phone would.
    await context.addInitScript((height) => {
      const visible = Object.assign(new globalThis.EventTarget(), { height, scale: 1 });
      Object.defineProperty(globalThis, 'visualViewport', { get: () => visible });
    }, v.visibleHeight);
  }
  const page = await context.newPage();
  for (const s of shots) {
    if (only.length && !only.includes(s.name)) continue;
    if (v.only && !v.only.includes(s.name)) continue;
    await page.goto(`${BASE}/?fake=1`);
    await page.waitForSelector('[data-testid="state-switcher"]');
    if (s.scene !== 'home') {
      await page.locator('summary', { hasText: 'Dev: states' }).click();
      await page.getByRole('button', { name: s.scene, exact: true }).click();
    }
    await page.addStyleTag({ content: '[data-testid="state-switcher"] { display: none; }' });
    // On a full-page picture the floating bar would cover the middle of the page.
    if (s.name.startsWith('lobby')) await page.addStyleTag({ content: 'footer { position: static !important; }' });
    await page.waitForTimeout(s.settle ?? SETTLE_MS);
    for (const name of s.click ?? []) await page.getByRole('button', { name, exact: true }).click();
    if (s.click) await page.waitForTimeout(SETTLE_MS); // the dialog fades in
    await page.screenshot({ path: path.join(OUT, `${s.name}-${v.tag}.png`), fullPage: s.name.startsWith('lobby') });
  }
  await context.close();
}
await browser.close();
