import { useEffect } from 'react';
import { FINISHED_ROOM_TTL_MS, LOBBY_IDLE_MS } from '@tune/shared';
import controls from '../styles/controls.module.css';
import { contactEmail } from './contact';
import styles from './PrivacyPage.module.css';

const MS_PER_MINUTE = 60_000;
const FINISHED_MINUTES = FINISHED_ROOM_TTL_MS / MS_PER_MINUTE;
const IDLE_MINUTES = LOBBY_IDLE_MS / MS_PER_MINUTE;

function Contact() {
  const email = contactEmail();
  if (!email) {
    return (
      <p className={styles.missing} role="note">
        Contact address not set yet.
      </p>
    );
  }
  return (
    <p>
      Write to{' '}
      <a className={styles.link} href={`mailto:${email}`}>
        {email}
      </a>
    </p>
  );
}

/** States only what the code does. Check it again when anything about storage or logging changes. */
export function PrivacyPage() {
  useEffect(() => {
    document.title = 'Privacy and contact - Tune Game';
  }, []);

  return (
    <main className={styles.page} data-lights="up">
      <a className={styles.link} href="/">
        Back to the game
      </a>
      <h1 className={styles.title}>Privacy and contact</h1>
      <p className={styles.lead}>There are no accounts, no ads and no tracking. This is everything the game keeps.</p>

      <section className={controls.panel} aria-labelledby="while">
        <h2 id="while">While you play</h2>
        <p>
          The server keeps your display name, your avatar and your scores in its memory while your room exists. Everyone
          in the room can see them. A room closes when everyone has left, {FINISHED_MINUTES} minutes after a game ends,
          or after {IDLE_MINUTES} minutes in the lobby with nothing happening. Then they are gone.
        </p>
        <p>The server passes chat on to the room and does not store it.</p>
      </section>

      <section className={controls.panel} aria-labelledby="browser">
        <h2 id="browser">In your browser</h2>
        <p>The game saves these on your device, so you do not have to set them again:</p>
        <ul>
          <li>your name and avatar</li>
          <li>your seat in the current room, so a refresh does not lose it</li>
          <li>your volume settings</li>
          <li>a random ID, so a player who was removed from a room cannot come straight back</li>
        </ul>
        <p>
          The random ID and your seat are sent to the server when you create or join a room. Other players never see
          them. Clear the site data in your browser to delete all of these.
        </p>
      </section>

      <section className={controls.panel} aria-labelledby="reports">
        <h2 id="reports">Reports</h2>
        <p>
          If you report a player or a song, we store the reason, the time, the room code, and the player&apos;s name or
          the song. We do not store who sent the report, and no chat is added to it. Reports stay after the room closes.
        </p>
      </section>

      <section className={controls.panel} aria-labelledby="network">
        <h2 id="network">Your IP address</h2>
        <p>
          The server sees your IP address and uses it to limit how often someone can join rooms or send reports, and how
          many rooms and connections one address can have. It keeps the address in memory for this and does not store it
          or write it to its logs. The companies that host the game may keep technical logs that include IP
          addresses.
        </p>
        <p>Song clips and artwork can come from other hosts, which also see your IP address when they send you a file.</p>
      </section>

      <section className={controls.panel} aria-labelledby="youtube">
        <h2 id="youtube">YouTube</h2>
        <p>
          Nothing loads from YouTube until you press Watch on YouTube on the results screen. From then on{' '}
          <a className={styles.link} href="https://policies.google.com/privacy" rel="noreferrer">
            Google&apos;s privacy policy
          </a>{' '}
          applies to the player.
        </p>
      </section>

      <section className={controls.panel} aria-labelledby="contact">
        <h2 id="contact">Contact</h2>
        <p>
          For a question about privacy, or if a song, clip or picture in the game uses your rights without permission,
          tell us which one it is. A song can be taken out of the game at once.
        </p>
        <Contact />
      </section>
    </main>
  );
}
