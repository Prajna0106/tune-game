import path from 'node:path';

const SOURCES_PREFIX = 'sources/';

/** The `source` value stored for a file in the source folder. */
export function sourceValue(fileName: string): string {
  return `${SOURCES_PREFIX}${fileName}`;
}

/** Full path of a stored `source` such as "sources/example.wav". Null if it points outside the source folder. */
export function resolveSource(sourceDir: string, source: string): string | null {
  const root = path.resolve(sourceDir);
  const full = path.resolve(root, source.startsWith(SOURCES_PREFIX) ? source.slice(SOURCES_PREFIX.length) : source);
  return full.startsWith(root + path.sep) ? full : null;
}
