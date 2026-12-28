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
