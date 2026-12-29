# DESIGN.md

How the game looks, sounds and behaves on screen. Rules are in `docs/PRD.md`.

## Idea

A house party with a cassette deck. Between songs the lights are up: a marigold sunburst, cream cards and hot pink buttons, like a hand-painted poster. While a song plays the lights go down: a deep peacock night with one bright thing in it, the cassette. The answer is written on its label, and the label fills in as hints arrive.

Principles:

1. **Ears first.** During a round, only the reels, the timer and new guesses move.
2. **The guess box is always ready.** It keeps focus through the whole round on desktop.
3. **Readable across a sofa.** People play on laptops and phones in noisy rooms.
4. **Any script.** Titles may be in Hindi, Tamil, English or a mix.
5. **The cassette is the star.** Decoration goes there, on the sunburst and on the characters. Everything else stays calm.

## Colour

All tokens are in `apps/web/src/styles/tokens.css`. The party palette never changes:

| Token | Hex | Use |
| --- | --- | --- |
| `--night` | `#06292D` | The room with the lights down |
| `--sun` | `#FFBD2F` | The room with the lights up; main buttons and timer with the lights down |
| `--rani` | `#D4145A` | Logo, and main buttons with the lights up |
| `--teal`, `--tomato`, `--violet`, `--sky`, `--pink` | | Cassettes, characters, podium, confetti |
| `--label` | `#FFF7E8` | Paper: the tape label, cards, dialogs, text at night |
| `--ink` | `#07292D` | Text on paper and on the sun |
| `--ink-soft` | `#4B6063` | Secondary text on paper. Not for text on the sun |
| `--hot-ink`, `--correct-ink` | `#B3261E`, `#0B6B43` | Errors and correct, on paper |

Screens do not use the palette directly for surfaces and text. They use role tokens, and the lights decide the value:

| Role | Lights down (round, picking, admin) | Lights up (start, lobby, reveal, results, privacy) |
| --- | --- | --- |
| `--deck`, `--deck-raised` | night, a lighter teal | sun, paper |
| `--text`, `--text-soft` | paper, pale teal | ink, soft ink |
| `--accent`, `--on-accent` | sun, ink | rani, paper |
| `--tape` | sun | rani |
| `--hot`, `--correct` | light coral, mint | hot ink, correct ink |
| `--ring` | sun | ink |

A screen turns the lights up with `data-lights="up"` on its `<main>`. Colour never carries meaning alone: correct also gets a tick, close also gets the word "Close".

## Type

- **Shrikhand**: the game name and the big headings of screens with the lights up. Never for text that must be read fast, and never for a name or a song title, because it has only Latin and Gujarati letters
- **Anek** (variable, with its Latin, Devanagari and Tamil families): everything else. Heavy and slightly wide for titles, scores and buttons

Both are self-hosted, and the browser loads a script only when a text uses it. For another Indian script, add its Anek family.

| Role | Size | Notes |
| --- | --- | --- |
| Masked title | `clamp(1.5rem, 5vw, 3rem)` | Wraps between words, never inside one |
| Timer | `2.25rem` | Tabular numbers |
| Heading | `1.5rem` | |
| Body, chat, input | `1rem` minimum | Smaller input text makes iOS zoom in |
| Small | `0.875rem` | Nothing smaller, except a masked word too long for the tape, which shrinks to fit |

## Space and shape

- Spacing steps: 4, 8, 12, 16, 24, 32, 48 px
- Radius: 26 px for the cassette, 22 px for panels, 14 px for inputs and buttons, round for chips and the guess box
- Buttons have a thick lower edge and go down when pressed, like the keys of a tape deck
- With the lights up, cards stand on a solid edge. With the lights down, panels are separated by colour
- Touch targets are at least 44 px

## Icons and characters

- Icons are from `lucide-react`, with a heavy stroke. An icon alone needs an accessible name
- The 12 avatars are our own drawings in `apps/web/src/avatars`: instruments and party things with faces. The server only knows the number, so keep their order
- Reactions are the only emoji in the interface

## Screens

### Home
Game name, a large cassette on wide screens, name field, avatar picker, **Create room**, and a room code field with **Join**. An invite link opens the same screen with the code filled in. Below: "Turn your sound up" and a **Test sound** button.

### Lobby
The room code on a ticket with **Copy link**, the players as large characters with an empty ring for each free seat, song packs and settings. A crown marks the host. Only the host can edit settings; others see them read-only. Choices with a few options show all of them side by side, not in a menu. The host removes a player from the options button beside the player. **Start game** and **Leave room** float in a dark bar at the bottom, always in reach. **Start game** is disabled below 2 players, with the reason beside it.

### Round, desktop (900 px and wider)

```
+--------------------------------------------------------------+
| Song 3 of 10                  0:21                 Vol ----- |
+-------------+----------------------------------+-------------+
| 1 Asha  940 |      +------------------------+  | ravi: hello |
| 2 Ravi  815 |      | _ _ _   _ _ _ _   _ _  |  | asha got it |
| 3 Meera 600 |      |     (O)========(O)     |  | meera: tum  |
| 4 Sam   410 |      +------------------------+  |             |
|             |        Hindi, 2010s              | [guess    ] |
+-------------+----------------------------------+-------------+
```

### Round, mobile

```
+------------------------+
| 3/10      0:21     Vol |
|  _ _ _  _ _ _ _  _ _   |
|     (O)======(O)       |
| Asha 940 | Ravi 815 |> |   scores scroll sideways
| chat, newest at bottom |
| [ guess          ] Go  |   stays above the keyboard
+------------------------+
```

The tape shrinks when the keyboard opens. The timer, blanks and input must all stay visible. On short screens the reels go first, at 600 px high or less. Reactions and Skip go at 440 px or less on narrow screens. Long titles use smaller type.

### Picking
The DJ sees three cassettes, each in its own colour, and picks one. Everyone else sees the DJ on the label of a turning record.

### Reveal
The lights go up and confetti falls once. The label shows the full title, artist and artwork. Each player's points for the song appear beside their name. Lasts 7 seconds, with "Next song in 5".

### Results
The winner's name, the top three on a podium, full scoreboard, then every song played. Each song has a **Watch on YouTube** button that opens a visible YouTube player in the page. The player is at least 480 x 270 on desktop, full width on mobile, never covered, and starts only when clicked. One player open at a time. The host gets **Play again**.

## The tape

- Each song has its own shell colour, in a fixed order, so the colour says nothing about the song
- Reels turn while sound plays and stop when it stops
- The tape moves from the left reel to the right as the clip progresses, so it doubles as a progress bar
- One blank per letter or number, a wider gap between words, punctuation shown from the start
- Hint letters appear in the dark colour of the shell, one at a time
- In scripts such as Hindi, one blank is one full written character including its vowel sign

## States to design

| State | What the player sees |
| --- | --- |
| Loading the clip | Reels still, "Getting the tape ready" |
| Sound blocked | "Tap to turn on sound", full width of the tape |
| Clip failed for me | "This clip didn't load. You're back in next song." |
| You are the DJ | "You picked this one. Watch them guess." No input |
| You got it | Title on the label for you only, "+430", chat with others who got it |
| Close | "Close" beside your own message; no one else sees it |
| Someone disconnected | Character dimmed, "reconnecting". The name keeps its full contrast |
| Joined mid-round | You can play the current song with the time left |
| Lost connection | Bar at the top, "Reconnecting", input disabled |
| Open in another tab | Bar at the top that says so, with **Play here** |

Error text says what happened and what to do: "That room has ended. Create a new one."

## Motion

- Hint letter: 220 ms pop
- Correct guess: your row flashes `--correct` for 500 ms
- Score changes: reorder over 450 ms, during the reveal only
- Last 5 seconds: the timer turns `--hot` and pulses once a second
- Lights up only: characters and cards pop in once, and confetti falls once at the reveal and the results. Confetti cannot be clicked and is hidden while a YouTube player is open, because nothing may cover the player

With `prefers-reduced-motion`, the reels stay still, a flat progress bar replaces the tape movement, there is no confetti, and nothing pulses or pops.

## Sound effects

Sound effects must never cover the song. During a round only your own correct guess plays a sound, under 300 ms and quieter than the clip. Song and effects have separate volumes, both remembered.

## Accessibility

- Everything works by keyboard, with a visible 3 px `--ring` focus ring, and `--ink` on light surfaces
- Chat is a polite live region; time is announced at 10 and 5 seconds only
- The masked title has a text version, such as "3 words: 3, 4 and 2 letters"
- Text contrast is at least 4.5 to 1
- Language and decade are always shown, so players who hear only part of the clip still have a chance
