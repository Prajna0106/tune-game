export const FILE_NAME = 'tune-game-scores.png';
/** Browsers read the file after the click, so its address must live a little longer. */
const REVOKE_AFTER_MS = 10_000;

export type Delivery = 'shared' | 'cancelled' | 'saved';

function download(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = FILE_NAME;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

function isCancel(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'name' in err && err.name === 'AbortError';
}

/** Opens the share sheet where files can be shared, and saves the file everywhere else. */
export async function deliver(blob: Blob): Promise<Delivery> {
  const files = [new File([blob], FILE_NAME, { type: blob.type })];
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, title: 'Tune Game scores' });
      return 'shared';
    } catch (err) {
      if (isCancel(err)) return 'cancelled';
      // Refused, for example because drawing took too long after the tap: save it instead.
    }
  }
  download(blob);
  return 'saved';
}
