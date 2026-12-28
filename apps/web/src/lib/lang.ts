const SCRIPTS: [RegExp, string][] = [
  [/\p{Script=Devanagari}/u, 'hi'],
  [/\p{Script=Tamil}/u, 'ta'],
  [/\p{Script=Telugu}/u, 'te'],
  [/\p{Script=Bengali}/u, 'bn'],
  [/\p{Script=Gurmukhi}/u, 'pa'],
  [/\p{Script=Gujarati}/u, 'gu'],
  [/\p{Script=Kannada}/u, 'kn'],
  [/\p{Script=Malayalam}/u, 'ml'],
];

/** A language tag for text in a non-Latin script, so screen readers pronounce it. undefined = page language. */
export function langOf(text: string): string | undefined {
  for (const [re, tag] of SCRIPTS) if (re.test(text)) return tag;
  return undefined;
}
