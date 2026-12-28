# Progress

Build through milestone 3, led by one coordinating session with parallel agents. A new session should read this first.

## Stages
- [x] Stage 1: foundation
- [x] Stage 2: parallel build (A logic, B server, C audio, D interface, E songs), merged in the order A, E, B, C, D
- [x] Stage 3: integration. `pnpm test:e2e` plays 5 songs with two browser windows, refreshes mid-song, and checks mobile width
- [x] Stage 4: three independent reviews (security, rules, interface). Confirmed problems fixed with tests; open items are in `docs/DECISIONS.md` 20 and 22

## Run it
`cp .env.example .env && pnpm install && pnpm catalog:test-sources && pnpm catalog:import && pnpm dev`, then open http://localhost:5173 in two windows. `?fake=1` shows the interface with a scripted fake game. `pnpm test:e2e` starts both servers itself.

## Checks (last run)
`pnpm typecheck`, `pnpm lint`, `pnpm test` (209 tests) and `pnpm test:e2e` (3 tests).

## Not done
Needs the owner: real phones, real licensed songs (100+) with rights, privacy notice contact, hosting. Version 1: DJ mode, packs UI and counts, artist bonus, reactions, vote skip.
