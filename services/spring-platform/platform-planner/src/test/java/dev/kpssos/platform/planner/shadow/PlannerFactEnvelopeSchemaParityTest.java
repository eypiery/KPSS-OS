package dev.kpssos.platform.planner.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.PlannerFactCause;
import dev.kpssos.platform.planner.shadow.PlannerFactEnvelopeValidator.EventSpec;
import dev.kpssos.platform.planner.shadow.PlannerFactEnvelopeValidator.Field;
import dev.kpssos.platform.planner.shadow.PlannerFactEnvelopeValidator.Kind;
import dev.kpssos.platform.planner.shadow.PlannerFactEnvelopeValidator.ObjectSpec;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * W8-F — proves the hand-written closed payload table of {@link PlannerFactEnvelopeValidator} equal to W8-C's schema files
 * ({@code contracts/schema/events/planner-*.v1.json}, read in place): the same closed objects, the same property sets, every
 * property required, each property's shape mapped to exactly the validator's kind, and the {@code PlannerFactCause} enum
 * equal to both the schema and the generated Java type. A schema change without a validator change fails here.
 */
class PlannerFactEnvelopeSchemaParityTest {

  private static final String SMALLINT_REF = "learning-legacy-values.v1.json#/$defs/LegacySmallint";
  private static final String DATE_REF = "learning-legacy-values.v1.json#/$defs/LegacyDate";
  private static final String TIMESTAMP_REF = "learning-legacy-values.v1.json#/$defs/LegacyTimestamp";
  private static final String DIGEST_REF = "learning-legacy-values.v1.json#/$defs/TextDigest";
  private static final String DIGEST_OR_NULL_REF = "learning-legacy-values.v1.json#/$defs/TextDigestOrNull";
  private static final String UUID_REF = "scalars.v1.json#/$defs/Uuid";

  @Test
  void the_validator_table_equals_the_schema_files() {
    assertThat(PlannerFactEnvelopeValidator.PAYLOADS).hasSize(2);
    for (EventSpec spec : PlannerFactEnvelopeValidator.PAYLOADS.values()) {
      JsonNode schema = W8fRepoFiles.schema(spec.schemaFile());
      assertThat(schema.at("/x-contract/eventType").asText()).isEqualTo(spec.eventType());
      assertThat(schema.at("/x-contract/aggregateType").asText()).isEqualTo(PlannerFactEnvelopeValidator.AGGREGATE_TYPE);
      compare(schema, spec.payload(), spec.schemaFile());
    }
  }

  @Test
  void the_fact_cause_enum_equals_the_schema_and_the_generated_type() {
    JsonNode schema = W8fRepoFiles.schema("events/planner-program-day-state-changed.v1.json");
    List<String> fromSchema = new ArrayList<>();
    schema.at("/$defs/PlannerFactCause/enum").forEach(v -> fromSchema.add(v.asText()));
    assertThat(PlannerFactEnvelopeValidator.CAUSES).containsExactlyElementsOf(fromSchema);
    assertThat(Arrays.stream(PlannerFactCause.values()).map(PlannerFactCause::wireValue).toList()).containsExactlyElementsOf(fromSchema);
  }

  private void compare(JsonNode schema, ObjectSpec spec, String file) {
    JsonNode def = schema.at("/$defs/" + spec.defName());
    assertThat(def.isMissingNode()).as(file + " defines " + spec.defName()).isFalse();
    assertThat(def.path("additionalProperties").isBoolean() && !def.path("additionalProperties").asBoolean())
        .as(spec.defName() + " is closed")
        .isTrue();
    Set<String> schemaProps = new HashSet<>();
    def.path("properties").fieldNames().forEachRemaining(schemaProps::add);
    Set<String> required = new HashSet<>();
    def.path("required").forEach(r -> required.add(r.asText()));
    Set<String> specProps = new HashSet<>();
    spec.fields().forEach(f -> specProps.add(f.name()));
    assertThat(specProps).as(spec.defName() + " properties").isEqualTo(schemaProps);
    assertThat(required).as(spec.defName() + " requires every property").isEqualTo(schemaProps);
    for (Field field : spec.fields()) {
      JsonNode prop = def.path("properties").path(field.name());
      assertThat(kindOf(schema, prop, field)).as(spec.defName() + "." + field.name()).isEqualTo(field.kind());
      if (field.kind() == Kind.OBJECT_OR_NULL) {
        String ref = prop.path("$ref").asText();
        assertThat(ref).startsWith("#/$defs/");
        JsonNode nested = schema.at(ref.substring(1));
        assertThat(nested.path("type").toString()).isEqualTo("[\"object\",\"null\"]");
        assertThat(field.nested().defName()).isEqualTo(ref.substring("#/$defs/".length()));
        compare(schema, field.nested(), file);
      }
    }
  }

  private static Kind kindOf(JsonNode schema, JsonNode prop, Field field) {
    String ref = prop.path("$ref").asText("");
    if (ref.endsWith(UUID_REF)) {
      return Kind.UUID;
    }
    if (ref.endsWith(SMALLINT_REF)) {
      return Kind.SMALLINT;
    }
    if (ref.endsWith(DATE_REF)) {
      return Kind.DATE;
    }
    if (ref.endsWith(TIMESTAMP_REF)) {
      return Kind.TIMESTAMP;
    }
    if (ref.endsWith(DIGEST_REF)) {
      return Kind.TEXT_DIGEST;
    }
    if (ref.endsWith(DIGEST_OR_NULL_REF)) {
      return Kind.TEXT_DIGEST_OR_NULL;
    }
    if (ref.endsWith("#/$defs/PlannerFactCause")) {
      return Kind.ENUM;
    }
    if (ref.startsWith("#/$defs/")) {
      return Kind.OBJECT_OR_NULL;
    }
    assertThat(ref).as("an unmapped $ref").isEmpty();
    String type = prop.path("type").toString();
    switch (type) {
      case "\"boolean\"" -> {
        return Kind.BOOLEAN;
      }
      case "\"string\"" -> {
        if (prop.path("maxLength").asInt(-1) == 32 && !prop.has("pattern")) {
          return Kind.CODE32;
        }
        if ("^[0-9a-f]{64}$".equals(prop.path("pattern").asText())) {
          return Kind.SHA256;
        }
        return null;
      }
      case "[\"string\",\"null\"]" -> {
        if (prop.path("maxLength").asInt(-1) == 128 && !prop.has("pattern")) {
          return Kind.STRING128_OR_NULL;
        }
        if ("uuid".equals(prop.path("format").asText()) && prop.path("pattern").asText().equals(PlannerFactEnvelopeValidator.UUID_PATTERN.pattern())) {
          return Kind.UUID_OR_NULL;
        }
        if (prop.path("pattern").asText().equals(PlannerFactEnvelopeValidator.LEGACY_TIMESTAMP.pattern())) {
          return Kind.TIMESTAMP_OR_NULL;
        }
        return null;
      }
      case "[\"integer\",\"null\"]" -> {
        return prop.path("minimum").asLong() == Short.MIN_VALUE && prop.path("maximum").asLong() == Short.MAX_VALUE ? Kind.SMALLINT_OR_NULL : null;
      }
      case "\"integer\"" -> {
        return prop.path("minimum").asLong() == -PlannerFactEnvelopeValidator.MAX_SAFE_INTEGER
                && prop.path("maximum").asLong() == PlannerFactEnvelopeValidator.MAX_SAFE_INTEGER
            ? Kind.SAFE_INTEGER
            : null;
      }
      default -> {
        return null;
      }
    }
  }
}
