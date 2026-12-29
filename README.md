# Tune Game (working title)

A multiplayer browser game. A song clip plays for everyone in the room, and the fastest to type its name scores the most. Like Skribbl, with music instead of drawings.

**Status:** milestones 0 to 4 are built and tested on one computer. It still needs licensed songs, checks on real phones and hosting. See [progress](docs/PROGRESS.md).

## Documents

| File | What it covers |
| --- | --- |
| [CLAUDE.md](CLAUDE.md) | Rules and conventions for building with Claude Code |
| [DESIGN.md](DESIGN.md) | Look, screens, states, accessibility |
| [docs/PRD.md](docs/PRD.md) | Features, rules, scoring, edge cases |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, audio sync, guess checking |
| [docs/PROTOCOL.md](docs/PROTOCOL.md) | Every Socket.IO event |
| [docs/MUSIC.md](docs/MUSIC.md) | Song sources, rights, making clips |
| [docs/TESTING.md](docs/TESTING.md) | Test cases and release check |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Build order and starting prompts |
| [docs/PROGRESS.md](docs/PROGRESS.md) | What is done and what is left |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Choices made while building |
| [docs/ADMIN.md](docs/ADMIN.md) | Admin page and its API |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Putting it online |

## Running it

You need Node (current LTS), pnpm and ffmpeg.

```
cp .env.example .env
pnpm install
pnpm catalog:test-sources   # 10 made-up test songs; skip this once you have your own
pnpm catalog:import
pnpm dev
```

Then open http://localhost:5173 in two browser windows.
