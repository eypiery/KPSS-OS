/**
 * @fileoverview RFC 8785 JSON Canonicalization Scheme (JCS) for the Knowledge Engine `content_hash` and every other KE
 * hash (W5-C; WAVE5_EXECUTION_BRIEF §2 tech-lead decision T4; golden vectors
 * `contracts/conformance/knowledge-engine.content-hash.v1.golden.json`).
 *
 * Runtime-neutral on purpose: NO `node:` import, so the same canonicalizer runs in Node, the browser and edge runtimes.
 * The sha256 lives next to its only caller in `src/lib/knowledge-engine/content-hash.ts`. The Spring counterpart
 * (`knowledgeengine.canonical.KeCanonicalJson`) is a hand-written serializer held to the same golden vectors.
 *
 * Canonical form (RFC 8785 §3.2):
 *   - no insignificant whitespace;
 *   - object members sorted by their names compared as arrays of UTF-16 code units (NOT code points: U+1F600, stored as
 *     the surrogate pair D83D DE00, sorts BEFORE U+E000);
 *   - strings in the ECMAScript `JSON.stringify` form: `"` `\` and the controls U+0008/09/0A/0C/0D as two-character
 *     escapes, every other control below U+0020 as `\u00xx` (lowercase hex), everything else — `/`, U+007F, U+2028,
 *     U+2029, non-ASCII — literally (UTF-8 when hashed);
 *   - numbers in the ECMAScript `Number.prototype.toString` form of their IEEE 754 double (`-0` → `0`, `1e21` → `1e+21`,
 *     `1e-7` → `1e-7`, `100.0` → `100`, `9007199254740993` → `9007199254740992`).
 *
 * T4 rejections (fail closed, {@link KeCanonicalJsonError} with a stable {@link KeCanonicalJsonRejection} code): a
 * non-finite number (including JSON text that overflows a double, e.g. `1e400`), a lone surrogate, U+0000 anywhere in a
 * string or member name, a duplicate member name (detectable only when canonicalizing JSON TEXT — `JSON.parse` silently
 * keeps the last one, so text input goes through the strict parser here), and any value outside the JSON data model
 * (`undefined`, a function, a symbol, a bigint, a sparse-array hole, a non-plain object such as a `Date` / `Map`, a cycle).
 */

/** The stable rejection codes (also the golden `rejected[].code` vocabulary). */
export const KE_CANONICAL_JSON_REJECTIONS = [
  "INVALID_JSON",
  "DUPLICATE_KEY",
  "LONE_SURROGATE",
  "NUL_CHARACTER",
  "NON_FINITE_NUMBER",
  "UNSUPPORTED_VALUE",
] as const;

export type KeCanonicalJsonRejection = (typeof KE_CANONICAL_JSON_REJECTIONS)[number];

/** Thrown for every input that has no RFC 8785 canonical form under the T4 rules. */
export class KeCanonicalJsonError extends Error {
  readonly code: KeCanonicalJsonRejection;
  /** JSON-pointer-like location of the defect (`""` = the root). */
  readonly at: string;

  constructor(code: KeCanonicalJsonRejection, at: string, detail: string) {
    super(`${code} at ${at === "" ? "<root>" : at}: ${detail}`);
    this.name = "KeCanonicalJsonError";
    this.code = code;
    this.at = at;
  }
}

/** Compare two strings by UTF-16 code units (RFC 8785 §3.2.3) — the JavaScript default sort / Java `String.compareTo`. */
export function keCompareUtf16(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const pointer = (at: string, segment: string | number): string =>
  `${at}/${String(segment).replace(/~/g, "~0").replace(/\//g, "~1")}`;

function assertWellFormed(value: string, at: string): void {
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit === 0) throw new KeCanonicalJsonError("NUL_CHARACTER", at, `U+0000 at index ${i}`);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : -1;
      if (next < 0xdc00 || next > 0xdfff) {
        throw new KeCanonicalJsonError("LONE_SURROGATE", at, `high surrogate U+${unit.toString(16).toUpperCase()} at index ${i} is not followed by a low surrogate`);
      }
      i++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      throw new KeCanonicalJsonError("LONE_SURROGATE", at, `low surrogate U+${unit.toString(16).toUpperCase()} at index ${i} has no preceding high surrogate`);
    }
  }
}

/** RFC 8785 §3.2.2.2 string serialization (after the T4 well-formedness check). */
export function keSerializeJsonString(value: string, at = ""): string {
  assertWellFormed(value, at);
  let out = '"';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    const unit = value.charCodeAt(i);
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (unit < 0x20) {
      switch (unit) {
        case 0x08:
          out += "\\b";
          break;
        case 0x09:
          out += "\\t";
          break;
        case 0x0a:
          out += "\\n";
          break;
        case 0x0c:
          out += "\\f";
          break;
        case 0x0d:
          out += "\\r";
          break;
        default:
          out += `\\u00${unit.toString(16).padStart(2, "0")}`;
      }
    } else out += ch;
  }
  return `${out}"`;
}

/** RFC 8785 §3.2.2.3 number serialization: the ECMAScript Number-to-String of the double; `-0` → `0`. */
export function keSerializeJsonNumber(value: number, at = ""): string {
  if (!Number.isFinite(value)) throw new KeCanonicalJsonError("NON_FINITE_NUMBER", at, String(value));
  if (Object.is(value, -0)) return "0";
  return String(value);
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function describe(value: unknown): string {
  if (value === undefined) return "undefined";
  if (typeof value === "object" && value !== null) return `object with prototype ${Object.getPrototypeOf(value)?.constructor?.name ?? "unknown"}`;
  return typeof value;
}

function serialize(value: unknown, at: string, ancestors: Set<object>): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      return keSerializeJsonNumber(value, at);
    case "string":
      return keSerializeJsonString(value, at);
    case "object":
      break;
    default:
      throw new KeCanonicalJsonError("UNSUPPORTED_VALUE", at, describe(value));
  }
  const obj = value as object;
  if (ancestors.has(obj)) throw new KeCanonicalJsonError("UNSUPPORTED_VALUE", at, "cyclic structure");
  ancestors.add(obj);
  try {
    if (Array.isArray(obj)) {
      const parts: string[] = [];
      for (let i = 0; i < obj.length; i++) {
        if (!(i in obj)) throw new KeCanonicalJsonError("UNSUPPORTED_VALUE", pointer(at, i), "sparse array hole");
        const element: unknown = obj[i];
        if (element === undefined) throw new KeCanonicalJsonError("UNSUPPORTED_VALUE", pointer(at, i), "undefined");
        parts.push(serialize(element, pointer(at, i), ancestors));
      }
      return `[${parts.join(",")}]`;
    }
    if (!isPlainObject(obj)) throw new KeCanonicalJsonError("UNSUPPORTED_VALUE", at, describe(obj));
    if (Object.getOwnPropertySymbols(obj).length > 0) throw new KeCanonicalJsonError("UNSUPPORTED_VALUE", at, "symbol-keyed property");
    const record = obj as Record<string, unknown>;
    const keys = Object.keys(record).sort(keCompareUtf16);
    const parts: string[] = [];
    for (const key of keys) {
      const child = pointer(at, key);
      const member = record[key];
      if (member === undefined) throw new KeCanonicalJsonError("UNSUPPORTED_VALUE", child, "undefined");
      parts.push(`${keSerializeJsonString(key, child)}:${serialize(member, child, ancestors)}`);
    }
    return `{${parts.join(",")}}`;
  } finally {
    ancestors.delete(obj);
  }
}

/**
 * The RFC 8785 canonical JSON text of a JSON VALUE (the result of `JSON.parse`, or a value built in code). Throws
 * {@link KeCanonicalJsonError} for anything without a canonical form. Duplicate member names cannot exist in a JS value;
 * canonicalize the original text with {@link keCanonicalizeJsonText} when the source is text.
 */
export function keCanonicalJson(value: unknown): string {
  return serialize(value, "", new Set());
}

// ---------------------------------------------------------------------------------------------------------------------
// Strict RFC 8259 parser (duplicate-key aware). Only for canonicalizing JSON TEXT; values never round-trip through it.
// ---------------------------------------------------------------------------------------------------------------------

const NUMBER_RE = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
const MAX_DEPTH = 1000;

class StrictParser {
  private pos = 0;

  constructor(private readonly text: string) {}

  parseDocument(): unknown {
    this.ws();
    const value = this.value("", 0);
    this.ws();
    if (this.pos !== this.text.length) this.fail("", "trailing content after the JSON value");
    return value;
  }

  private fail(at: string, detail: string): never {
    throw new KeCanonicalJsonError("INVALID_JSON", at, `${detail} (offset ${this.pos})`);
  }

  private ws(): void {
    while (this.pos < this.text.length) {
      const c = this.text.charCodeAt(this.pos);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) this.pos++;
      else break;
    }
  }

  private value(at: string, depth: number): unknown {
    if (depth >= MAX_DEPTH) this.fail(at, `nesting deeper than ${MAX_DEPTH} levels`);
    const c = this.text[this.pos];
    if (c === "{") return this.object(at, depth);
    if (c === "[") return this.array(at, depth);
    if (c === '"') return this.string(at);
    if (c === "-" || (c !== undefined && c >= "0" && c <= "9")) return this.number(at);
    if (this.text.startsWith("true", this.pos)) {
      this.pos += 4;
      return true;
    }
    if (this.text.startsWith("false", this.pos)) {
      this.pos += 5;
      return false;
    }
    if (this.text.startsWith("null", this.pos)) {
      this.pos += 4;
      return null;
    }
    return this.fail(at, c === undefined ? "unexpected end of input" : `unexpected character ${JSON.stringify(c)}`);
  }

  private object(at: string, depth: number): Record<string, unknown> {
    this.pos++; // {
    const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    const seen = new Set<string>();
    this.ws();
    if (this.text[this.pos] === "}") {
      this.pos++;
      return Object.assign({}, out);
    }
    for (;;) {
      this.ws();
      if (this.text[this.pos] !== '"') this.fail(at, "expected a member name");
      const key = this.string(at);
      const child = pointer(at, key);
      if (seen.has(key)) throw new KeCanonicalJsonError("DUPLICATE_KEY", child, `duplicate member name ${JSON.stringify(key)}`);
      seen.add(key);
      this.ws();
      if (this.text[this.pos] !== ":") this.fail(child, "expected ':'");
      this.pos++;
      this.ws();
      out[key] = this.value(child, depth + 1);
      this.ws();
      const sep = this.text[this.pos];
      if (sep === ",") {
        this.pos++;
        continue;
      }
      if (sep === "}") {
        this.pos++;
        break;
      }
      this.fail(at, "expected ',' or '}'");
    }
    // A plain-prototype copy (insertion order is irrelevant: the serializer sorts). `__proto__` stays an own data key.
    const plain: Record<string, unknown> = {};
    for (const key of Object.keys(out)) Object.defineProperty(plain, key, { value: out[key], enumerable: true, writable: true, configurable: true });
    return plain;
  }

  private array(at: string, depth: number): unknown[] {
    this.pos++; // [
    const out: unknown[] = [];
    this.ws();
    if (this.text[this.pos] === "]") {
      this.pos++;
      return out;
    }
    for (;;) {
      this.ws();
      out.push(this.value(pointer(at, out.length), depth + 1));
      this.ws();
      const sep = this.text[this.pos];
      if (sep === ",") {
        this.pos++;
        continue;
      }
      if (sep === "]") {
        this.pos++;
        return out;
      }
      this.fail(at, "expected ',' or ']'");
    }
  }

  private string(at: string): string {
    this.pos++; // opening quote
    let out = "";
    for (;;) {
      if (this.pos >= this.text.length) this.fail(at, "unterminated string");
      const ch = this.text[this.pos];
      const unit = this.text.charCodeAt(this.pos);
      if (ch === '"') {
        this.pos++;
        break;
      }
      if (unit < 0x20) this.fail(at, `unescaped control character U+${unit.toString(16).padStart(4, "0").toUpperCase()} in a string`);
      if (ch !== "\\") {
        out += ch;
        this.pos++;
        continue;
      }
      const esc = this.text[this.pos + 1];
      this.pos += 2;
      switch (esc) {
        case '"':
          out += '"';
          break;
        case "\\":
          out += "\\";
          break;
        case "/":
          out += "/";
          break;
        case "b":
          out += "\b";
          break;
        case "f":
          out += "\f";
          break;
        case "n":
          out += "\n";
          break;
        case "r":
          out += "\r";
          break;
        case "t":
          out += "\t";
          break;
        case "u": {
          const hex = this.text.slice(this.pos, this.pos + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) this.fail(at, "invalid \\u escape");
          out += String.fromCharCode(parseInt(hex, 16));
          this.pos += 4;
          break;
        }
        default:
          this.fail(at, `invalid escape \\${esc ?? ""}`);
      }
    }
    // T4: U+0000 and lone surrogates are rejected whether they came escaped or raw.
    assertWellFormed(out, at);
    return out;
  }

  private number(at: string): number {
    NUMBER_RE.lastIndex = this.pos;
    const match = NUMBER_RE.exec(this.text);
    if (!match || match.index !== this.pos) this.fail(at, "invalid number");
    const literal = match[0];
    this.pos += literal.length;
    const next = this.text[this.pos];
    if (next !== undefined && /[0-9.eE+-]/.test(next)) this.fail(at, `invalid number ${JSON.stringify(literal + next)}`);
    const value = Number(literal);
    if (!Number.isFinite(value)) throw new KeCanonicalJsonError("NON_FINITE_NUMBER", at, `${literal} overflows an IEEE 754 double`);
    return value;
  }
}

/**
 * Parse JSON TEXT strictly (RFC 8259 grammar) with the T4 rejections: duplicate member names → `DUPLICATE_KEY`, U+0000 →
 * `NUL_CHARACTER`, a lone surrogate (escaped or raw) → `LONE_SURROGATE`, a number overflowing a double →
 * `NON_FINITE_NUMBER`, any grammar violation (leading zeros, trailing commas, raw control characters, `NaN`, comments,
 * trailing content) → `INVALID_JSON`.
 */
export function keParseStrictJson(text: string): unknown {
  return new StrictParser(text).parseDocument();
}

/** Canonicalize JSON TEXT: {@link keParseStrictJson} then {@link keCanonicalJson}. */
export function keCanonicalizeJsonText(text: string): string {
  return keCanonicalJson(keParseStrictJson(text));
}

/** True iff `value` has an RFC 8785 canonical form under the T4 rules (never throws). */
export function isKeCanonicalizable(value: unknown): boolean {
  try {
    keCanonicalJson(value);
    return true;
  } catch (err) {
    if (err instanceof KeCanonicalJsonError) return false;
    throw err;
  }
}
