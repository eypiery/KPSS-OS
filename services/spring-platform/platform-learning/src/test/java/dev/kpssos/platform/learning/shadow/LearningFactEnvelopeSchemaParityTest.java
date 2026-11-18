package dev.kpssos.platform.learning.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.learning.shadow.LearningFactEnvelopeValidator.EventSpec;
import dev.kpssos.platform.learning.shadow.LearningFactEnvelopeValidator.Field;
import dev.kpssos.platform.learning.shadow.LearningFactEnvelopeValidator.Kind;
import dev.kpssos.platform.learning.shadow.LearningFactEnvelopeValidator.ObjectSpec;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;

/**
 * W7-F — proves the hand-written payload table of {@link LearningFactEnvelopeValidator} equals the canonical Draft
 * 2020-12 sources (WAVE7_EXECUTION_BRIEF §4 W7-F; the {@code AccountEventContract} precedent): the schema files are read
 * from {@code contracts/schema/**} by repo-relative path and their {@code required} / {@code properties} / {@code
 * additionalProperties} / {@code type} / {@code pattern} / bounds / {@code enum} / {@code if-then-else} coupling are
 * walked (across {@code $ref}s into {@code shared/}) and compared with the table, kind by kind and pattern by pattern.
 * A schema change that the validator does not follow fails here.
 */
class LearningFactEnvelopeSchemaParityTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String ID_PREFIX = "https://contracts.kpss-os.dev/schema/";
  private static final Map<String, JsonNode> FILES = new HashMap<>();

  private static JsonNode file(String relative) {
    return FILES.computeIfAbsent(
        relative,
        r -> {
          try {
            return JSON.readTree(Files.readString(W7fRepoFiles.schema(r)));
          } catch (IOException e) {
            throw new UncheckedIOException(e);
          }
        });
  }

  /** Resolves a {@code $ref} chain (local or into another schema file); returns the target node and its file. */
  private record Resolved(JsonNode node, String file) {}

  private static Resolved resolve(JsonNode node, String currentFile) {
    while (node.has("$ref")) {
      String ref = node.get("$ref").asText();
      String target;
      String pointer;
      if (ref.startsWith("#")) {
        target = currentFile;
        pointer = ref.substring(1);
      } else {
        assertThat(ref).startsWith(ID_PREFIX);
        String rest = ref.substring(ID_PREFIX.length());
        int hash = rest.indexOf('#');
        target = hash < 0 ? rest : rest.substring(0, hash);
        pointer = hash < 0 ? "" : rest.substring(hash + 1);
      }
      node = file(target).at(pointer);
      assertThat(node.isMissingNode()).as("unresolvable $ref %s", ref).isFalse();
      currentFile = target;
    }
    return new Resolved(node, currentFile);
  }

  private static Set<String> types(JsonNode node) {
    Set<String> out = new TreeSet<>();
    JsonNode t = node.get("type");
    if (t == null) {
      return out;
    }
    if (t.isArray()) {
      t.forEach(x -> out.add(x.asText()));
    } else {
      out.add(t.asText());
    }
    return out;
  }

  private static Set<String> names(JsonNode object) {
    Set<String> out = new TreeSet<>();
    for (Iterator<String> it = object.fieldNames(); it.hasNext(); ) {
      out.add(it.next());
    }
    return out;
  }

  /** The normalized assertion shape of a resolved property schema. */
  private static Map<String, Object> shape(JsonNode node, String file) {
    Map<String, Object> m = new TreeMap<>();
    m.put("type", types(node));
    for (String k : List.of("maxLength", "minimum", "maximum", "pattern", "format", "const")) {
      if (node.has(k)) {
        m.put(k, node.get(k).asText());
      }
    }
    if (node.has("enum")) {
      Set<String> values = new LinkedHashSet<>();
      node.get("enum").forEach(v -> values.add(v.asText()));
      m.put("enum", values);
    }
    if (node.has("properties") && types(node).contains("object")) {
      Map<String, Object> props = new TreeMap<>();
      node.get("properties").fields().forEachRemaining(e -> {
        Resolved r = resolve(e.getValue(), file);
        props.put(e.getKey(), shape(r.node(), r.file()));
      });
      m.put("properties", props);
      Set<String> required = new TreeSet<>();
      node.path("required").forEach(x -> required.add(x.asText()));
      m.put("required", required);
      m.put("additionalProperties", node.path("additionalProperties").asText("absent"));
    }
    return m;
  }

  private static Map<String, Object> scalar(Set<String> type, String... kv) {
    Map<String, Object> m = new TreeMap<>();
    m.put("type", new TreeSet<>(type));
    for (int i = 0; i < kv.length; i += 2) {
      m.put(kv[i], kv[i + 1]);
    }
    return m;
  }

  private static Map<String, Object> digestShape(Set<String> type, String countField) {
    Map<String, Object> m = new TreeMap<>();
    m.put("type", new TreeSet<>(type));
    Map<String, Object> props = new TreeMap<>();
    props.put("sha256", scalar(Set.of("string"), "pattern", LearningFactEnvelopeValidator.SHA256.pattern()));
    props.put(countField, scalar(Set.of("integer"), "minimum", "0"));
    m.put("properties", props);
    m.put("required", new TreeSet<>(Set.of("sha256", countField)));
    m.put("additionalProperties", "false");
    return m;
  }

  /** The shape the table's kind promises. */
  private static Map<String, Object> expected(Field f) {
    String uuid = LearningFactEnvelopeValidator.UUID_PATTERN.pattern();
    String date = LearningFactEnvelopeValidator.LEGACY_DATE.pattern();
    String ts = LearningFactEnvelopeValidator.LEGACY_TIMESTAMP.pattern();
    return switch (f.kind()) {
      case UUID -> scalar(Set.of("string"), "format", "uuid", "pattern", uuid);
      case UUID_OR_NULL -> scalar(Set.of("string", "null"), "format", "uuid", "pattern", uuid);
      case BOOLEAN -> scalar(Set.of("boolean"));
      case CODE24 -> scalar(Set.of("string"), "maxLength", "24");
      case KEY128, STRING128 -> scalar(Set.of("string"), "maxLength", "128");
      case STRING128_OR_NULL -> scalar(Set.of("string", "null"), "maxLength", "128");
      case SMALLINT -> scalar(Set.of("integer"), "minimum", "-32768", "maximum", "32767");
      case SMALLINT_OR_NULL -> scalar(Set.of("integer", "null"), "minimum", "-32768", "maximum", "32767");
      case DATE -> scalar(Set.of("string"), "pattern", date);
      case TIMESTAMP -> scalar(Set.of("string"), "pattern", ts);
      case TIMESTAMP_OR_NULL -> scalar(Set.of("string", "null"), "pattern", ts);
      case TEXT_DIGEST -> digestShape(Set.of("object"), "length");
      case TEXT_DIGEST_OR_NULL -> digestShape(Set.of("object", "null"), "length");
      case TAGS_DIGEST -> digestShape(Set.of("object"), "count");
      case ENUM -> {
        Map<String, Object> m = scalar(Set.of("string"));
        m.put("enum", new LinkedHashSet<>(f.enumValues()));
        yield m;
      }
      case OBJECT_OR_NULL -> objectShape(f.nested(), Set.of("object", "null"));
    };
  }

  private static Map<String, Object> objectShape(ObjectSpec spec, Set<String> type) {
    Map<String, Object> m = new TreeMap<>();
    m.put("type", new TreeSet<>(type));
    Map<String, Object> props = new TreeMap<>();
    Set<String> required = new TreeSet<>();
    for (Field f : spec.fields()) {
      props.put(f.name(), expected(f));
      required.add(f.name());
    }
    m.put("properties", props);
    m.put("required", required);
    m.put("additionalProperties", "false");
    return m;
  }

  @Test
  void theTableCoversExactlyTheFiveLearningFactStreamTypes() {
    assertThat(LearningFactEnvelopeValidator.PAYLOADS.keySet()).containsExactlyInAnyOrderElementsOf(ShadowCursorStore.EVENT_TYPES);
    assertThat(LearningBackboneReader.EVENT_TYPES).containsExactlyElementsOf(ShadowCursorStore.EVENT_TYPES);
  }

  @Test
  void everyPayloadEqualsItsSchemaKindByKindAndPatternByPattern() {
    for (EventSpec spec : LearningFactEnvelopeValidator.PAYLOADS.values()) {
      JsonNode root = file(spec.schemaFile());
      assertThat(root.path("x-contract").path("eventType").asText()).isEqualTo(spec.eventType());
      assertThat(root.path("x-contract").path("aggregateType").asText()).isEqualTo(LearningFactEnvelopeValidator.AGGREGATE_TYPE);
      JsonNode payloadDef = root.path("$defs").path(spec.payload().defName());
      assertThat(payloadDef.isObject()).as("%s has $defs.%s", spec.schemaFile(), spec.payload().defName()).isTrue();
      Map<String, Object> actual = shape(payloadDef, spec.schemaFile());
      Map<String, Object> expected = objectShape(spec.payload(), Set.of("object"));
      assertThat(actual).as("payload of %s", spec.eventType()).isEqualTo(expected);

      // the envelope's payload property points at this payload def
      JsonNode wave7 = root.path("$defs").path(root.path("$ref").asText().replace("#/$defs/", "")).path("allOf").get(1);
      assertThat(wave7.path("properties").path("payload").path("$ref").asText()).isEqualTo("#/$defs/" + spec.payload().defName());
      assertThat(wave7.path("properties").path("type").path("$ref").asText()).isNotEmpty();
      assertThat(resolve(wave7.path("properties").path("type"), spec.schemaFile()).node().path("const").asText()).isEqualTo(spec.eventType());
      assertThat(resolve(wave7.path("properties").path("version"), spec.schemaFile()).node().path("pattern").asText())
          .isEqualTo(LearningFactEnvelopeValidator.ENVELOPE_VERSION.pattern());

      // the coupling: <nullableProperty> is null iff <discriminator> == goneValue
      JsonNode cond = payloadDef.path("if").path("properties").path(spec.discriminator()).path("const");
      assertThat(cond.asText()).isEqualTo(spec.goneValue());
      assertThat(payloadDef.path("then").path("properties").path(spec.nullableProperty()).path("type").asText()).isEqualTo("null");
      assertThat(payloadDef.path("else").path("properties").path(spec.nullableProperty()).path("type").asText()).isEqualTo("object");
    }
  }

  @Test
  void theRequiredEnvelopeKeysAreTheBaseEnvelopePlusTheWave7Required() {
    JsonNode base = file("shared/event-envelope.v1.json").path("$defs").path("EventEnvelope");
    for (EventSpec spec : LearningFactEnvelopeValidator.PAYLOADS.values()) {
      JsonNode root = file(spec.schemaFile());
      JsonNode event = root.path("$defs").path(root.path("$ref").asText().replace("#/$defs/", ""));
      assertThat(event.path("allOf").get(0).path("$ref").asText()).endsWith("shared/event-envelope.v1.json#/$defs/EventEnvelope");
      Set<String> required = new TreeSet<>();
      base.path("required").forEach(x -> required.add(x.asText()));
      event.path("allOf").get(1).path("required").forEach(x -> required.add(x.asText()));
      assertThat(required).as(spec.eventType()).isEqualTo(new TreeSet<>(LearningFactEnvelopeValidator.REQUIRED_ENVELOPE_KEYS));
      // the bounded lineage keys use the patterns the validator checks
      JsonNode props = event.path("allOf").get(1).path("properties");
      assertThat(resolve(props.path("traceId"), spec.schemaFile()).node().path("pattern").asText())
          .isEqualTo(LearningFactEnvelopeValidator.LINEAGE_ID.pattern());
      assertThat(props.path("producer").path("pattern").asText()).isEqualTo(LearningFactEnvelopeValidator.PRODUCER.pattern());
      assertThat(props.path("causationId").path("pattern").asText()).isEqualTo(LearningFactEnvelopeValidator.LINEAGE_ID.pattern());
      assertThat(resolve(props.path("aggregateId"), spec.schemaFile()).node().path("pattern").asText())
          .isEqualTo(LearningFactEnvelopeValidator.UUID_PATTERN.pattern());
      assertThat(props.path("aggregateVersion").path("minimum").asInt()).isEqualTo(1);
    }
    // the optional W3C trace keys keep the scalars the validator checks
    JsonNode scalars = file("shared/scalars.v1.json").path("$defs");
    assertThat(scalars.path("W3CTraceparent").path("pattern").asText()).isEqualTo(LearningFactEnvelopeValidator.TRACEPARENT.pattern());
    assertThat(scalars.path("Tracestate").path("pattern").asText()).isEqualTo(LearningFactEnvelopeValidator.TRACESTATE.pattern());
    assertThat(scalars.path("Tracestate").path("maxLength").asInt()).isEqualTo(512);
  }

  @Test
  void theT22SharedDefinitionsAreTheBoundsTheValidatorChecks() {
    JsonNode defs = file("shared/learning-legacy-values.v1.json").path("$defs");
    assertThat(defs.path("LegacyCode24").path("maxLength").asInt()).isEqualTo(24);
    assertThat(defs.path("LegacyKey128").path("maxLength").asInt()).isEqualTo(128);
    assertThat(defs.path("LegacySmallint").path("minimum").asInt()).isEqualTo(Short.MIN_VALUE);
    assertThat(defs.path("LegacySmallint").path("maximum").asInt()).isEqualTo(Short.MAX_VALUE);
    assertThat(defs.path("LegacyDate").path("pattern").asText()).isEqualTo(LearningFactEnvelopeValidator.LEGACY_DATE.pattern());
    assertThat(defs.path("LegacyTimestamp").path("pattern").asText()).isEqualTo(LearningFactEnvelopeValidator.LEGACY_TIMESTAMP.pattern());
    assertThat(defs.path("LearnerLearningFactsAggregateType").path("const").asText()).isEqualTo(LearningFactEnvelopeValidator.AGGREGATE_TYPE);
    // no legacy column is a closed enum (T22 a): only the producer-defined cause / change are
    for (EventSpec spec : LearningFactEnvelopeValidator.PAYLOADS.values()) {
      for (String path : LearningFactEnvelopeValidator.paths(spec.payload(), "")) {
        Field f = field(spec.payload(), path);
        if (f.kind() == Kind.ENUM) {
          assertThat(f.name()).isIn("cause", "change");
        }
      }
    }
  }

  private static Field field(ObjectSpec spec, String path) {
    String[] parts = path.split("\\.");
    ObjectSpec current = spec;
    Field f = null;
    for (String part : parts) {
      f = current.field(part);
      current = f.nested();
    }
    return f;
  }
}
