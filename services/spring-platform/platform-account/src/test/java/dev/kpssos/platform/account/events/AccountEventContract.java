package dev.kpssos.platform.account.events;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Schema PARITY for the V013-produced envelopes, read from the canonical Draft 2020-12 sources
 * ({@code contracts/schema/events/account-status-changed.v1.json},
 * {@code account-deletion-requested.v1.json}, {@code shared/event-envelope.v1.json},
 * {@code shared/scalars.v1.json}, {@code shared/account-standing.v1.json}). Every pattern, enum,
 * const and required list is taken FROM the schema files, never re-typed here, so a schema change
 * fails these assertions instead of silently diverging (the same discipline as
 * {@code RegistrationEventSchemaParityTest}).
 */
public final class AccountEventContract {

  private static final ObjectMapper MAPPER = new ObjectMapper();

  private AccountEventContract() {}

  static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null && !Files.isRegularFile(dir.resolve("contracts/schema/shared/scalars.v1.json"))) {
      dir = dir.getParent();
    }
    assertThat(dir).as("located the repo root").isNotNull();
    return dir;
  }

  static JsonNode schema(String relative) {
    try {
      return MAPPER.readTree(Files.readString(repoRoot().resolve(relative)));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static Pattern scalarPattern(String name) {
    return Pattern.compile(schema("contracts/schema/shared/scalars.v1.json").get("$defs").get(name).get("pattern").asText());
  }

  private static Set<String> textSet(JsonNode array) {
    Set<String> out = new HashSet<>();
    array.forEach(n -> out.add(n.asText()));
    return out;
  }

  /** The shared EventEnvelope base: required keys present, no undeclared key, scalar shapes. */
  private static void assertEnvelopeBase(JsonNode envelope) {
    JsonNode base = schema("contracts/schema/shared/event-envelope.v1.json").get("$defs").get("EventEnvelope");
    for (String required : textSet(base.get("required"))) {
      assertThat(envelope.has(required)).as("envelope requires %s", required).isTrue();
    }
    Set<String> declared = new HashSet<>();
    base.get("properties").fieldNames().forEachRemaining(declared::add);
    for (Iterator<String> it = envelope.fieldNames(); it.hasNext(); ) {
      String key = it.next();
      assertThat(declared).as("envelope key %s is declared by EventEnvelope", key).contains(key);
    }
    assertThat(scalarPattern("Uuid").matcher(envelope.get("eventId").asText()).matches()).isTrue();
    assertThat(scalarPattern("ContractVersion").matcher(envelope.get("version").asText()).matches()).isTrue();
    assertThat(OffsetDateTime.parse(envelope.get("occurredAt").asText())).isNotNull();
    assertThat(envelope.get("producer").asText()).isNotBlank();
    for (String optionalNonNullable : new String[] {"aggregateVersion", "traceparent", "tracestate"}) {
      if (envelope.has(optionalNonNullable)) {
        assertThat(envelope.get(optionalNonNullable).isNull()).as("%s present but null", optionalNonNullable).isFalse();
      }
    }
  }

  private static void assertNewProducerLineage(JsonNode envelope, JsonNode contractProps) {
    String correlation = envelope.get("correlationId").asText();
    JsonNode lineage = schema("contracts/schema/shared/scalars.v1.json").get("$defs").get("LineageId");
    assertThat(Pattern.compile(lineage.get("pattern").asText()).matcher(correlation).matches()).isTrue();
    assertThat(correlation.length()).isBetween(lineage.get("minLength").asInt(), lineage.get("maxLength").asInt());
    assertThat(envelope.has("causationId")).isTrue();
    JsonNode causation = envelope.get("causationId");
    if (!causation.isNull()) {
      assertThat(Pattern.compile(contractProps.get("causationId").get("pattern").asText()).matcher(causation.asText()).matches())
          .isTrue();
      assertThat(causation.asText()).isNotEqualTo(envelope.get("eventId").asText()).isNotEqualTo(correlation);
    }
    assertThat(envelope.get("traceId").asText()).isEqualTo(correlation);
  }

  private static JsonNode narrowing(JsonNode contract, String def) {
    return contract.get("$defs").get(def).get("allOf").get(1);
  }

  public static void assertStatusChangedParity(JsonNode envelope) {
    JsonNode contract = schema("contracts/schema/events/account-status-changed.v1.json");
    JsonNode narrowing = narrowing(contract, "AccountStatusChangedEvent");
    assertEnvelopeBase(envelope);
    for (String required : textSet(narrowing.get("required"))) {
      assertThat(envelope.has(required)).as("account.status.changed requires %s", required).isTrue();
    }
    JsonNode defs = contract.get("$defs");
    assertThat(envelope.get("type").asText()).isEqualTo(defs.get("AccountStatusChangedEventType").get("const").asText());
    assertThat(
            Pattern.compile(defs.get("AccountStatusChangedEnvelopeVersion").get("pattern").asText())
                .matcher(envelope.get("version").asText())
                .matches())
        .isTrue();
    assertThat(envelope.get("producer").asText()).isEqualTo(contract.get("x-contract").get("producer").asText());
    assertThat(envelope.get("aggregateType").asText()).isEqualTo(contract.get("x-contract").get("aggregateType").asText());
    assertThat(envelope.get("aggregateVersion").isIntegralNumber()).isTrue();
    assertThat(envelope.get("aggregateVersion").asLong()).isGreaterThanOrEqualTo(0);
    assertNewProducerLineage(envelope, narrowing.get("properties"));

    JsonNode payload = envelope.get("payload");
    for (String required : textSet(defs.get("AccountStatusChangedPayload").get("required"))) {
      assertThat(payload.has(required)).as("payload requires %s", required).isTrue();
    }
    assertThat(scalarPattern("Uuid").matcher(payload.get("userId").asText()).matches()).isTrue();
    assertThat(payload.get("userId").asText()).isEqualTo(envelope.get("aggregateId").asText());
    assertThat(textSet(defs.get("AccountStatusChange").get("enum"))).contains(payload.get("change").asText());
    JsonNode standing = schema("contracts/schema/shared/account-standing.v1.json").get("$defs").get("AccountStandingState");
    assertThat(textSet(standing.get("enum"))).contains(payload.get("standing").asText());
  }

  public static void assertDeletionRequestedParity(JsonNode envelope) {
    JsonNode contract = schema("contracts/schema/events/account-deletion-requested.v1.json");
    JsonNode narrowing = narrowing(contract, "AccountDeletionRequestedEvent");
    assertEnvelopeBase(envelope);
    for (String required : textSet(narrowing.get("required"))) {
      assertThat(envelope.has(required)).as("account.deletion_requested requires %s", required).isTrue();
    }
    JsonNode defs = contract.get("$defs");
    assertThat(envelope.get("type").asText()).isEqualTo(defs.get("AccountDeletionRequestedEventType").get("const").asText());
    assertThat(
            Pattern.compile(defs.get("AccountDeletionRequestedEnvelopeVersion").get("pattern").asText())
                .matcher(envelope.get("version").asText())
                .matches())
        .isTrue();
    assertThat(envelope.get("producer").asText()).isEqualTo(contract.get("x-contract").get("producer").asText());
    assertThat(envelope.get("aggregateType").asText()).isEqualTo(contract.get("x-contract").get("aggregateType").asText());
    assertNewProducerLineage(envelope, narrowing.get("properties"));
    JsonNode payload = envelope.get("payload");
    assertThat(payload.get("userId").asText()).isEqualTo(envelope.get("aggregateId").asText());
    Set<String> payloadKeys = new HashSet<>();
    payload.fieldNames().forEachRemaining(payloadKeys::add);
    assertThat(payloadKeys).as("no completion / purge field can masquerade as a finished deletion").containsExactly("userId");
  }

  /** V014 / W2-OWN-1 — {@code account.deletion_cancelled} parity against its canonical schema. */
  public static void assertDeletionCancelledParity(JsonNode envelope) {
    JsonNode contract = schema("contracts/schema/events/account-deletion-cancelled.v1.json");
    JsonNode narrowing = narrowing(contract, "AccountDeletionCancelledEvent");
    assertEnvelopeBase(envelope);
    for (String required : textSet(narrowing.get("required"))) {
      assertThat(envelope.has(required)).as("account.deletion_cancelled requires %s", required).isTrue();
    }
    JsonNode defs = contract.get("$defs");
    assertThat(envelope.get("type").asText()).isEqualTo(defs.get("AccountDeletionCancelledEventType").get("const").asText());
    assertThat(
            Pattern.compile(defs.get("AccountDeletionCancelledEnvelopeVersion").get("pattern").asText())
                .matcher(envelope.get("version").asText())
                .matches())
        .isTrue();
    assertThat(envelope.get("producer").asText()).isEqualTo(contract.get("x-contract").get("producer").asText());
    assertThat(envelope.get("aggregateType").asText()).isEqualTo(contract.get("x-contract").get("aggregateType").asText());
    assertThat(envelope.get("aggregateVersion").isIntegralNumber()).isTrue();
    assertNewProducerLineage(envelope, narrowing.get("properties"));
    JsonNode payload = envelope.get("payload");
    Set<String> payloadKeys = new HashSet<>();
    payload.fieldNames().forEachRemaining(payloadKeys::add);
    assertThat(payloadKeys).isEqualTo(textSet(defs.get("AccountDeletionCancelledPayload").get("required")));
    assertThat(payload.get("userId").asText()).isEqualTo(envelope.get("aggregateId").asText());
    JsonNode standing = schema("contracts/schema/shared/account-standing.v1.json").get("$defs").get("AccountStandingState");
    assertThat(textSet(standing.get("enum"))).contains(payload.get("restoredStanding").asText());
  }

  /** V014 / W2-OWN-2 — {@code account.restrictions.changed} parity against its canonical schema. */
  public static void assertRestrictionsChangedParity(JsonNode envelope) {
    JsonNode contract = schema("contracts/schema/events/account-restrictions-changed.v1.json");
    JsonNode narrowing = narrowing(contract, "AccountRestrictionsChangedEvent");
    assertEnvelopeBase(envelope);
    for (String required : textSet(narrowing.get("required"))) {
      assertThat(envelope.has(required)).as("account.restrictions.changed requires %s", required).isTrue();
    }
    JsonNode defs = contract.get("$defs");
    assertThat(envelope.get("type").asText()).isEqualTo(defs.get("AccountRestrictionsChangedEventType").get("const").asText());
    assertThat(
            Pattern.compile(defs.get("AccountRestrictionsChangedEnvelopeVersion").get("pattern").asText())
                .matcher(envelope.get("version").asText())
                .matches())
        .isTrue();
    assertThat(envelope.get("producer").asText()).isEqualTo(contract.get("x-contract").get("producer").asText());
    assertThat(envelope.get("aggregateType").asText()).isEqualTo(contract.get("x-contract").get("aggregateType").asText());
    assertThat(envelope.get("aggregateVersion").isIntegralNumber()).isTrue();
    assertNewProducerLineage(envelope, narrowing.get("properties"));
    JsonNode payload = envelope.get("payload");
    Set<String> payloadKeys = new HashSet<>();
    payload.fieldNames().forEachRemaining(payloadKeys::add);
    assertThat(payloadKeys).isEqualTo(textSet(defs.get("AccountRestrictionsChangedPayload").get("required")));
    assertThat(payload.get("userId").asText()).isEqualTo(envelope.get("aggregateId").asText());
    Set<String> vocabulary = textSet(defs.get("AccountRestriction").get("enum"));
    assertThat(vocabulary).contains(payload.get("restriction").asText());
    assertThat(textSet(defs.get("AccountRestrictionChange").get("enum"))).contains(payload.get("change").asText());
    assertThat(payload.get("restrictions").isArray()).isTrue();
    Set<String> seen = new HashSet<>();
    payload.get("restrictions").forEach(r -> {
      assertThat(vocabulary).contains(r.asText());
      assertThat(seen.add(r.asText())).as("restrictions are unique").isTrue();
    });
    assertThat(seen.contains(payload.get("restriction").asText()))
        .as("the full set reflects the change")
        .isEqualTo("set".equals(payload.get("change").asText()));
  }

  public static JsonNode parse(String json) {
    try {
      return MAPPER.readTree(json);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
