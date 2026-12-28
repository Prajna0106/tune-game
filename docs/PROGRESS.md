# Progress

Build through milestone 3, led by one coordinating session with parallel agents. A new session should read this first.

## Stages
- [x] Stage 1: foundation
- [x] Stage 2: parallel build (A logic, B server, C audio, D interface, E songs), merged A, E, B, C, D
- [x] Stage 3: integration. Real server and web run together; `pnpm test:e2e` plays 5 songs with two browser windows, refreshes mid-song, and checks mobile width
- [ ] Stage 4: parallel review (security, rules, interface) and fixes

## Run it
`cp .env.example .env && pnpm install && pnpm catalog:test-sources && pnpm catalog:import && pnpm dev`, then open http://localhost:5173 in two windows. `?fake=1` shows the interface with a scripted fake game.

## Not done
See the end of the lead's final report: real phones, real licensed songs (100+), privacy contact, hosting, DJ mode and packs UI (version 1).
