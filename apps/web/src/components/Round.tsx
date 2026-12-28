import { useMemo } from 'react';
import { useServerNow, useVisualViewport } from '../lib/hooks';
import { useActions, useAudio, useGameState } from '../state/GameProvider';
import { Chat } from './Chat';
import { GuessInput } from './GuessInput';
import { Scores } from './Scores';
import { Tape, type TapeStatus } from './Tape';
import { Timer } from './Timer';
import { VolumeControl } from './VolumeControl';
import styles from './Round.module.css';

function isDesktopPointer(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
}

export function Round() {
  const state = useGameState();
  const actions = useActions();
  const audio = useAudio();
  const viewport = useVisualViewport();
  const now = useServerNow();
  const desktopPointer = useMemo(isDesktopPointer, []);

  const room = state.room;
  const round = room?.round ?? null;
  if (!room || !round) return null;

  const me = room.players.find((p) => p.id === room.you.playerId);
  const isDj = me?.isDj ?? false;
  const clipFailed = room.you.clipFailed || state.clip === 'failed';
  const started = round.startAt !== null && now >= round.startAt;
  const running = started && round.endAt !== null && now < round.endAt;
  const msLeft = started && round.endAt !== null ? Math.max(0, round.endAt - now) : room.settings.roundTimeMs;
  const offline = state.conn !== 'connected';

  let status: TapeStatus = { kind: 'none' };
  if (isDj) status = { kind: 'dj' };
  else if (clipFailed) status = { kind: 'failed' };
  else if (state.audioState === 'locked') status = { kind: 'blocked', onUnlock: () => void actions.unlockSound() };
  else if (state.clip === 'loading') status = { kind: 'loading' };

  const detail = round.language && round.decade ? `${round.language}, ${round.decade}` : null;
  const solved = room.you.correct;
  const inputOff = offline || isDj || clipFailed;
  const placeholder = offline
    ? 'Reconnecting…'
    : isDj
      ? 'You can’t guess your own pick'
      : clipFailed
        ? 'Sitting this one out'
        : solved
          ? 'Chat with others who got it'
          : 'Type the song name';

  return (
    <main
      className={styles.round}
      data-keyboard={viewport.keyboardOpen}
      style={viewport.height ? { height: viewport.height } : undefined}
    >
      <header className={styles.head}>
        <h1 className={styles.count} aria-label={`Song ${round.index} of ${round.total}`}>
          <span className={styles.wide}>
            Song {round.index} of {round.total}
          </span>
          <span className={styles.narrow} aria-hidden="true">
            {round.index}/{round.total}
          </span>
        </h1>
        <Timer msLeft={msLeft} running={running} />
        <VolumeControl />
      </header>
      <div className={styles.scores}>
        <Scores players={room.players} selfId={room.you.playerId} />
      </div>
      <div className={styles.tape}>
        <Tape
          mask={round.mask}
          ownTitle={solved ? { title: solved.title, points: solved.points } : null}
          status={status}
          playing={state.playing && audio.isPlaying()}
          detail={detail}
        />
      </div>
      <div className={styles.chat}>
        <Chat lines={state.chat} players={room.players} selfId={room.you.playerId} />
      </div>
      <div className={styles.input}>
        <GuessInput
          disabled={inputOff}
          placeholder={placeholder}
          keepFocus={desktopPointer}
          onSend={(t) => void actions.sendChat(t)}
        />
      </div>
    </main>
  );
}
