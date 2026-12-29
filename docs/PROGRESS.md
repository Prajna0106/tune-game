# Progress

Everything in version 1 (milestones 0 to 4 in `ROADMAP.md`) is built. Milestone 5 is not started. A new session should read this first.

## Stages
- [x] Milestones 0 to 3: foundation, game server, audio, interface, test songs
- [x] Version 1, server: DJ mode, artist bonus, reactions, votes to skip and remove, reports, masked words, no repeats, packs with counts
- [x] Version 1, storage: Postgres catalogue and reports, the `/admin` page, clip cutting on upload
- [x] Version 1, interface: all the above, YouTube on results, share picture, privacy page
- [x] Dockerfile, CI and `docs/DEPLOY.md`
- [x] New look: colours, type, icons, characters and every screen. See `DESIGN.md` and `docs/DECISIONS.md` 48 to 50
- [x] Three independent reviews (rules, security, interface). The confirmed problems are fixed. What was left on purpose is in `docs/DECISIONS.md` 20 and 44 to 47

## Run it
`cp .env.example .env && pnpm install && pnpm catalog:test-sources && pnpm catalog:import && pnpm dev`, then open http://localhost:5173 in two windows. `?fake=1` shows the interface with a scripted fake game. `pnpm test:e2e` starts its own servers. The import needs ffmpeg.

## Checks (last run, on Windows)
- `pnpm typecheck` and `pnpm lint`: clean
- Unit, socket and component tests: 585 tests (shared 79, server 234, web 272). The last run, after the new look, had ffmpeg but no Postgres: 571 passed and the 14 that need Postgres were skipped. Those passed in the run before it, and the server has not changed since. See `docs/TESTING.md`
- `pnpm test:e2e`: 8 passed
- The web build and `docker build` succeed

Not run: clips from real S3 storage, and anything on a real phone or with a screen reader.

## Left for the owner
1. 100 or more licensed songs, each with a rights entry. The catalogue holds 10 generated test songs
2. A contact address for privacy and rights complaints (`VITE_CONTACT_EMAIL`). Without it the privacy page says that none is set
3. An admin password (`pnpm admin:password`), a host, storage and a database; see `docs/DEPLOY.md`
4. The release check by hand in `docs/TESTING.md`, above all sound on an iPhone and four devices in one room
5. A game with real people, to judge the timing, the hints and the scoring
6. Zod 3 has a published advisory (GHSA-mrhx-c7xc-m3w5). Socket messages are capped at 16 KB, which limits it. Moving to the next major version is the full fix
