import { useEffect, useRef } from 'react';
import { Check, MessageCircle } from 'lucide-react';
import type { PublicPlayer } from '@tune/shared';
import type { ChatLine } from '../state/store';
import { langOf } from '../lib/lang';
import styles from './Chat.module.css';

/** Light colours that read well on the dark panel. A player keeps one for the whole game. */
const NAME_COLOURS = ['#ff9dc0', '#ffd36b', '#7fe3d8', '#ffb394', '#cbb8ff', '#9ad9ff'];

function nameOf(players: PublicPlayer[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Someone';
}

function colourOf(players: PublicPlayer[], id: string): string | undefined {
  const seat = players.findIndex((p) => p.id === id);
  return seat < 0 ? undefined : NAME_COLOURS[seat % NAME_COLOURS.length];
}

/** Plain text only: every value is rendered as a React text child, never as HTML. */
export function Chat(props: { lines: ChatLine[]; players: PublicPlayer[]; selfId: string }) {
  const endRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [props.lines.length]);

  return (
    <section className={styles.chat} aria-label="Chat">
      {props.lines.length === 0 ? (
        <p className={styles.empty}>
          <MessageCircle size={28} strokeWidth={2} />
          Guesses and chat show up here
        </p>
      ) : null}
      <ol className={styles.list} aria-live="polite" aria-relevant="additions" data-testid="chat-log">
        {props.lines.map((line) => {
          const who = nameOf(props.players, line.playerId);
          if (line.kind === 'gotIt') {
            return (
              <li key={line.id} className={styles.gotIt}>
                <Check size={16} strokeWidth={4} />
                <span>{who} got it</span>
              </li>
            );
          }
          const mine = line.playerId === props.selfId;
          return (
            <li
              key={line.id}
              className={line.scope === 'solved' ? `${styles.line} ${styles.solved}` : styles.line}
              data-scope={line.scope}
            >
              {line.scope === 'solved' ? <span className={styles.solvedTag}>solved chat </span> : null}
              <span className={styles.who} style={{ color: colourOf(props.players, line.playerId) }}>
                {who}:{' '}
              </span>
              <span className={styles.text} lang={langOf(line.text)}>{line.text}</span>
              {mine && line.close ? <span className={styles.close}> Close</span> : null}
            </li>
          );
        })}
        <li ref={endRef} aria-hidden="true" className={styles.end} />
      </ol>
    </section>
  );
}
