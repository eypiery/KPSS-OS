package dev.kpssos.platform.knowledgeengine.canonical;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.HashSet;
import java.util.Set;

/**
 * Strict RFC 8259 parser for canonicalizing JSON TEXT, a line-for-line port of the TypeScript {@code StrictParser} in
 * {@code packages/contracts/src/knowledge-engine-canonical-json.ts} so both runtimes reject the same texts with the
 * same {@link KeCanonicalJsonRejection} (and, for a text with one defect, at the same place).
 *
 * <p>Why hand-written instead of a Jackson {@code ObjectMapper} with {@code USE_BIG_DECIMAL_FOR_FLOATS} +
 * {@code STRICT_DUPLICATE_DETECTION}: Jackson decodes lone-surrogate escapes silently, reports duplicates and grammar
 * errors as the same exception type, and counts nesting differently (its {@code maxNestingDepth} counts containers;
 * the TypeScript parser counts VALUE depth, so 1000 nested arrays holding a scalar are rejected while 1000 nested empty
 * arrays are accepted). Matching the golden rejection codes exactly needs the same state machine. The numeric intent
 * of {@code USE_BIG_DECIMAL_FOR_FLOATS} is kept: a number literal is read by {@link Double#parseDouble(String)}, the
 * correctly rounded decimal → double conversion (no intermediate binary rounding), and an overflow to ±Infinity is
 * {@link KeCanonicalJsonRejection#NON_FINITE_NUMBER}.
 *
 * <p>Output: an {@link ObjectNode} / {@link ArrayNode} / text / boolean / null tree whose numbers are already-finite
 * {@code DoubleNode}s. Member order is irrelevant (the serializer sorts); {@code __proto__} is an ordinary member.
 */
final class KeStrictJsonParser {

  static final int MAX_DEPTH = 1000;

  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

  private final String text;
  private int pos;

  private KeStrictJsonParser(String text) {
    this.text = text;
  }

  static JsonNode parse(String text) {
    if (text == null) {
      throw new KeCanonicalJsonException(KeCanonicalJsonRejection.INVALID_JSON, "", "null text");
    }
    KeStrictJsonParser parser = new KeStrictJsonParser(text);
    parser.ws();
    JsonNode value = parser.value("", 0);
    parser.ws();
    if (parser.pos != text.length()) {
      parser.fail("", "trailing content after the JSON value");
    }
    return value;
  }

  private KeCanonicalJsonException fail(String at, String detail) {
    throw new KeCanonicalJsonException(KeCanonicalJsonRejection.INVALID_JSON, at, detail + " (offset " + pos + ")");
  }

  private boolean atEnd() {
    return pos >= text.length();
  }

  private void ws() {
    while (pos < text.length()) {
      char c = text.charAt(pos);
      if (c == ' ' || c == '\t' || c == '\n' || c == '\r') {
        pos++;
      } else {
        break;
      }
    }
  }

  private JsonNode value(String at, int depth) {
    if (depth >= MAX_DEPTH) {
      fail(at, "nesting deeper than " + MAX_DEPTH + " levels");
    }
    if (atEnd()) {
      fail(at, "unexpected end of input");
    }
    char c = text.charAt(pos);
    if (c == '{') {
      return object(at, depth);
    }
    if (c == '[') {
      return array(at, depth);
    }
    if (c == '"') {
      return NODES.textNode(string(at));
    }
    if (c == '-' || (c >= '0' && c <= '9')) {
      return NODES.numberNode(number(at));
    }
    if (text.startsWith("true", pos)) {
      pos += 4;
      return NODES.booleanNode(true);
    }
    if (text.startsWith("false", pos)) {
      pos += 5;
      return NODES.booleanNode(false);
    }
    if (text.startsWith("null", pos)) {
      pos += 4;
      return NODES.nullNode();
    }
    throw fail(at, "unexpected character U+" + hex4(c));
  }

  private ObjectNode object(String at, int depth) {
    pos++; // {
    ObjectNode out = NODES.objectNode();
    Set<String> seen = new HashSet<>();
    ws();
    if (!atEnd() && text.charAt(pos) == '}') {
      pos++;
      return out;
    }
    for (;;) {
      ws();
      if (atEnd() || text.charAt(pos) != '"') {
        fail(at, "expected a member name");
      }
      String key = string(at);
      String child = KeCanonicalJson.pointer(at, key);
      if (!seen.add(key)) {
        throw new KeCanonicalJsonException(KeCanonicalJsonRejection.DUPLICATE_KEY, child, "duplicate member name");
      }
      ws();
      if (atEnd() || text.charAt(pos) != ':') {
        fail(child, "expected ':'");
      }
      pos++;
      ws();
      out.set(key, value(child, depth + 1));
      ws();
      char sep = atEnd() ? '\0' : text.charAt(pos);
      if (!atEnd() && sep == ',') {
        pos++;
        continue;
      }
      if (!atEnd() && sep == '}') {
        pos++;
        return out;
      }
      fail(at, "expected ',' or '}'");
    }
  }

  private ArrayNode array(String at, int depth) {
    pos++; // [
    ArrayNode out = NODES.arrayNode();
    ws();
    if (!atEnd() && text.charAt(pos) == ']') {
      pos++;
      return out;
    }
    for (;;) {
      ws();
      out.add(value(KeCanonicalJson.pointer(at, Integer.toString(out.size())), depth + 1));
      ws();
      char sep = atEnd() ? '\0' : text.charAt(pos);
      if (!atEnd() && sep == ',') {
        pos++;
        continue;
      }
      if (!atEnd() && sep == ']') {
        pos++;
        return out;
      }
      fail(at, "expected ',' or ']'");
    }
  }

  private String string(String at) {
    pos++; // opening quote
    StringBuilder out = new StringBuilder();
    for (;;) {
      if (atEnd()) {
        fail(at, "unterminated string");
      }
      char ch = text.charAt(pos);
      if (ch == '"') {
        pos++;
        break;
      }
      if (ch < 0x20) {
        fail(at, "unescaped control character U+" + hex4(ch) + " in a string");
      }
      if (ch != '\\') {
        out.append(ch);
        pos++;
        continue;
      }
      char esc = pos + 1 < text.length() ? text.charAt(pos + 1) : '\0';
      boolean hasEsc = pos + 1 < text.length();
      pos += 2;
      if (!hasEsc) {
        fail(at, "invalid escape at end of input");
      }
      switch (esc) {
        case '"' -> out.append('"');
        case '\\' -> out.append('\\');
        case '/' -> out.append('/');
        case 'b' -> out.append('\b');
        case 'f' -> out.append('\f');
        case 'n' -> out.append('\n');
        case 'r' -> out.append('\r');
        case 't' -> out.append('\t');
        case 'u' -> {
          if (pos + 4 > text.length()) {
            fail(at, "invalid \\u escape");
          }
          int unit = 0;
          for (int i = 0; i < 4; i++) {
            int digit = Character.digit(text.charAt(pos + i), 16);
            char raw = text.charAt(pos + i);
            boolean asciiHex = (raw >= '0' && raw <= '9') || (raw >= 'a' && raw <= 'f') || (raw >= 'A' && raw <= 'F');
            if (!asciiHex || digit < 0) {
              fail(at, "invalid \\u escape");
            }
            unit = (unit << 4) | digit;
          }
          out.append((char) unit);
          pos += 4;
        }
        default -> fail(at, "invalid escape \\U+" + hex4(esc));
      }
    }
    String value = out.toString();
    // T4: U+0000 and lone surrogates are rejected whether they came escaped or raw.
    KeCanonicalJson.assertWellFormed(value, at);
    return value;
  }

  /** {@code -?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?} followed by no further number character. */
  private double number(String at) {
    int start = pos;
    int i = pos;
    if (i < text.length() && text.charAt(i) == '-') {
      i++;
    }
    if (i < text.length() && text.charAt(i) == '0') {
      i++;
    } else if (i < text.length() && text.charAt(i) >= '1' && text.charAt(i) <= '9') {
      while (i < text.length() && isDigit(text.charAt(i))) {
        i++;
      }
    } else {
      fail(at, "invalid number");
    }
    if (i + 1 < text.length() && text.charAt(i) == '.' && isDigit(text.charAt(i + 1))) {
      i += 2;
      while (i < text.length() && isDigit(text.charAt(i))) {
        i++;
      }
    }
    if (i < text.length() && (text.charAt(i) == 'e' || text.charAt(i) == 'E')) {
      int j = i + 1;
      if (j < text.length() && (text.charAt(j) == '+' || text.charAt(j) == '-')) {
        j++;
      }
      if (j < text.length() && isDigit(text.charAt(j))) {
        while (j < text.length() && isDigit(text.charAt(j))) {
          j++;
        }
        i = j;
      }
    }
    String literal = text.substring(start, i);
    pos = i;
    if (pos < text.length()) {
      char next = text.charAt(pos);
      if (isDigit(next) || next == '.' || next == 'e' || next == 'E' || next == '+' || next == '-') {
        fail(at, "invalid number");
      }
    }
    double value = Double.parseDouble(literal);
    if (Double.isInfinite(value)) {
      throw new KeCanonicalJsonException(KeCanonicalJsonRejection.NON_FINITE_NUMBER, at, "number literal overflows an IEEE 754 double");
    }
    return value;
  }

  private static boolean isDigit(char c) {
    return c >= '0' && c <= '9';
  }

  private static String hex4(char c) {
    String hex = Integer.toHexString(c).toUpperCase(java.util.Locale.ROOT);
    return "0000".substring(hex.length()) + hex;
  }
}
