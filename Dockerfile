# The game server. The web app is static files and is hosted separately. See docs/DEPLOY.md.
FROM node:24-alpine

# ffmpeg cuts clips when an admin uploads a song.
RUN apk add --no-cache ffmpeg && npm install --global pnpm@12.31.0

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
# The server runs its TypeScript through tsx, which is a development dependency of the root.
RUN pnpm install --frozen-lockfile --filter tune-game --filter "@tune/server..."

COPY packages/shared packages/shared
COPY apps/server apps/server
COPY scripts scripts
COPY catalog catalog
# The server writes here. Mount a volume on catalog/sources, and on catalog/clips when CLIP_STORAGE=local.
RUN mkdir -p catalog/sources catalog/clips && chown -R node:node catalog

ENV NODE_ENV=production PORT=3001
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/health" || exit 1

# node itself is process 1, so it gets SIGTERM and can close down cleanly.
CMD ["node", "--import", "tsx", "apps/server/src/index.ts"]
