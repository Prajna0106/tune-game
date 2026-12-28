import { useGameState } from '../state/GameProvider';
import { ConnectionBar } from './ConnectionBar';
import { Home, type HomeProps } from './Home';
import { Lobby } from './Lobby';
import { Results } from './Results';
import { Reveal } from './Reveal';
import { Round } from './Round';
import { StateSwitcher } from './StateSwitcher';

export function App(props: { home: HomeProps }) {
  const { room } = useGameState();
  let screen;
  if (!room) screen = <Home {...props.home} />;
  else if (room.phase === 'lobby') screen = <Lobby />;
  else if (room.phase === 'reveal') screen = <Reveal />;
  else if (room.phase === 'finished') screen = <Results />;
  else screen = <Round />;
  return (
    <>
      <ConnectionBar />
      {screen}
      <StateSwitcher />
    </>
  );
}
