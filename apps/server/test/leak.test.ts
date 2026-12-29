import { afterEach, describe, expect, it } from 'vitest';
import { REJOIN_GRACE_MS, type PublicState } from '@tune/shared';
import { secretsOf } from './helpers/fakes';
import { startHarness, settle, type Harness, type TestClient } from './helpers/harness';
import { djPick, findGuess, marksOf, say, toElapsed, waitPhase } from './helpers/game';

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

  it('a guesser learns nothing in DJ mode, about the song or about the choices', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(4, { mode: 'dj', turnsPerPlayer: 1 });
    const [dj, a, b, c] = cs as [TestClient, TestClient, TestClient, TestClient];
    const marks = marksOf(cs);
    await dj.emitAck('game:start');
    await waitPhase(b, 'picking');
    // b refreshes while the DJ is picking.
    b.close();
    await settle();
    const b2 = await h.connect();
    await b2.emitAck('room:join', { code: dj.code, name: 'B', avatar: 1, sessionToken: b.token });
    await waitPhase(b2, 'picking');

    const now = [dj, a, b2, c];
    const start = await djPick(now, dj, 1, [marks[0]!, marks[1]!, 0, marks[3]!]);
    const song = h.songs[1]!;
    toElapsed(h, start.startAt, 6000);
    await say(a, song.title);
    await say(a, `it is ${song.title} by ${song.artists[0]}`); // solved chat: a and the DJ
    await say(b2, findGuess(song, 'close'));
    // c refreshes mid-song.
    c.close();
    await settle();
    const c2 = await h.connect();
    await c2.emitAck('room:join', { code: dj.code, name: 'C', avatar: 1, sessionToken: c.token });
    await waitPhase(c2, 'playing');
    toElapsed(h, start.startAt, 23_000);
    toElapsed(h, start.startAt, 31_000);
    await b2.waitFor('round:end');
    await c2.waitFor('round:end');

    const secrets = h.songs.slice(0, 3).flatMap(secretsOf);
    for (const guesser of [b, b2, c, c2]) {
      expectNoSecrets(beforeRoundEnd(guesser), secrets);
      expect(guesser.find('dj:choices')).toBeUndefined();
    }
    // The choices the DJ did not take stay secret after the round too.
    expect(JSON.stringify(b2.log)).not.toContain(h.songs[0]!.title);
    expect(a.find('dj:choices')).toBeUndefined();
  });

  it('the artist never reaches a guesser before round:end in titleArtist mode', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(4, { guessMode: 'titleArtist' });
    const [full, titleOnly, artistOnly, none] = cs as [TestClient, TestClient, TestClient, TestClient];
    const song = h.songs[0]!;
    const artist = song.artists[0]!;
    const start = await h.startRound(cs);
    toElapsed(h, start.startAt, 3000);
    await say(full, song.title);
    await say(full, artist);
    await say(titleOnly, song.title);
    await say(artistOnly, artist);
    // Everything here names the artist, from players who already have the bonus.
    await say(full, `it was ${artist} of course`);
    await say(artistOnly, artist);
    await say(artistOnly, `surely ${artist}`);
    await say(artistOnly, `${artist.split(' ')[0]}, I think`); // one word of the name is enough
    const solved = await full.waitFor<{ text: string; scope: string }>('chat:message', (m) => m.text.startsWith('surely'));
    expect(solved.scope).toBe('solved');

    // The one without the artist refreshes.
    titleOnly.close();
    await settle();
    const titleOnly2 = await h.connect();
    await titleOnly2.emitAck('room:join', { code: full.code, name: 'T', avatar: 1, sessionToken: titleOnly.token });
    const state = await titleOnly2.waitFor<PublicState>('room:state');
    expect(state.you.correct?.title).toBe(song.title);
    expect(state.you.artist).toBeNull();
    toElapsed(h, start.startAt, 31_000);
    await none.waitFor('round:end');
    await titleOnly2.waitFor('round:end');

    expectNoSecrets(beforeRoundEnd(none), [...secretsOf(song), artist.split(' ')[0]!]);
    expectNoSecrets(beforeRoundEnd(titleOnly), song.artists);
    expectNoSecrets(beforeRoundEnd(titleOnly2), song.artists);
    expectNoSecrets(beforeRoundEnd(artistOnly), [song.title, ...song.aliases, song.id]);
  });

  it('only dj:choices would carry titles, and it is never sent in auto mode', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    await h.startRound([host!, a!]);
    expect(host!.find('dj:choices')).toBeUndefined();
    expect(a!.find('dj:choices')).toBeUndefined();
  });
});
