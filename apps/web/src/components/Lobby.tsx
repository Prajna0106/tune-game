import { useState } from 'react';
import { Check, Crown, Link2, LogOut, Play } from 'lucide-react';
import { ERROR_MESSAGES, MIN_PLAYERS } from '@tune/shared';
import { COPY_NOTICE_MS } from '../config';
import { langOf } from '../lib/lang';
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

  const openSeats = Math.max(0, room.settings.maxPlayers - room.players.length);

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
    <main className={styles.lobby} data-lights="up">
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Lobby</h1>
          <p className={styles.lead}>
            Send the code to your friends.{isHost ? ' The party starts when you do.' : ''}
          </p>
        </div>
        <div className={styles.ticket}>
          <div className={styles.stub}>
            <span className={styles.codeLabel}>Room code</span>
            <strong className={styles.codeValue} data-testid="room-code">
              {room.code}
            </strong>
          </div>
          <button type="button" className={controls.button} onClick={() => void copyLink()}>
            {copy === 'done' ? <Check size={20} strokeWidth={3} /> : <Link2 size={20} strokeWidth={2.5} />}
            Copy link
          </button>
        </div>
        <p role="status" className={styles.copied}>
          {copy === 'done' ? 'Link copied' : null}
          {copy === 'failed' ? (
            <>
              Copy this link: <span className={styles.link}>{link}</span>
            </>
          ) : null}
        </p>
      </header>

      <div className={styles.columns}>
        <div className={styles.column}>
          <section className={controls.panel} aria-labelledby="players-heading">
            <h2 id="players-heading" className={styles.heading}>
              Players{' '}
              <span className={styles.tally}>
                {room.players.length}/{room.settings.maxPlayers}
              </span>
            </h2>
            <ul className={styles.players}>
              {room.players.map((p) => (
                <li key={p.id} className={p.connected ? styles.player : `${styles.player} ${styles.away}`}>
                  <span className={styles.face}>
                    <PlayerAvatar playerId={p.id} index={p.avatar} />
                    {p.isHost ? (
                      <span className={styles.crown}>
                        <Crown size={16} strokeWidth={2.5} fill="currentColor" />
                        <span className="visually-hidden">Host</span>
                      </span>
                    ) : null}
                  </span>
                  <span className={styles.name} lang={langOf(p.name)}>
                    {p.name}
                  </span>
                  <span className={styles.notes}>
                    {p.id === room.you.playerId ? <span>you</span> : null}
                    {!p.connected ? <span>reconnecting</span> : null}
                    <KickVotes player={p} votesNeeded={room.kickVotesNeeded} />
                  </span>
                  <span className={styles.options}>
                    <PlayerMenuButton player={p} selfId={room.you.playerId} />
                  </span>
                </li>
              ))}
              {Array.from({ length: openSeats }, (_, i) => (
                <li key={`open-${i}`} className={styles.open} aria-hidden="true">
                  <span />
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

      <footer className={styles.footer}>
        <div className={styles.footText}>
          {repeated ? null : <ErrorText code={notice} />}
          {isHost && reason ? (
            <p id="start-reason" className={styles.reason}>
              {reason}
            </p>
          ) : null}
          {!isHost ? <p className={styles.waiting}>Waiting for the host to start the game.</p> : null}
        </div>
        <button type="button" className={controls.secondary} onClick={actions.leaveRoom}>
          <LogOut size={20} strokeWidth={2.5} />
          Leave room
        </button>
        {isHost ? (
          <button
            type="button"
            className={`${controls.button} ${controls.big} ${styles.start}`}
            disabled={offline || reason !== null}
            aria-describedby={reason ? 'start-reason' : undefined}
            onClick={() => void actions.startGame()}
          >
            <Play size={22} fill="currentColor" />
            Start game
          </button>
        ) : null}
      </footer>
    </main>
  );
}
