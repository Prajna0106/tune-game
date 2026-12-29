# Testing

## Unit tests

Pure logic in `packages/shared`. Use these as the first cases.

### Guess checking

| Answer | Guess | Result |
| --- | --- | --- |
| Tum Hi Ho | `tum hi ho` | correct |
| Tum Hi Ho | `TumHiHo!` | correct |
| Tum Hi Ho | `tum hi hoo` | correct |
| Tum Hi Ho | `tum he hoo` | close |
| Tum Hi Ho | `kal ho naa ho` | wrong |
| तुम ही हो | `तुम ही हो` | correct |
| Hello | `helo` | correct |
| Hello | `hell` | correct |
| Hello | `yellow` | close |
| Fire | `fore` | wrong |
| Summer of 69 | `summer of 68` | wrong |
| Summer of 69 | `sumer of 69` | correct |
| Déjà Vu | `deja vu` | correct |
| Example (feat. Someone) | `example` | correct |

### Scoring

| Time left | First | Correct in a row | Points |
| --- | --- | --- | --- |
| 30 of 30 s | yes | 1 | 550 |
| 24 of 30 s | yes | 3 | 500 |
| 15 of 30 s | no | 1 | 250 |
| 3 of 30 s | no | 1 | 100 |
| 15 of 30 s | no | 8 | 350 |

DJ, with others scoring 400, 200 and 0: 100 points.

### Also cover
- Hints never reveal more than half the letters, and never change a letter already shown
- A Hindi title is masked by whole written characters
- The clock offset is right when the client clock is 5 minutes fast or slow
- The artist is matched by whole name, and never by a part of it
- The votes needed to skip a song or remove a player
- Masked words in names and chat, in English and Hindi

## Socket tests

Start a real server with several clients and a fake clock.

- **Leak test.** Record everything a guesser receives before `round:end`. It must not contain the title, an alias, the artist, the song ID or the YouTube ID. The one exception is `guess:result` after that player is correct.
- The same test for `room:state` after rejoining mid-song
- Only the DJ receives `dj:choices`
- Messages from players who are already correct do not reach guessers
- Non-hosts cannot change settings, kick or start
- Rejoining within 60 seconds keeps the score; after that it does not
- Host leaves: another player becomes host
- Closing a room leaves no timers running
- DJ mode: turn order, choices, a DJ who leaves or disconnects in each phase, scoring
- Artist bonus: both orders, early end, and only the player who named the artist learns the name
- Votes: a skipped song gives nobody points and is replaced; a removed player cannot come back in the same browser
- Reports: a song only after its reveal; a rights complaint cannot be pushed out of the list
- Everyone offline: no song and no DJ turn is lost
- Limits per event, address, room and server

### Admin and storage tests
Some tests need a program that may be missing on your computer. They are skipped without it, and CI always runs them.

| Variable | Needed for |
| --- | --- |
| `TEST_DATABASE_URL` | The Postgres catalogue and reports. Each test file makes its own schema and drops it afterwards. |
| `FFMPEG_PATH`, or `ffmpeg` on the path | Cutting clips in the import and on the admin page |

For Postgres, `docker run --rm -d --name tune-test-pg -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:18` and `TEST_DATABASE_URL=postgres://postgres:test@localhost:55432/postgres` are enough.

## Browser tests

Playwright, with two or more browser windows and the test clips. `pnpm test:e2e` starts its own server and web page on ports 3201 and 5273, with a copy of the catalogue, so it never changes `catalog/songs.json`:

1. Create, join by link, play 5 songs, reach results, play again
2. Refresh mid-song: same seat, same score, and the game continues
3. Mobile width: input, timer and blanks visible
4. DJ mode: each player picks once, the other guesses, both score
5. Packs, artist bonus, reactions and a skip vote
6. Two of three players vote one out, and that browser cannot come back
7. Admin: log in, disable a song, and the lobby has fewer songs
8. The privacy page opens from the start screen

## Release check by hand

- [ ] iPhone Safari, Android Chrome, desktop Chrome, Firefox and Safari
- [ ] iPhone with the silent switch on and off
- [ ] Four devices in one room sound together
- [ ] Slow connection: a late clip joins at the right place
- [ ] Bluetooth headphones: playable, even if slightly late
- [ ] Phone call or app switch in the middle of a song
- [ ] Whole game using only the keyboard
- [ ] Reduced motion turned on
- [ ] Very long title, and a title in Hindi
- [ ] Screen reader: join, guess, and hear the result of each guess
- [ ] Sharing the score picture works on a phone, and on a desktop it downloads
- [ ] A YouTube video plays on the results screen, and nothing loads from YouTube before the tap
- [ ] `/admin` is reached only over HTTPS, with a long random password
- [ ] Every song in the catalogue has a rights entry
- [ ] Downloaded clip shows no title in its file name or tags
