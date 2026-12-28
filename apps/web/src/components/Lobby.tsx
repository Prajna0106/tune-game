import { useState } from 'react';
import { ERROR_MESSAGES, MIN_PLAYERS } from '@tune/shared';
import { COPY_NOTICE_MS } from '../config';
import { useActions, useGameState } from '../state/GameProvider';
import controls from '../styles/controls.module.css';
import { PlayerAvatar } from './Avatar';
import { ErrorText } from './ErrorText';
import { PackPicker } from './PackPicker';
import { KickVotes, PlayerMenuButton } from './PlayerMenuButton';
import { SettingsPanel } from './SettingsPanel';
import styles from './Lobby.module.css';

export function inviteLink(origin: string, code: string): string {
  return `${origin}/?code=${code}`;
}

export function Lobby() {
  const state = useGameState();
  const actions = useActions();
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  const room = state.room;
  if (!room) return null;

  const offline = state.conn !== 'connected';
  const link = inviteLink(window.location.origin, room.code);
  const isHost = room.hostId === room.you.playerId;
  const connectedCount = room.players.filter((p) => p.connected).length;
  const catalog = room.lobby;
  let reason: string | null = null;
  if (connectedCount < MIN_PLAYERS) {
    reason =
      connectedCount < room.players.length
        ? `Need ${MIN_PLAYERS} players connected to start.`
        : `Need at least ${MIN_PLAYERS} players to start.`;
  } else if (catalog && catalog.available < catalog.needed) {
    reason =
      room.settings.mode === 'dj' ? 'Not enough songs. Add packs or play fewer turns.' : ERROR_MESSAGES.TOO_FEW_SONGS;
  }
  const notice = state.error ?? room.notice;
  // The reason beside Start already says it, in the same words.
  const repeated = isHost && reason !== null && notice === 'TOO_FEW_SONGS';

  const copyLink = async () => {
    try {
      // Missing on a plain http address, and some browsers refuse it.
      await navigator.clipboard.writeText(link);
      setCopy('done');
      setTimeout(() => setCopy('idle'), COPY_NOTICE_MS);
    } catch {
      setCopy('failed');
    }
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
          <button type="button" className={controls.secondary} onClick={() => void copyLink()}>
            Copy link
          </button>
          <span role="status" className={styles.copied}>
            {copy === 'done' ? 'Link copied' : null}
            {copy === 'failed' ? (
              <>
                Copy this link: <span className={styles.link}>{link}</span>
              </>
            ) : null}
          </span>
        </div>
      </header>

      <div className={styles.columns}>
        <div className={styles.column}>
          <section className={controls.panel} aria-labelledby="players-heading">
            <h2 id="players-heading" className={styles.heading}>
              Players ({room.players.length}/{room.settings.maxPlayers})
            </h2>
            <ul className={styles.players}>
              {room.players.map((p) => (
                <li key={p.id} className={p.connected ? styles.player : `${styles.player} ${styles.away}`}>
                  <PlayerAvatar playerId={p.id} index={p.avatar} />
                  <span className={styles.name}>
                    {p.name}
                    {p.id === room.you.playerId ? ' (you)' : ''}
                    {!p.connected ? <span className={styles.badge}> reconnecting</span> : null}
                    <span className={styles.votes}>
                      <KickVotes player={p} votesNeeded={room.kickVotesNeeded} />
                    </span>
                  </span>
                  {p.isHost ? <span className={styles.badge}>Host</span> : null}
                  {isHost && p.id !== room.you.playerId ? (
                    <button
                      type="button"
                      className={styles.kick}
                      aria-label={`Remove ${p.name}`}
                      disabled={offline}
                      onClick={() => void actions.kick(p.id)}
                    >
                      Remove
                    </button>
                  ) : null}
                  <PlayerMenuButton player={p} selfId={room.you.playerId} />
                </li>
              ))}
            </ul>
          </section>

          {catalog ? (
            <section className={controls.panel} aria-labelledby="packs-heading">
              <h2 id="packs-heading" className={styles.heading}>
                Song packs
              </h2>
              <PackPicker
                catalog={catalog}
                chosen={room.settings.packs}
                editable={isHost}
                offline={offline}
                onChange={(packs) => actions.updateSettings({ packs })}
              />
            </section>
          ) : null}
        </div>

        <section className={controls.panel} aria-labelledby="settings-heading">
          <h2 id="settings-heading" className={styles.heading}>
            Settings
          </h2>
          {!isHost ? <p className={styles.hostNote}>Only the host can change these.</p> : null}
          <SettingsPanel
            settings={room.settings}
            playerCount={room.players.length}
            editable={isHost}
            offline={offline}
            onChange={(patch) => void actions.updateSettings(patch)}
          />
        </section>
      </div>

      {repeated ? null : <ErrorText code={notice} />}

      <footer className={styles.footer}>
        {isHost ? (
          <>
            <button
              type="button"
              className={controls.button}
              disabled={offline || reason !== null}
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
