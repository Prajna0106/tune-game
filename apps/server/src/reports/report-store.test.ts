import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ADMIN_REPORT_LIST_LIMIT } from '@tune/shared';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../catalog/postgres';
import { createTestSchema, testDatabaseUrl } from '../catalog/test-db';
import { createJsonReportStore } from './json-store';
import { createPostgresReportStore } from './postgres-store';
import type { NewReport, ReportStore } from './types';

const player = (subject: string): NewReport => ({ kind: 'player', reason: 'abuse', songId: null, roomCode: 'ABC234', subject });
const songReport: NewReport = { kind: 'song', reason: 'rights', songId: 'song_1', roomCode: 'ABC234', subject: 'तुम ही हो' };

function reportCases(create: () => Promise<ReportStore>): void {
  let store: ReportStore;
  beforeEach(async () => {
    store = await create();
  });

  it('lists reports of the same kind of urgency newest first', async () => {
    expect(await store.list()).toEqual([]);
    await store.add(player("Asha'; --"), 1_700_000_000_000);
    await store.add(songReport, 1_700_000_000_001);
    expect(await store.list()).toEqual([
      { ...songReport, id: expect.any(String), at: 1_700_000_000_001, resolved: false },
      { ...player("Asha'; --"), id: expect.any(String), at: 1_700_000_000_000, resolved: false },
    ]);
  });

  it('resolves one report', async () => {
    await store.add(player('A'), 1);
    await store.add(player('B'), 2);
    const id = (await store.list())[1]?.id ?? '';
    expect(await store.resolve(id)).toBe(true);
    expect((await store.list()).map((r) => [r.subject, r.resolved])).toEqual([['B', false], ['A', true]]);
    expect(await store.resolve(id)).toBe(true);
    expect(await store.resolve('nope')).toBe(false);
  });

  it('lists open reports first, and rights complaints before the rest', async () => {
    await store.add(songReport, 1);
    await store.add({ ...songReport, subject: 'Open complaint' }, 2);
    await store.add(player('A'), 3);
    await store.add(player('B'), 4);
    const resolved = (await store.list()).find((r) => r.subject === songReport.subject);
    await store.resolve(resolved?.id ?? '');
    expect((await store.list()).map((r) => r.subject)).toEqual(['Open complaint', 'B', 'A', songReport.subject]);
  });

  // The file is written once per report, which is slow on some disks.
  it(`lists at most ${ADMIN_REPORT_LIST_LIMIT}, and loses none that arrive together`, async () => {
    await Promise.all(Array.from({ length: ADMIN_REPORT_LIST_LIMIT + 5 }, (_, i) => store.add(player(`p${i}`), i)));
    let list = await store.list();
    expect(list).toHaveLength(ADMIN_REPORT_LIST_LIMIT);
    expect(list[0]?.subject).toBe(`p${ADMIN_REPORT_LIST_LIMIT + 4}`);
    expect(list.at(-1)?.subject).toBe('p5');

    // A rights complaint stays in the list however many other reports follow it.
    await store.add(songReport, 0);
    await store.add(player('late'), ADMIN_REPORT_LIST_LIMIT + 5);
    list = await store.list();
    expect(list).toHaveLength(ADMIN_REPORT_LIST_LIMIT);
    expect(list.slice(0, 2).map((r) => r.subject)).toEqual([songReport.subject, 'late']);
  }, 60_000);
}

describe('JSON report store', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tune-reports-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  let n = 0;
  reportCases(async () => createJsonReportStore(path.join(dir, `reports-${n++}.json`)));
});

describe.skipIf(!testDatabaseUrl)('Postgres report store (needs TEST_DATABASE_URL)', () => {
  let pool: pg.Pool;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    ({ pool, drop } = await createTestSchema());
    await migrate(pool);
  });
  afterAll(() => drop());
  reportCases(async () => {
    await pool.query('TRUNCATE reports');
    return createPostgresReportStore(pool);
  });
});
