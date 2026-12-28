import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/devanagari-600.css';
import '@fontsource/baloo-2/devanagari-700.css';
import '@fontsource/mukta/latin-400.css';
import '@fontsource/mukta/latin-600.css';
import '@fontsource/mukta/devanagari-400.css';
import '@fontsource/mukta/devanagari-600.css';
import './styles/global.css';

import { createRoot } from 'react-dom/client';
import { createAudioEngine } from './audio';
import { App } from './components/App';
import { createFakeEnvironment } from './fake/fake-env';
import { createRealSocket } from './socket/real-socket';
import { GameProvider } from './state/GameProvider';
import { createGameClient, type GameClient } from './state/game-client';
import { codeFromLocation, loadProfile } from './state/session';
import type { FakeControls } from './fake/fake-controls';

const DEFAULT_AVATAR = 0;

function isFakeMode(search: string): boolean {
  return new URLSearchParams(search).get('fake') === '1';
}

function buildClient(): { client: GameClient; fake: FakeControls | null } {
  if (isFakeMode(window.location.search)) {
    const env = createFakeEnvironment();
    return { client: env.client, fake: env.controls };
  }
  // The real audio engine is only created outside fake mode.
  const client = createGameClient({ socket: createRealSocket(), audio: createAudioEngine(), storage: window.localStorage });
  return { client, fake: null };
}

const { client, fake } = buildClient();
const profile = loadProfile(window.localStorage);

createRoot(document.getElementById('root')!).render(
  <GameProvider client={client} fake={fake}>
    <App
      home={{
        initialName: profile?.name ?? '',
        initialAvatar: profile?.avatar ?? DEFAULT_AVATAR,
        initialCode: codeFromLocation(window.location.search, window.location.hash),
      }}
    />
  </GameProvider>,
);
