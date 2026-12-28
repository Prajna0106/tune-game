import { afterEach, describe, expect, it } from 'vitest';
import { CHAT_RATE_COUNT, CHAT_RATE_WINDOW_MS } from '@tune/shared';
import { startHarness, settle, type Harness } from './helpers/harness';
import { findGuess, points, say, toElapsed } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

type Chat = { id: string; playerId: string; text: string; scope: 'all' | 'solved' };

describe('chat routing', () => {
  it('follows the table in ARCHITECTURE.md', async () => {
    h = await startHarness();
    const [host, a, b] = await h.makeRoom(3);
    const song = h.songs[0]!;
    const start = await h.startRound([host!, a!, b!]);
    const total = 30_000;

    // Wrong guess: everyone sees it.
    toElapsed(h, start.startAt, 3000);
    await say(a!, 'totally wrong');
    for (const c of [host!, a!, b!]) {
      await c.waitFor<Chat>('chat:message', (m) => m.text === 'totally wrong' && m.scope === 'all');
    }

    // Close guess: everyone sees the text, only the sender sees "close".
    const close = findGuess(song, 'close');
    await say(a!, close);
    for (const c of [host!, a!, b!]) await c.waitFor<Chat>('chat:message', (m) => m.text === close);
    await a!.waitFor('guess:result', (r: { result: string }) => r.result === 'close');
    await settle();
    expect(host!.find('guess:result')).toBeUndefined();
    expect(b!.find('guess:result')).toBeUndefined();

    // Correct guess: nobody sees the text; everyone sees who got it.
    toElapsed(h, start.startAt, 6000);
    await say(host!, song.title);
    const res = await host!.waitFor<{ result: string; points: number; title: string }>('guess:result');
    expect(res).toEqual({ result: 'correct', points: points(total - 6000, total, true, 1), title: song.title });
    for (const c of [host!, a!, b!]) {
      const ev = await c.waitFor<{ playerId: string; place: number }>('round:playerCorrect');
      expect(ev).toEqual({ playerId: host!.playerId, place: 1 });
    }
    await settle();
    for (const c of [host!, a!, b!]) {
      expect(c.all<Chat>('chat:message').some((m) => m.text === song.title)).toBe(false);
    }

    // Second correct guess is second place, not first.
    toElapsed(h, start.startAt, 12_000);
    await say(b!, song.title);
    const res2 = await b!.waitFor<{ result: string; points: number }>('guess:result', (r) => r.result === 'correct');
    expect(res2.points).toBe(points(total - 12_000, total, false, 1));

    // Already-correct players: only other correct players see their chat.
    const mark = [host!.mark(), a!.mark(), b!.mark()];
    await say(host!, 'spoiler: it has a zebra');
    const seenByB = await b!.waitFor<Chat>('chat:message', (m) => m.text.startsWith('spoiler'), mark[2]);
    expect(seenByB.scope).toBe('solved');
    await host!.waitFor<Chat>('chat:message', (m) => m.text.startsWith('spoiler'), mark[0]);
    await settle();
    expect(a!.find<Chat>('chat:message', (m) => m.text.startsWith('spoiler'), mark[1])).toBeUndefined();
  });

  it('ends the song when every eligible player is correct', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    const start = await h.startRound([host!, a!]);
    toElapsed(h, start.startAt, 3000);
    await say(host!, h.songs[0]!.title);
    await settle();
    expect(a!.find('round:end')).toBeUndefined();
    await say(a!, h.songs[0]!.title);
    const end = await a!.waitFor<{ scores: { playerId: string; points: number }[] }>('round:end');
    expect(end.scores.find((s) => s.playerId === host!.playerId)?.points).toBe(points(27_000, 30_000, true, 1));
  });

  it('rate limits chat to 5 messages in 3 seconds', async () => {
    h = await startHarness();
    const [host] = await h.makeRoom(2);
    for (let i = 0; i < CHAT_RATE_COUNT; i++) expect((await say(host!, `m${i}`)).ok).toBe(true);
    expect(await say(host!, 'one too many')).toEqual({ ok: false, code: 'RATE_LIMITED' });
    h.clock.advance(CHAT_RATE_WINDOW_MS + 1);
    expect((await say(host!, 'fine again')).ok).toBe(true);
  });

  it('chat outside a song reaches everyone as plain text', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    await say(host!, '<b>hi</b>');
    const m = await a!.waitFor<Chat>('chat:message');
    expect(m).toMatchObject({ text: '<b>hi</b>', scope: 'all', playerId: host!.playerId });
  });
});
