import { AVATAR_COUNT } from '@tune/shared';

const AVATAR_GLYPHS = ['🎸', '🥁', '🎹', '🎺', '🎻', '🪕', '🎤', '🎧', '🪘', '🎷', '📻', '💿'] as const;

export const AVATAR_LABELS = [
  'Guitar', 'Drum', 'Keys', 'Trumpet', 'Violin', 'Banjo', 'Mic', 'Headphones', 'Dhol', 'Sax', 'Radio', 'Disc',
] as const;

export function avatarGlyph(index: number): string {
  const safe = ((index % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT;
  return AVATAR_GLYPHS[safe] ?? AVATAR_GLYPHS[0];
}

export function avatarIndexes(): number[] {
  return Array.from({ length: AVATAR_COUNT }, (_, i) => i);
}
