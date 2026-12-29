import type { PlayerReportReason, Report, SongReportReason } from '@tune/shared';

export type NewReport = { roomCode: string; subject: string } & (
  | { kind: 'player'; reason: PlayerReportReason; songId: null }
  | { kind: 'song'; reason: SongReportReason; songId: string }
);

/** Keeps as little as possible: no chat, no addresses, no ids of the person reporting. */
export interface ReportStore {
  add(report: NewReport, now: number): Promise<void>;
  /** Open reports first, then rights complaints, then newest, so many fake reports cannot hide a real complaint. */
  list(): Promise<Report[]>;
  /** False when there is no such report. */
  resolve(id: string): Promise<boolean>;
}
