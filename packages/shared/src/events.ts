import type {
  Ack,
  ChatMessage,
  DjChoice,
  GuessResult,
  Mask,
  PublicState,
  RankedPlayer,
  ReportPayload,
  RevealedSong,
  RoundScore,
  Settings,
} from './types';

export type ClockPingAck = { serverTime: number };
export type RoomCreateAck = { code: string; playerId: string; sessionToken: string };
export type RoomJoinAck = { playerId: string; sessionToken: string };
export type EmptyAck = Record<string, never>;

/** Client to server. Acks follow docs/PROTOCOL.md. */
export interface ClientToServerEvents {
  'clock:ping': (p: { sentAt: number }, ack: (r: Ack<ClockPingAck>) => void) => void;
  'room:create': (p: { name: string; avatar: number; clientId?: string }, ack: (r: Ack<RoomCreateAck>) => void) => void;
  'room:join': (
    p: { code: string; name: string; avatar: number; sessionToken?: string; clientId?: string },
    ack: (r: Ack<RoomJoinAck>) => void,
  ) => void;
  'room:leave': () => void;
  'room:settings': (p: Partial<Settings>, ack: (r: Ack<EmptyAck>) => void) => void;
  'room:kick': (p: { playerId: string }, ack: (r: Ack<EmptyAck>) => void) => void;
  'room:voteKick': (p: { playerId: string }, ack: (r: Ack<EmptyAck>) => void) => void;
  'report:send': (p: ReportPayload, ack: (r: Ack<EmptyAck>) => void) => void;
  'game:start': (ack: (r: Ack<EmptyAck>) => void) => void;
  'dj:pick': (p: { choice: 0 | 1 | 2 }, ack: (r: Ack<EmptyAck>) => void) => void;
  'clip:ready': (p: { roundId: string }) => void;
  'clip:failed': (p: { roundId: string }) => void;
  'chat:send': (p: { text: string }, ack: (r: Ack<EmptyAck>) => void) => void;
  'reaction:send': (p: { emoji: string }) => void;
  'round:voteSkip': (p: { roundId: string }, ack: (r: Ack<EmptyAck>) => void) => void;
  'game:again': (ack: (r: Ack<EmptyAck>) => void) => void;
}

export type RoundStartPayload = {
  roundId: string;
  startAt: number;
  endAt: number;
  mask: Mask | null;
  language: string;
  decade: string;
};

export type RoundEndPayload = { song: RevealedSong; scores: RoundScore[]; nextAt: number };
export type GameEndPayload = { ranking: RankedPlayer[]; songs: RevealedSong[] };

/** Server to client. */
export interface ServerToClientEvents {
  'room:state': (s: PublicState) => void;
  'room:kicked': () => void;
  /** The room ended: idle lobby, or 10 minutes after the results. */
  'room:closed': () => void;
  'dj:choices': (p: { choices: DjChoice[]; endAt: number }) => void;
  'round:prepare': (p: { roundId: string; clipUrl: string }) => void;
  'round:start': (p: RoundStartPayload) => void;
  'round:hint': (p: { roundId: string; mask: Mask }) => void;
  'round:playerCorrect': (p: { playerId: string; place: number }) => void;
  'guess:result': (p: GuessResult) => void;
  'chat:message': (m: ChatMessage) => void;
  'reaction:show': (p: { playerId: string; emoji: string }) => void;
  'round:end': (p: RoundEndPayload) => void;
  'game:end': (p: GameEndPayload) => void;
}

export type ClientEventName = keyof ClientToServerEvents;
export type ServerEventName = keyof ServerToClientEvents;
