/**
 * DEV TOOL, not part of the game. Open /sync-test.html on several devices.
 *
 * 1. Tap "Unlock + measure clock" on each device.
 * 2. Tap "Arm tone". Every device plays a short beep on the same next 5-second
 *    boundary of the SERVER clock, so beeps from several phones should land together.
 *
 * Clock source: the real game path. The page opens a Socket.IO connection to the game
 * server (default: this host on port 3001, override with ?server=http://host:3001) and
 * sends `clock:ping`, exactly as the game does, through the audio engine's syncClock.
 * Start the server first (`pnpm dev`).
 */
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@tune/shared';
import { createAudioEngine } from '../index';

const SERVER_PORT = 3001;
const BOUNDARY_MS = 5_000;
const MIN_LEAD_MS = 1_500;
const BEEP_HZ = 880;
const BEEP_SECONDS = 0.25;
const BEEP_GAIN = 0.4;
const CONNECT_TIMEOUT_MS = 4_000;
const MS_PER_SECOND = 1_000;
const REMEASURE_MS = 2_000;

const engine = createAudioEngine();
const app = document.getElementById('app');
if (!app) throw new Error('missing #app');

const style = document.createElement('style');
style.textContent =
  'body{font:16px system-ui;margin:16px;max-width:36rem}button{font-size:1.1rem;padding:.7rem 1rem;margin:.3rem .3rem .3rem 0}pre{background:#eee;padding:.6rem;white-space:pre-wrap}';
document.head.append(style);

const title = document.createElement('h1');
title.textContent = 'Sync test (dev tool)';
const log = document.createElement('pre');
const unlockBtn = document.createElement('button');
unlockBtn.textContent = 'Unlock + measure clock';
const armBtn = document.createElement('button');
armBtn.textContent = 'Arm tone (next 5 s boundary)';
armBtn.disabled = true;
app.append(title, unlockBtn, armBtn, log);

function print(line: string): void {
  log.textContent = `${line}\n${log.textContent ?? ''}`;
}

function serverUrl(): string {
  const param = new URLSearchParams(location.search).get('server');
  return param ?? `${location.protocol}//${location.hostname}:${SERVER_PORT}`;
}

let socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;

function connect(): Promise<Socket<ServerToClientEvents, ClientToServerEvents>> {
  if (socket?.connected) return Promise.resolve(socket);
  const s: Socket<ServerToClientEvents, ClientToServerEvents> = io(serverUrl(), { transports: ['websocket'] });
  socket = s;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`could not reach ${serverUrl()}`)), CONNECT_TIMEOUT_MS);
    s.once('connect', () => {
      clearTimeout(timer);
      resolve(s);
    });
  });
}

function pingVia(s: Socket<ServerToClientEvents, ClientToServerEvents>) {
  return (sentAt: number): Promise<number> =>
    new Promise((resolve, reject) => {
      s.emit('clock:ping', { sentAt }, (r) => {
        if (r.ok) resolve(r.data.serverTime);
        else reject(new Error('ping refused'));
      });
    });
}

/** Plays one beep at an audio-clock time. Uses the browser API directly: this is only a test page. */
function beepAt(ctx: AudioContext, when: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = BEEP_HZ;
  gain.gain.value = BEEP_GAIN;
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(when);
  osc.stop(when + BEEP_SECONDS);
}

let beepCtx: AudioContext | null = null;

unlockBtn.addEventListener('click', () => {
  // Unlock first, inside the click, before any await.
  const unlocking = engine.unlock();
  const Ctor = window.AudioContext;
  beepCtx ??= new Ctor();
  void beepCtx.resume();
  void (async () => {
    try {
      print(`audio: ${await unlocking}`);
      const s = await connect();
      await engine.syncClock(pingVia(s));
      print(`clock offset (server - client): ${engine.getOffset().toFixed(1)} ms`);
      armBtn.disabled = false;
    } catch (e) {
      print(`error: ${e instanceof Error ? e.message : String(e)}`);
    }
  })();
});

armBtn.addEventListener('click', () => {
  const ctx = beepCtx;
  if (!ctx) return;
  const serverNow = engine.serverNow();
  let target = Math.ceil(serverNow / BOUNDARY_MS) * BOUNDARY_MS;
  if (target - serverNow < MIN_LEAD_MS) target += BOUNDARY_MS;
  const delay = (target - serverNow) / MS_PER_SECOND;
  beepAt(ctx, ctx.currentTime + delay);
  print(`beep at server time ${new Date(target).toISOString()} (in ${delay.toFixed(2)} s)`);
  // Re-measure shortly after, to show how stable the offset is.
  setTimeout(() => {
    if (!socket) return;
    void engine.syncClock(pingVia(socket)).then(() => print(`offset now: ${engine.getOffset().toFixed(1)} ms`));
  }, REMEASURE_MS);
});
