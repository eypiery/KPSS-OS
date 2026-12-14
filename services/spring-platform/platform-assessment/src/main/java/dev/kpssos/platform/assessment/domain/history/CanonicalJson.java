package dev.kpssos.platform.assessment.domain.history;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

/**
 * A minimal RFC 8785 (JCS) serializer for the closed value set the T7 hash needs (W9-D): {@code null}, {@link String},
 * {@link Boolean}, integral numbers ({@link Integer}, {@link Long}, {@link Short}), {@link List} and {@link Map} with
 * {@link String} keys. Anything else is refused (a T7 member is never a float).
 *
 * <ul>
 *   <li>object members are sorted by their keys' UTF-16 code units ({@link String#compareTo}, = JS default sort);
 *   <li>strings are escaped exactly like ECMAScript {@code JSON.stringify}: {@code "} {@code \} and the C0 controls
 *       (the short forms b, f, n, r, t after a backslash, otherwise a backslash-u escape with 4 lowercase hex digits),
 *       lone surrogates as a backslash-u escape;
 *       every other character (non-ASCII, U+2028/U+2029 included) is emitted verbatim;
 *   <li>integers are plain decimal (the ECMAScript form of a safe integer); an integer beyond ±(2^53 − 1) is refused.
 * </ul>
 *
 * Pure; no dependency outside the JDK.
 */
public final class CanonicalJson {

  private static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;

  private CanonicalJson() {}

  /** The canonical JSON text of {@code value}. */
  public static String write(Object value) {
    StringBuilder out = new StringBuilder(256);
    append(out, value);
    return out.toString();
  }

  /** {@code sha256(UTF-8(canonical JSON))}, lowercase hex. */
  public static String sha256Hex(Object value) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(write(value).getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 unavailable", e);
    }
  }

  private static void append(StringBuilder out, Object value) {
    if (value == null) {
      out.append("null");
    } else if (value instanceof String s) {
      appendString(out, s);
    } else if (value instanceof Boolean b) {
      out.append(b ? "true" : "false");
    } else if (value instanceof Integer || value instanceof Long || value instanceof Short) {
      long n = ((Number) value).longValue();
      if (n > MAX_SAFE_INTEGER || n < -MAX_SAFE_INTEGER) {
        throw new IllegalArgumentException("integer outside the safe JSON range");
      }
      out.append(n);
    } else if (value instanceof List<?> list) {
      out.append('[');
      for (int i = 0; i < list.size(); i++) {
        if (i > 0) out.append(',');
        append(out, list.get(i));
      }
      out.append(']');
    } else if (value instanceof Map<?, ?> map) {
      List<String> keys = new ArrayList<>(map.size());
      for (Object k : map.keySet()) {
        if (!(k instanceof String key)) {
          throw new IllegalArgumentException("object keys must be strings");
        }
        keys.add(key);
      }
      keys.sort(String::compareTo);
      out.append('{');
      for (int i = 0; i < keys.size(); i++) {
        if (i > 0) out.append(',');
        appendString(out, keys.get(i));
        out.append(':');
        append(out, map.get(keys.get(i)));
      }
      out.append('}');
    } else {
      throw new IllegalArgumentException("unsupported canonical JSON value type: " + value.getClass().getSimpleName());
    }
  }

  private static void appendString(StringBuilder out, String value) {
    out.append('"');
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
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
            out.append(String.format("\\u%04x", (int) c));
          } else if (Character.isHighSurrogate(c) && i + 1 < value.length() && Character.isLowSurrogate(value.charAt(i + 1))) {
            out.append(c).append(value.charAt(++i));
          } else if (Character.isSurrogate(c)) {
            out.append(String.format("\\u%04x", (int) c));
          } else {
            out.append(c);
          }
        }
      }
    }
    out.append('"');
  }
}
