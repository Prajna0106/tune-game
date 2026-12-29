import { useState } from 'react';
import { Check, Flag, UserMinus, Vote } from 'lucide-react';
import type { PublicPlayer, PublicState } from '@tune/shared';
import { outcomeText } from '../state/game-client';
import { useActions, useGameState } from '../state/GameProvider';
import controls from '../styles/controls.module.css';
import styles from './PlayerPanel.module.css';

const VOTE_FAILED_TEXT = 'Your vote was not counted. Try again.';

/** What one player can do about another: vote to remove, remove (host) and report. */
export function PlayerPanel(props: { player: PublicPlayer; room: PublicState; onClose: () => void }) {
  const { player, room, onClose } = props;
  const actions = useActions();
  const online = useGameState().conn === 'connected';
  const [problem, setProblem] = useState<string | null>(null);

  const isHost = room.hostId === room.you.playerId;
  const voted = room.you.votedKick.includes(player.id);
  const vote = () => {
    if (voted) return;
    setProblem(null);
    void actions.voteKick(player.id).then((code) => {
      if (code !== null) setProblem(outcomeText(code, VOTE_FAILED_TEXT));
    });
  };

  return (
    <div className={styles.panel}>
      <button
        type="button"
        className={`${controls.onLight} ${voted ? styles.voted : ''}`}
        aria-pressed={voted}
        aria-disabled={voted}
        aria-describedby="vote-note"
        disabled={!online}
        onClick={vote}
      >
        {voted ? <Check size={18} strokeWidth={3.5} /> : <Vote size={20} strokeWidth={2.5} />}
        Vote to remove: {player.kickVotes} of {room.kickVotesNeeded}
      </button>
      <p id="vote-note" className={styles.note}>
        {voted ? 'You voted. A vote cannot be taken back.' : 'More than half of the connected players must agree, and at least 2.'}
      </p>
      {problem ? (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      ) : null}
      {isHost ? (
        <button
          type="button"
          className={`${controls.onLight} ${styles.remove}`}
          disabled={!online}
          onClick={() => {
            void actions.kick(player.id);
            onClose();
          }}
        >
          <UserMinus size={20} strokeWidth={2.5} />
          Remove now
        </button>
      ) : null}
      <button type="button" className={controls.onLight} onClick={() => actions.openDialog({ kind: 'reportPlayer', playerId: player.id })}>
        <Flag size={18} strokeWidth={2.5} />
        Report
      </button>
      <button type="button" className={controls.button} onClick={onClose}>
        Close
      </button>
    </div>
  );
}
