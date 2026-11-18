/**
 * @fileoverview W10-D — deterministic, Turkish-casefold-aware text normalisation for the in-process lexical index
 * (WAVE10 §4 W10-D, D-W10-9).
 *
 * `foldTurkish` is locale-independent (no `toLocaleLowerCase`, so the result never depends on the host ICU data):
 *   1. NFC, then the Turkish dotted / dotless capitals are mapped explicitly (`İ` → `i`, `I` → `ı`) BEFORE the generic
 *      lower-casing — plain `"İ".toLowerCase()` yields `i` + U+0307, which would never match a typed `i`;
 *   2. generic `toLowerCase()`;
 *   3. the Turkish letters are folded to their ASCII base (`ı ş ğ ü ö ç â î û` → `i s g u o c a i u`) and any remaining
 *      combining mark is stripped, so a learner who types without Turkish characters ("balkan savasi") still matches
 *      "Balkan Savaşı" and "İTALYA" / "ITALYA" / "italya" all fold to the same key.
 *
 * `tokenize` splits on every non-letter / non-digit code point (apostrophe suffixes such as "Savaşı'nda" split off),
 * drops one-character tokens and a small fixed stop-word list. `stemOf` is the fixed-length prefix used for the
 * secondary (suffix-tolerant) match of an agglutinative language.
 */

const TURKISH_BASE_LETTERS: Readonly<Record<string, string>> = Object.freeze({
  ı: "i",
  ş: "s",
  ğ: "g",
  ü: "u",
  ö: "o",
  ç: "c",
  â: "a",
  î: "i",
  û: "u",
});

/** Folded stop words (already in `foldTurkish` form). Kept small on purpose: content words must stay searchable. */
export const RETRIEVAL_STOP_WORDS: ReadonlySet<string> = new Set([
  "ve",
  "ile",
  "bir",
  "bu",
  "su",
  "da",
  "de",
  "mi",
  "mu",
  "ne",
  "icin",
  "gibi",
  "en",
  "cok",
  "daha",
  "ya",
  "ki",
  "ama",
  "veya",
  "olan",
  "olarak",
  "hangi",
  "nedir",
  "nasil",
  "ben",
  "sen",
  "biz",
  "bana",
  "beni",
]);

/** Tokens shorter than this are dropped. */
export const RETRIEVAL_MIN_TOKEN_LENGTH = 2;
/** Length of the suffix-tolerant stem key. */
export const RETRIEVAL_STEM_LENGTH = 5;

/** The locale-independent Turkish case + diacritic fold described in the file header. */
export function foldTurkish(text: string): string {
  const lowered = text.normalize("NFC").replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();
  const based = lowered.replace(/[ışğüöçâîû]/g, (ch) => TURKISH_BASE_LETTERS[ch] ?? ch);
  return based.normalize("NFD").replace(/\p{M}+/gu, "").normalize("NFC");
}

/** Folded tokens of `text`, in document order (duplicates kept: the caller counts term frequency). */
export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  for (const raw of foldTurkish(text).split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < RETRIEVAL_MIN_TOKEN_LENGTH) continue;
    if (RETRIEVAL_STOP_WORDS.has(raw)) continue;
    tokens.push(raw);
  }
  return tokens;
}

/** The suffix-tolerant stem key of a folded token, or `null` when the token is too short to have one. */
export function stemOf(token: string): string | null {
  return token.length >= RETRIEVAL_STEM_LENGTH ? token.slice(0, RETRIEVAL_STEM_LENGTH) : null;
}
