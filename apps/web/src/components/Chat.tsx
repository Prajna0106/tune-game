import { useEffect, useRef } from 'react';
import type { PublicPlayer } from '@tune/shared';
import type { ChatLine } from '../state/store';
import { langOf } from '../lib/lang';
import styles from './Chat.module.css';

function nameOf(players: PublicPlayer[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Someone';
}

/** Plain text only: every value is rendered as a React text child, never as HTML. */
export function Chat(props: { lines: ChatLine[]; players: PublicPlayer[]; selfId: string }) {
  const endRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [props.lines.length]);

  return (
    <section className={`${styles.chat} on-light`} aria-label="Chat">
      <ol className={styles.list} aria-live="polite" aria-relevant="additions" data-testid="chat-log">
        {props.lines.map((line) => {
          const who = nameOf(props.players, line.playerId);
          if (line.kind === 'gotIt') {
            return (
              <li key={line.id} className={styles.gotIt}>
                <span aria-hidden="true">✓ </span>
                {who} got it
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
              {line.scope === 'solved' ? <span className={styles.solvedTag}>✓ solved chat </span> : null}
              <span className={styles.who}>{who}: </span>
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
