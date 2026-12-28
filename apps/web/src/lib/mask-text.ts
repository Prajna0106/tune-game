import { describeMask } from '@tune/shared';
import type { Mask } from '@tune/shared';

/** Words and lengths as plain text for screen readers. The wording itself is owned by @tune/shared. */
export function maskText(mask: Mask): string {
  try {
    return describeMask(mask);
  } catch {
    // Only reached while describeMask is not implemented (fake mode before the logic branch is merged).
    const lengths = mask.map((w) => w.length);
    const count = lengths.length;
    const list =
      lengths.length > 1 ? `${lengths.slice(0, -1).join(', ')} and ${lengths[lengths.length - 1]}` : String(lengths[0] ?? 0);
    return `${count} ${count === 1 ? 'word' : 'words'}: ${list} letters`;
  }
}
