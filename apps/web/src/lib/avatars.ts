import { AVATAR_COUNT } from '@tune/shared';
import banjo from '../avatars/banjo.svg';
import dhol from '../avatars/dhol.svg';
import disc from '../avatars/disc.svg';
import drum from '../avatars/drum.svg';
import guitar from '../avatars/guitar.svg';
import headphones from '../avatars/headphones.svg';
import keys from '../avatars/keys.svg';
import mic from '../avatars/mic.svg';
import radio from '../avatars/radio.svg';
import sax from '../avatars/sax.svg';
import trumpet from '../avatars/trumpet.svg';
import violin from '../avatars/violin.svg';

const AVATAR_PICTURES = [guitar, drum, keys, trumpet, violin, banjo, mic, headphones, dhol, sax, radio, disc] as const;

export const AVATAR_LABELS = [
  'Guitar', 'Drum', 'Keys', 'Trumpet', 'Violin', 'Banjo', 'Mic', 'Headphones', 'Dhol', 'Sax', 'Radio', 'Disc',
] as const;

/** The address of a square picture. Cut it to a circle where it is shown. */
export function avatarPicture(index: number): string {
  const safe = ((index % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT;
  return AVATAR_PICTURES[safe] ?? AVATAR_PICTURES[0];
}

export function avatarIndexes(): number[] {
  return Array.from({ length: AVATAR_COUNT }, (_, i) => i);
}
