import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, type ReadStream } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  ADMIN_SOURCE_MAX_BYTES,
  type ADMIN_SOURCE_EXTENSIONS,
  type AdminSong,
  type AdminSongInput,
  type CatalogEntry,
} from '@tune/shared';
import { isExpired, type CatalogRepository, type EditableSongStore } from '../catalog';
import { createKeyedLock } from '../catalog/keyed-lock';
import { cutClip, makeClipKey } from '../clips/cut';
import { resolveSource, sourceValue } from '../clips/sources';
import type { ClipStore } from '../clips/types';
import { AdminApiError } from './errors';

const SONG_ID_BYTES = 8;
const TEMP_NAME_BYTES = 8;
/** A song id becomes a file name, so only plain characters are allowed there. */
const FILE_SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const BYTES_PER_MB = 1024 * 1024;

export type SourceExtension = (typeof ADMIN_SOURCE_EXTENSIONS)[number];

export type SongAdminDeps = {
  repository: CatalogRepository;
  songs: EditableSongStore;
  clipStore: ClipStore;
  sourceDir: string;
  ffmpegPath: string;
  now?: () => number;
  maxSourceBytes?: number;
};

export type SongAdmin = {
  list(): AdminSong[];
  create(input: AdminSongInput): Promise<AdminSong>;
  update(id: string, input: AdminSongInput): Promise<AdminSong>;
  setDisabled(id: string, disabled: boolean): Promise<AdminSong>;
  replaceSource(id: string, ext: SourceExtension, body: Readable, declaredBytes?: number): Promise<AdminSong>;
  openSource(id: string): Promise<{ stream: ReadStream; size: number; ext: string }>;
};

export function createSongAdmin(deps: SongAdminDeps): SongAdmin {
  const { repository, songs, clipStore, sourceDir, ffmpegPath } = deps;
  const now = deps.now ?? Date.now;
  const maxSourceBytes = deps.maxSourceBytes ?? ADMIN_SOURCE_MAX_BYTES;
  const lock = createKeyedLock();

  const toAdminSong = (entry: CatalogEntry): AdminSong => ({
    ...entry,
    hasClip: entry.clipKey !== undefined,
    expired: isExpired(entry.rights.expiresOn, now()),
  });

  const find = (id: string): CatalogEntry => {
    const entry = songs.entry(id);
    if (!entry) throw new AdminApiError('NOT_FOUND', 'There is no such song.');
    return entry;
  };

  /** Storage first, then memory, so players never see a change that was not saved. */
  const save = async (entry: CatalogEntry): Promise<AdminSong> => {
    await repository.update(entry);
    songs.put(entry);
    return toAdminSong(entry);
  };

  const findSourceFile = async (entry: CatalogEntry): Promise<{ file: string; size: number }> => {
    const file = entry.source === null ? null : resolveSource(sourceDir, entry.source);
    const info = file === null ? null : await stat(file).catch(() => null);
    if (file === null || !info?.isFile()) {
      throw new AdminApiError('NO_SOURCE', 'The audio file for this song is not on this server. Upload it again.');
    }
    return { file, size: info.size };
  };

  /** Cuts and stores a clip under a new random key. The old clip stays: a running game may still be loading it. */
  const makeClip = async (source: string, clipStart: number): Promise<string> => {
    const dir = await mkdtemp(path.join(tmpdir(), 'tune-clip-'));
    try {
      const output = path.join(dir, 'clip.mp3');
      const clipKey = makeClipKey();
      await cutClip({ ffmpegPath, source, clipStart, output }).catch((cause: unknown) => {
        throw new AdminApiError(
          'CLIP_FAILED',
          'No clip could be cut from this file. Check that it is a working audio file and that at least 30 seconds of the song are left after the start.',
          { cause },
        );
      });
      await clipStore.save(clipKey, output).catch((cause: unknown) => {
        throw new AdminApiError('CLIP_FAILED', 'The new clip could not be saved to the clip storage. Try again.', { cause });
      });
      return clipKey;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };

  return {
    list: () => songs.entries().map(toAdminSong),

    async create(input) {
      const entry: CatalogEntry = {
        id: `song_${randomBytes(SONG_ID_BYTES).toString('hex')}`,
        ...input,
        source: null,
      };
      await repository.insert(entry);
      songs.put(entry);
      return toAdminSong(entry);
    },

    update: (id, input) =>
      lock(id, async () => {
        const old = find(id);
        const next: CatalogEntry = { ...old, ...input };
        const hasAudio = old.source !== null || old.clipKey !== undefined;
        if (input.clipStart !== old.clipStart && hasAudio) {
          next.clipKey = await makeClip((await findSourceFile(old)).file, input.clipStart);
        }
        return save(next);
      }),

    setDisabled: (id, disabled) => lock(id, async () => save({ ...find(id), disabled })),

    async replaceSource(id, ext, body, declaredBytes) {
      find(id);
      if (!FILE_SAFE_ID.test(id)) {
        throw new AdminApiError('INVALID', 'This song id cannot be used as a file name. Import the song with pnpm catalog:import.');
      }
      const tooLarge = (): AdminApiError =>
        new AdminApiError('INVALID', `The file is larger than ${Math.floor(maxSourceBytes / BYTES_PER_MB)} MB.`);
      if (declaredBytes !== undefined && declaredBytes > maxSourceBytes) throw tooLarge();

      const limited = async function* (): AsyncGenerator<Buffer> {
        let bytes = 0;
        // Keep the request open when stopping early. Destroying it would also cut off the error reply.
        for await (const chunk of body.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
          bytes += chunk.length;
          if (bytes > maxSourceBytes) throw tooLarge();
          yield chunk;
        }
      };

      await mkdir(sourceDir, { recursive: true });
      const temp = path.join(sourceDir, `.upload-${randomBytes(TEMP_NAME_BYTES).toString('hex')}.${ext}`);
      try {
        await pipeline(limited(), createWriteStream(temp, { flags: 'wx' })).catch((err: unknown) => {
          // Let the rest of the body drain away, or the connection never becomes free again.
          body.resume();
          throw err;
        });
        return await lock(id, async () => {
          const old = find(id);
          const clipKey = await makeClip(temp, old.clipStart);
          const fileName = `${id}.${ext}`;
          const next: CatalogEntry = { ...old, source: sourceValue(fileName), clipKey };
          const saved = await swapFile(temp, path.join(sourceDir, fileName), () => save(next));
          await removeOldUpload(old, next);
          return saved;
        });
      } finally {
        await rm(temp, { force: true });
      }
    },

    async openSource(id) {
      const { file, size } = await findSourceFile(find(id));
      return { stream: createReadStream(file), size, ext: path.extname(file).slice(1).toLowerCase() };
    },
  };

  /** After an upload with another extension, removes this song's previous upload. Other files are left alone. */
  async function removeOldUpload(old: CatalogEntry, next: CatalogEntry): Promise<void> {
    if (old.source === null || old.source === next.source) return;
    if (old.source !== sourceValue(`${old.id}${path.extname(old.source)}`)) return;
    const file = resolveSource(sourceDir, old.source);
    // The song is already saved, so a leftover file is only wasted space.
    if (file) await rm(file, { force: true }).catch(() => undefined);
  }
}

/** Moves `from` to `to`, then runs `commit`. If that fails, the file that was at `to` comes back. */
async function swapFile<T>(from: string, to: string, commit: () => Promise<T>): Promise<T> {
  const backup = `${to}.previous`;
  const hadFile = await rename(to, backup).then(
    () => true,
    (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return false;
      throw err;
    },
  );
  let result: T;
  try {
    await rename(from, to);
    result = await commit();
  } catch (err) {
    await (hadFile ? rename(backup, to) : rm(to, { force: true }));
    throw err;
  }
  await rm(backup, { force: true }).catch(() => undefined);
  return result;
}
