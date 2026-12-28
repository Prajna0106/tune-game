import { afterEach, describe, expect, it } from 'vitest';
import { REJOIN_GRACE_MS } from '@tune/shared';
import { secretsOf } from './helpers/fakes';
import { startHarness, settle, type Harness, type TestClient } from './helpers/harness';
import { findGuess, say, toElapsed } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

/** Everything this client received before its first round:end, as lower-case text per event. */
function beforeRoundEnd(c: TestClient): { event: string; text: string }[] {
  const out: { event: string; text: string }[] = [];
  for (const e of c.log) {
    if (e.event === 'round:end') break;
    out.push({ event: e.event, text: JSON.stringify(e.payload ?? null).toLowerCase() });
  }
  return out;
}

function expectNoSecrets(events: { event: string; text: string }[], secrets: string[]): void {
  for (const e of events) {
    for (const s of secrets) {
      expect(e.text.includes(s.toLowerCase()), `${e.event} leaked "${s}"`).toBe(false);
    }
  }
}

describe('leak test', () => {
  it('a guesser learns nothing about the song before round:end', async () => {
    h = await startHarness();
    const [host, a, b] = await h.makeRoom(3);
    const song = h.songs[0]!;
    const secrets = secretsOf(song);

    const start = await h.startRound([host!, a!, b!]);
    toElapsed(h, start.startAt, 6000);

    // The host gets it, then talks to other solved players.
    const ok = await say(host!, song.title);
    expect(ok.ok).toBe(true);
    await say(host!, `it is ${song.title} by ${song.artists[0]}`);
    // Guessers try things.
    await say(a!, 'no idea');
    await say(a!, findGuess(song, 'close'));

    // b refreshes mid-song and comes back with the token.
    b!.close();
    await settle();
    h.clock.advance(REJOIN_GRACE_MS / 12); // still inside the 60 s grace, still mid-song
    const b2 = await h.connect();
    const rj = await b2.emitAck('room:join', { code: host!.code, name: 'ignored', avatar: 3, sessionToken: b!.token });
    expect(rj.ok).toBe(true);
    await b2.waitFor('room:state');
    expect(b2.state().round?.clipUrl).toBeTruthy();

    // Hints at 50% and 75%.
    toElapsed(h, start.startAt, 15_000);
    toElapsed(h, start.startAt, 23_000);
    await settle();
    expect(a!.all('round:hint').length).toBe(2);

    toElapsed(h, start.startAt, 31_000);
    await a!.waitFor('round:end');

    expectNoSecrets(beforeRoundEnd(a!), secrets);
    expectNoSecrets(beforeRoundEnd(b!), secrets);
    // The rejoined player's first room:state, and everything after it until round:end.
    expectNoSecrets(beforeRoundEnd(b2), secrets);

    // The one exception: the player who got it hears their own result.
    const result = host!.find<{ result: string; title?: string }>('guess:result');
    expect(result?.result).toBe('correct');
    expect(result?.title).toBe(song.title);
    // Nobody else ever gets guess:result with a title.
    expect(a!.find<{ result: string }>('guess:result', (p) => p.result === 'correct')).toBeUndefined();

    // After round:end the answer is shown.
    const end = a!.find<{ song: { title: string } }>('round:end');
    expect(end?.song.title).toBe(song.title);
  });

  it('room:state in preparing and playing carries no song fields', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    await h.startRound([host!, a!]);
    const st = a!.state();
    const json = JSON.stringify(st);
    for (const key of ['"title":', '"aliases":', '"artists":', '"youtubeId":', '"artworkUrl":', '"songId":']) {
      expect(json.includes(key), key).toBe(false);
    }
    expect(st.reveal).toBeNull();
    expect(st.results).toBeNull();
    expect(st.you.correct).toBeNull();
  });

  it('only dj:choices would carry titles, and it is never sent in auto mode', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    await h.startRound([host!, a!]);
    expect(host!.find('dj:choices')).toBeUndefined();
    expect(a!.find('dj:choices')).toBeUndefined();
  });
});
