import { randomBytes } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';

const JSON_INDENT = 2;
const TEMP_NAME_BYTES = 6;

/** Writes a temporary file next to the target, then renames it, so a crash never leaves half a file. */
export async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  const temp = `${file}.${randomBytes(TEMP_NAME_BYTES).toString('hex')}.tmp`;
  try {
    await writeFile(temp, `${JSON.stringify(value, null, JSON_INDENT)}\n`, { flush: true });
    await rename(temp, file);
  } catch (err) {
    await rm(temp, { force: true });
    throw err;
  }
}
