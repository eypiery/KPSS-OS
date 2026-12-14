package dev.kpssos.platform.planner.domain.digest;

import dev.kpssos.platform.planner.port.TextDigest;
import java.io.ByteArrayOutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;

/**
 * W8-D — the Planner ROW DIGEST {@code row_sha256} (WAVE8_EXECUTION_BRIEF §2 T6, §4 W8-D; shared golden
 * {@code contracts/conformance/planner.row-digest.v1.golden.json}; TS reference
 * {@code packages/contracts/src/planner-row-digest.ts}).
 *
 * <p>{@code rowSha256} = lowercase hex SHA-256 of the UTF-8 bytes of the CANONICAL JSON of the row state. Canonical JSON
 * = planner-api {@code events/canonical-json.ts}: object keys sorted recursively in UTF-16 code-unit order
 * ({@code Array.prototype.sort()}), arrays in order, ECMAScript {@code JSON.stringify} with no whitespace: {@code "} and
 * {@code \} escaped, U+0008/0009/000A/000C/000D as {@code \b \t \n \f \r}, every other code unit below U+0020 as
 * <code>&#92;u00xx</code> (lowercase hex), a lone surrogate as <code>&#92;udxxx</code> (well-formed {@code JSON.stringify}), everything
 * else literal UTF-8; integers in plain decimal; booleans and {@code null} as literals.
 *
 * <p>Pure and deterministic: no clock, no I/O, no Spring.
 */
public final class PlannerRowDigest {

  /** The longest raw {@code tasks.topic_key} (Unicode code points) carried inline (T2). */
  public static final int TOPIC_KEY_MAX_LENGTH = 128;

  private PlannerRowDigest() {}

  // ---------------------------------------------------------------------------------------------------------------
  // Row digests

  /** The {@code rowSha256} of one {@code program_days} row state. */
  public static String programDayRowSha256(ProgramDayRowState state) {
    return sha256Hex(utf8(programDayCanonicalJson(state)));
  }

  /** The {@code rowSha256} of one {@code tasks} row state. */
  public static String taskRowSha256(TaskRowState state) {
    return sha256Hex(utf8(taskCanonicalJson(state)));
  }

  /** The canonical JSON of one {@code program_days} row state (exactly the 14 row-state fields). */
  public static String programDayCanonicalJson(ProgramDayRowState s) {
    Objects.requireNonNull(s, "state");
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("userId", s.userId());
    m.put("programDayId", s.programDayId());
    m.put("dayDate", s.dayDate());
    m.put("dayNumber", s.dayNumber());
    m.put("phase", s.phase());
    m.put("isBuffer", s.isBuffer());
    m.put("isExamDay", s.isExamDay());
    m.put("isRestDay", s.isRestDay());
    m.put("note", s.note());
    m.put("editNote", s.editNote());
    m.put("editedAt", s.editedAt());
    m.put("closedAt", s.closedAt());
    m.put("createdAt", s.createdAt());
    m.put("updatedAt", s.updatedAt());
    return canonicalJson(m);
  }

  /** The canonical JSON of one {@code tasks} row state (exactly the 17 row-state fields). */
  public static String taskCanonicalJson(TaskRowState s) {
    Objects.requireNonNull(s, "state");
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("userId", s.userId());
    m.put("taskId", s.taskId());
    m.put("programDayId", s.programDayId());
    m.put("subjectKey", s.subjectKey());
    m.put("topicKey", s.topicKey());
    m.put("topicKeyOversize", s.topicKeyOversize());
    m.put("type", s.type());
    m.put("title", s.title());
    m.put("targetQuestions", s.targetQuestions());
    m.put("status", s.status());
    m.put("carriedFromTaskId", s.carriedFromTaskId());
    m.put("carryCount", s.carryCount());
    m.put("sortOrder", s.sortOrder());
    m.put("completedAt", s.completedAt());
    m.put("cancelNote", s.cancelNote());
    m.put("createdAt", s.createdAt());
    m.put("updatedAt", s.updatedAt());
    return canonicalJson(m);
  }

  /**
   * The {@code task_set_sha256} of a sealed-day record (T2 / T7): lowercase hex SHA-256 of the canonical JSON of the
   * task {@code row_sha256} values sorted ascending (a JSON array of strings; the empty set is {@code []}).
   */
  public static String taskSetSha256(Collection<String> taskRowSha256s) {
    Objects.requireNonNull(taskRowSha256s, "taskRowSha256s");
    List<String> sorted = new ArrayList<>(taskRowSha256s.size());
    for (String h : taskRowSha256s) {
      Objects.requireNonNull(h, "task rowSha256");
      new TextDigest(h, 0); // validates 64 lowercase hex (the port record's check)
      sorted.add(h);
    }
    sorted.sort(null);
    return sha256Hex(utf8(canonicalJson(sorted)));
  }

  /** The T19 {@link TextDigest} of a raw (non-null) text: SHA-256 of its UTF-8 bytes and the UTF-8 byte count. */
  public static TextDigest textDigest(String raw) {
    Objects.requireNonNull(raw, "raw");
    byte[] bytes = utf8(raw);
    return new TextDigest(sha256Hex(bytes), bytes.length);
  }

  /** {@link #textDigest} of a nullable raw text: SQL NULL stays {@code null}. */
  public static TextDigest textDigestOrNull(String raw) {
    return raw == null ? null : textDigest(raw);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Canonical JSON

  /**
   * Canonical JSON of a value tree: {@link Map} (String keys), {@link List}, {@link String}, {@link Integer} /
   * {@link Long} / {@link Short}, {@link Boolean}, the port {@link TextDigest} (as {@code {length, sha256}}) and
   * {@code null}.
   * Any other type fails closed.
   */
  public static String canonicalJson(Object value) {
    StringBuilder out = new StringBuilder();
    write(value, out);
    return out.toString();
  }

  private static void write(Object value, StringBuilder out) {
    if (value == null) {
      out.append("null");
    } else if (value instanceof String s) {
      writeString(s, out);
    } else if (value instanceof Boolean b) {
      out.append(b ? "true" : "false");
    } else if (value instanceof Integer || value instanceof Long || value instanceof Short) {
      out.append(((Number) value).longValue());
    } else if (value instanceof TextDigest d) {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("sha256", d.sha256());
      m.put("length", d.length());
      write(m, out);
    } else if (value instanceof Map<?, ?> map) {
      TreeMap<String, Object> sorted = new TreeMap<>(); // String natural order = UTF-16 code-unit order
      for (Map.Entry<?, ?> e : map.entrySet()) {
        if (!(e.getKey() instanceof String key)) {
          throw new IllegalArgumentException("canonical JSON object keys must be strings");
        }
        sorted.put(key, e.getValue());
      }
      out.append('{');
      boolean first = true;
      for (Map.Entry<String, Object> e : sorted.entrySet()) {
        if (!first) {
          out.append(',');
        }
        first = false;
        writeString(e.getKey(), out);
        out.append(':');
        write(e.getValue(), out);
      }
      out.append('}');
    } else if (value instanceof List<?> list) {
      out.append('[');
      for (int i = 0; i < list.size(); i++) {
        if (i > 0) {
          out.append(',');
        }
        write(list.get(i), out);
      }
      out.append(']');
    } else {
      throw new IllegalArgumentException("canonical JSON does not accept " + value.getClass().getName());
    }
  }

  /** ECMAScript {@code JSON.stringify} string quoting (ES2019 well-formed). */
  static void writeString(String s, StringBuilder out) {
    out.append('"');
    for (int i = 0; i < s.length(); i++) {
      char c = s.charAt(i);
      switch (c) {
        case '"' -> out.append("\\\"");
        case '\\' -> out.append("\\\\");
        case '\b' -> out.append("\\b");
        case '\t' -> out.append("\\t");
        case '\n' -> out.append("\\n");
        case '\f' -> out.append("\\f");
        case '\r' -> out.append("\\r");
        default -> {
          if (c < 0x20) {
            appendUnicodeEscape(c, out);
          } else if (Character.isHighSurrogate(c)) {
            if (i + 1 < s.length() && Character.isLowSurrogate(s.charAt(i + 1))) {
              out.append(c).append(s.charAt(i + 1));
              i++;
            } else {
              appendUnicodeEscape(c, out);
            }
          } else if (Character.isLowSurrogate(c)) {
            appendUnicodeEscape(c, out);
          } else {
            out.append(c);
          }
        }
      }
    }
    out.append('"');
  }

  private static void appendUnicodeEscape(char c, StringBuilder out) {
    String hex = Integer.toHexString(c);
    out.append("\\u");
    for (int k = hex.length(); k < 4; k++) {
      out.append('0');
    }
    out.append(hex);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Primitives

  /**
   * UTF-8 bytes of a Java string, a lone surrogate encoded as U+FFFD (the TS reference {@code learningUtf8Bytes} and
   * the WHATWG encoder). Canonical JSON never carries a lone surrogate (it is escaped), so this matters only for
   * {@link #textDigest}.
   */
  public static byte[] utf8(String text) {
    ByteArrayOutputStream out = new ByteArrayOutputStream(text.length() + 16);
    for (int i = 0; i < text.length(); i++) {
      int cp = text.charAt(i);
      if (cp >= 0xD800 && cp <= 0xDBFF) {
        int next = i + 1 < text.length() ? text.charAt(i + 1) : 0;
        if (next >= 0xDC00 && next <= 0xDFFF) {
          cp = 0x10000 + ((cp - 0xD800) << 10) + (next - 0xDC00);
          i++;
        } else {
          cp = 0xFFFD;
        }
      } else if (cp >= 0xDC00 && cp <= 0xDFFF) {
        cp = 0xFFFD;
      }
      if (cp < 0x80) {
        out.write(cp);
      } else if (cp < 0x800) {
        out.write(0xC0 | (cp >> 6));
        out.write(0x80 | (cp & 0x3F));
      } else if (cp < 0x10000) {
        out.write(0xE0 | (cp >> 12));
        out.write(0x80 | ((cp >> 6) & 0x3F));
        out.write(0x80 | (cp & 0x3F));
      } else {
        out.write(0xF0 | (cp >> 18));
        out.write(0x80 | ((cp >> 12) & 0x3F));
        out.write(0x80 | ((cp >> 6) & 0x3F));
        out.write(0x80 | (cp & 0x3F));
      }
    }
    return out.toByteArray();
  }

  /** Lowercase hex SHA-256. */
  public static String sha256Hex(byte[] bytes) {
    try {
      byte[] d = MessageDigest.getInstance("SHA-256").digest(bytes);
      StringBuilder hex = new StringBuilder(64);
      for (byte b : d) {
        hex.append(Character.forDigit((b >> 4) & 0xF, 16)).append(Character.forDigit(b & 0xF, 16));
      }
      return hex.toString();
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 unavailable", e);
    }
  }

  /** Unicode code points (PostgreSQL {@code char_length}; a lone surrogate counts as one, like {@code Array.from}). */
  public static int codePointLength(String s) {
    return s.codePointCount(0, s.length());
  }

  static void requireSmallint(int value, String field) {
    if (value < Short.MIN_VALUE || value > Short.MAX_VALUE) {
      throw new IllegalArgumentException(field + " is outside the SMALLINT range");
    }
  }
}
