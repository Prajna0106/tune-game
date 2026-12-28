# Product requirements

## Goal

Friends open a link, hear the same clip together, and race to type the song's name. No install and no account. From opening the link to hearing the first song should take under a minute.

## Who it is for

Groups of 2 to 12 friends, in one room or on a call, on phones and laptops.

## How a game runs

1. The host creates a room and shares a link.
2. The host picks song packs and settings, then starts.
3. For each song, a clip plays for everyone at the same time.
4. Players type guesses in chat. A wrong guess is visible to all. A right one shows only "Asha got it".
5. Letters are revealed as time passes. Faster answers score more.
6. The song ends when everyone has it or time runs out, and the title is revealed.
7. After the last song: final scores and the list of songs.

## Modes

- **Auto (default, MVP).** The server picks every song and everyone guesses.
- **DJ (version 1).** Closest to Skribbl. Players take turns as DJ, choosing 1 of 3 songs in 10 seconds. If they don't choose, the server does. The DJ cannot guess or chat during the song.
- **Teams (later).** Two teams; the first correct guess scores for the team.

## Settings

| Setting | Default | Options |
| --- | --- | --- |
| Players | 8 | 2 to 12 |
| Songs per game (Auto) | 10 | 5, 10, 15, 20 |
| Turns per player (DJ) | 2 | 1 to 5 |
| Time per song | 30 s | 15, 20, 30 s |
| Hints | On | On, off |
| Guess | Title | Title, or title with an artist bonus (version 1) |
| Packs | All | Any mix of language, decade, genre, film |

Clips are 30 seconds long, so they always cover the guessing time.

## Hints

With hints on, players see one blank per letter from the start.

| Time used | What appears |
| --- | --- |
| 0% | Blanks |
| 50% | About 20% of letters |
| 75% | About 40% of letters in total |

At least half the letters always stay hidden. Titles with 3 letters or fewer get no letter hints. With hints off, no blanks are shown. Language and decade are always shown.

## Scoring

For a correct guess:

```
base   = max(100, round(500 * timeLeft / totalTime))
first  = 50 if this is the first correct guess, else 0
streak = 25 * min(4, correctInARow - 1)
points = base + first + streak
```

`correctInARow` includes this song. Missing a song resets it. Being DJ leaves it unchanged.

Example: a guess with 24 of 30 seconds left, first in the room, third in a row, scores 400 + 50 + 50 = 500.

The DJ earns half the average points of all other connected players, counting players who missed as 0. An impossible song earns nothing, so the DJ gains by choosing songs people know.

Ties share the same rank.

## What counts as correct

- Capitals, punctuation, accents and extra spaces are ignored
- Text such as "(feat. ...)" or "(From the film ...)" is not needed
- Small typos pass in longer titles: 1 mistake for 5 to 8 characters, 2 for 9 or more
- Other spellings pass if listed as aliases, such as "kyun", "kyon" and "kyu"
- One mistake beyond the limit shows "Close" to that player only

Exact rules are in `ARCHITECTURE.md`.

## Features

### MVP
- Create and join by link or 6-character code
- Name and avatar, no account
- Lobby, host settings, kick
- Auto mode with synced clips
- Chat guessing with typo tolerance, "Close" messages and hidden correct answers
- Letter hints, timer, scores, streaks
- Reveal and results screens, play again
- Rejoin after refresh or a lost connection, for 60 seconds
- New host chosen automatically if the host leaves
- Desktop and mobile layouts
- Volume, mute and sound test

### Version 1
- DJ mode
- Song packs by language, decade, genre and film
- Artist bonus: 100 extra points
- Emoji reactions
- Vote to skip a broken clip (more than half of connected players)
- Vote to kick, profanity filter, report a player or a song
- No repeated songs in a room until the packs run out
- YouTube player on the results screen
- Share image of the final scores
- Admin page to add songs, set the clip start and edit aliases

### Later
- Public matchmaking
- Accounts, history, statistics and achievements
- Teams mode
- Clip twists: reversed, slowed, instrumental only, first 3 seconds
- Daily challenge: the same 5 songs for everyone
- Rooms where players add songs from the catalogue
- Host-screen mode: one big screen plays sound, phones are used to guess
- Interface in Hindi and other languages

### Not planned
- Player uploads of audio, because the rights cannot be checked
- Listening to full songs, because this is a game and not a music player
- Voice chat, because groups already use a call

## Edge cases

| Case | Behaviour |
| --- | --- |
| Clip fails for one player | They skip the song; their streak is kept. The streak is not kept if the clip had already loaded, or if the failure comes more than 5 seconds into the song |
| Someone disconnects while others have the answer | The song waits 5 seconds for them before ending early |
| Everyone disconnects | The game waits for someone to come back, for up to 60 seconds |
| Clip fails for everyone | Song is replaced and does not count |
| DJ leaves mid-song | Song continues; the DJ earns nothing |
| Everyone but one leaves | Game ends and shows results |
| Joining mid-game | Allowed; starts with 0 points |
| Two correct guesses together | The first to reach the server is first |
| Player types the answer after getting it | Only players who got it, and the DJ, see it |
| A game ends in the middle of a song | If anyone scored on it, the song counts and is listed in the results |
| Packs have too few songs | Host sees how many there are and must add packs or shorten the game |

## Success measures

- Clips start within 150 ms of each other on typical connections
- 95% of clips load before the start signal
- 70% of started games reach the results screen
- 40% of finished games lead to "Play again"

The last two are starting targets, not benchmarks. Adjust them after the first month.
