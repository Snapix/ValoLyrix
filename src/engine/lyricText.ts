const ZERO_WIDTH_AND_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200D\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/gu;

/** Normalize imported lyric glyphs without removing combining marks or non-Latin scripts. */
export function sanitizeLyricText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFC')
    .replace(ZERO_WIDTH_AND_CONTROL, '')
    .replace(/[\t\r\n]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}
