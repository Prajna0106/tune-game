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

## Browser tests

Playwright, with two browser windows and a short test clip:

1. Create, join by link, play 5 songs, reach results, play again
2. Refresh mid-song and continue
3. Mobile width: input, timer and blanks visible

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
- [ ] Every song in the catalogue has a rights entry
- [ ] Downloaded clip shows no title in its file name or tags
