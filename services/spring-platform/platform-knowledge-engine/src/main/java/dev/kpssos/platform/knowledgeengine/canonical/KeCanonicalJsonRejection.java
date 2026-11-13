package dev.kpssos.platform.knowledgeengine.canonical;

/**
 * The stable rejection codes of the Knowledge Engine RFC 8785 canonicalizer (W5-C; WAVE5_EXECUTION_BRIEF §2 T4). The
 * declaration order is EXACTLY the golden {@code rules.rejectionCodes} vocabulary of
 * {@code contracts/conformance/knowledge-engine.content-hash.v1.golden.json} and the TypeScript
 * {@code KE_CANONICAL_JSON_REJECTIONS} — the wire value is the constant name.
 */
public enum KeCanonicalJsonRejection {
  /** JSON TEXT that violates the strict RFC 8259 grammar, or nests deeper than 1000 levels. */
  INVALID_JSON,
  /** JSON TEXT with a duplicate member name (compared after unescaping). */
  DUPLICATE_KEY,
  /** A string or member name holding an unpaired UTF-16 surrogate (escaped or raw). */
  LONE_SURROGATE,
  /** A string or member name holding U+0000. */
  NUL_CHARACTER,
  /** NaN, ±Infinity, or a JSON number literal that overflows an IEEE 754 double. */
  NON_FINITE_NUMBER,
  /** A value outside the JSON data model (a missing node, a POJO, binary, a cycle, a non-string map key, …). */
  UNSUPPORTED_VALUE
}
