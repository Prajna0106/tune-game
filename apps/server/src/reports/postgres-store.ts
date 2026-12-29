import { randomUUID } from 'node:crypto';
import { ADMIN_REPORT_LIST_LIMIT } from '@tune/shared';
import type pg from 'pg';
import { ReportSchema } from './schema';
import type { ReportStore } from './types';

type ReportRow = {
  id: string;
  /** bigint arrives as text */
  at: string;
  room_code: string;
  subject: string;
  kind: string;
  reason: string;
  song_id: string | null;
  resolved: boolean;
};

export function createPostgresReportStore(
  pool: pg.Pool,
  warn: (message: string) => void = (m) => console.warn(m),
): ReportStore {
  return {
    async add(report, now) {
      await pool.query(
        'INSERT INTO reports (id, at, room_code, subject, kind, reason, song_id) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [randomUUID(), now, report.roomCode, report.subject, report.kind, report.reason, report.songId],
      );
    },
    async list() {
      const { rows } = await pool.query<ReportRow>(
        `SELECT id, at, room_code, subject, kind, reason, song_id, resolved
         FROM reports ORDER BY resolved, (reason <> 'rights'), at DESC, position DESC LIMIT $1`,
        [ADMIN_REPORT_LIST_LIMIT],
      );
      return rows.flatMap((row) => {
        const parsed = ReportSchema.safeParse({
          id: row.id,
          at: Number(row.at),
          roomCode: row.room_code,
          subject: row.subject,
          kind: row.kind,
          reason: row.reason,
          songId: row.song_id,
          resolved: row.resolved,
        });
        if (parsed.success) return [parsed.data];
        warn(`reports: report ${row.id} is not valid and was skipped`);
        return [];
      });
    },
    async resolve(id) {
      return (await pool.query('UPDATE reports SET resolved = true WHERE id = $1', [id])).rowCount === 1;
    },
  };
}
