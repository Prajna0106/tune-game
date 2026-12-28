# CLAUDE.md

Instructions for Claude Code (or any developer) working in this repo. Read this first, then the doc for the area you are changing.

## What this is

A multiplayer browser game in the style of Skribbl. A song clip plays for everyone in a room at the same moment, and players race to type the song's name. "Tune Game" is a working title.

| Doc | Read it when you are changing |
| --- | --- |
| `docs/PRD.md` | Rules, scoring, settings, scope |
| `docs/ARCHITECTURE.md` | Server, state, audio sync, answer matching |
| `docs/PROTOCOL.md` | Any Socket.IO event |
| `docs/MUSIC.md` | Songs, clips, YouTube, rights |
| `DESIGN.md` | Anything the player sees |
| `docs/TESTING.md` | Tests and the pre-release check |
| `docs/ROADMAP.md` | What to build next |

If code and docs disagree, stop and say so. If a change alters behaviour, update the doc in the same commit.

## Stack

- TypeScript in strict mode, pnpm workspaces, current Node LTS
- `apps/web`: React, Vite, CSS modules with the tokens in `DESIGN.md`
- `apps/server`: Node, Fastify, Socket.IO
- `packages/shared`: event types, Zod schemas, constants, scoring, answer matching
- Vitest for unit and socket tests, Playwright for browser tests
- Clips on S3-compatible storage; a local folder in development
- Catalogue in `catalog/songs.json` until milestone 4, then Postgres

Ask before adding a dependency that overlaps with one of these.

## Commands

Milestone 0 creates these scripts. Keep the names.

```
pnpm dev              # web on :5173, server on :3001
pnpm test             # unit and socket tests
pnpm test:e2e         # Playwright
pnpm typecheck
pnpm lint
pnpm catalog:import   # cut clips with ffmpeg and update songs.json
```

Before calling a task done, run `pnpm typecheck && pnpm lint && pnpm test`.

## Rules that must not be broken

1. **The server decides everything.** Song choice, timing, correctness and score are computed on the server. The client only displays and sends input.
2. **The answer never reaches a guesser early.** Before `round:end`, no title, artist, artwork, song ID or YouTube ID may be sent to a guesser. This includes logs in the browser, clip file names and audio file tags. Only the DJ sees titles, through `dj:choices`.
3. **Never play a round from YouTube.** Do not hide, cover, shrink or extract audio from a YouTube player. YouTube appears only on the results screen, as a normal visible player. See `docs/MUSIC.md`.
4. **Validate every incoming event** with its Zod schema, then check that this player may do this in the current phase.
5. **Room phase changes happen in one place**, `apps/server/src/room/machine.ts`. Handlers call it; they do not set the phase.
6. **Every timer belongs to a room** and is cleared when the phase changes or the room closes.
7. **Player text is plain text.** Never render names or chat as HTML.
8. **No magic numbers.** Game values live in `packages/shared/src/constants.ts` and match the PRD.

## Conventions

- Pure logic (scoring, matching, hints) goes in `packages/shared`, takes time and randomness as arguments, and has unit tests.
- Named exports. No `any`; use `unknown` and narrow it.
- Files are `kebab-case.ts`; React components are `PascalCase.tsx`.
- Events are `noun:verb`, as listed in `docs/PROTOCOL.md`.
- Times are milliseconds. Timestamps are server epoch milliseconds and end in `At`.
- Commits: `feat:`, `fix:`, `docs:`, `test:`, `chore:`.

## Easy mistakes in this project

- Browsers block sound until the user taps. Unlock the `AudioContext` inside the Join or Create click.
- Do not start audio when a message arrives. Schedule it for `startAt` using the clock offset.
- A phone's clock can be minutes wrong. Never compare `Date.now()` with a server time without the offset.
- Do not strip all Unicode marks when cleaning answers. That destroys Hindi vowel signs. Strip only U+0300 to U+036F.
- A refresh is not a new player. Restore the seat from the session token.
