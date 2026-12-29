import { createGameClient, type GameClient } from '../state/game-client';
import { memoryAddress, type RoomAddress } from '../state/address';
import type { KeyValueStorage } from '../state/session';
import { FakeSocket } from '../socket/fake-socket';
import { FakeAudio } from './fake-audio';
import type { FakeControls } from './fake-controls';

const DJ_SCENE_PICK_MS = 150;

export function createMemoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

export type FakeEnvironment = { client: GameClient; controls: FakeControls; audio: FakeAudio; socket: FakeSocket };

/** Everything needed to play the whole game in a browser with no server (open the app with ?fake=1). */
export function createFakeEnvironment(
  options: { storage?: KeyValueStorage; address?: RoomAddress } = {},
): FakeEnvironment {
  const { storage = createMemoryStorage(), address = memoryAddress() } = options;
  const audio = new FakeAudio();
  const socket = new FakeSocket(audio);
  const client = createGameClient({ socket, audio, storage, address });
  const errorScenes = [
    { id: 'ended', label: 'Error: room ended', code: 'ROOM_NOT_FOUND' as const },
    { id: 'busy', label: 'Error: server full', code: 'SERVER_FULL' as const },
    { id: 'full', label: 'Error: room full', code: 'ROOM_FULL' as const },
    { id: 'name', label: 'Error: bad name', code: 'NAME_INVALID' as const },
  ];
  const controls: FakeControls = {
    scenes: [...socket.controls.scenes, ...errorScenes.map(({ id, label }) => ({ id, label })), { id: 'home', label: 'Home' }],
    jump: (id) => {
      const err = errorScenes.find((e) => e.id === id);
      if (err || id === 'home') {
        audio.stop();
        address.clear();
        client.store.dispatch({ type: 'left' });
        if (err) client.store.dispatch({ type: 'error', code: err.code });
        return;
      }
      if (id === 'dj') {
        // The DJ's title is remembered by the client, so this scene has to make a real pick.
        socket.controls.jump('picking-dj');
        setTimeout(() => void client.actions.pickSong(1), DJ_SCENE_PICK_MS);
        return;
      }
      socket.controls.jump(id);
    },
  };
  return { client, controls, audio, socket };
}
