# Decisions

Small decisions made while building. Newest last. Anything that would change the rules, cost money or need an account is not decided here; it goes to the owner.

1. **pnpm 12 and Node 24.** Installed pnpm with npm. `allowBuilds: esbuild` is set in `pnpm-workspace.yaml` so installs do not stop.
2. **Shared package is consumed as TypeScript source** (`exports` points at `src/index.ts`). No build step; Vite, Vitest and tsx all read it directly.
3. **Zod 3**, Fastify 5, Socket.IO 4, React 19, Vite 6, Vitest 3 (workspace via `projects`).
4. **Dependencies were all installed in stage 1** (including the S3 SDK, Testing Library, jsdom, Playwright) so parallel agents never touch `package.json` or the lockfile.
5. **Protocol additions.** `PublicState` gained `you`, `reveal`, `results`, `notice`, `serverTime`; error code `CLIPS_FAILED` added for "3 failures in a row". Documented in `PROTOCOL.md`.
6. **Settings include DJ and artist-bonus fields** (`mode`, `turnsPerPlayer`, `guessMode`) so the schema does not change in version 1. Milestones 0 to 3 build `auto` mode and title guessing only.
7. **Test songs.** `pnpm catalog:test-sources` makes 10 tone-pattern WAVs in `catalog/sources` (git-ignored); `catalog/songs.json` has 10 made-up titles with rights `holder: "test"`. Clips are cut by `pnpm catalog:import`.
8. **Milestone 3 "100 or more songs" and "release check"** need real, licensed music and real devices. They cannot be done by the build and are listed as owner tasks.
9. **Socket-facing interfaces for parallel work** (`SongStore`, `ClipService`, `AudioEngine`) are defined in stage 1 as types, with stub implementations that throw, so each agent builds against a fixed shape.
10. **Host handover** happens on leave, kick or grace expiry, not on a plain disconnect, so a refresh does not cost the host role.
11. **Seat count** for "everyone but one leaves" counts seats, including those inside the 60 s grace.
12. **Extra `room:state` push** after each correct guess keeps scores and the "got it" mark live.
13. **Chat echo.** The server sends a sender's own `chat:message` back to them, in the normal routing. The client handles `guess:result close` arriving before or after it.
14. **Clip-failed players** may chat to the solved scope, cannot score that song, and never receive solved chat.
15. **Preparing** starts the song if at least one connected player is ready. A replacement song comes only from songs unused in this room; if none remain the game returns to the lobby with `CLIPS_FAILED`.
16. **Guesses before `startAt`** are refused with `WRONG_PHASE`. The input is enabled during the 1.5 s lead; the e2e test waits for it.
17. **Playwright e2e** guesses by trying every catalogue title (wrong guesses cost nothing), so tests never need the answer from the server.
18. **Pack list and pack counts** are not yet in `PublicState`, so the lobby cannot edit packs and the host cannot see counts. Packs are version 1 in the PRD; recorded as unfinished.
19. **Review fixes (stage 4).** A `clip:failed` sent after the song starts no longer protects the streak. `guessMode: "titleArtist"` is `NOT_ALLOWED` and not offered in the lobby (version 1). Invisible format characters are stripped from names and chat; a name left empty is `NAME_INVALID`. The clip route echoes the matching request origin from the `WEB_ORIGIN` list. The lobby counts connected players for the Start button.
20. **Known limits, not fixed.** (a) Kick bans the session token only. A kicked player who clears storage can join again; a stronger ban needs a persistent client id or IP rules, which would also hit friends on one network, so it is left for the vote-kick work in version 1. (b) Only chat and joins are rate limited; `room:settings`, `clip:*` and `clock:ping` are not. (c) Join limit uses the socket address; behind a proxy it needs a trusted-proxy setting. (d) No lobby idle timeout or room cap. (e) A second-round clip failure with no unused songs returns to the lobby with `CLIPS_FAILED` (happens with the 10-song test catalogue at 10 songs per game). (f) The ghost-seat race reported in review did not reproduce: the socket is bound before the clip URL is awaited.
21. **Interface review fixes.** The reconnect bar now takes space in the layout instead of covering the timer. The avatar picker is one tab stop with arrow keys. Non-Latin text (titles, chat, names) gets a `lang` tag from its script. Short-height screens compact the tape without needing `visualViewport`. "reconnecting" is no longer clipped in the score list. Placeholder text uses `--ink-soft`. The timer is centred on desktop. The preload retries once before sending `clip:failed`, and a superseded preload never reports a failure.
22. **Interface items left open.** The YouTube player is column width (326 px at 390 px wide), not edge to edge. A single masked word longer than about 15 characters could overflow the tape on a phone; the test catalogue has none, so check it with real titles. Keyboard use was checked by script, not by a person with a screen reader.
