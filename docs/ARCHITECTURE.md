# Architecture

## Overview

```
Browser (React)  <-- Socket.IO -->  Game server (Node)  -->  Catalogue
      |                                    |
      +------ signed clip URL ------>  Clip storage (S3 / CDN)
```

The server owns the game. Browsers download clips straight from storage so the game server never carries audio.

## Folders

```
apps/
  web/src/
    audio/        clock sync, preload, scheduled playback
    components/   screens (Home, Lobby, Picking, Round, Reveal, Results) and their parts
    state/        store fed by socket events
  web/src/admin, legal, share     admin page, privacy page, share image
  server/src/
    socket/       handlers: validate, check permission, call the room
    room/         room.ts, machine.ts, timers.ts, registry.ts
    catalog/      songs in Postgres or songs.json, held in memory
    clips/        signed URLs, cutting clips
    reports/      reports from players
    admin/        login and admin HTTP API, see ADMIN.md
packages/shared/src/
  events.ts  schemas.ts  constants.ts  scoring.ts  matching.ts  hints.ts
catalog/
  sources/  clips/  songs.json     (audio is git-ignored)
scripts/import-catalog.ts
```

## Room phases

```
lobby -> [picking] -> preparing -> playing -> reveal -> (next song or) finished -> lobby
          DJ only
```

| Phase | Ends when | Limit |
| --- | --- | --- |
| `lobby` | Host starts, with 2 or more players | none |
| `picking` | DJ chooses, or time runs out | 10 s |
| `preparing` | Everyone sent `clip:ready`, or time runs out | 5 s |
| `playing` | All eligible players correct, or time runs out | 15 to 30 s |
| `reveal` | Time runs out | 7 s |
| `finished` | Host chooses play again | room closes after 10 min |

If no guesser is ready when `preparing` ends, replace the song. After 3 failures in a row, return to the lobby with an error. A skipped or failed song does not count; see items 23 to 29 in `DECISIONS.md`.

An idle lobby closes after 30 minutes.

## Data

```ts
type Room = {
  code: string; hostId: string; settings: Settings; phase: Phase;
  players: Map<string, Player>;
  round: Round | null; roundIndex: number;
  usedSongIds: Set<string>;
};

type Player = {
  id: string; sessionToken: string; name: string; avatar: number;
  score: number; streak: number; connected: boolean;
};

type Round = {                       // server only, never sent whole
  id: string; song: Song; djId: string | null;
  startAt: number; endAt: number;
  correct: Map<string, { at: number; points: number }>;
  hintIndexes: number[];
};

type Song = {
  id: string; title: string; aliases: string[]; artists: string[];
  language: string; year: number; packs: string[];
  clipKey: string;                   // random, never derived from the title
  artworkUrl?: string; youtubeId?: string;
  rights: { holder: string; reference: string; expiresOn?: string };
};
```

Build the client's view with one function, `toPublicState(room, playerId)`. Never send a `Room`, `Round` or `Song` directly.

Rooms live in memory. A server restart ends current games, which is acceptable until milestone 5.

## Playing in sync

This is the hardest part. Build it first.

1. **Unlock.** Create and resume the `AudioContext` in the Join or Create click.
2. **Measure the clock.** Send `clock:ping` 5 times. For each reply, `offset = serverTime - (sentAt + receivedAt) / 2`. Keep the offset from the fastest round trip. Repeat every 60 seconds outside a round.
3. **Preload.** On `round:prepare`, fetch the clip, run `decodeAudioData`, then send `clip:ready`.
4. **Start.** The server sends `round:start` with `startAt` set 1500 ms ahead.
5. **Schedule.** The client works out the delay and calls `source.start()` on the audio clock.

```ts
const delay = (startAt - (Date.now() + offset)) / 1000;
if (delay >= 0) source.start(ctx.currentTime + delay);
else source.start(ctx.currentTime, -delay);   // late: jump to the right place
```

The same late branch handles a player joining or rejoining mid-song. Bluetooth headphones add delay that cannot be fully corrected.

On iPhone, the silent switch can mute web audio. The sound test on the home screen should mention it.

## Checking a guess

The server records when a message arrives and uses that time for scoring. It accepts guesses from `startAt` until `endAt`.

```
clean(text):
  Unicode NFKD, lowercase
  remove U+0300 to U+036F only
  Unicode NFC
  cut "(feat ...)", "(from ...)" and "[...]" sections
  "&" becomes "and"
  remove everything except letters, marks, numbers and spaces
  collapse spaces, trim

compare(guess, answer):
  remove spaces from both
  distance = Levenshtein(guess, answer)
  limit = 0 if the answer has 4 characters or fewer, 1 for 5 to 8, 2 for 9 or more
  distance <= limit      -> correct
  distance == limit + 1  -> close, only if the answer has 5 or more characters
  otherwise              -> wrong
```

Compare with the title and every alias and take the best result. If a title or alias contains a number, the numbers must match exactly, so "Summer of 68" does not pass for "Summer of 69".

`clean` must not return an empty string for a real title. The catalogue import rejects such songs until they have an alias.

## Chat routing

| Sender | Message | Who sees it |
| --- | --- | --- |
| Guesser | Wrong | Everyone |
| Guesser | Close | Everyone sees the message; only the sender sees "Close" |
| Guesser | Correct | No one; everyone sees "Asha got it" |
| Already correct | Anything | Others who are correct, and the DJ |
| Has the artist bonus but not the title | A message with any word of 4 or more letters from the artist's name | Only players with both title and artist, and the DJ |
| Has the title but not the artist, bonus on | Anything | Others who have the title, and the DJ |
| Clip failed | Anything | Only players with everything there is to get, and the DJ |
| Guesser, artist bonus on | The right artist | No one; the sender gets the bonus |
| DJ | Anything from picking until the reveal | Rejected |

A close guess is shown to everyone, as in Skribbl. If testing shows this gives too much away, hide it.

## Keeping it fair

- The clip URL is signed, expires in 2 minutes and contains only a random key
- Tags are removed from clip files
- Storage does not allow listing files
- At most 5 messages in 3 seconds per player, 120 characters each
- At most 30 room creates and joins a minute per IP address, enough for full rooms on one network. Coming back to a seat with a valid token has its own limit of 120 a minute
- At most 100 open connections and 20 open rooms per IP address
- A client that stops reading is disconnected once 256 KB is waiting for it
- Song-recognition apps cannot be blocked. Speed scoring makes them less useful

## Security

- `sessionToken` is random, at least 128 bits, stored in the browser and never sent to other players
- Room codes use `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, which leaves out I, L, O, 0 and 1
- Accept sockets only from the configured web origin
- The admin page needs a real login and is a separate route

Keep as little personal data as possible: a display name while the room exists, and no chat history after it closes. Publish a short privacy notice before launch.

## Running it

- Web: any static host
- Server: one long-running Node process that supports WebSockets. Serverless functions do not suit this
- Clips: S3-compatible storage behind a CDN, with CORS allowing the web origin

A 30-second MP3 at 128 kbps is about 480 KB. A 10-song game with 8 players downloads about 38 MB.

To grow past one server, keep each room on one server and route players by room code. Add Redis for the room directory. Do not share live room state between servers.

## Decisions

| Decision | Why | Alternative |
| --- | --- | --- |
| Host our own clips | Exact sync, no title shown, no outside player rules | YouTube, rejected in `MUSIC.md` |
| Web Audio API | Can start at an exact moment | `<audio>` starts less precisely |
| Socket.IO | Reconnection, rooms and acknowledgements built in | Plain WebSocket, more to write |
| Rooms in memory | Simple and fast; games are short | Redis from the start |
| JSON catalogue or Postgres | No database needed to play or develop; Postgres for a real catalogue | Postgres only |
