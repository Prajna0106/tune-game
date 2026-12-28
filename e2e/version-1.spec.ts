import { expect, test } from '@playwright/test';
import { chooseFiveSongs, createRoom, guess, joinRoom, newPlayer, startGame, titles, waitForSong } from './helpers';

test('DJ mode: each player picks once, the other guesses, both score', async ({ browser }) => {
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  const code = await createRoom(host, 'Asha');
  await joinRoom(guest, 'Ravi', code);
  await host.getByLabel('Mode').selectOption({ label: 'DJ' });
  await host.getByLabel('Turns per player').selectOption('1');
  await startGame(host);

  const turns = [
    { dj: host, djName: 'Asha', guesser: guest },
    { dj: guest, djName: 'Ravi', guesser: host },
  ];
  for (const { dj, djName, guesser } of turns) {
    await expect(guesser.getByRole('heading', { name: `${djName} is choosing a song` })).toBeVisible({ timeout: 20_000 });
    await expect(dj.getByRole('heading', { name: 'You are the DJ. Pick a song.' })).toBeVisible();
    // The choices are on the DJ's screen only.
    const choices = await dj.getByRole('main').getByRole('button').allTextContents();
    const title = titles.find((t) => choices.some((c) => c.includes(t)));
    if (!title) throw new Error(`no known title in ${choices.join(' | ')}`);
    await expect(guesser.getByText(title)).toHaveCount(0);
    await dj.getByRole('button', { name: title }).click();

    await waitForSong(guesser);
    await expect(dj.getByText('You picked this one. Watch them guess.')).toBeVisible();
    await expect(dj.getByLabel('Your guess')).toHaveCount(0);
    await guess(guesser, title);
    await expect(dj.getByTestId('reveal-title')).toHaveText(title, { timeout: 10_000 });
    // First correct guess is at least 150; the DJ gets half of it.
    await expect(dj.getByText(/^\+\d+$/)).toHaveCount(2);
  }
  await expect(host.getByRole('heading', { name: 'Results' })).toBeVisible({ timeout: 20_000 });
  await expect(host.getByRole('button', { name: 'Share scores' })).toBeVisible();
});

test('packs, artist bonus, reactions and a skip vote', async ({ browser }) => {
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  const code = await createRoom(host, 'Meera');
  await joinRoom(guest, 'Sam', code);

  // A pack that is too small for the game stops the start, with a reason.
  await host.getByRole('button', { name: /^2000s \d+ songs?$/ }).click();
  await expect(host.getByRole('button', { name: 'Start game' })).toBeDisabled();
  await expect(host.getByText(/Not enough songs/).first()).toBeVisible();
  await host.getByRole('button', { name: 'All songs' }).click();
  await chooseFiveSongs(host);
  await host.getByRole('combobox', { name: 'Guess' }).selectOption({ label: 'Title and artist bonus' });
  await expect(guest.getByText('Title and artist bonus')).toBeVisible();
  await startGame(host);

  await waitForSong(host);
  await guest.getByRole('button', { name: 'React: Fire' }).click();
  await expect(host.getByRole('img', { name: 'reacted: Fire' })).toBeVisible();

  await host.getByRole('button', { name: 'Skip: 0 of 2' }).click();
  await expect(guest.getByRole('button', { name: 'Skip: 1 of 2' })).toBeVisible();
  await guest.getByRole('button', { name: 'Skip: 1 of 2' }).click();
  // Replaced: still the first song, with no votes, and it can be played.
  await expect(host.getByRole('button', { name: 'Skip: 0 of 2' })).toBeEnabled({ timeout: 20_000 });
  await expect(host.getByRole('heading', { name: 'Song 1 of 5' })).toBeVisible();
});

test('two of three players can vote one out, and that browser cannot come back', async ({ browser }) => {
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  const rude = await newPlayer(browser);
  const code = await createRoom(host, 'Asha');
  await joinRoom(guest, 'Ravi', code);
  await joinRoom(rude, 'Rude', code);

  for (const [page, votes] of [[guest, 0], [host, 1]] as const) {
    await page.getByRole('button', { name: 'Options for Rude' }).click();
    await page.getByRole('button', { name: `Vote to remove: ${votes} of 2` }).click();
  }
  await expect(rude.getByText('You were removed from this room.')).toBeVisible();
  await expect(rude.getByLabel('Your name')).toHaveValue('Rude'); // no need to type it again
  await rude.getByLabel('Room code').fill(code);
  await rude.getByRole('button', { name: 'Join' }).click();
  await expect(rude.getByText('You were removed from this room.')).toBeVisible();
  await expect(rude.getByText('Waiting for the host to start the game.')).toHaveCount(0);
});

test('admin: log in, disable a song, and the lobby has fewer songs', async ({ browser }) => {
  const admin = await newPlayer(browser);
  await admin.goto('/admin');
  await admin.getByLabel('Password').fill('not the password');
  await admin.getByRole('button', { name: 'Log in' }).click();
  await expect(admin.getByText('Wrong password. Try again.')).toBeVisible();
  await admin.getByLabel('Password').fill(process.env.E2E_ADMIN_PASSWORD ?? '');
  await admin.getByRole('button', { name: 'Log in' }).click();

  const title = titles[titles.length - 1] ?? '';
  await admin.getByRole('button', { name: `Disable ${title}` }).click();
  await expect(admin.getByText(`"${title}" is disabled.`, { exact: false })).toBeVisible();

  const player = await newPlayer(browser);
  await createRoom(player, 'Counter');
  await expect(player.getByText(`${titles.length - 1} songs available`, { exact: false })).toBeVisible();

  await admin.getByRole('button', { name: `Enable ${title}` }).click();
  await expect(admin.getByText(`"${title}" is enabled.`)).toBeVisible();
});

test('privacy page is reachable from the start screen', async ({ browser }) => {
  const page = await newPlayer(browser);
  await page.goto('/');
  await page.getByRole('link', { name: 'Privacy and contact' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Privacy');
});
