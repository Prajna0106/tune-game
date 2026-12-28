import { ADMIN_SOURCE_EXTENSIONS, ADMIN_SOURCE_MAX_BYTES } from '@tune/shared';
import type { SourceExtension } from './api';
import { BYTES_PER_MB } from './config';

export const SOURCE_ACCEPT = ADMIN_SOURCE_EXTENSIONS.map((ext) => `.${ext}`).join(',');

export type SourceCheck = { ok: true; ext: SourceExtension } | { ok: false; problem: string };

/** Checked before sending, so nobody waits for a long upload that the server will refuse. */
export function checkSourceFile(file: { name: string; size: number }): SourceCheck {
  const found = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase();
  const ext = ADMIN_SOURCE_EXTENSIONS.find((e) => e === found);
  if (!ext) return { ok: false, problem: `Choose an audio file of type ${ADMIN_SOURCE_EXTENSIONS.join(', ')}.` };
  if (file.size === 0) return { ok: false, problem: 'This file is empty. Choose another one.' };
  if (file.size > ADMIN_SOURCE_MAX_BYTES) {
    const size = Math.ceil(file.size / BYTES_PER_MB);
    return {
      ok: false,
      problem: `This file is ${size} MB. The limit is ${ADMIN_SOURCE_MAX_BYTES / BYTES_PER_MB} MB. Export it as FLAC or MP3 and try again.`,
    };
  }
  return { ok: true, ext };
}
