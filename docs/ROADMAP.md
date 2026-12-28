# Roadmap

Each milestone ends with something you can play or check. Finish one before starting the next.

## 0. Setup
- [ ] pnpm workspace with `web`, `server` and `shared`
- [ ] All scripts listed in `CLAUDE.md`
- [ ] Lint, types and tests run on every push
- [ ] `catalog:import` works on 10 songs

**Done when** a fresh clone runs with `pnpm install && pnpm dev`.

## 1. Synced sound
- [ ] Create and join a room
- [ ] Clock measurement, preload and scheduled start
- [ ] Unlock sound on tap

**Done when** two laptops and two phones, one of them an iPhone, start a clip together with no obvious echo.

This is first because the game does not work without it.

## 2. Playable game (MVP)
- [ ] Room phases and timers
- [ ] Guess checking, chat routing, hints, scoring
- [ ] Lobby, round, reveal and results screens
- [ ] Rejoin and host change

**Done when** 4 people finish a 10-song game without help.

## 3. Polish and first release
- [ ] The full `DESIGN.md` look, including mobile and all listed states
- [ ] Rate limits and signed clip URLs
- [ ] Privacy notice and rights contact
- [ ] Release check in `TESTING.md` passes
- [ ] 100 or more songs

**Done when** strangers can play from a link.

## 4. Version 1
- [ ] DJ mode
- [ ] Packs, artist bonus, reactions, vote skip and vote kick
- [ ] Catalogue in Postgres, with an admin page
- [ ] YouTube player on results, share image

## 5. Growth
- [ ] More than one server
- [ ] Accounts, daily challenge, public rooms
- [ ] Moderation for public rooms, before they open

## Starting prompts for Claude Code

Work on one milestone at a time:

> Read CLAUDE.md and docs/ROADMAP.md. Plan milestone 0, show me the plan, then build it.

> Read docs/ARCHITECTURE.md, "Playing in sync", and docs/PROTOCOL.md. Build milestone 1. Write tests for the clock offset calculation first.

> Build scoring, hints and matching in packages/shared, tests first, using the tables in docs/TESTING.md. Do not touch the interface yet.
