# Socket protocol

Types and Zod schemas live in `packages/shared`. This file and those types must match.

Client events that need an answer use a Socket.IO acknowledgement:

```ts
type Ack<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };
```

## Client to server

| Event | Payload | Allowed | Reply |
| --- | --- | --- | --- |
| `clock:ping` | `{ sentAt }` | Always | `{ serverTime }` |
| `room:create` | `{ name, avatar, clientId? }` | Not in a room | `{ code, playerId, sessionToken }` |
| `room:join` | `{ code, name, avatar, sessionToken?, clientId? }` | Not in a room | `{ playerId, sessionToken }` |
| `room:leave` | none | In a room | none |
| `room:settings` | `Partial<Settings>` | Host, `lobby` | `{}` |
| `room:kick` | `{ playerId }` | Host | `{}` |
| `room:voteKick` | `{ playerId }` | In a room, not yourself | `{}` |
| `report:send` | `{ kind: "player", playerId, reason } \| { kind: "song", songId, reason }` | In a room. A song only after it has been revealed | `{}` |
| `game:start` | none | Host, `lobby`, 2 or more players | `{}` |
| `dj:pick` | `{ choice: 0 \| 1 \| 2 }` | DJ, `picking` | `{}` |
| `clip:ready` | `{ roundId }` | `preparing` or `playing` | none |
| `clip:failed` | `{ roundId }` | `preparing` or `playing` | none |
| `chat:send` | `{ text }` | Not the DJ in `picking`, `preparing` or `playing` | `{}` |
| `reaction:send` | `{ emoji }` | In a room | none |
| `round:voteSkip` | `{ roundId }` | `playing` | `{}` |
| `game:again` | none | Host, `finished` | `{}` |

Guesses use `chat:send`. The server decides whether a message is a guess.

## Server to client

| Event | Payload | Sent to |
| --- | --- | --- |
| `room:state` | `PublicState` | Each player, on join, rejoin and any lobby or phase change |
| `room:kicked` | none | That player |
| `room:closed` | none | Everyone, when the room ends |
| `dj:choices` | `{ choices: { title, artist }[], endAt }` | DJ only |
| `round:prepare` | `{ roundId, clipUrl }` | Everyone |
| `round:start` | `{ roundId, startAt, endAt, mask, language, decade }` | Everyone |
| `round:hint` | `{ roundId, mask }` | Everyone |
| `round:playerCorrect` | `{ playerId, place }` | Everyone |
| `guess:result` | `{ result: "correct", points, title } \| { result: "artist", points, name } \| { result: "close" }` | The guesser |
| `chat:message` | `{ id, playerId, text, scope: "all" \| "solved" }` | See chat routing in `ARCHITECTURE.md` |
| `reaction:show` | `{ playerId, emoji }` | Everyone |
| `round:end` | `{ song, scores, nextAt }` | Everyone |
| `game:end` | `{ ranking, songs }` | Everyone |

`mask` is an array of words. Each word is an array of characters, with `null` for a hidden one: `[["T", null, null], [null, null]]`. It is `null` when hints are off. The server never sends hidden letters.

`song` in `round:end` and `songs` in `game:end` contain title, artists, year, artwork and YouTube ID. This is the first time guessers receive them.

`PublicState` contains the code, host, settings, phase, players with scores, and the timing and mask of the current round. For a player who is rejoining it also contains `clipUrl`. The exact shape is `PublicState` in `packages/shared/src/types.ts`; the extra fields are:

- `you`: this player's id, `correct` (`{ points, title }` once they got it, for them only), `artist` (`{ points, name }` once they got the artist bonus, for them only), `clipFailed`, `knowsAnswer` (they left this song knowing the answer and joined again, so they sit it out), `votedSkip` and `votedKick`
- `picking`: `{ djId, endAt, index, total }`, present in the picking phase. It never holds titles
- `lobby`: `{ packs: { id, count }[], available, needed }`, present in the lobby phase
- `votesNeeded`: more than half of the connected players, for `round.skipVotes`
- `kickVotesNeeded`: the same but never fewer than 2, for each player's `kickVotes`
- `reveal`: song, scores and `nextAt`, present in the reveal phase
- `results`: ranking and songs, present in the finished phase
- `notice`: an error code when the game returned to the lobby, such as `CLIPS_FAILED`
- `serverTime`: server epoch milliseconds when the state was built

`room:settings` accepts a strict partial of `Settings`; unknown keys are `BAD_PAYLOAD`. 

`clientId` is a random id the browser keeps in local storage. A removed player's `clientId` and session token are both refused with `KICKED`. It is never sent to other players.

## Error codes

| Code | Message shown |
| --- | --- |
| `ROOM_NOT_FOUND` | That room has ended. Create a new one. |
| `ROOM_FULL` | This room is full. |
| `KICKED` | You were removed from this room. |
| `NAME_INVALID` | Use a name of 1 to 16 characters. |
| `NOT_ALLOWED` | Not shown; log it. |
| `WRONG_PHASE` | Not shown; refresh from `room:state`. |
| `TOO_FEW_SONGS` | Not enough songs. Add packs or play fewer songs. |
| `RATE_LIMITED` | Slow down a little. |
| `BAD_PAYLOAD` | Not shown; log it. |
| `CLIPS_FAILED` | The songs couldn't be loaded. Try starting again. |
| `SERVER_FULL` | Too many rooms are open. Try again in a few minutes. |

## One song in Auto mode

```
server -> all    room:state (preparing)
server -> all    round:prepare
client -> server clip:ready            from each player
server -> all    round:start           startAt is 1500 ms ahead
client -> server chat:send "wrong song"
server -> all    chat:message
client -> server chat:send "right song"
server -> Asha   guess:result correct, with points and title
server -> all    round:playerCorrect
server -> all    round:hint            at 50% and 75%
server -> all    round:end             then 7 s of reveal
```

## One song in DJ mode

```
server -> all    room:state (picking, with djId and endAt)
server -> DJ     dj:choices            3 songs
client -> server dj:pick               or the server picks after 10 s
                                       then as above, from room:state (preparing)
```

A DJ who rejoins while picking gets `dj:choices` again.

## Rules

- A reconnecting client sends `room:join` with its `sessionToken`. A valid token restores the seat and score for 60 seconds.
- Ignore events with an old `roundId`.
- After a reconnect, `room:state` replaces local state completely.
