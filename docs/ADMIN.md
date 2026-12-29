# Admin

The admin page adds songs, sets where a clip starts, edits aliases, disables songs and lists reports. It is a separate route, `/admin`, and is not linked from the game.

## Turn it on

1. Run `pnpm admin:password` and type a password of 12 or more characters. It prints one line, `ADMIN_PASSWORD_HASH=...`.
2. Put that line in the server's environment and restart.

Without `ADMIN_PASSWORD_HASH` the admin routes answer 404.

## HTTP API

Types and schemas are in `packages/shared/src/admin.ts`. Every route except login needs `Authorization: Bearer <token>`.

| Method and path | Body | Reply |
| --- | --- | --- |
| `POST /admin/api/login` | `{ password }` | `{ token, expiresAt }` |
| `POST /admin/api/logout` | none | 204 |
| `GET /admin/api/songs` | none | `{ songs: AdminSong[] }` |
| `POST /admin/api/songs` | `AdminSongInput` | 201, `AdminSong` with no source or clip yet |
| `PUT /admin/api/songs/:id` | `AdminSongInput` | `AdminSong`. A changed `clipStart` cuts a new clip |
| `PUT /admin/api/songs/:id/disabled` | `{ disabled }` | `AdminSong`. Works even if another field of the song is no longer valid |
| `PUT /admin/api/songs/:id/source?ext=wav` | the audio file, `application/octet-stream` | `AdminSong` with a new clip |
| `GET /admin/api/songs/:id/source` | none | the audio file, for choosing the start |
| `GET /admin/api/reports` | none | `{ reports: Report[] }` |
| `POST /admin/api/reports/:id/resolve` | none | 204 |

Errors are `{ error, message }`:

| Status | `error` | When |
| --- | --- | --- |
| 400 | `INVALID` | The body does not match the schema, or the file is too large |
| 401 | `UNAUTHORIZED` | Wrong password, or no valid token |
| 404 | `NOT_FOUND` | No such song or report |
| 409 | `NO_SOURCE` | The audio file is needed but is not on this server |
| 422 | `CLIP_FAILED` | ffmpeg could not cut a clip, less than 30 seconds are left after the start, or the clip could not be saved |
| 429 | `RATE_LIMITED` | More than 5 login attempts in 15 minutes from one address |
| 500 | `INTERNAL` | Anything else. See the server log |

A new clip always gets a new random key, so an old signed link never plays a changed song.
