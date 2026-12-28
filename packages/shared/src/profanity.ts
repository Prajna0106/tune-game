/**
 * Whole words only, so names and titles such as "Scunthorpe" or "Assam" are left alone.
 * Latin entries are lower case. English and common romanised or Devanagari Hindi words.
 */
const BLOCKED_WORDS: ReadonlySet<string> = new Set([
  'fuck', 'fucks', 'fucked', 'fucker', 'fuckers', 'fucking', 'motherfucker', 'motherfuckers',
  'shit', 'shits', 'shitty', 'bullshit', 'bitch', 'bitches', 'cunt', 'cunts', 'asshole', 'assholes',
  'bastard', 'bastards', 'dick', 'dickhead', 'slut', 'sluts', 'whore', 'whores', 'wanker', 'wankers',
  'nigger', 'niggers', 'nigga', 'niggas', 'faggot', 'faggots', 'fag', 'fags', 'retard', 'retards', 'rape', 'rapist',
  'chutiya', 'chutiye', 'chutiyo', 'chutiyapa', 'madarchod', 'maderchod', 'behenchod', 'bhenchod', 'bhosdike', 'bhosadike',
  'bhosdiwale', 'gandu', 'gaandu', 'randi', 'lund', 'lauda', 'lavda', 'lawda', 'harami', 'haramkhor', 'kutiya',
  'चूतिया', 'चुतिया', 'चूतिये', 'मादरचोद', 'बहनचोद', 'भोसड़ीके', 'भोसडीके', 'गांडू', 'गाण्डू', 'रंडी', 'लौड़ा', 'हरामी', 'हरामखोर',
].map((word) => word.normalize('NFC')));

const LOOKALIKES: Readonly<Record<string, string>> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '@': 'a', $: 's', '!': 'i' };
const WORD = /[\p{L}\p{M}\p{N}@$!]+/gu;

function isBlocked(word: string): boolean {
  const plain = word.normalize('NFC').toLowerCase();
  if (BLOCKED_WORDS.has(plain) || BLOCKED_WORDS.has(plain.replace(/!+$/u, ''))) return true;
  return BLOCKED_WORDS.has(Array.from(plain, (ch) => LOOKALIKES[ch] ?? ch).join(''));
}

/** Replace blocked words with asterisks. Use on text shown to other players, never on a guess before it is checked. */
export function maskProfanity(text: string): string {
  return text.replace(WORD, (word) => (isBlocked(word) ? '*'.repeat(Array.from(word).length) : word));
}
