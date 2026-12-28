# Deploy

Four parts:

| Part | Runs on |
| --- | --- |
| Web app | Any static host, for example `https://play.example.com` |
| Game server | **One** long-running container, for example `https://api.example.com` |
| Postgres | Any Postgres 14 or later |
| Clips | S3-compatible storage, or a volume on the server |

Run only one copy of the game server. Rooms and admin logins live in its memory, so a restart ends running games and signs admins out.

## 1. Postgres

Create an empty database and note its address:

```
postgres://USER:PASSWORD@HOST:5432/DATABASE
```

Add `?sslmode=require` if the host asks for TLS. The server creates and updates its tables at every start. Back this database up: it holds the catalogue and the rights records.

Without `DATABASE_URL` the server uses `catalog/songs.json` and `catalog/reports.json`. That is meant for development.

## 2. Clip storage

1. Create a private bucket. Turn off public access and listing. The server gives out signed links that last 2 minutes.
2. Create an access key that may only read and write objects in this bucket (`s3:GetObject`, `s3:PutObject`).
3. Allow the web app to load clips. This CORS rule is required, or every clip fails:

```json
[
  {
    "AllowedOrigins": ["https://play.example.com"],
    "AllowedMethods": ["GET"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 3600
  }
]
```

Old clips are never deleted, because a running game may still need them. Each one is about 480 KB.

To keep clips on the server instead, set `CLIP_STORAGE=local` and `PUBLIC_BASE_URL`, and mount a volume on `/app/catalog/clips`.

## 3. Game server

Make the admin password hash on your own computer:

```
pnpm admin:password
```

Create `server.env`. Do not commit it.

```
WEB_ORIGIN=https://play.example.com
TRUST_PROXY=true
DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/DATABASE
ADMIN_PASSWORD_HASH=scrypt:...
CLIP_STORAGE=s3
S3_ENDPOINT=https://...
S3_REGION=...
S3_BUCKET=...
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

| Variable | Notes |
| --- | --- |
| `WEB_ORIGIN` | Exact address of the web app, with no slash at the end. Separate several with commas. Other sites are refused |
| `TRUST_PROXY` | See step 4 |
| `S3_ENDPOINT` | Leave empty for AWS |
| `PUBLIC_BASE_URL` | Only for `CLIP_STORAGE=local`: the public address of this server |
| `CLIP_SECRET` | Only for `CLIP_STORAGE=local`: signs clip links. Random at every start if empty |

Build and start it:

```
docker build -t tune-server .
docker run -d --name tune-server --restart unless-stopped \
  --env-file server.env -p 127.0.0.1:3001:3001 \
  -v tune-sources:/app/catalog/sources tune-server
```

The `tune-sources` volume holds the full audio files that admins upload. Without it, a song's start cannot be changed after a restart until the file is uploaded again. Playing is not affected.

Check it with `curl http://127.0.0.1:3001/health`. The answer is `{"ok":true}`. If your host has a health check setting, use this path.

## 4. HTTPS and WebSockets

Browsers need `https://` on both addresses. Put a reverse proxy in front of the server. It must pass WebSockets through and allow uploads of 200 MB.

Caddy does this without extra settings:

```
api.example.com {
  reverse_proxy 127.0.0.1:3001
}
```

nginx, inside a `server` block with TLS:

```
location / {
  proxy_pass http://127.0.0.1:3001;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_read_timeout 300s;
  proxy_request_buffering off;
  client_max_body_size 200m;
}
```

`TRUST_PROXY` controls whose address the join and login limits count:

- One proxy in front: set it to `true`. The server uses the last address in `X-Forwarded-For`.
- No proxy: leave it `false`. Otherwise anyone can send a false address and get round the limits.
- Two proxies, for example a CDN and then Caddy: the server sees the address of the CDN, and many players share one limit. Point the API address straight at your own proxy.

Never let the server's own port be reached from outside when `TRUST_PROXY=true`.

## 5. Songs

Add songs on the admin page, `https://play.example.com/admin`.

Or bring the ones in `catalog/songs.json`:

```
pnpm catalog:import
aws s3 sync catalog/clips s3://BUCKET --endpoint-url https://...
DATABASE_URL=postgres://... pnpm catalog:to-db
```

Run these on your own computer, then restart the server so that it reads the new songs. `catalog:to-db` only adds songs that are not in the database yet, so it is safe to run again.

The `songs.json` in this repo holds test tones. Do not copy it into a real database.

## 6. Web app

The server address and the contact address for privacy and rights complaints are fixed when the web app is built:

```
VITE_SERVER_URL=https://api.example.com VITE_CONTACT_EMAIL=you@example.com pnpm --filter @tune/web build
```

Upload `apps/web/dist` to the static host. Set the host to answer unknown paths with `index.html`, so that `/admin` and `/privacy` work.

## 7. Check

1. Open the web app on two devices, create a room and join it. Play one song.
2. In the browser's network panel, `socket.io` shows status 101. If not, the proxy does not pass WebSockets.
3. Log in on `/admin`, upload a song and disable it again.
4. Follow the release check in [TESTING.md](TESTING.md).

## Updating

Build the new image, then replace the container. The server closes cleanly on `SIGTERM`. Do it when few people are playing, because running games end.
