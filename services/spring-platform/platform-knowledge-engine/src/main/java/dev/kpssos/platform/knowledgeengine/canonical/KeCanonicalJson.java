package dev.kpssos.platform.knowledgeengine.canonical;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeType;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * RFC 8785 JSON Canonicalization Scheme (JCS) for the Knowledge Engine {@code content_hash} and every other KE hash —
 * the hand-written Spring counterpart of the TypeScript {@code keCanonicalJson} in
 * {@code packages/contracts/src/knowledge-engine-canonical-json.ts} (W5-C; WAVE5_EXECUTION_BRIEF §2 T4). Both are held
 * byte-for-byte to {@code contracts/conformance/knowledge-engine.content-hash.v1.golden.json}. The foundation
 * {@code CanonicalJson} (outbox envelopes) is a different, unrelated encoding and stays untouched.
 *
 * <p>Canonical form (RFC 8785 §3.2):
 *
 * <ul>
 *   <li>no insignificant whitespace;
 *   <li>object members sorted by their names compared as UTF-16 code units ({@link String#compareTo}, NOT code points:
 *       U+1F600 = D83D DE00 sorts BEFORE U+E000);
 *   <li>strings in the ECMAScript {@code JSON.stringify} form: {@code "} and {@code \} and U+0008/09/0A/0C/0D as
 *       two-character escapes, every other control below U+0020 as a six-character {@code u00xx} escape after a backslash (lowercase hex), everything else —
 *       {@code /}, U+007F, U+2028, U+2029, non-ASCII — literally (UTF-8 when hashed);
 *   <li>numbers as the ECMAScript {@code Number.prototype.toString} of their IEEE 754 double
 *       ({@link KeEcmaNumberToString}): {@code -0} → {@code 0}, {@code 1e21} → {@code 1e+21}, {@code 100.0} → {@code 100},
 *       {@code 9007199254740993} → {@code 9007199254740992}.
 * </ul>
 *
 * <p>T4 rejections ({@link KeCanonicalJsonException} with a stable {@link KeCanonicalJsonRejection}): a non-finite
 * number (including JSON text overflowing a double, e.g. {@code 1e400}), a lone surrogate, U+0000 anywhere in a string
 * or member name, a duplicate member name (JSON TEXT only — go through {@link #canonicalizeText(String)}), nesting
 * deeper than 1000 levels in JSON TEXT, and any value outside the JSON data model.
 *
 * <p>Accepted VALUES ({@link #canonicalize(Object)}): a Jackson {@link JsonNode} tree (null / boolean / textual /
 * numeric / object / array node; a {@code MissingNode}, {@code POJONode} or {@code BinaryNode} is
 * {@link KeCanonicalJsonRejection#UNSUPPORTED_VALUE} — the Java analogue of {@code undefined}), or plain Java values:
 * {@code null} (JSON null), {@link Boolean}, {@link CharSequence}, {@link Byte} / {@link Short} / {@link Integer} /
 * {@link Long} / {@link BigInteger} / {@link Float} / {@link Double} / {@link BigDecimal} (each converted to the nearest
 * double, exactly as {@code Number(text)} would), a {@link Map} with {@link String} keys and a {@link List}. Anything
 * else, a non-string key, or a cycle is {@code UNSUPPORTED_VALUE}. Pure, stateless, thread-safe, locale-free.
 */
public final class KeCanonicalJson {

  private KeCanonicalJson() {}

  /**
   * The RFC 8785 canonical JSON text of a JSON VALUE.
   *
   * @throws KeCanonicalJsonException when the value has no canonical form
   */
  public static String canonicalize(Object value) {
    StringBuilder out = new StringBuilder();
    serialize(value, "", Collections.newSetFromMap(new IdentityHashMap<>()), out);
    return out.toString();
  }

  /**
   * Canonicalize JSON TEXT: {@link #parseStrict(String)} then {@link #canonicalize(Object)}.
   *
   * @throws KeCanonicalJsonException for every T4 rejection, grammar error or duplicate member name
   */
  public static String canonicalizeText(String text) {
    return canonicalize(parseStrict(text));
  }

  /**
   * Parse JSON TEXT strictly (RFC 8259 grammar) with the T4 rejections: a duplicate member name →
   * {@code DUPLICATE_KEY}, U+0000 → {@code NUL_CHARACTER}, a lone surrogate (escaped or raw) → {@code LONE_SURROGATE},
   * a number overflowing a double → {@code NON_FINITE_NUMBER}, nesting deeper than 1000 levels or any grammar violation
   * (leading zeros, trailing commas, raw control characters, {@code NaN}, comments, trailing content) →
   * {@code INVALID_JSON}.
   */
  public static JsonNode parseStrict(String text) {
    return KeStrictJsonParser.parse(text);
  }

  /** True iff {@code value} has an RFC 8785 canonical form under the T4 rules (never throws for a defect). */
  public static boolean isCanonicalizable(Object value) {
    try {
      canonicalize(value);
      return true;
    } catch (KeCanonicalJsonException e) {
      return false;
    }
  }

  /** RFC 8785 §3.2.3 member-name order: UTF-16 code units — exactly {@link String#compareTo(String)}. */
  public static int compareUtf16(String a, String b) {
    return a.compareTo(b);
  }

  /** RFC 8785 §3.2.2.2 string serialization (after the T4 well-formedness check). */
  public static String serializeString(String value) {
    StringBuilder out = new StringBuilder(value.length() + 2);
    appendString(value, "", out);
    return out.toString();
  }

  /** RFC 8785 §3.2.2.3 number serialization: the ECMAScript Number-to-String of the double; {@code -0} → {@code 0}. */
  public static String serializeNumber(double value) {
    return KeEcmaNumberToString.format(value, "");
  }

  // -------------------------------------------------------------------------------------------------------------------

  static String pointer(String at, String segment) {
    return at + "/" + segment.replace("~", "~0").replace("/", "~1");
  }

  static void assertWellFormed(String value, String at) {
    int length = value.length();
    for (int i = 0; i < length; i++) {
      char unit = value.charAt(i);
      if (unit == 0) {
        throw new KeCanonicalJsonException(KeCanonicalJsonRejection.NUL_CHARACTER, at, "U+0000 at index " + i);
      }
      if (Character.isHighSurrogate(unit)) {
        if (i + 1 >= length || !Character.isLowSurrogate(value.charAt(i + 1))) {
          throw new KeCanonicalJsonException(
              KeCanonicalJsonRejection.LONE_SURROGATE, at, "high surrogate at index " + i + " is not followed by a low surrogate");
        }
        i++;
      } else if (Character.isLowSurrogate(unit)) {
        throw new KeCanonicalJsonException(
            KeCanonicalJsonRejection.LONE_SURROGATE, at, "low surrogate at index " + i + " has no preceding high surrogate");
      }
    }
  }

  private static final char[] HEX = "0123456789abcdef".toCharArray();

  private static void appendString(String value, String at, StringBuilder out) {
    assertWellFormed(value, at);
    out.append('"');
    int length = value.length();
    for (int i = 0; i < length; i++) {
      char ch = value.charAt(i);
      switch (ch) {
        case '"' -> out.append("\\\"");
        case '\\' -> out.append("\\\\");
        case '\b' -> out.append("\\b");
        case '\t' -> out.append("\\t");
        case '\n' -> out.append("\\n");
        case '\f' -> out.append("\\f");
        case '\r' -> out.append("\\r");
        default -> {
          if (ch < 0x20) {
            out.append("\\u00").append(HEX[(ch >> 4) & 0xF]).append(HEX[ch & 0xF]);
          } else {
            out.append(ch);
          }
        }
      }
    }
    out.append('"');
  }

  private static String describe(Object value) {
    if (value instanceof JsonNode node) {
      return "JsonNode of type " + node.getNodeType();
    }
    return "Java value of type " + value.getClass().getName();
  }

  private static void serialize(Object value, String at, Set<Object> ancestors, StringBuilder out) {
    if (value == null) {
      out.append("null");
      return;
    }
    if (value instanceof JsonNode node) {
      serializeNode(node, at, ancestors, out);
      return;
    }
    if (value instanceof Boolean b) {
      out.append(b ? "true" : "false");
      return;
    }
    if (value instanceof CharSequence s) {
      appendString(s.toString(), at, out);
      return;
    }
    if (value instanceof Number number) {
      out.append(KeEcmaNumberToString.format(toDouble(number, at), at));
      return;
    }
    if (value instanceof Map<?, ?> map) {
      enter(value, at, ancestors);
      try {
        List<String> keys = new ArrayList<>(map.size());
        for (Object key : map.keySet()) {
          if (!(key instanceof String s)) {
            throw new KeCanonicalJsonException(KeCanonicalJsonRejection.UNSUPPORTED_VALUE, at, "non-string member name");
          }
          keys.add(s);
        }
        keys.sort(KeCanonicalJson::compareUtf16);
        out.append('{');
        boolean first = true;
        for (String key : keys) {
          String child = pointer(at, key);
          if (!first) {
            out.append(',');
          }
          first = false;
          appendString(key, child, out);
          out.append(':');
          serialize(map.get(key), child, ancestors, out);
        }
        out.append('}');
      } finally {
        ancestors.remove(value);
      }
      return;
    }
    if (value instanceof List<?> list) {
      enter(value, at, ancestors);
      try {
        out.append('[');
        for (int i = 0; i < list.size(); i++) {
          if (i > 0) {
            out.append(',');
          }
          serialize(list.get(i), pointer(at, Integer.toString(i)), ancestors, out);
        }
        out.append(']');
      } finally {
        ancestors.remove(value);
      }
      return;
    }
    throw new KeCanonicalJsonException(KeCanonicalJsonRejection.UNSUPPORTED_VALUE, at, describe(value));
  }

  private static void serializeNode(JsonNode node, String at, Set<Object> ancestors, StringBuilder out) {
    JsonNodeType type = node.getNodeType();
    switch (type) {
      case NULL -> out.append("null");
      case BOOLEAN -> out.append(node.booleanValue() ? "true" : "false");
      case STRING -> appendString(node.textValue(), at, out);
      case NUMBER -> out.append(KeEcmaNumberToString.format(nodeToDouble(node, at), at));
      case OBJECT -> {
        enter(node, at, ancestors);
        try {
          List<String> keys = new ArrayList<>(node.size());
          for (Iterator<String> it = node.fieldNames(); it.hasNext(); ) {
            keys.add(it.next());
          }
          keys.sort(KeCanonicalJson::compareUtf16);
          out.append('{');
          boolean first = true;
          for (String key : keys) {
            String child = pointer(at, key);
            JsonNode member = node.get(key);
            if (member == null || member.isMissingNode()) {
              throw new KeCanonicalJsonException(KeCanonicalJsonRejection.UNSUPPORTED_VALUE, child, "missing node (undefined)");
            }
            if (!first) {
              out.append(',');
            }
            first = false;
            appendString(key, child, out);
            out.append(':');
            serializeNode(member, child, ancestors, out);
          }
          out.append('}');
        } finally {
          ancestors.remove(node);
        }
      }
      case ARRAY -> {
        enter(node, at, ancestors);
        try {
          out.append('[');
          for (int i = 0; i < node.size(); i++) {
            String child = pointer(at, Integer.toString(i));
            JsonNode element = node.get(i);
            if (element == null || element.isMissingNode()) {
              throw new KeCanonicalJsonException(KeCanonicalJsonRejection.UNSUPPORTED_VALUE, child, "missing node (undefined)");
            }
            if (i > 0) {
              out.append(',');
            }
            serializeNode(element, child, ancestors, out);
          }
          out.append(']');
        } finally {
          ancestors.remove(node);
        }
      }
      default -> throw new KeCanonicalJsonException(KeCanonicalJsonRejection.UNSUPPORTED_VALUE, at, describe(node));
    }
  }

  private static void enter(Object container, String at, Set<Object> ancestors) {
    if (!ancestors.add(container)) {
      throw new KeCanonicalJsonException(KeCanonicalJsonRejection.UNSUPPORTED_VALUE, at, "cyclic structure");
    }
  }

  private static double nodeToDouble(JsonNode node, String at) {
    if (node.isDouble() || node.isFloat()) {
      return node.doubleValue();
    }
    if (node.isInt() || node.isLong() || node.isShort()) {
      return (double) node.longValue(); // long -> double is IEEE round-to-nearest-even
    }
    if (node.isBigInteger()) {
      return Double.parseDouble(node.bigIntegerValue().toString());
    }
    if (node.isBigDecimal()) {
      return Double.parseDouble(node.decimalValue().toString());
    }
    throw new KeCanonicalJsonException(KeCanonicalJsonRejection.UNSUPPORTED_VALUE, at, describe(node));
  }

  private static double toDouble(Number number, String at) {
    if (number instanceof Double d) {
      return d;
    }
    if (number instanceof Float f) {
      return f.doubleValue();
    }
    if (number instanceof Integer || number instanceof Long || number instanceof Short || number instanceof Byte) {
      return (double) number.longValue();
    }
    if (number instanceof BigInteger bi) {
      return Double.parseDouble(bi.toString());
    }
    if (number instanceof BigDecimal bd) {
      return Double.parseDouble(bd.toString());
    }
    throw new KeCanonicalJsonException(KeCanonicalJsonRejection.UNSUPPORTED_VALUE, at, describe(number));
  }
}
