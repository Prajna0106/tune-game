import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/devanagari-600.css';
import '@fontsource/baloo-2/devanagari-700.css';
import '@fontsource/mukta/latin-400.css';
import '@fontsource/mukta/latin-600.css';
import '@fontsource/mukta/devanagari-400.css';
import '@fontsource/mukta/devanagari-600.css';
import './styles/global.css';

import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { pageFor } from './admin/route';
import { createAudioEngine } from './audio';
import { App } from './components/App';
import type { HomeProps } from './components/Home';
import { createFakeEnvironment } from './fake/fake-env';
import { createRealSocket } from './socket/real-socket';
import { GameProvider } from './state/GameProvider';
import { createGameClient, type GameClient } from './state/game-client';
import { browserAddress } from './state/address';
import { loadProfile, safeStorage } from './state/session';
import type { FakeControls } from './fake/fake-controls';

const DEFAULT_AVATAR = 0;
const storage = safeStorage(() => window.localStorage);
const address = browserAddress(window);

const root = createRoot(document.getElementById('root')!);

function isFakeMode(search: string): boolean {
  return new URLSearchParams(search).get('fake') === '1';
}

function buildClient(): { client: GameClient; fake: FakeControls | null } {
  if (isFakeMode(window.location.search)) {
    const env = createFakeEnvironment({ address });
    return { client: env.client, fake: env.controls };
  }
  // The real audio engine is only created outside fake mode.
  const client = createGameClient({ socket: createRealSocket(), audio: createAudioEngine(), storage, address });
  return { client, fake: null };
}

function showGame(): void {
  const { client, fake } = buildClient();
  const home = (): HomeProps => {
    const profile = loadProfile(storage);
    return {
      initialName: profile?.name ?? '',
      initialAvatar: profile?.avatar ?? DEFAULT_AVATAR,
      initialCode: address.code(),
    };
  };
  root.render(
    <GameProvider client={client} fake={fake}>
      <App home={home} />
    </GameProvider>,
  );
}

/** Pages outside the game. Each is its own download and never opens a game socket or an audio engine. */
function showPage(load: () => Promise<ReactNode>): void {
  root.render(<p role="status">Loading</p>);
  load().then(
    (page) => root.render(page),
    () => root.render(<p role="alert">This page didn&apos;t load. Check your connection and refresh.</p>),
  );
}

switch (pageFor(window.location.pathname)) {
  case 'admin':
    showPage(async () => {
      const { AdminPage } = await import('./admin/AdminPage');
      return <AdminPage />;
    });
    break;
  case 'privacy':
    showPage(async () => {
      const { PrivacyPage } = await import('./legal/PrivacyPage');
      return <PrivacyPage />;
    });
    break;
  case 'game':
    showGame();
}
