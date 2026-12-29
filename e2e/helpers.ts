import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';

export const titles: string[] = (JSON.parse(readFileSync('catalog/songs.json', 'utf8')) as { title: string }[]).map(
  (s) => s.title,
);
const START_LEAD_WAIT_MS = 2_200;
const GUESS_GAP_MS = 700; // stays under the chat rate limit
const POINTS = /\+\d+/;

/** A new person: own storage and own address, so tests that run together do not share the join limit. */
export async function newPlayer(browser: Browser, options: BrowserContextOptions = {}): Promise<Page> {
  const address = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  const context = await browser.newContext({ ...options, extraHTTPHeaders: { 'x-forwarded-for': address } });
  return context.newPage();
}

export async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Create room' }).click();
  const code = (await page.getByTestId('room-code').textContent()) ?? '';
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  return code;
}

export async function joinRoom(page: Page, name: string, code: string): Promise<void> {
  await page.goto(`/?code=${code}`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByText('Waiting for the host to start the game.')).toBeVisible();
}

export async function chooseSetting(host: Page, setting: string, option: string): Promise<void> {
  const group = host.getByRole('radiogroup', { name: setting, exact: true });
  await group.getByText(option, { exact: true }).click();
  await expect(group.getByRole('radio', { name: option, exact: true })).toBeChecked();
}

/** Five songs leave room for the admin test, which turns one of the ten test songs off for a moment. */
export async function chooseFiveSongs(host: Page): Promise<void> {
  await chooseSetting(host, 'Songs', '5');
}

export async function startGame(host: Page): Promise<void> {
  await host.getByRole('button', { name: 'Start game' }).click();
}

/** Wait until the server takes guesses for the song that is starting. */
export async function waitForSong(page: Page): Promise<void> {
  await expect(page.getByLabel('Your guess')).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: /^Skip/ })).toBeEnabled({ timeout: 20_000 });
  await page.waitForTimeout(START_LEAD_WAIT_MS); // guesses before startAt are refused by the server
}

export async function guess(page: Page, text: string): Promise<void> {
  const input = page.getByLabel('Your guess');
  await input.fill(text);
  await input.press('Enter');
}

/** Try each known title until this player scores. Wrong guesses cost nothing. */
export async function solveRound(page: Page): Promise<void> {
  await waitForSong(page);
  const scored = page.getByText(POINTS).first();
  for (const title of titles) {
    if (await scored.isVisible()) return;
    await guess(page, title);
    await page.waitForTimeout(GUESS_GAP_MS);
  }
  await expect(scored).toBeVisible();
}
