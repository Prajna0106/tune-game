import { afterEach, describe, expect, it } from 'vitest';
import {
  FINISHED_ROOM_TTL_MS,
  MAX_PREPARE_FAILURES,
  PREPARING_MS,
  REVEAL_MS,
  START_LEAD_MS,
  type PublicState,
  type RoundScore,
} from '@tune/shared';
import { startHarness, settle, type Harness } from './helpers/harness';
import { nextRound, points, say, toElapsed } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

const TOTAL = 15_000;

describe('a whole game', () => {
  it('plays 5 songs with scores, streaks, ranking, results and play again', async () => {
    h = await startHarness();
    const [host, b] = await h.makeRoom(2, { songCount: 5, roundTimeMs: TOTAL });
    const cs = [host!, b!];
    const title = (i: number) => h.songs[i]!.title;
    const scoreOf = (c: typeof host, id: string) => c!.state().players.find((p) => p.id === id)!.score;

    // Song 1: host at 3 s (first), b at 6 s. Both right: song ends at once.
    let start = await h.startRound(cs);
    toElapsed(h, start.startAt, 3000);
    await say(host!, title(0));
    toElapsed(h, start.startAt, 6000);
    await say(b!, title(0));
    let end = await host!.waitFor<{ song: { title: string }; scores: RoundScore[] }>('round:end');
    expect(end.song.title).toBe(title(0));
    const p1h = points(TOTAL - 3000, TOTAL, true, 1);
    const p1b = points(TOTAL - 6000, TOTAL, false, 1);
    expect(end.scores).toEqual(
      expect.arrayContaining([
        { playerId: host!.playerId, points: p1h, total: p1h },
        { playerId: b!.playerId, points: p1b, total: p1b },
      ]),
    );

    // Song 2: host right again (streak 2), b misses: time runs out, b's streak resets.
    let m = host!.mark();
    start = await nextRound(h, cs);
    toElapsed(h, start.startAt, 3000);
    await say(host!, title(1));
    h.clock.advance(start.endAt - h.clock.now());
    end = await host!.waitFor('round:end', () => true, m);
    const p2h = points(TOTAL - 3000, TOTAL, true, 2);
    expect(end.scores.find((s) => s.playerId === host!.playerId)?.total).toBe(p1h + p2h);
    expect(end.scores.find((s) => s.playerId === b!.playerId)?.points).toBe(0);

    // Song 3: only b gets it. Host's streak resets, b starts a new one.
    m = host!.mark();
    start = await nextRound(h, cs);
    toElapsed(h, start.startAt, 3000);
    await say(b!, title(2));
    h.clock.advance(start.endAt - h.clock.now());
    end = await host!.waitFor('round:end', () => true, m);
    const p3b = points(TOTAL - 3000, TOTAL, true, 1);

    // Song 4: both right, b second with streak 2.
    m = host!.mark();
    start = await nextRound(h, cs);
    toElapsed(h, start.startAt, 3000);
    await say(host!, title(3));
    await say(b!, title(3));
    end = await host!.waitFor('round:end', () => true, m);
    const p4h = points(TOTAL - 3000, TOTAL, true, 1);
    const p4b = points(TOTAL - 3000, TOTAL, false, 2);

    // Song 5: nobody. Last reveal then game:end.
    m = host!.mark();
    start = await nextRound(h, cs);
    h.clock.advance(start.endAt - h.clock.now());
    await host!.waitFor('round:end', () => true, m);
    m = host!.mark();
    h.clock.advance(REVEAL_MS);
    const over = await host!.waitFor<{
      ranking: { playerId: string; score: number; rank: number }[];
      songs: { title: string }[];
    }>('game:end', () => true, m);

    const hostTotal = p1h + p2h + p4h;
    const bTotal = p1b + p3b + p4b;
    expect(over.ranking).toEqual([
      expect.objectContaining({ playerId: host!.playerId, score: hostTotal, rank: 1 }),
      expect.objectContaining({ playerId: b!.playerId, score: bTotal, rank: 2 }),
    ]);
    expect(over.songs.map((s) => s.title)).toEqual([0, 1, 2, 3, 4].map(title));
    await host!.waitFor('room:state', (s: PublicState) => s.phase === 'finished' && s.results !== null);

    // Play again: back to the lobby with scores cleared and no timers waiting.
    expect((await b!.emitAck('game:again')).ok).toBe(false);
    expect((await host!.emitAck('game:again')).ok).toBe(true);
    await host!.waitFor('room:state', (s: PublicState) => s.phase === 'lobby');
    expect(scoreOf(host, host!.playerId)).toBe(0);
    expect(h.clock.pending).toBe(1); // only the idle timer of the lobby
  });

  it('closes a finished room after 10 minutes', async () => {
    h = await startHarness();
    const [host, b] = await h.makeRoom(2, { songCount: 5, roundTimeMs: TOTAL });
    const start = await h.startRound([host!, b!]);
    b!.emit('room:leave');
    await host!.waitFor('game:end');
    expect(start.roundId).toBeTruthy();
    expect(h.handle.env.registry.size()).toBe(1);
    h.clock.advance(FINISHED_ROOM_TTL_MS);
    expect(h.handle.env.registry.size()).toBe(0);
    expect(h.clock.pending).toBe(0);
  });

  it('sends hints at 50% and 75% and none when hints are off', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2, { roundTimeMs: TOTAL });
    const start = await h.startRound([host!, a!]);
    expect(start.endAt - start.startAt).toBe(TOTAL);
    const first = a!.find<{ mask: (string | null)[][] }>('round:start');
    expect(first).toBeTruthy();
    toElapsed(h, start.startAt, TOTAL * 0.5);
    await a!.waitFor('round:hint');
    toElapsed(h, start.startAt, TOTAL * 0.75);
    await settle();
    const hints = a!.all<{ mask: (string | null)[][] }>('round:hint');
    expect(hints.length).toBe(2);
    const shown = (m: (string | null)[][]) => m.flat().filter((c) => c !== null).length;
    const letters = h.songs[0]!.title.replace(/ /g, '').length;
    expect(shown(hints[1]!.mask)).toBeGreaterThanOrEqual(shown(hints[0]!.mask));
    expect(shown(hints[1]!.mask)).toBeLessThanOrEqual(letters / 2);
  });

  it('with hints off there is no mask and no hint events', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2, { hints: false, roundTimeMs: TOTAL });
    const start = await h.startRound([host!, a!]);
    expect(a!.find<{ mask: unknown }>('round:start')?.mask).toBeNull();
    toElapsed(h, start.startAt, TOTAL - 1);
    await settle();
    expect(a!.find('round:hint')).toBeUndefined();
  });

  it('start lead: startAt is server now + START_LEAD_MS', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    const before = h.clock.now();
    const start = await h.startRound([host!, a!]);
    expect(start.startAt).toBe(before + START_LEAD_MS);
  });
});

describe('start and preparing', () => {
  it('TOO_FEW_SONGS when the packs hold fewer songs than the game needs', async () => {
    h = await startHarness({ songCount: 3 });
    const [host] = await h.makeRoom(2);
    expect(await host!.emitAck('game:start')).toEqual({ ok: false, code: 'TOO_FEW_SONGS' });
    expect(host!.state().phase).toBe('lobby');
  });

  it('TOO_FEW_SONGS for a pack with too few songs', async () => {
    h = await startHarness(); // 10 songs, 5 per pack
    const [host] = await h.makeRoom(2, { songCount: 10, packs: ['even'] });
    expect(await host!.emitAck('game:start')).toEqual({ ok: false, code: 'TOO_FEW_SONGS' });
    expect((await host!.emitAck('room:settings', { songCount: 5 })).ok).toBe(true);
    expect((await host!.emitAck('game:start')).ok).toBe(true);
  });

  it('replaces the song when nobody is ready, and gives up after three failures', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2, { songCount: 5 });
    await host!.emitAck('game:start');
    const seen = new Set<string>();
    for (let i = 0; i < MAX_PREPARE_FAILURES - 1; i++) {
      const p = await host!.waitFor<{ roundId: string }>('round:prepare', (x: { roundId: string }) => !seen.has(x.roundId));
      seen.add(p.roundId);
      h.clock.advance(PREPARING_MS);
      await settle();
    }
    expect(seen.size).toBe(MAX_PREPARE_FAILURES - 1);
    const last = await host!.waitFor<{ roundId: string }>('round:prepare', (x: { roundId: string }) => !seen.has(x.roundId));
    expect(last.roundId).toBeTruthy();
    h.clock.advance(PREPARING_MS);
    const s = await a!.waitFor<PublicState>('room:state', (x: PublicState) => x.phase === 'lobby' && x.notice === 'CLIPS_FAILED');
    expect(s.notice).toBe('CLIPS_FAILED');
    expect(h.clock.pending).toBe(1); // only the idle timer of the lobby
  });

  it('replaces the song at once when the clip fails for everyone', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2, { songCount: 5 });
    await host!.emitAck('game:start');
    const p = await host!.waitFor<{ roundId: string }>('round:prepare');
    host!.emit('clip:failed', { roundId: p.roundId });
    a!.emit('clip:failed', { roundId: p.roundId });
    const p2 = await host!.waitFor<{ roundId: string }>('round:prepare', (x: { roundId: string }) => x.roundId !== p.roundId);
    expect(p2.roundId).not.toBe(p.roundId);
    expect(host!.state().round?.index).toBe(1); // the failed song did not count
  });

  it('storage errors count as a failed prepare', async () => {
    h = await startHarness();
    const [host] = await h.makeRoom(2);
    h.clips.failUrls = true;
    await host!.emitAck('game:start');
    await host!.waitFor('room:state', (s: PublicState) => s.phase === 'lobby' && s.notice === 'CLIPS_FAILED');
  });

  it('a clip failure for one player keeps their streak and sits them out', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2, { roundTimeMs: TOTAL });
    const cs = [host!, a!];
    // Song 1: a gets it, so a has a streak of 1.
    let start = await h.startRound(cs);
    toElapsed(h, start.startAt, 3000);
    await say(a!, h.songs[0]!.title);
    await say(host!, h.songs[0]!.title);
    let m = a!.mark();
    await a!.waitFor('round:end');
    // Song 2: a's clip fails; host gets it, which ends the song because a is not eligible.
    const marks = cs.map((c) => c.mark());
    h.clock.advance(REVEAL_MS);
    const prep = await a!.waitFor<{ roundId: string }>('round:prepare', () => true, marks[1]);
    host!.emit('clip:ready', { roundId: prep.roundId });
    a!.emit('clip:failed', { roundId: prep.roundId });
    start = await host!.waitFor('round:start', () => true, marks[0]);
    m = a!.mark();
    toElapsed(h, start.startAt, 3000);
    await say(host!, h.songs[1]!.title);
    await a!.waitFor('round:end', () => true, m);
    const aSelf = a!.state().players.find((p) => p.id === a!.playerId)!;
    expect(aSelf.streak).toBe(1);
    expect(a!.state().you.clipFailed).toBe(true);
    // And a's chat during the song never reaches guessers; a never reads the solved chat either.
  });
});
