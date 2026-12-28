import type {
  ChatMessage,
  ChatScope,
  ErrorCode,
  GameEndPayload,
  GuessResult,
  Mask,
  PublicState,
  RoundEndPayload,
  RoundStartPayload,
} from '@tune/shared';
import type { AudioState } from '../audio/types';
import type { ConnectionStatus } from '../socket/game-socket';

export type ChatLine =
  | { kind: 'message'; id: string; playerId: string; text: string; scope: ChatScope; close: boolean }
  | { kind: 'gotIt'; id: string; playerId: string };

export type ClipStatus = 'idle' | 'loading' | 'ready' | 'failed';

export type ClientState = {
  conn: ConnectionStatus;
  /** Whether the first connection has happened. Before that the bar says "Connecting". */
  everConnected: boolean;
  room: PublicState | null;
  chat: ChatLine[];
  clip: ClipStatus;
  /** Round the clip status belongs to. */
  clipRoundId: string | null;
  playing: boolean;
  audioState: AudioState;
  /** Last user-facing error code, shown on the current screen. */
  error: ErrorCode | null;
  /** A close guess arrived before its chat message. */
  pendingClose: boolean;
  /** Choices for the DJ. Not used until DJ mode is built. */
  djChoices: { title: string; artist: string }[] | null;
};

export const INITIAL_STATE: ClientState = {
  conn: 'reconnecting',
  everConnected: false,
  room: null,
  chat: [],
  clip: 'idle',
  clipRoundId: null,
  playing: false,
  audioState: 'locked',
  error: null,
  pendingClose: false,
  djChoices: null,
};

export type Action =
  | { type: 'conn'; status: ConnectionStatus }
  | { type: 'audioState'; state: AudioState }
  | { type: 'playing'; playing: boolean }
  | { type: 'roomState'; state: PublicState }
  | { type: 'kicked' }
  | { type: 'left' }
  | { type: 'error'; code: ErrorCode | null }
  | { type: 'prepare'; roundId: string }
  | { type: 'clip'; roundId: string; status: ClipStatus }
  | { type: 'start'; payload: RoundStartPayload }
  | { type: 'hint'; roundId: string; mask: Mask }
  | { type: 'playerCorrect'; playerId: string; messageId: string }
  | { type: 'guessResult'; result: GuessResult }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'roundEnd'; payload: RoundEndPayload }
  | { type: 'gameEnd'; payload: GameEndPayload }
  | { type: 'djChoices'; choices: { title: string; artist: string }[] };

function currentRoundId(s: ClientState): string | null {
  return s.room?.round?.roundId ?? null;
}

export function selfId(s: ClientState): string | null {
  return s.room?.you.playerId ?? null;
}

export function reduce(s: ClientState, a: Action): ClientState {
  switch (a.type) {
    case 'conn':
      return { ...s, conn: a.status, everConnected: s.everConnected || a.status === 'connected' };
    case 'audioState':
      return { ...s, audioState: a.state };
    case 'playing':
      return { ...s, playing: a.playing };
    case 'roomState': {
      // room:state replaces the local picture completely.
      const prevRound = currentRoundId(s);
      const nextRound = a.state.round?.roundId ?? null;
      const newRound = prevRound !== nextRound;
      const inLobby = a.state.phase === 'lobby';
      return {
        ...s,
        room: a.state,
        error: null,
        chat: newRound || inLobby ? [] : s.chat,
        pendingClose: newRound ? false : s.pendingClose,
        clip: a.state.you.clipFailed ? 'failed' : newRound ? 'idle' : s.clip,
        clipRoundId: newRound ? null : s.clipRoundId,
        playing: a.state.phase === 'playing' ? s.playing : false,
        djChoices: a.state.phase === 'picking' ? s.djChoices : null,
      };
    }
    case 'kicked':
      return { ...s, room: null, chat: [], error: 'KICKED', playing: false, clip: 'idle' };
    case 'left':
      return { ...s, room: null, chat: [], playing: false, clip: 'idle', error: null };
    case 'error':
      return { ...s, error: a.code };
    case 'prepare':
      return { ...s, clip: 'loading', clipRoundId: a.roundId };
    case 'clip': {
      if (a.roundId !== currentRoundId(s) && a.roundId !== s.clipRoundId) return s;
      return { ...s, clip: a.status, clipRoundId: a.roundId };
    }
    case 'start': {
      if (!s.room?.round || s.room.round.roundId !== a.payload.roundId) return s;
      const { startAt, endAt, mask, language, decade } = a.payload;
      return {
        ...s,
        room: {
          ...s.room,
          phase: 'playing',
          round: { ...s.room.round, startAt, endAt, mask, language, decade },
        },
      };
    }
    case 'hint': {
      if (!s.room?.round || s.room.round.roundId !== a.roundId) return s;
      return { ...s, room: { ...s.room, round: { ...s.room.round, mask: a.mask } } };
    }
    case 'playerCorrect': {
      if (!s.room) return s;
      const players = s.room.players.map((p) => (p.id === a.playerId ? { ...p, correct: true } : p));
      return {
        ...s,
        room: { ...s.room, players },
        chat: [...s.chat, { kind: 'gotIt', id: a.messageId, playerId: a.playerId }],
      };
    }
    case 'guessResult': {
      if (!s.room) return s;
      if (a.result.result === 'correct') {
        return {
          ...s,
          room: { ...s.room, you: { ...s.room.you, correct: { points: a.result.points, title: a.result.title } } },
        };
      }
      return markClose(s);
    }
    case 'chat': {
      const m = a.message;
      if (s.chat.some((l) => l.id === m.id)) return s;
      const mine = m.playerId === selfId(s);
      const line: ChatLine = {
        kind: 'message',
        id: m.id,
        playerId: m.playerId,
        text: m.text,
        scope: m.scope,
        close: mine && s.pendingClose,
      };
      return { ...s, chat: [...s.chat, line], pendingClose: mine ? false : s.pendingClose };
    }
    case 'roundEnd': {
      if (!s.room) return s;
      const { song, scores, nextAt } = a.payload;
      const byId = new Map(scores.map((x) => [x.playerId, x]));
      const players = s.room.players.map((p) => {
        const sc = byId.get(p.id);
        return sc ? { ...p, score: sc.total } : p;
      });
      return {
        ...s,
        playing: false,
        room: { ...s.room, phase: 'reveal', players, reveal: { song, scores, nextAt } },
      };
    }
    case 'gameEnd': {
      if (!s.room) return s;
      return {
        ...s,
        playing: false,
        room: { ...s.room, phase: 'finished', results: { ranking: a.payload.ranking, songs: a.payload.songs } },
      };
    }
    case 'djChoices':
      return { ...s, djChoices: a.choices };
  }
}

/** "Close" belongs to the sender's latest message. If it has not arrived yet, remember it for the next one. */
function markClose(s: ClientState): ClientState {
  const me = selfId(s);
  for (let i = s.chat.length - 1; i >= 0; i--) {
    const line = s.chat[i];
    if (line && line.kind === 'message' && line.playerId === me) {
      if (line.close) return s;
      const chat = s.chat.slice();
      chat[i] = { ...line, close: true };
      return { ...s, chat };
    }
  }
  return { ...s, pendingClose: true };
}

export type Listener = () => void;

/** A tiny external store for useSyncExternalStore. */
export class GameStore {
  private state: ClientState = INITIAL_STATE;
  private listeners = new Set<Listener>();

  constructor(initial: ClientState = INITIAL_STATE) {
    this.state = initial;
  }

  getSnapshot = (): ClientState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  dispatch = (action: Action): void => {
    const next = reduce(this.state, action);
    if (next === this.state) return;
    this.state = next;
    this.listeners.forEach((l) => l());
  };
}
