import { useHeadingFocus } from '../lib/focus';
import { useGameState } from '../state/GameProvider';
import { ConnectionBar } from './ConnectionBar';
import { DialogHost } from './DialogHost';
import { Home, type HomeProps } from './Home';
import { Lobby } from './Lobby';
import { Picking } from './Picking';
import { Results } from './Results';
import { Reveal } from './Reveal';
import { Round } from './Round';
import { StateSwitcher } from './StateSwitcher';

/** `home` is read each time the start screen opens, so the name typed before the last room is still there. */
export function App(props: { home: () => HomeProps }) {
  const { room } = useGameState();
  // Loading and playing are one screen. Every other phase has its own.
  const name = !room ? 'home' : room.phase === 'preparing' ? 'playing' : room.phase;
  useHeadingFocus(name);
  let screen;
  if (name === 'home') screen = <Home {...props.home()} />;
  else if (name === 'lobby') screen = <Lobby />;
  else if (name === 'picking') screen = <Picking />;
  else if (name === 'reveal') screen = <Reveal />;
  else if (name === 'finished') screen = <Results />;
  else screen = <Round />;
  return (
    <>
      <ConnectionBar />
      {screen}
      <DialogHost />
      <StateSwitcher />
    </>
  );
}
