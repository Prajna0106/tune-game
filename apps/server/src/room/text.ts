/** Player text is plain text. Drop control and invisible format characters (zero-width, bidi overrides) and trim. Never rendered as HTML by the server. */
export function sanitizeText(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) continue;
    if (/\p{Cf}/u.test(ch)) continue;
    out += ch;
  }
  return out.trim();
}
