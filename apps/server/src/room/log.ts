/**
 * Log an unexpected error. Only its type and the places in our code: a message can hold what a player typed
 * or a song title.
 */
export function logFailure(where: string, err: unknown): void {
  const error = err instanceof Error ? err : null;
  const frames = (error?.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line));
  console.error(`unexpected error in ${where}: ${error?.name ?? typeof err}`, frames.slice(0, 5).join('\n'));
}
