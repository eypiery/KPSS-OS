package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * Drift guard — every value constraint {@link RegistrationEventValidator} enforces by hand is
 * byte-identical to the canonical Draft 2020-12 schema it claims parity with
 * ({@code contracts/schema/events/account-registered.v1.json} ∘ {@code shared/event-envelope.v1.json}
 * ∘ {@code shared/scalars.v1.json}). If a schema {@code pattern} / bound / {@code required} key
 * ever moves, this test fails and the hand constant must be re-copied — the validator can never
 * silently diverge into "an incomplete hand-written approximation of the schema"
 * (W2-D remediation — {@code W2_D_ENVELOPE_SCHEMA_VALIDATION_GAPS}).
 */
class RegistrationEventSchemaParityTest {

  private static final ObjectMapper MAPPER = new ObjectMapper();

  private static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null && !Files.isRegularFile(dir.resolve("contracts/schema/shared/scalars.v1.json"))) {
      dir = dir.getParent();
    }
    assertThat(dir).as("located the repo root (a parent holding contracts/schema/shared/scalars.v1.json)").isNotNull();
    return dir;
  }

  private static JsonNode schema(String relative) throws IOException {
    return MAPPER.readTree(Files.readString(repoRoot().resolve(relative)));
  }

  private static String constPattern(String field) throws ReflectiveOperationException {
    Field f = RegistrationEventValidator.class.getDeclaredField(field);
    f.setAccessible(true);
    return ((Pattern) f.get(null)).pattern();
  }

  private static int constInt(String field) throws ReflectiveOperationException {
    Field f = RegistrationEventValidator.class.getDeclaredField(field);
    f.setAccessible(true);
    return (int) f.get(null);
  }

  private static String constString(String field) throws ReflectiveOperationException {
    Field f = RegistrationEventValidator.class.getDeclaredField(field);
    f.setAccessible(true);
    return (String) f.get(null);
  }

  @Test
  void scalarPatternsAreCopiedVerbatim() throws Exception {
    JsonNode scalars = schema("contracts/schema/shared/scalars.v1.json").get("$defs");

    assertThat(constPattern("UUID_PATTERN")).isEqualTo(scalars.get("Uuid").get("pattern").asText());
    assertThat(constPattern("LINEAGE_ID")).isEqualTo(scalars.get("LineageId").get("pattern").asText());
    assertThat(constInt("LINEAGE_MIN")).isEqualTo(scalars.get("LineageId").get("minLength").asInt());
    assertThat(constInt("LINEAGE_MAX")).isEqualTo(scalars.get("LineageId").get("maxLength").asInt());
    assertThat(constPattern("W3C_TRACEPARENT")).isEqualTo(scalars.get("W3CTraceparent").get("pattern").asText());
    assertThat(constPattern("TRACESTATE")).isEqualTo(scalars.get("Tracestate").get("pattern").asText());
    assertThat(constInt("TRACESTATE_MIN")).isEqualTo(scalars.get("Tracestate").get("minLength").asInt());
    assertThat(constInt("TRACESTATE_MAX")).isEqualTo(scalars.get("Tracestate").get("maxLength").asInt());
  }

  @Test
  void envelopeMajorAndAggregateTypeMatchTheRegistrationContract() throws Exception {
    JsonNode contract = schema("contracts/schema/events/account-registered.v1.json");

    assertThat(constPattern("ENVELOPE_MAJOR_ONE"))
        .isEqualTo(contract.get("$defs").get("AccountRegisteredEnvelopeVersion").get("pattern").asText());
    assertThat(constString("AGGREGATE_TYPE"))
        .isEqualTo(contract.get("x-contract").get("aggregateType").asText());
  }

  @Test
  void causationIdBoundsMatchTheRegistrationContract() throws Exception {
    JsonNode causationId =
        schema("contracts/schema/events/account-registered.v1.json")
            .get("$defs")
            .get("AccountRegisteredEvent")
            .get("allOf")
            .get(1)
            .get("properties")
            .get("causationId");

    assertThat(causationId.get("pattern").asText()).isEqualTo(constPattern("LINEAGE_ID"));
    assertThat(causationId.get("minLength").asInt()).isEqualTo(constInt("LINEAGE_MIN"));
    assertThat(causationId.get("maxLength").asInt()).isEqualTo(constInt("LINEAGE_MAX"));
    assertThat(causationId.get("type").toString()).isEqualTo("[\"string\",\"null\"]");
  }

  @Test
  void theRequiredKeySetIsTheResolvedUnionOfEnvelopeAndRegistrationRequired() throws Exception {
    Set<String> resolved = new TreeSet<>();
    schema("contracts/schema/shared/event-envelope.v1.json")
        .get("$defs")
        .get("EventEnvelope")
        .get("required")
        .forEach(n -> resolved.add(n.asText()));
    schema("contracts/schema/events/account-registered.v1.json")
        .get("$defs")
        .get("AccountRegisteredEvent")
        .get("allOf")
        .get(1)
        .get("required")
        .forEach(n -> resolved.add(n.asText()));

    Field f = RegistrationEventValidator.class.getDeclaredField("REQUIRED_KEYS");
    f.setAccessible(true);
    Set<String> validatorKeys = new LinkedHashSet<>(java.util.Arrays.asList((String[]) f.get(null)));

    assertThat(new TreeSet<>(validatorKeys)).isEqualTo(resolved);
  }

  @Test
  void aggregateVersionIsOptionalAndNonNegativeIntegerInTheContract() throws Exception {
    JsonNode aggregateVersion =
        schema("contracts/schema/shared/event-envelope.v1.json")
            .get("$defs")
            .get("EventEnvelope")
            .get("properties")
            .get("aggregateVersion");

    assertThat(aggregateVersion.get("type").asText()).isEqualTo("integer");
    assertThat(aggregateVersion.get("minimum").asInt()).isEqualTo(0);
    // not present in EITHER required array -> the validator treats it as optional
    schema("contracts/schema/events/account-registered.v1.json")
        .get("$defs")
        .get("AccountRegisteredEvent")
        .get("allOf")
        .get(1)
        .get("required")
        .forEach(n -> assertThat(n.asText()).isNotEqualTo("aggregateVersion"));
  }
}
