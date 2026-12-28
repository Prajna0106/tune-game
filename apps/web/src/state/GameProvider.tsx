import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import type { AudioEngine } from '../audio/types';
import type { FakeControls } from '../fake/fake-controls';
import type { ClientState } from './store';
import type { GameActions, GameClient } from './game-client';

type GameContextValue = { client: GameClient; fake: FakeControls | null };

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider(props: { client: GameClient; fake?: FakeControls | null; children: ReactNode }) {
  const { client, fake = null, children } = props;
  useEffect(() => {
    client.start();
    return () => client.dispose();
  }, [client]);
  return <GameContext.Provider value={{ client, fake }}>{children}</GameContext.Provider>;
}

function useGameContext(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('GameProvider is missing');
  return ctx;
}

export function useGameState(): ClientState {
  const { client } = useGameContext();
  return useSyncExternalStore(client.store.subscribe, client.store.getSnapshot);
}

export function useActions(): GameActions {
  return useGameContext().client.actions;
}

export function useAudio(): AudioEngine {
  return useGameContext().client.audio;
}

export function useFake(): FakeControls | null {
  return useGameContext().fake;
}
