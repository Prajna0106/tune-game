// Cuts clips for catalog/songs.json. See docs/MUSIC.md "Cutting clips".
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeJsonAtomic } from '../apps/server/src/catalog/json-file';
import { cutClip, makeClipKey } from '../apps/server/src/clips/cut';
import { resolveSource } from '../apps/server/src/clips/sources';
import { loadEnv, readConfig } from '../apps/server/src/config';
import { CatalogEntrySchema, cleanText } from '../packages/shared/src/index';

export type ImportOptions = {
  catalogPath: string;
  /** Folder that "sources/..." means. Defaults to the sources folder next to songs.json. */
  sourceDir?: string;
  clipsDir: string;
  ffmpegPath?: string;
  makeKey?: () => string;
  log?: (message: string) => void;
  warn?: (message: string) => void;
};

export type ImportResult = { cut: string[]; skipped: string[]; missingSources: string[] };

export class ImportRefusedError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Import refused:\n- ${problems.join('\n- ')}`);
    this.name = 'ImportRefusedError';
  }
}

type RawEntry = Record<string, unknown>;

/** Put clipKey straight after clipStart so the file stays tidy. */
function withClipKey(entry: RawEntry, clipKey: string): RawEntry {
  const out: RawEntry = {};
  let placed = false;
  for (const [k, v] of Object.entries(entry)) {
    if (k === 'clipKey') continue;
    out[k] = v;
    if (k === 'clipStart') {
      out.clipKey = clipKey;
      placed = true;
    }
  }
  if (!placed) out.clipKey = clipKey;
  return out;
}

function validate(raw: unknown): { entries: RawEntry[]; problems: string[] } {
  const problems: string[] = [];
  if (!Array.isArray(raw)) return { entries: [], problems: ['songs.json must be an array'] };
  const seen = new Set<string>();
  raw.forEach((item: unknown, i) => {
    const label = typeof item === 'object' && item !== null && typeof (item as RawEntry).id === 'string' ? String((item as RawEntry).id) : `#${i}`;
    const rights = typeof item === 'object' && item !== null ? (item as RawEntry).rights : undefined;
    const r = typeof rights === 'object' && rights !== null ? (rights as RawEntry) : {};
    const holder = typeof r.holder === 'string' ? r.holder.trim() : '';
    const reference = typeof r.reference === 'string' ? r.reference.trim() : '';
    if (!holder || !reference) {
      problems.push(`${label}: no rights entry (rights.holder and rights.reference are required). Refusing to import a song without proof of rights.`);
    }
    const parsed = CatalogEntrySchema.safeParse(item);
    if (!parsed.success) {
      problems.push(`${label}: ${parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
      return;
    }
    const e = parsed.data;
    if (seen.has(e.id)) problems.push(`${label}: duplicate id`);
    seen.add(e.id);
    const usable = [e.title, ...e.aliases].some((t) => cleanText(t) !== '');
    if (!usable) problems.push(`${label}: title "${e.title}" cleans to an empty string and no alias fixes it`);
  });
  return { entries: raw as RawEntry[], problems };
}

export async function importCatalog(opts: ImportOptions): Promise<ImportResult> {
  const log = opts.log ?? ((m: string) => console.warn(m));
  const warn = opts.warn ?? ((m: string) => console.warn(`warning: ${m}`));
  const makeKey = opts.makeKey ?? makeClipKey;
  const ffmpegPath = opts.ffmpegPath ?? (process.env.FFMPEG_PATH || 'ffmpeg');
  const sourceDir = opts.sourceDir ?? path.join(path.dirname(opts.catalogPath), 'sources');

  const raw: unknown = JSON.parse(readFileSync(opts.catalogPath, 'utf8'));
  const { entries, problems } = validate(raw);
  if (problems.length > 0) throw new ImportRefusedError(problems);

  mkdirSync(opts.clipsDir, { recursive: true });
  const result: ImportResult = { cut: [], skipped: [], missingSources: [] };
  const next: RawEntry[] = [];
  const usedKeys = new Set(entries.map((e) => e.clipKey).filter((k): k is string => typeof k === 'string'));

  for (const entry of entries) {
    const e = CatalogEntrySchema.parse(entry);
    const existingKey = e.clipKey;
    if (existingKey && existsSync(path.join(opts.clipsDir, `${existingKey}.mp3`))) {
      result.skipped.push(e.id);
      next.push(entry);
      continue;
    }
    const source = e.source === null ? null : resolveSource(sourceDir, e.source);
    if (source === null || !existsSync(source)) {
      warn(`${e.id}: source file missing (${e.source ?? 'none uploaded yet'}); skipped`);
      result.missingSources.push(e.id);
      next.push(entry);
      continue;
    }
    let clipKey = existingKey;
    if (!clipKey) {
      do clipKey = makeKey();
      while (usedKeys.has(clipKey));
      usedKeys.add(clipKey);
    }
    const output = path.join(opts.clipsDir, `${clipKey}.mp3`);
    const tmp = path.join(opts.clipsDir, `${clipKey}.tmp.mp3`);
    try {
      await cutClip({ ffmpegPath, source, clipStart: e.clipStart, output: tmp });
      renameSync(tmp, output);
    } catch (err) {
      rmSync(tmp, { force: true });
      throw new Error(`${e.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
    log(`${e.id}: cut ${clipKey}.mp3`);
    result.cut.push(e.id);
    next.push(withClipKey(entry, clipKey));
  }

  if (result.cut.length > 0) {
    await writeJsonAtomic(opts.catalogPath, next);
  }
  return result;
}

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  loadEnv();
  const config = readConfig(process.env);
  importCatalog({
    catalogPath: config.catalogPath,
    sourceDir: config.sourceDir,
    clipsDir: config.clips.clipDir,
    ffmpegPath: config.ffmpegPath,
    log: (m) => console.warn(m),
  })
    .then((r) => console.warn(`done: ${r.cut.length} cut, ${r.skipped.length} unchanged, ${r.missingSources.length} missing source`))
    .catch((err: unknown) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
