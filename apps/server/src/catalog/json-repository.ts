import { readFileSync } from 'node:fs';
import { CatalogFileSchema, type CatalogEntry } from '@tune/shared';
import { writeJsonAtomic } from './json-file';
import { createKeyedLock } from './keyed-lock';
import type { CatalogRepository } from './types';

const MAX_ISSUES_SHOWN = 5;

function readCatalogFile(catalogPath: string): { raw: unknown[]; entries: CatalogEntry[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(catalogPath, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot read catalogue ${catalogPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  const parsed = CatalogFileSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, MAX_ISSUES_SHOWN).map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Catalogue ${catalogPath} is malformed: ${issues.join('; ')}`);
  }
  const ids = new Set<string>();
  for (const { id } of parsed.data) {
    if (ids.has(id)) throw new Error(`Catalogue ${catalogPath} is malformed: duplicate id ${id}`);
    ids.add(id);
  }
  return { raw: raw as unknown[], entries: parsed.data };
}

/** Reads and validates songs.json. Any bad entry refuses the whole file. */
export function loadCatalogFile(catalogPath: string): CatalogEntry[] {
  return readCatalogFile(catalogPath).entries;
}

export function createJsonCatalogRepository(catalogPath: string): CatalogRepository {
  const lock = createKeyedLock();
  return {
    async loadAll() {
      return loadCatalogFile(catalogPath);
    },
    insert(entry) {
      return lock(catalogPath, async () => {
        const { raw, entries } = readCatalogFile(catalogPath);
        if (entries.some((e) => e.id === entry.id)) throw new Error(`Song ${entry.id} already exists`);
        await writeJsonAtomic(catalogPath, [...raw, entry]);
      });
    },
    update(entry) {
      return lock(catalogPath, async () => {
        const { raw, entries } = readCatalogFile(catalogPath);
        const index = entries.findIndex((e) => e.id === entry.id);
        if (index === -1) throw new Error(`Song ${entry.id} does not exist`);
        // Spread over the stored object so its key order, and any extra keys in the file, stay.
        const next = raw.map((old, i) => (i === index ? { ...(old as object), ...entry } : old));
        await writeJsonAtomic(catalogPath, next);
      });
    },
  };
}
