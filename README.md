# Tune Game (working title)

A multiplayer browser game. A song clip plays for everyone in the room, and the fastest to type its name scores the most. Like Skribbl, with music instead of drawings.

**Status:** planning. There is no code yet. Start with milestone 0 in [the roadmap](docs/ROADMAP.md).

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

## Running it (after milestone 0)

You need Node (current LTS), pnpm and ffmpeg.

```
cp .env.example .env
pnpm install
pnpm catalog:import
pnpm dev
```

Then open http://localhost:5173 in two browser windows.
