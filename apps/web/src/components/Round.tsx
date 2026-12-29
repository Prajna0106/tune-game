import { useMemo } from 'react';
import { COMPACT_HEIGHT_PX } from '../config';
import { useServerNow, useVisualViewport } from '../lib/hooks';
import { useActions, useAudio, useGameState } from '../state/GameProvider';
import { Chat } from './Chat';
import { GuessInput } from './GuessInput';
import { ReactionBar } from './ReactionBar';
import { Scores } from './Scores';
import { ScreenError } from './ScreenError';
import { SkipVote } from './SkipVote';
import { Tape, type TapeStatus } from './Tape';
import { Timer } from './Timer';
import { VolumeControl } from './VolumeControl';
import styles from './Round.module.css';

type Need = 'both' | 'title' | 'artist' | 'nothing';

const PLACEHOLDERS: Record<Need, string> = {
  both: 'Song name or artist',
  title: 'Now name the song',
  artist: 'Now name the artist',
  nothing: 'Chat with others who got it',
};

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
  // The server also counts someone who knows the answer as sitting out, so ask about that first.
  const { knowsAnswer } = room.you;
  const clipFailed = !knowsAnswer && (room.you.clipFailed || state.clip === 'failed');
  const sitsOut = knowsAnswer || clipFailed;
  const started = round.startAt !== null && now >= round.startAt;
  const running = started && round.endAt !== null && now < round.endAt;
  const msLeft = started && round.endAt !== null ? Math.max(0, round.endAt - now) : room.settings.roundTimeMs;
  const offline = state.conn !== 'connected';

  let status: TapeStatus = { kind: 'none' };
  if (knowsAnswer) status = { kind: 'knows' };
  else if (clipFailed) status = { kind: 'failed' };
  else if (state.audioState === 'locked') status = { kind: 'blocked', onUnlock: () => void actions.unlockSound() };
  else if (state.clip === 'loading') status = { kind: 'loading' };

  const detail = round.language && round.decade ? `${round.language}, ${round.decade}` : null;
  const solved = room.you.correct;
  const artist = room.you.artist;
  const withArtist = room.settings.guessMode === 'titleArtist';
  const need: Need = solved ? (withArtist && !artist ? 'artist' : 'nothing') : artist ? 'title' : 'both';
  const inputOff = offline || sitsOut;
  const placeholder = offline
    ? state.conn === 'replaced'
      ? 'Open in another tab'
      : 'Reconnecting…'
    : sitsOut
      ? 'Sitting this one out'
      : need === 'both' && !withArtist
        ? 'Type the song name'
        : PLACEHOLDERS[need];
  const artistHint = need === 'artist' && !sitsOut ? 'You can still name the artist for bonus points.' : '';
  const hint = withArtist && !isDj ? artistHint : null;
  const compact = viewport.keyboardOpen && viewport.height !== null && viewport.height < COMPACT_HEIGHT_PX;
  const pick = state.djPick;
  const djPick = isDj && pick?.confirmed && pick.roundId === round.roundId ? pick.choice : null;
  const djSource = djPick ? 'dj' : state.gamePickedRoundId === round.roundId ? 'game' : 'unknown';

  return (
    <main
      className={isDj ? `${styles.round} ${styles.noInput}` : styles.round}
      data-compact={compact}
      data-keyboard={viewport.keyboardOpen}
      style={viewport.height ? { height: `calc(${viewport.height}px - var(--bar-offset, 0px))` } : undefined}
    >
      <header className={styles.head}>
        <h1 className={styles.count} aria-label={`Song ${round.index} of ${round.total}`}>
          <span className={styles.wide}>
            Song {round.index} <span className={styles.total}>of {round.total}</span>
          </span>
          <span className={styles.narrow} aria-hidden="true">
            {round.index}/{round.total}
          </span>
        </h1>
        <Timer msLeft={msLeft} running={running} totalMs={room.settings.roundTimeMs} />
        <VolumeControl />
      </header>
      <div className={styles.scores}>
        <Scores players={room.players} selfId={room.you.playerId} kickVotesNeeded={room.kickVotesNeeded} orderKey={round.roundId} />
      </div>
      <div className={styles.tape}>
        <Tape
          index={round.index}
          note={`Song ${round.index}`}
          mask={round.mask}
          ownTitle={solved ? { title: solved.title, points: solved.points } : null}
          artist={artist}
          waitsFor={isDj ? undefined : { title: !solved, artist: withArtist && !artist }}
          hint={hint}
          djSource={isDj ? djSource : null}
          djPick={djPick}
          status={status}
          playing={state.playing && audio.isPlaying()}
          detail={detail}
        />
      </div>
      <div className={styles.chat}>
        <Chat lines={state.chat} players={room.players} selfId={room.you.playerId} />
        <ScreenError className={styles.problem} />
      </div>
      <div className={styles.controls}>
        <ReactionBar />
        <SkipVote room={room} />
      </div>
      {isDj ? null : (
        <div className={styles.input}>
          <GuessInput
            disabled={inputOff}
            placeholder={placeholder}
            keepFocus={desktopPointer}
            paused={state.dialog !== null}
            focusKey={state.audioState}
            onSend={async (t) => (await actions.sendChat(t)) === null}
          />
        </div>
      )}
    </main>
  );
}
