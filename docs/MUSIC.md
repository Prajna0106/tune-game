# Music

## Where the sound comes from

Rounds play short clips cut from audio files we hold the rights to, stored on our own storage. This gives exact sync and shows nothing that reveals the answer.

## Why rounds do not play from YouTube

Holding rights to the songs does not change the rules for YouTube's player and API. A guessing round conflicts with them:

- The player must stay visible, at a minimum size, with its normal features and links. A visible player shows the video, and often the title, so it gives away the answer.
- Covering or hiding the player, or playing only its audio, is not allowed.
- Ads and buffering differ between players, so clips would not start together.

Downloading the songs from YouTube is not a way round this. Use your master files.

YouTube is used on the **results screen**: a normal, visible, uncovered player that starts on click. Add the video's ID as `youtubeId` in the catalogue.

Official pages, checked 28 December 2026:
- https://developers.google.com/youtube/terms/required-minimum-functionality
- https://developers.google.com/youtube/terms/developer-policies-guide

## Other sources checked

| Source | Finding |
| --- | --- |
| Spotify | Developer policy says not to build games or trivia quizzes |
| Apple / iTunes previews | Only for promoting store content, not for entertainment |
| Deezer | 30-second previews; commercial use needs an agreement |
| Jamendo | API is free for non-commercial use. Useful for test songs, but check each track's licence, because "no derivatives" licences may not allow cutting clips |

Terms change. Check them again before relying on any of these.

## Rights checklist

This is a practical list, not legal advice. For each song, confirm the permission covers:

- [ ] The recording, usually held by the label
- [ ] The composition and lyrics, usually held by a publisher or society. These are separate rights
- [ ] Use in an online game, including cutting a clip
- [ ] Every country where the game is available
- [ ] Commercial use, if there will be ads or payments
- [ ] Artwork, if shown

Record the holder and the contract or licence reference in `rights`. If a permission ends, set `expiresOn`; the server stops using the song from that date. The import refuses a song with no rights entry.

Have a contact address for rights complaints, and be able to disable a song at once.

## Catalogue entry

```json
{
  "id": "song_0001",
  "title": "Example Title",
  "aliases": ["Exampel Title"],
  "artists": ["Example Artist"],
  "language": "Hindi",
  "year": 2012,
  "packs": ["hindi", "2010s", "film"],
  "source": "sources/example.wav",
  "clipStart": 42.5,
  "youtubeId": null,
  "rights": { "holder": "Example Records", "reference": "LIC-2026-014" }
}
```

The import adds a random `clipKey`. The server never sends `source` or `rights` to a browser.

## Cutting clips

`pnpm catalog:import` runs this for each new song:

```
ffmpeg -ss 42.5 -t 30 -format_whitelist wav,w64,aiff,mp3,flac,mov,ogg,aac -i sources/example.wav \
  -map 0:a:0 -map_metadata -1 \
  -af "loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:d=0.05,afade=t=out:st=29.5:d=0.5" \
  -ar 44100 -ac 2 -b:a 128k -write_id3v2 0 -fflags +bitexact clips/<clipKey>.mp3
```

It cuts 30 seconds, removes tags and artwork, evens out loudness and fades the ends. A start that leaves less than 30 seconds is refused. The admin page cuts clips the same way.

## Choosing good clips

- Start at a recognisable part, but avoid beginning on a line that sings the title
- Avoid silence or talking at the start
- Give each pack at least 50 songs so games do not repeat
- Mix easy and hard songs, about 70% easy
- Remakes and covers with the same title are fine. Remakes with a different title need care, because players may give the original name

## Aliases

Add an alias whenever a fair player might type something else:

- Romanised spellings: "kyun", "kyon", "kyu"
- The original script: "तुम ही हो" as well as "Tum Hi Ho"
- The common short name, if everyone uses it
- Numbers as words: "99" and "ninety nine"

After each playtest, look at wrong guesses that came close and add missing aliases.
