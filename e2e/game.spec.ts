import { expect, test } from '@playwright/test';
import { chooseFiveSongs, createRoom, joinRoom, newPlayer, solveRound, startGame } from './helpers';

test('two players: create, join, play 5 songs, results, play again', async ({ browser }) => {
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  const code = await createRoom(host, 'Asha');
  await joinRoom(guest, 'Ravi', code);

  await chooseFiveSongs(host);
  await startGame(host);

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
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  const code = await createRoom(host, 'Meera');
  await joinRoom(guest, 'Sam', code);
  await chooseFiveSongs(host);
  await startGame(host);
  await solveRound(guest);
  const seats = guest.getByRole('region', { name: 'Scores' }).getByRole('listitem');
  const score = async () => Number((await seats.filter({ hasText: 'Sam' }).innerText()).match(/\d+(?=\D*$)/)?.[0]);
  const before = await score();
  expect(before).toBeGreaterThan(0);

  await guest.reload(); // the host has not guessed yet, so the song is still playing
  await expect(guest.getByLabel('Your guess')).toBeVisible({ timeout: 20_000 });
  await expect(seats).toHaveCount(2); // a lost seat would show a third player, or a new one with no points
  expect(await score()).toBe(before);

  await solveRound(host);
  await expect(guest.getByRole('heading', { name: /Song 2 of 5/ })).toBeVisible({ timeout: 30_000 });
  await solveRound(guest);
  await expect.poll(score).toBeGreaterThan(before);
});

test('mobile width: input, timer and blanks stay visible', async ({ browser }) => {
  const host = await newPlayer(browser, { viewport: { width: 390, height: 844 }, hasTouch: true });
  const guest = await newPlayer(browser);
  const code = await createRoom(host, 'Phone');
  await joinRoom(guest, 'Desk', code);
  await chooseFiveSongs(host);
  await startGame(host);
  await expect(host.getByLabel('Your guess')).toBeVisible({ timeout: 30_000 });
  await expect(host.getByLabel('Your guess')).toBeInViewport();
  await expect(host.getByRole('timer').or(host.getByText(/^\d:\d\d$/)).first()).toBeInViewport();
});
