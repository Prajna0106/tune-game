import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const PUBLIC_PREFIX = 'VITE_';
const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));

/**
 * The project has one .env, at the repo root. Only the VITE_ values are taken from it: pointing Vite's `envDir`
 * there would also pick up NODE_ENV=development and turn `vite build` into a development build.
 */
function loadPublicEnv(): void {
  if (!existsSync(ENV_FILE)) return;
  for (const [key, value] of Object.entries(parseEnv(readFileSync(ENV_FILE, 'utf8')))) {
    if (key.startsWith(PUBLIC_PREFIX)) process.env[key] ??= value;
  }
}

loadPublicEnv();

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
