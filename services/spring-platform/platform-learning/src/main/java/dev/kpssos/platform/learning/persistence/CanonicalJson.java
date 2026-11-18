package dev.kpssos.platform.learning.persistence;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * W7-E — the one canonical JSON writer of the Learning persistence layer (WAVE7_EXECUTION_BRIEF §2 T19). Output is
 * byte-identical to ECMAScript {@code JSON.stringify} (and, for the value kinds used here, to RFC 8785 JCS) for the same
 * value with the same key order, so the TypeScript recomputation (W7-K) and the fact side (W7-F) hash identical bytes:
 *
 * <ul>
 *   <li>no whitespace; object keys in the order the caller gives (callers use the fixed orders of {@link
 *       CanonicalMirrorForm});
 *   <li>strings: {@code "} and {@code \} escaped, {@code \b \f \n \r \t} short escapes, every other code unit below
 *       U+0020 as {@code \}{@code u00xx} with lowercase hex, a lone surrogate as {@code \}{@code uxxxx} lowercase (ES2019
 *       well-formed {@code JSON.stringify}); every other character raw (no non-ASCII escaping);
 *   <li>integers in decimal ({@code int} / {@code long} only — no floating point value is ever canonicalised);
 *   <li>booleans and {@code null} as literals; UUIDs as their lowercase text.
 * </ul>
 */
public final class CanonicalJson {

  private static final HexFormat HEX = HexFormat.of();

  private CanonicalJson() {}

  /** Lowercase hex SHA-256 of the UTF-8 bytes of {@code text}. */
  public static String sha256(String text) {
    return sha256(text.getBytes(StandardCharsets.UTF_8));
  }

  /** Lowercase hex SHA-256 of {@code bytes}. */
  public static String sha256(byte[] bytes) {
    try {
      return HEX.formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 is unavailable", e);
    }
  }

  /** UTF-8 byte count of {@code text}. */
  public static int utf8Length(String text) {
    return text.getBytes(StandardCharsets.UTF_8).length;
  }

  /**
   * Serialises one value: {@code null}, {@link String}, {@link Boolean}, {@link Integer}, {@link Long}, {@link Short},
   * {@link UUID}, {@link List} (elements recursively) or an ordered {@link Map} with {@code String} keys.
   */
  public static String write(Object value) {
    StringBuilder out = new StringBuilder(128);
    append(out, value);
    return out.toString();
  }

  private static void append(StringBuilder out, Object value) {
    if (value == null) {
      out.append("null");
    } else if (value instanceof String s) {
      appendString(out, s);
    } else if (value instanceof Boolean b) {
      out.append(b ? "true" : "false");
    } else if (value instanceof Integer || value instanceof Long || value instanceof Short) {
      out.append(((Number) value).longValue());
    } else if (value instanceof UUID u) {
      appendString(out, u.toString());
    } else if (value instanceof List<?> list) {
      out.append('[');
      for (int i = 0; i < list.size(); i++) {
        if (i > 0) {
          out.append(',');
        }
        append(out, list.get(i));
      }
      out.append(']');
    } else if (value instanceof Map<?, ?> map) {
      out.append('{');
      boolean first = true;
      for (Map.Entry<?, ?> e : map.entrySet()) {
        if (!(e.getKey() instanceof String key)) {
          throw new IllegalArgumentException("canonical JSON object keys are strings");
        }
        if (!first) {
          out.append(',');
        }
        first = false;
        appendString(out, key);
        out.append(':');
        append(out, e.getValue());
      }
      out.append('}');
    } else {
      throw new IllegalArgumentException("not a canonical JSON value: " + value.getClass().getName());
    }
  }

  private static void appendString(StringBuilder out, String s) {
    out.append('"');
    int n = s.length();
    for (int i = 0; i < n; i++) {
      char c = s.charAt(i);
      switch (c) {
        case '"' -> out.append("\\\"");
        case '\\' -> out.append("\\\\");
        case '\b' -> out.append("\\b");
        case '\f' -> out.append("\\f");
        case '\n' -> out.append("\\n");
        case '\r' -> out.append("\\r");
        case '\t' -> out.append("\\t");
        default -> {
          if (c < 0x20) {
            unicodeEscape(out, c);
          } else if (Character.isHighSurrogate(c)) {
            if (i + 1 < n && Character.isLowSurrogate(s.charAt(i + 1))) {
              out.append(c).append(s.charAt(i + 1));
              i++;
            } else {
              unicodeEscape(out, c);
            }
          } else if (Character.isLowSurrogate(c)) {
            unicodeEscape(out, c);
          } else {
            out.append(c);
          }
        }
      }
    }
    out.append('"');
  }

  private static void unicodeEscape(StringBuilder out, char c) {
    out.append("\\u");
    String hex = Integer.toHexString(c);
    for (int pad = hex.length(); pad < 4; pad++) {
      out.append('0');
    }
    out.append(hex);
  }
}
