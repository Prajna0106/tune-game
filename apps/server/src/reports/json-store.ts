import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { ADMIN_REPORT_LIST_LIMIT, type Report } from '@tune/shared';
import { z } from 'zod';
import { writeJsonAtomic } from '../catalog/json-file';
import { createKeyedLock } from '../catalog/keyed-lock';
import { ReportSchema } from './schema';
import type { ReportStore } from './types';

const ReportFileSchema = z.array(ReportSchema);

/** Smaller comes first: the order that `ReportStore.list` promises. */
const rank = (r: Report): number => (r.resolved ? 2 : 0) + (r.reason === 'rights' ? 0 : 1);
/** The sort is stable, so reports of the same millisecond stay newest first. */
const inOrder = (reports: Report[]): Report[] => reports.sort((a, b) => rank(a) - rank(b) || b.at - a.at);

/** Keeps only as many reports as the admin page can list, so the file cannot grow without end. */
export function createJsonReportStore(file: string): ReportStore {
  const lock = createKeyedLock();

  const read = async (): Promise<Report[]> => {
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw err;
    }
    return inOrder(ReportFileSchema.parse(JSON.parse(text)));
  };

  return {
    add(report, now) {
      return lock(file, async () => {
        const added: Report = { id: randomUUID(), at: now, resolved: false, ...report };
        await writeJsonAtomic(file, inOrder([added, ...(await read())]).slice(0, ADMIN_REPORT_LIST_LIMIT));
      });
    },
    list: read,
    resolve(id) {
      return lock(file, async () => {
        const reports = await read();
        if (!reports.some((r) => r.id === id)) return false;
        await writeJsonAtomic(file, reports.map((r) => (r.id === id ? { ...r, resolved: true } : r)));
        return true;
      });
    },
  };
}
