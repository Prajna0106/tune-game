# DESIGN.md

How the game looks, sounds and behaves on screen. Rules are in `docs/PRD.md`.

## Idea

A cassette deck at a house party. The song is a tape in the deck, the answer is written on the tape's label, and the label fills in as hints arrive. That label is the one memorable element, so everything around it stays plain.

Principles:

1. **Ears first.** During a round, only the reels, the timer and new guesses move.
2. **The guess box is always ready.** It keeps focus through the whole round on desktop.
3. **Readable across a sofa.** People play on laptops and phones in noisy rooms.
4. **Any script.** Titles may be in Hindi, Tamil, English or a mix.

## Colour

| Token | Hex | Use |
| --- | --- | --- |
| `--deck` | `#16324F` | Page background |
| `--deck-raised` | `#21466B` | Panels on the background |
| `--label` | `#F7F9FC` | Tape label, chat panel, text on deck |
| `--ink` | `#12263A` | Text on light surfaces |
| `--ink-soft` | `#52657A` | Secondary text on light surfaces |
| `--tape` | `#FFD23F` | Main buttons, timer, current player |
| `--hot` | `#FF9587` | Last 5 seconds, warnings on deck |
| `--hot-ink` | `#B3261E` | Errors and "Close" on light surfaces, such as chat |
| `--correct` | `#6BE3A8` | Correct, on deck |
| `--correct-ink` | `#0B6B43` | Correct, on light surfaces |

Text on `--tape` is always `--ink`. Colour never carries meaning alone: correct also gets a tick, close also gets the word "Close".

There is one theme. The game is dark by design.

## Type

- **Baloo 2** (600, 700): game name, masked title, timer, scores, buttons
- **Mukta** (400, 600): everything else

Both cover Latin and Devanagari. For other Indian scripts add the matching Noto Sans family and load it only when needed. Self-host the fonts.

| Role | Size | Notes |
| --- | --- | --- |
| Masked title | `clamp(1.5rem, 5vw, 2.75rem)` | Wraps between words, never inside one |
| Timer | `2.5rem` | Tabular numbers |
| Heading | `1.5rem` | |
| Body, chat, input | `1rem` minimum | Smaller input text makes iOS zoom in |
| Small | `0.875rem` | Nothing smaller, except a masked word too long for the tape, which shrinks to fit |

## Space and shape

- Spacing steps: 4, 8, 12, 16, 24, 32, 48 px
- Radius: 12 px for the tape, 8 px for panels, 6 px for inputs and buttons
- Panels are separated by colour, not shadows
- Touch targets are at least 44 px

## Screens

### Home
Game name, name field, avatar picker, **Create room**, and a room code field with **Join**. An invite link opens the same screen with the code filled in. Below: "Turn your sound up" and a **Test sound** button.

### Lobby
Player list, room code with **Copy link**, and settings. Only the host can edit settings; others see them read-only. **Start game** is disabled below 2 players, with the reason beside it.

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

### Reveal
The label shows the full title, artist and artwork. Each player's points for the song appear beside their name. Lasts 7 seconds, with "Next song in 5".

### Results
Top three, full scoreboard, then every song played. Each song has a **Watch on YouTube** button that opens a visible YouTube player in the page. The player is at least 480 x 270 on desktop, full width on mobile, never covered, and starts only when clicked. One player open at a time. The host gets **Play again**.

## The tape

- Reels turn while sound plays and stop when it stops
- The tape moves from the left reel to the right as the clip progresses, so it doubles as a progress bar
- One blank per letter or number, a wider gap between words, punctuation shown from the start
- Hint letters appear in `--ink`, one at a time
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
| Someone disconnected | Avatar dimmed, "reconnecting". The name keeps its full contrast |
| Joined mid-round | You can play the current song with the time left |
| Lost connection | Bar at the top, "Reconnecting", input disabled |
| Open in another tab | Bar at the top that says so, with **Play here** |

Error text says what happened and what to do: "That room has ended. Create a new one."

## Motion

- Hint letter: 150 ms fade
- Correct guess: your row flashes `--correct` for 400 ms
- Score changes: reorder over 300 ms, during the reveal only
- Last 5 seconds: the timer turns `--hot` and pulses once a second

With `prefers-reduced-motion`, the reels stay still, a flat progress bar replaces the tape movement, and nothing pulses.

## Sound effects

Sound effects must never cover the song. During a round only your own correct guess plays a sound, under 300 ms and quieter than the clip. Song and effects have separate volumes, both remembered.

## Accessibility

- Everything works by keyboard, with a visible 3 px `--tape` focus ring on deck and `--ink` on light surfaces
- Chat is a polite live region; time is announced at 10 and 5 seconds only
- The masked title has a text version, such as "3 words: 3, 4 and 2 letters"
- Text contrast is at least 4.5 to 1
- Language and decade are always shown, so players who hear only part of the clip still have a chance
