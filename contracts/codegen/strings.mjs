/**
 * Target-language string-literal escaping for the KPSS-OS neutral contract
 * pipeline (roadmap §M9.1, second Codex enum-emitter remediation).
 *
 * Each function takes a raw wire string and returns a COMPLETE source literal
 * (including the surrounding quotes) that:
 *   - is valid source in that language;
 *   - round-trips to the exact original code points when parsed by that
 *     language's compiler.
 *
 * Deterministic, dependency-free. NOT JSON.stringify (which emits escapes that
 * are not valid in Java / Kotlin / Go).
 */

/** Iterate a string by Unicode code point. */
function* codePoints(s) {
  for (const ch of s) yield ch.codePointAt(0);
}

function hex(n, width) {
  return n.toString(16).toUpperCase().padStart(width, "0");
}

/** Printable = ASCII 0x20..0x7E, or a non-C0/C1, non-separator BMP+ char. */
function isPrintable(cp) {
  if (cp === 0x20) return true;
  if (cp < 0x20 || cp === 0x7f) return false; // C0 + DEL
  if (cp >= 0x80 && cp <= 0x9f) return false; // C1
  if (cp === 0x2028 || cp === 0x2029) return false; // line/paragraph separators
  if (cp === 0xfeff) return false; // BOM / ZWNBSP
  return true;
}

/** Java string literal. Non-printable → \\uXXXX (surrogate pairs for astral). */
export function javaStringLiteral(raw) {
  const NAMED_JAVA = { 0x08: "\\b", 0x09: "\\t", 0x0a: "\\n", 0x0c: "\\f", 0x0d: "\\r" };
  let out = '"';
  for (const cp of codePoints(raw)) {
    if (cp === 0x5c) out += "\\\\";
    else if (cp === 0x22) out += '\\"';
    else if (cp in NAMED_JAVA) out += NAMED_JAVA[cp];
    else if (isPrintable(cp) && cp <= 0xffff) out += String.fromCodePoint(cp);
    else if (cp <= 0xffff) out += `\\u${hex(cp, 4)}`;
    else {
      const v = cp - 0x10000;
      out += `\\u${hex((v >> 10) + 0xd800, 4)}\\u${hex((v & 0x3ff) + 0xdc00, 4)}`;
    }
  }
  return out + '"';
}

/**
 * Kotlin string literal. Kotlin supports \t \b \n \r \" \\ \$ \uXXXX (NOT \f).
 * `$` is escaped so string-template interpolation never fires.
 */
export function kotlinStringLiteral(raw) {
  const NAMED_KT = { 0x08: "\\b", 0x09: "\\t", 0x0a: "\\n", 0x0d: "\\r" };
  let out = '"';
  for (const cp of codePoints(raw)) {
    if (cp === 0x5c) out += "\\\\";
    else if (cp === 0x22) out += '\\"';
    else if (cp === 0x24) out += "\\$";
    else if (cp in NAMED_KT) out += NAMED_KT[cp];
    else if (isPrintable(cp) && cp <= 0xffff) out += String.fromCodePoint(cp);
    else if (cp <= 0xffff) out += `\\u${hex(cp, 4)}`;
    else {
      const v = cp - 0x10000;
      out += `\\u${hex((v >> 10) + 0xd800, 4)}\\u${hex((v & 0x3ff) + 0xdc00, 4)}`;
    }
  }
  return out + '"';
}

/** Go interpreted string literal — mirrors strconv.Quote semantics. */
export function goStringLiteral(raw) {
  const NAMED_GO = { 0x07: "\\a", 0x08: "\\b", 0x09: "\\t", 0x0a: "\\n", 0x0b: "\\v", 0x0c: "\\f", 0x0d: "\\r" };
  let out = '"';
  for (const cp of codePoints(raw)) {
    if (cp === 0x5c) out += "\\\\";
    else if (cp === 0x22) out += '\\"';
    else if (cp in NAMED_GO) out += NAMED_GO[cp];
    else if (isPrintable(cp)) out += String.fromCodePoint(cp);
    else if (cp < 0x100) out += `\\x${hex(cp, 2)}`;
    else if (cp <= 0xffff) out += `\\u${hex(cp, 4)}`;
    else out += `\\U${hex(cp, 8)}`;
  }
  return out + '"';
}
