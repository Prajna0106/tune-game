import { useState } from 'react';
import { MIN_PLAYERS } from '@tune/shared';
import { COPY_NOTICE_MS } from '../config';
import { useActions, useGameState } from '../state/GameProvider';
import controls from '../styles/controls.module.css';
import { Avatar } from './Avatar';
import { ErrorText } from './ErrorText';
import { SettingsPanel } from './SettingsPanel';
import styles from './Lobby.module.css';

export function inviteLink(origin: string, code: string): string {
  return `${origin}/?code=${code}`;
}

export function Lobby() {
  const state = useGameState();
  const actions = useActions();
  const [copied, setCopied] = useState(false);
  const room = state.room;
  if (!room) return null;

  const isHost = room.hostId === room.you.playerId;
  const connectedCount = room.players.filter((p) => p.connected).length;
  const needsMore = connectedCount < MIN_PLAYERS;
  const reason = needsMore ? connectedCount < room.players.length
      ? `Need ${MIN_PLAYERS} players connected to start.`
      : `Need at least ${MIN_PLAYERS} players to start.` : null;
  const notice = state.error ?? room.notice;

  const copy = () => {
    void navigator.clipboard
      ?.writeText(inviteLink(window.location.origin, room.code))
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), COPY_NOTICE_MS);
      })
      .catch(() => undefined);
  };

  return (
    <main className={styles.lobby}>
      <header className={styles.head}>
        <h1>Lobby</h1>
        <div className={styles.code}>
          <span className={styles.codeLabel}>Room code</span>
          <strong className={styles.codeValue} data-testid="room-code">
            {room.code}
          </strong>
          <button type="button" className={controls.secondary} onClick={copy}>
            Copy link
          </button>
          <span role="status" className={styles.copied}>
            {copied ? 'Link copied' : ''}
          </span>
        </div>
      </header>

      <div className={styles.columns}>
        <section className={controls.panel} aria-labelledby="players-heading">
          <h2 id="players-heading" className={styles.heading}>
            Players ({room.players.length}/{room.settings.maxPlayers})
          </h2>
          <ul className={styles.players}>
            {room.players.map((p) => (
              <li key={p.id} className={p.connected ? styles.player : `${styles.player} ${styles.away}`}>
                <Avatar index={p.avatar} />
                <span className={styles.name}>
                  {p.name}
                  {p.id === room.you.playerId ? ' (you)' : ''}
                  {!p.connected ? <span className={styles.badge}> reconnecting</span> : null}
                </span>
                {p.isHost ? <span className={styles.badge}>Host</span> : null}
                {isHost && p.id !== room.you.playerId ? (
                  <button
                    type="button"
                    className={styles.kick}
                    aria-label={`Remove ${p.name}`}
                    onClick={() => void actions.kick(p.id)}
                  >
                    Remove
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <section className={controls.panel} aria-labelledby="settings-heading">
          <h2 id="settings-heading" className={styles.heading}>
            Settings
          </h2>
          {!isHost ? <p className={styles.hostNote}>Only the host can change these.</p> : null}
          <SettingsPanel
            settings={room.settings}
            editable={isHost}
            onChange={(patch) => void actions.updateSettings(patch)}
          />
        </section>
      </div>

      <ErrorText code={notice} />

      <footer className={styles.footer}>
        {isHost ? (
          <>
            <button
              type="button"
              className={controls.button}
              disabled={needsMore}
              aria-describedby={reason ? 'start-reason' : undefined}
              onClick={() => void actions.startGame()}
            >
              Start game
            </button>
            {reason ? (
              <span id="start-reason" className={styles.reason}>
                {reason}
              </span>
            ) : null}
          </>
        ) : (
          <p className={styles.waiting}>Waiting for the host to start the game.</p>
        )}
        <button type="button" className={controls.secondary} onClick={actions.leaveRoom}>
          Leave room
        </button>
      </footer>
    </main>
  );
}
