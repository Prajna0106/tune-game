import { describeMask } from '@tune/shared';
import type { Mask } from '@tune/shared';

/** Words and lengths as plain text for screen readers. The wording itself is owned by @tune/shared. */
export function maskText(mask: Mask): string {
  return describeMask(mask);
}
