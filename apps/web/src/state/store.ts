import type {
  ChatMessage,
  ChatScope,
  DjChoice,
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

/** What the DJ chose, remembered here only. The server never sends the title back. */
export type DjPick = {
  choice: DjChoice;
  /** Song number the pick was made for. */
  index: number;
  /** The server accepted it. Until then it is not shown as the DJ's pick. */
  confirmed: boolean;
  /** The round it became, or null while still picking. */
  roundId: string | null;
};

export type Reaction = { id: string; emoji: string };

export type DialogState =
  | { kind: 'player' | 'reportPlayer'; playerId: string }
  | { kind: 'song'; songId: string; title: string };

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
  /** The three songs on offer. Only ever set for the DJ, in the picking phase. */
  djChoices: { choices: DjChoice[]; endAt: number } | null;
  djPick: DjPick | null;
  /** The round this player is DJ of without having picked: their time ran out and the game chose. */
  gamePickedRoundId: string | null;
  /** Latest reaction of each player, by player id. Each is removed after a short time. */
  reactions: Readonly<Record<string, Reaction>>;
  /** The one open dialog. It lives here so a change of screen does not close it. */
  dialog: DialogState | null;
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
  djPick: null,
  gamePickedRoundId: null,
  reactions: {},
  dialog: null,
};

export type Action =
  | { type: 'conn'; status: ConnectionStatus }
  | { type: 'audioState'; state: AudioState }
  | { type: 'playing'; playing: boolean }
  | { type: 'roomState'; state: PublicState }
  | { type: 'kicked' }
  | { type: 'closed' }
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
  | { type: 'djChoices'; choices: DjChoice[]; endAt: number }
  | { type: 'djPicked'; choice: DjChoice }
  | { type: 'djPickResult'; ok: boolean }
  | { type: 'reaction'; playerId: string; reaction: Reaction }
  | { type: 'reactionExpired'; playerId: string; id: string }
  | { type: 'dialog'; dialog: DialogState | null };

function currentRoundId(s: ClientState): string | null {
  return s.room?.round?.roundId ?? null;
}

export function selfId(s: ClientState): string | null {
  return s.room?.you.playerId ?? null;
}

/** Back to the home screen. Nothing about the room is kept. */
function goHome(s: ClientState, error: ErrorCode | null): ClientState {
  return {
    ...s,
    room: null,
    chat: [],
    playing: false,
    clip: 'idle',
    clipRoundId: null,
    pendingClose: false,
    djChoices: null,
    djPick: null,
    gamePickedRoundId: null,
    reactions: {},
    dialog: null,
    error,
  };
}

function samePicking(a: PublicState['picking'], b: PublicState['picking']): boolean {
  return a !== null && b !== null && a.djId === b.djId && a.index === b.index && a.endAt === b.endAt;
}

/** Choices belong to one picking phase. `dj:choices` may arrive just before or after the room:state it belongs to. */
function keepChoices(s: ClientState, next: PublicState): ClientState['djChoices'] {
  const { picking } = next;
  if (!s.djChoices || !picking || picking.djId !== next.you.playerId) return null;
  return samePicking(s.room?.picking ?? null, picking) || s.djChoices.endAt === picking.endAt ? s.djChoices : null;
}

/** Ties the DJ's pick to the round it became, and drops it as soon as the song is not from that pick. */
function keepPick(s: ClientState, next: PublicState): DjPick | null {
  const pick = s.djPick;
  if (!pick) return null;
  if (next.phase === 'picking') return samePicking(s.room?.picking ?? null, next.picking) ? pick : null;
  const { round } = next;
  if (!round || round.djId !== next.you.playerId) return null;
  if (pick.roundId === null) return round.index === pick.index ? { ...pick, roundId: round.roundId } : null;
  return pick.roundId === round.roundId ? pick : null;
}

/** Known only if this page saw the picking phase end without a pick. After a refresh nobody can tell. */
function gamePicked(s: ClientState, next: PublicState): string | null {
  const { round } = next;
  if (!round || next.phase === 'picking' || round.djId !== next.you.playerId) return null;
  if (s.gamePickedRoundId === round.roundId) return round.roundId;
  const picking = s.room?.phase === 'picking' ? s.room.picking : null;
  const sawPicking = picking?.djId === round.djId && picking.index === round.index;
  return sawPicking && !s.djPick ? round.roundId : null;
}

function keepDialog(s: ClientState, next: PublicState): DialogState | null {
  const { dialog } = s;
  if (!dialog || dialog.kind === 'song') return dialog;
  return next.players.some((p) => p.id === dialog.playerId) ? dialog : null;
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
        clip: a.state.you.clipFailed && !a.state.you.knowsAnswer ? 'failed' : newRound && s.clipRoundId !== nextRound ? 'idle' : s.clip,
        clipRoundId: s.clipRoundId === nextRound ? s.clipRoundId : null,
        playing: a.state.phase === 'playing' && !newRound ? s.playing : false,
        djChoices: keepChoices(s, a.state),
        djPick: keepPick(s, a.state),
        gamePickedRoundId: gamePicked(s, a.state),
        dialog: keepDialog(s, a.state),
      };
    }
    case 'kicked':
      return goHome(s, 'KICKED');
    case 'closed':
      return goHome(s, 'ROOM_NOT_FOUND');
    case 'left':
      return goHome(s, null);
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
      if (a.result.result === 'artist') {
        return {
          ...s,
          room: { ...s.room, you: { ...s.room.you, artist: { points: a.result.points, name: a.result.name } } },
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
      return { ...s, djChoices: { choices: a.choices, endAt: a.endAt } };
    case 'djPicked': {
      const picking = s.room?.picking;
      if (!picking) return s;
      return { ...s, djPick: { choice: a.choice, index: picking.index, confirmed: false, roundId: null } };
    }
    case 'djPickResult':
      if (!s.djPick) return s;
      if (a.ok) return { ...s, djPick: { ...s.djPick, confirmed: true } };
      // Too late: the game had already chosen. The round may have arrived before this answer.
      return { ...s, djPick: null, gamePickedRoundId: s.djPick.roundId };
    case 'reaction':
      if (!s.room) return s;
      return { ...s, reactions: { ...s.reactions, [a.playerId]: a.reaction } };
    case 'reactionExpired': {
      if (s.reactions[a.playerId]?.id !== a.id) return s;
      const { [a.playerId]: _gone, ...reactions } = s.reactions;
      return { ...s, reactions };
    }
    case 'dialog':
      return { ...s, dialog: a.dialog };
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
