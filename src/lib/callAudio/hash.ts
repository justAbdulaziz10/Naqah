export type CallAudioRole = "naqah" | "ahmed";
export type CallAudioLocale = "ar" | "en";

/** Keep punctuation and spelling intact; normalize only Unicode form and whitespace. */
export function normalizeCallText(text: string): string {
  return text.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

/** FNV-1a over UTF-8 bytes: deterministic in Node and every supported browser. */
export function callAudioHash(role: CallAudioRole, locale: CallAudioLocale, text: string): string {
  const bytes = new TextEncoder().encode(`${role}\0${locale}\0${normalizeCallText(text)}`);
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
