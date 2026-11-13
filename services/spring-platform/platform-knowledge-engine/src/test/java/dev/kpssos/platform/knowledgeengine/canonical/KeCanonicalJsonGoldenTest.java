package dev.kpssos.platform.knowledgeengine.canonical;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.MissingNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.POJONode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.SplittableRandom;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

/**
 * W5-C — the Spring {@link KeCanonicalJson} reproduces the language-neutral golden file
 * {@code contracts/conformance/knowledge-engine.content-hash.v1.golden.json} BYTE FOR BYTE: every {@code canonical}
 * string, every sha256 / {@code contentHash}, idempotent re-canonicalization of every canonical string, every
 * rejection code (text, value and body rejections), the 1000-level nesting limit and every deterministic
 * ContentVersion id. The TypeScript suites read the same file, so Core and Spring hash identically.
 */
class KeCanonicalJsonGoldenTest {

  private static final ObjectMapper PLAIN = new ObjectMapper();
  /** The Jackson reading mode the brief names: big-decimal floats, big-integer ints, strict duplicate detection. */
  private static final ObjectMapper BIG_DECIMAL =
      JsonMapper.builder()
          .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
          .enable(DeserializationFeature.USE_BIG_INTEGER_FOR_INTS)
          .enable(com.fasterxml.jackson.core.StreamReadFeature.STRICT_DUPLICATE_DETECTION)
          .build();

  private static final Path GOLDEN_FILE = locate("contracts/conformance/knowledge-engine.content-hash.v1.golden.json");
  private static final JsonNode GOLDEN = read(GOLDEN_FILE, PLAIN);
  private static final JsonNode GOLDEN_BIG_DECIMAL = read(GOLDEN_FILE, BIG_DECIMAL);

  private static Path locate(String relative) {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isRegularFile(dir.resolve(relative))) {
        return dir.resolve(relative);
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("could not locate " + relative + " from " + Path.of("").toAbsolutePath());
  }

  private static JsonNode read(Path file, ObjectMapper mapper) {
    try {
      return mapper.readTree(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new IllegalStateException(file.toString(), e);
    }
  }

  private static List<JsonNode> list(String group) {
    List<JsonNode> out = new ArrayList<>();
    GOLDEN.get(group).forEach(out::add);
    assertThat(out).as(group).isNotEmpty();
    return out;
  }

  private static String name(JsonNode vector) {
    return vector.get("name").asText();
  }

  private static KeCanonicalJsonRejection rejectionOf(Runnable action) {
    try {
      action.run();
    } catch (KeCanonicalJsonException e) {
      return e.code();
    }
    throw new AssertionError("expected a KeCanonicalJsonException");
  }

  // ---- vocabulary ------------------------------------------------------------------------------------------------

  @Test
  void theRejectionVocabularyIsExactlyTheGoldenOneInOrder() {
    List<String> golden = new ArrayList<>();
    GOLDEN.get("rules").get("rejectionCodes").forEach(n -> golden.add(n.asText()));
    assertThat(Arrays.stream(KeCanonicalJsonRejection.values()).map(Enum::name).toList()).isEqualTo(golden);
    assertThat(GOLDEN.get("contract").asText()).isEqualTo("knowledge-engine.content-hash");
    assertThat(GOLDEN.get("contractVersion").asInt()).isEqualTo(1);
  }

  // ---- canonicalization ------------------------------------------------------------------------------------------

  @Test
  void everyCanonicalizationVectorReproducesItsCanonicalStringAndSha256() {
    for (JsonNode v : list("canonicalization")) {
      String canonical = KeCanonicalJson.canonicalizeText(v.get("inputJson").asText());
      assertThat(canonical).as(name(v)).isEqualTo(v.get("canonical").asText());
      assertThat(KeContentHash.sha256Hex(canonical)).as(name(v)).isEqualTo(v.get("sha256").asText());
      assertThat(KeContentHash.canonicalSha256(KeCanonicalJson.parseStrict(v.get("inputJson").asText()))).as(name(v)).isEqualTo(v.get("sha256").asText());
    }
  }

  @Test
  void reCanonicalizingACanonicalStringIsTheIdentity() {
    for (String group : List.of("canonicalization", "numbers", "bodies")) {
      for (JsonNode v : list(group)) {
        String canonical = v.get("canonical").asText();
        assertThat(KeCanonicalJson.canonicalizeText(canonical)).as(group + "/" + name(v)).isEqualTo(canonical);
        assertThat(KeCanonicalJson.canonicalizeText(KeCanonicalJson.canonicalizeText(canonical))).as(group + "/" + name(v)).isEqualTo(canonical);
      }
    }
  }

  @Test
  void aJacksonTreeReadWithBigDecimalsCanonicalizesExactlyLikeTheStrictTextPath() throws IOException {
    for (String group : List.of("canonicalization", "numbers")) {
      for (JsonNode v : list(group)) {
        JsonNode tree = BIG_DECIMAL.readTree(v.get("inputJson").asText());
        assertThat(KeCanonicalJson.canonicalize(tree)).as(group + "/" + name(v)).isEqualTo(v.get("canonical").asText());
        JsonNode plainTree = PLAIN.readTree(v.get("inputJson").asText());
        assertThat(KeCanonicalJson.canonicalize(plainTree)).as("default Jackson " + group + "/" + name(v)).isEqualTo(v.get("canonical").asText());
      }
    }
  }

  @Test
  void everyNumberVectorIsTheEcmaScriptStringOfItsDouble() {
    for (JsonNode v : list("numbers")) {
      String input = v.get("inputJson").asText();
      String expected = v.get("canonical").asText();
      assertThat(KeCanonicalJson.canonicalizeText(input)).as(name(v)).isEqualTo(expected);
      assertThat(KeCanonicalJson.serializeNumber(Double.parseDouble(input))).as(name(v)).isEqualTo(expected);
      assertThat(KeCanonicalJson.canonicalize(new BigDecimal(input))).as("BigDecimal " + name(v)).isEqualTo(expected);
      assertThat(KeCanonicalJson.canonicalize(List.of(Double.parseDouble(input)))).as(name(v)).isEqualTo("[" + expected + "]");
    }
  }

  // ---- rejections --------------------------------------------------------------------------------------------------

  @Test
  void everyRejectedTextEarnsItsExactRejectionCode() {
    for (JsonNode v : list("rejected")) {
      String input = v.get("inputJson").asText();
      KeCanonicalJsonRejection expected = KeCanonicalJsonRejection.valueOf(v.get("code").asText());
      assertThat(rejectionOf(() -> KeCanonicalJson.canonicalizeText(input))).as(name(v)).isEqualTo(expected);
      assertThat(rejectionOf(() -> KeCanonicalJson.parseStrict(input))).as(name(v)).isEqualTo(expected);
    }
  }

  @Test
  void everyRejectedValueEarnsItsExactRejectionCode() {
    JsonNodeFactory nodes = JsonNodeFactory.instance;
    Map<String, List<Supplier<Object>>> constructs = new HashMap<>();
    constructs.put("nan", List.of(() -> Double.NaN, () -> nodes.numberNode(Double.NaN), () -> List.of(Float.NaN)));
    constructs.put("positive-infinity", List.of(() -> Double.POSITIVE_INFINITY, () -> nodes.numberNode(Double.POSITIVE_INFINITY), () -> new BigDecimal("1e400")));
    constructs.put("negative-infinity", List.of(() -> Double.NEGATIVE_INFINITY, () -> nodes.numberNode(Double.NEGATIVE_INFINITY), () -> new BigInteger("-1" + "0".repeat(400))));
    constructs.put(
        "undefined-member",
        List.of(
            () -> nodes.objectNode().put("a", 1).set("b", MissingNode.getInstance()),
            () -> Map.of("a", new Object())));
    constructs.put(
        "undefined-element",
        List.of(() -> nodes.arrayNode().add(1).add(MissingNode.getInstance()), () -> Arrays.asList(1, new Object())));
    constructs.put("lone-surrogate-value", List.of(() -> "a\uD800", () -> nodes.textNode("\uD800"), () -> Map.of("\uDC00", 1)));
    constructs.put("nul-value", List.of(() -> "a\u0000b", () -> nodes.textNode("\u0000"), () -> Map.of("k\u0000", 1)));

    for (JsonNode v : list("rejectedValues")) {
      KeCanonicalJsonRejection expected = KeCanonicalJsonRejection.valueOf(v.get("code").asText());
      List<Supplier<Object>> values = constructs.get(name(v));
      assertThat(values).as("a Java construct for golden rejected value " + name(v)).isNotNull();
      for (Supplier<Object> value : values) {
        assertThat(rejectionOf(() -> KeCanonicalJson.canonicalize(value.get()))).as(name(v)).isEqualTo(expected);
        assertThat(KeCanonicalJson.isCanonicalizable(value.get())).as(name(v)).isFalse();
      }
    }
    assertThat(constructs.keySet()).hasSize(GOLDEN.get("rejectedValues").size());
  }

  @Test
  void valuesOutsideTheJsonDataModelAreRefusedNeverCoerced() {
    Map<String, Object> cyclic = new LinkedHashMap<>();
    cyclic.put("self", cyclic);
    List<Object> cyclicList = new ArrayList<>();
    cyclicList.add(cyclicList);
    ObjectNode holder = JsonNodeFactory.instance.objectNode();
    for (Object bad :
        List.of(
            cyclic,
            cyclicList,
            new POJONode(new Object()),
            JsonNodeFactory.instance.binaryNode(new byte[] {1}),
            MissingNode.getInstance(),
            Map.of(1, "non-string key"),
            new Object[] {1},
            'c',
            new java.util.concurrent.atomic.AtomicLong(1))) {
      assertThat(rejectionOf(() -> KeCanonicalJson.canonicalize(bad))).as(String.valueOf(bad.getClass())).isEqualTo(KeCanonicalJsonRejection.UNSUPPORTED_VALUE);
    }
    // a shared (non-cyclic) reference is fine
    Map<String, Object> shared = Map.of("k", 1);
    assertThat(KeCanonicalJson.canonicalize(Map.of("a", shared, "b", shared))).isEqualTo("{\"a\":{\"k\":1},\"b\":{\"k\":1}}");
    ObjectNode sharedNode = JsonNodeFactory.instance.objectNode().put("k", 1);
    assertThat(KeCanonicalJson.canonicalize(holder.set("a", sharedNode))).isEqualTo("{\"a\":{\"k\":1}}");
    // Java null is JSON null (Java has no `undefined`)
    Map<String, Object> withNull = new HashMap<>();
    withNull.put("z", null);
    withNull.put("a", Arrays.asList(null, true, false, 1L, (short) 2, (byte) 3, 4.5f, BigInteger.TEN));
    assertThat(KeCanonicalJson.canonicalize(withNull)).isEqualTo("{\"a\":[null,true,false,1,2,3,4.5,10],\"z\":null}");
  }

  @Test
  void theNestingLimitIsExactlyTheTypeScriptOne_1000ValueLevels() {
    // 1000 nested empty arrays: the innermost array sits at value depth 999 — accepted.
    String deepest = "[".repeat(1000) + "]".repeat(1000);
    assertThat(KeCanonicalJson.canonicalizeText(deepest)).isEqualTo(deepest);
    assertThat(KeCanonicalJson.canonicalizeText(" " + "[ ".repeat(1000) + "] ".repeat(1000))).isEqualTo(deepest);
    // 1001 levels → INVALID_JSON
    assertThat(rejectionOf(() -> KeCanonicalJson.canonicalizeText("[".repeat(1001) + "]".repeat(1001)))).isEqualTo(KeCanonicalJsonRejection.INVALID_JSON);
    // a scalar inside 1000 arrays is itself at depth 1000 → INVALID_JSON; inside 999 arrays → accepted
    assertThat(rejectionOf(() -> KeCanonicalJson.canonicalizeText("[".repeat(1000) + "1" + "]".repeat(1000)))).isEqualTo(KeCanonicalJsonRejection.INVALID_JSON);
    assertThat(KeCanonicalJson.canonicalizeText("[".repeat(999) + "1" + "]".repeat(999))).isEqualTo("[".repeat(999) + "1" + "]".repeat(999));
    // objects count the same way: 1000 nested objects means the innermost {} is at depth 999 — accepted; 1001 refused
    String objects1000 = "{\"a\":".repeat(999) + "{}" + "}".repeat(999);
    assertThat(KeCanonicalJson.canonicalizeText(objects1000)).isEqualTo(objects1000);
    String objects1001 = "{\"a\":".repeat(1000) + "{}" + "}".repeat(1000);
    assertThat(rejectionOf(() -> KeCanonicalJson.canonicalizeText(objects1001))).isEqualTo(KeCanonicalJsonRejection.INVALID_JSON);
    // the nesting check precedes every later defect (depth is checked before the value is even looked at)
    assertThat(rejectionOf(() -> KeCanonicalJson.canonicalizeText("[".repeat(1001) + "\"\\u0000\"" + "]".repeat(1001)))).isEqualTo(KeCanonicalJsonRejection.INVALID_JSON);
  }

  @Test
  void textDefectsAreClassifiedLikeTheTypeScriptParser() {
    Map<String, KeCanonicalJsonRejection> cases = new LinkedHashMap<>();
    cases.put("\"\\ud800\\u0000\"", KeCanonicalJsonRejection.LONE_SURROGATE); // first defect in index order wins
    cases.put("\"\\u0000\\ud800\"", KeCanonicalJsonRejection.NUL_CHARACTER);
    cases.put("{\"a\":1,\"a\":1e400}", KeCanonicalJsonRejection.DUPLICATE_KEY); // the key is checked before its value
    cases.put("[1e400,\"\\u0000\"]", KeCanonicalJsonRejection.NON_FINITE_NUMBER);
    cases.put("\"\uD800\"", KeCanonicalJsonRejection.LONE_SURROGATE); // a raw lone surrogate in the TEXT
    cases.put("-", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("1e", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("1.5e+", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("-01", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("\"\\u12\"", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("\"\\u12g4\"", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("\"abc\\", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("\"abc", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("{\"a\" 1}", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("{\"a\":1,}", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("{,}", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("[", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("[1 2]", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("truex", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("nul", KeCanonicalJsonRejection.INVALID_JSON);
    cases.put("\u00a01", KeCanonicalJsonRejection.INVALID_JSON); // NBSP is not JSON whitespace
    cases.put("\ufeff{}", KeCanonicalJsonRejection.INVALID_JSON); // nor is a BOM
    for (Map.Entry<String, KeCanonicalJsonRejection> c : cases.entrySet()) {
      assertThat(rejectionOf(() -> KeCanonicalJson.canonicalizeText(c.getKey()))).as(c.getKey()).isEqualTo(c.getValue());
    }
    assertThatThrownBy(() -> KeCanonicalJson.canonicalizeText(null)).isInstanceOf(KeCanonicalJsonException.class);
    assertThat(KeCanonicalJson.canonicalizeText("{\"__proto__\":{\"polluted\":true}}")).isEqualTo("{\"__proto__\":{\"polluted\":true}}");
    assertThat(KeCanonicalJson.canonicalizeText("\" \\/ \"")).isEqualTo("\" / \"");
  }

  // ---- bodies + content_hash -------------------------------------------------------------------------------------

  @Test
  void everyGoldenBodyCanonicalizesAndHashesExactly() {
    for (JsonNode tree : List.of(GOLDEN, GOLDEN_BIG_DECIMAL)) {
      for (JsonNode v : tree.get("bodies")) {
        JsonNode body = v.get("body");
        assertThat(body.get("kind").asText()).as(name(v)).isEqualTo(v.get("kind").asText());
        assertThat(KePublishedBodies.isPublishedArtifactBody(body)).as(name(v)).isTrue();
        assertThat(KeCanonicalJson.canonicalize(body)).as(name(v)).isEqualTo(v.get("canonical").asText());
        assertThat(KeContentHash.contentHash(body)).as(name(v)).isEqualTo(v.get("contentHash").asText());
        assertThat(KeContentHash.sha256Hex(v.get("canonical").asText())).as(name(v)).isEqualTo(v.get("contentHash").asText());
      }
    }
    assertThat(list("bodies").stream().map(v -> v.get("kind").asText()).distinct().sorted().toList())
        .containsExactly("block", "concept", "fact_node", "page");
  }

  @Test
  void everyRejectedBodyIsRefusedAndNeverHashed() {
    for (JsonNode v : list("rejectedBodies")) {
      JsonNode body = v.get("body");
      assertThat(KePublishedBodies.isPublishedArtifactBody(body)).as(name(v)).isFalse();
      assertThatThrownBy(() -> KeContentHash.contentHash(body)).as(name(v)).isInstanceOf(KeContentHash.InvalidPublishedBodyException.class);
    }
    assertThatThrownBy(() -> KeContentHash.contentHash(null)).isInstanceOf(KeContentHash.InvalidPublishedBodyException.class);
    assertThatThrownBy(() -> KeContentHash.contentHash(JsonNodeFactory.instance.textNode("concept"))).isInstanceOf(KeContentHash.InvalidPublishedBodyException.class);
  }

  @Test
  void aBodyCarryingANonCanonicalizableValueIsRefused() {
    ObjectNode body = (ObjectNode) list("bodies").stream().filter(v -> "block".equals(v.get("kind").asText())).findFirst().orElseThrow().get("body").deepCopy();
    ((ObjectNode) body.get("body")).put("note", "lone \uD800 surrogate");
    assertThat(KePublishedBodies.isPublishedArtifactBody(body)).isFalse();
    ((ObjectNode) body.get("body")).put("note", "fine");
    assertThat(KePublishedBodies.isPublishedArtifactBody(body)).isTrue();
    ((ObjectNode) body.get("body")).put("nan", Double.NaN);
    assertThat(KePublishedBodies.isPublishedArtifactBody(body)).isFalse();
  }

  // ---- identity --------------------------------------------------------------------------------------------------

  @Test
  void everyContentVersionIdentityVectorIsReproduced() {
    for (JsonNode v : list("contentVersionIdentity")) {
      KeArtifactKind kind = KeArtifactKind.fromWire(v.get("artifactKind").asText());
      String artifactId = v.get("artifactId").asText();
      long sequence = v.get("publishSequence").asLong();
      assertThat(KeContentVersionIdentity.name(kind, artifactId, sequence)).isEqualTo(v.get("name").asText());
      assertThat(KeContentVersionIdentity.id(kind, artifactId, sequence).toString()).isEqualTo(v.get("contentVersionId").asText());
      assertThat(KeContentVersionIdentity.id(kind, UUID.fromString(artifactId), sequence).toString()).isEqualTo(v.get("contentVersionId").asText());
      assertThat(KeContentVersionIdentity.id(v.get("artifactKind").asText(), artifactId, sequence).toString()).isEqualTo(v.get("contentVersionId").asText());
      assertThat(KeContentVersionIdentity.isIdFor(v.get("contentVersionId").asText(), kind, artifactId, sequence)).isTrue();
      assertThat(KeContentVersionIdentity.isIdFor(v.get("contentVersionId").asText(), kind, artifactId, sequence + 1)).isFalse();
    }
    assertThat(GOLDEN.get("rules").get("contentVersionId").asText()).startsWith("UUID.nameUUIDFromBytes(UTF-8(\"" + KeContentVersionIdentity.NAMESPACE + ":\"");
  }

  @Test
  void theIdentityInputsAreValidatedLikeTheTypeScriptSide() {
    String ok = "00000000-0000-4000-8000-0000000c0001";
    assertThatThrownBy(() -> KeContentVersionIdentity.name(KeArtifactKind.Concept, ok.toUpperCase(java.util.Locale.ROOT), 1)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> KeContentVersionIdentity.name(KeArtifactKind.Concept, ok, 0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> KeContentVersionIdentity.name(KeArtifactKind.Concept, ok, KeContentVersionIdentity.MAX_PUBLISH_SEQUENCE + 1)).isInstanceOf(IllegalArgumentException.class);
    assertThat(KeContentVersionIdentity.name(KeArtifactKind.Concept, ok, KeContentVersionIdentity.MAX_PUBLISH_SEQUENCE)).endsWith(":9007199254740991");
    assertThat(KeContentVersionIdentity.isIdFor(null, KeArtifactKind.Concept, ok, 1)).isFalse();
    assertThat(KeContentVersionIdentity.isIdFor("x", KeArtifactKind.Concept, "not-a-uuid", 1)).isFalse();
    assertThatThrownBy(() -> KeContentVersionIdentity.id("glossary_entry", ok, 1)).isInstanceOf(IllegalArgumentException.class);
  }

  // ---- number formatting properties --------------------------------------------------------------------------------

  @Test
  void numberFormattingIsShortestRoundTripOnRandomDoubles() {
    SplittableRandom random = new SplittableRandom(20261113L);
    for (int i = 0; i < 20_000; i++) {
      double d = Double.longBitsToDouble(random.nextLong());
      if (Double.isNaN(d) || Double.isInfinite(d)) {
        continue;
      }
      String text = KeEcmaNumberToString.format(d);
      assertThat(Double.parseDouble(text)).as(text).isEqualTo(d == 0.0 ? 0.0 : d);
      assertThat(text).doesNotContain("E").doesNotContain(",");
      // never more significant digits than Java's own shortest representation (JDK 19+)
      assertThat(significantDigits(text)).as(text).isLessThanOrEqualTo(significantDigits(Double.toString(Math.abs(d))));
      // canonical numbers re-canonicalize to themselves
      assertThat(KeCanonicalJson.canonicalizeText(text)).isEqualTo(text);
    }
  }

  @Test
  void numberFormattingIsLocaleIndependent() {
    java.util.Locale previous = java.util.Locale.getDefault();
    try {
      java.util.Locale.setDefault(java.util.Locale.forLanguageTag("tr-TR"));
      assertThat(KeEcmaNumberToString.format(1.5)).isEqualTo("1.5");
      assertThat(KeEcmaNumberToString.format(1e21)).isEqualTo("1e+21");
      assertThat(KeCanonicalJson.canonicalize(Map.of("I", 1, "ı", 2, "i", 3, "İ", 4))).isEqualTo("{\"I\":1,\"i\":3,\"İ\":4,\"ı\":2}");
    } finally {
      java.util.Locale.setDefault(previous);
    }
  }

  private static int significantDigits(String number) {
    String mantissa = number.toLowerCase(java.util.Locale.ROOT).split("e")[0].replace("-", "").replace(".", "");
    mantissa = mantissa.replaceFirst("^0+", "").replaceFirst("0+$", "");
    return Math.max(1, mantissa.length());
  }
}
