# Roadmap

Each milestone ends with something you can play or check. Finish one before starting the next.

A ticked box means built and covered by automated tests. The "Done when" lines of milestones 1, 2 and 3 need real phones, real people and real songs, and are still open. `docs/PROGRESS.md` lists what is left.

## 0. Setup
- [x] pnpm workspace with `web`, `server` and `shared`
- [x] All scripts listed in `CLAUDE.md`
- [x] Lint, types and tests run on every push
- [x] `catalog:import` works on 10 songs

**Done when** a fresh clone runs with `pnpm install && pnpm dev`.

## 1. Synced sound
- [x] Create and join a room
- [x] Clock measurement, preload and scheduled start
- [x] Unlock sound on tap

**Done when** two laptops and two phones, one of them an iPhone, start a clip together with no obvious echo.

This is first because the game does not work without it.

## 2. Playable game (MVP)
- [x] Room phases and timers
- [x] Guess checking, chat routing, hints, scoring
- [x] Lobby, round, reveal and results screens
- [x] Rejoin and host change

**Done when** 4 people finish a 10-song game without help.

## 3. Polish and first release
- [x] The full `DESIGN.md` look, including mobile and all listed states
- [x] Rate limits and signed clip URLs
- [x] Privacy notice and rights contact
- [ ] Release check in `TESTING.md` passes
- [ ] 100 or more songs

**Done when** strangers can play from a link.

## 4. Version 1
- [x] DJ mode
- [x] Packs, artist bonus, reactions, vote skip and vote kick
- [x] Catalogue in Postgres, with an admin page
- [x] YouTube player on results, share image

## 5. Growth
- [ ] More than one server
- [ ] Accounts, daily challenge, public rooms
- [ ] Moderation for public rooms, before they open

## Starting prompts for Claude Code

Work on one milestone at a time:

> Read CLAUDE.md and docs/ROADMAP.md. Plan milestone 0, show me the plan, then build it.

> Read docs/ARCHITECTURE.md, "Playing in sync", and docs/PROTOCOL.md. Build milestone 1. Write tests for the clock offset calculation first.

> Build scoring, hints and matching in packages/shared, tests first, using the tables in docs/TESTING.md. Do not touch the interface yet.
