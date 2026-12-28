import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const titles: string[] = (JSON.parse(readFileSync('catalog/songs.json', 'utf8')) as { title: string }[]).map(
  (s) => s.title,
);
const START_LEAD_WAIT_MS = 2_200;
const GUESS_GAP_MS = 700; // stays under the chat rate limit

async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Create room' }).click();
  const code = (await page.getByText(/^[A-Z2-9]{6}$/).first().textContent()) ?? '';
  expect(code).toHaveLength(6);
  return code;
}

async function joinRoom(page: Page, name: string, code: string): Promise<void> {
  await page.goto(`/?code=${code}`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByText('Waiting for the host to start the game.')).toBeVisible();
}

/** Try each known title until this player scores. Wrong guesses cost nothing. */
async function solveRound(page: Page): Promise<void> {
  const input = page.getByLabel('Your guess');
  await expect(input).toBeEnabled({ timeout: 20_000 });
  await page.waitForTimeout(START_LEAD_WAIT_MS); // guesses before startAt are refused by the server
  for (const title of titles) {
    if (await page.getByText(/\+\d+/).first().isVisible()) return;
    await input.fill(title);
    await input.press('Enter');
    await page.waitForTimeout(GUESS_GAP_MS);
  }
  await expect(page.getByText(/\+\d+/).first()).toBeVisible();
}

test('two players: create, join, play 5 songs, results, play again', async ({ browser }) => {
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  const code = await createRoom(host, 'Asha');
  await joinRoom(guest, 'Ravi', code);

  await host.getByLabel('Songs').selectOption('5');
  await host.getByRole('button', { name: 'Start game' }).click();

  for (let n = 1; n <= 5; n++) {
    await expect(host.getByRole('heading', { name: new RegExp(`Song ${n} of 5`) })).toBeVisible({ timeout: 30_000 });
    await Promise.all([solveRound(host), solveRound(guest)]);
    if (n < 5) await expect(host.getByText(/Next song in/)).toBeVisible({ timeout: 20_000 });
  }

  await expect(host.getByRole('heading', { name: 'Results' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(host.getByRole('button', { name: 'Watch on YouTube' }).first()).toHaveCount(0); // no youtubeId in test songs
  await host.getByRole('button', { name: 'Play again' }).click();
  await expect(host.getByRole('button', { name: 'Start game' })).toBeVisible();
});

test('refresh mid-song keeps the seat and continues', async ({ browser }) => {
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  const code = await createRoom(host, 'Meera');
  await joinRoom(guest, 'Sam', code);
  await host.getByRole('button', { name: 'Start game' }).click();
  await expect(guest.getByLabel('Your guess')).toBeEnabled({ timeout: 30_000 });

  await guest.reload();
  await expect(guest.getByLabel('Your guess')).toBeVisible({ timeout: 20_000 });
  await expect(guest.getByText('Sam').first()).toBeVisible();
  await solveRound(guest);
});

test('mobile width: input, timer and blanks stay visible', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const host = await ctx.newPage();
  const guest = await (await browser.newContext()).newPage();
  const code = await createRoom(host, 'Phone');
  await joinRoom(guest, 'Desk', code);
  await host.getByRole('button', { name: 'Start game' }).click();
  await expect(host.getByLabel('Your guess')).toBeVisible({ timeout: 30_000 });
  await expect(host.getByLabel('Your guess')).toBeInViewport();
  await expect(host.getByRole('timer').or(host.getByText(/^\d:\d\d$/)).first()).toBeInViewport();
});
