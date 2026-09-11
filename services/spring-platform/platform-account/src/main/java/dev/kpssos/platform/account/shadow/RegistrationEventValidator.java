package dev.kpssos.platform.account.shadow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.AccountRegisteredEventType;
import dev.kpssos.platform.account.shadow.RegistrationEventRejection.Reason;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Strict {@code account.registered} contract parsing against the accepted W2-A neutral
 * contract, RESOLVED: {@code events/account-registered.v1.json} ∘ {@code shared/event-envelope.v1.json}
 * ({@code EventEnvelope} + {@code EnrichedEventEnvelope}) ∘ {@code shared/scalars.v1.json}.
 * Every backbone message is validated BEFORE the handler and BEFORE any durable receipt — a
 * schema-invalid event is rejected ({@link RegistrationEventRejection}) and never reaches
 * {@code AccountStanding} (W2-D remediation — {@code W2_D_ENVELOPE_SCHEMA_VALIDATION_GAPS}).
 *
 * <p>No repository Java JSON-Schema runtime exists; this is the complete hand-equivalent.
 * Every value pattern / bound below is copied VERBATIM from the canonical schema and is
 * drift-checked by {@code RegistrationEventSchemaParityTest}. WIRE VALUES ARE NEVER
 * {@code trim()}ed / {@code strip()}ed / normalised before a schema check — a whitespace-
 * padded UUID that the {@code Uuid} pattern rejects is rejected.
 *
 * <p>Compatibility: the contract is {@code tolerant-reader}, so an unknown extra field
 * (envelope or payload) is NOT a rejection; every REQUIRED key and every value constraint IS
 * enforced. {@code causationId} is a REQUIRED KEY that MAY be null (a genuine root): the key
 * missing is a rejection, an explicit {@code null} is accepted.
 *
 * <p>Presence semantics for the OPTIONAL envelope metadata ({@code aggregateVersion},
 * {@code traceparent}, {@code tracestate}): an absent key AND an explicit JSON {@code null}
 * both mean "not supplied" and pass. The canonical new-producer serializer (the generated
 * {@code EnrichedEventEnvelope} + Jackson) emits an explicit {@code null} for every unset
 * optional field, so {@code null} ≡ absent here is required for the accepted W2-A producer's
 * own output to validate (tolerant-reader, §C12). A NON-null value must still satisfy its full
 * schema constraint.
 */
public final class RegistrationEventValidator {

  // ---- constants: VERBATIM from contracts/schema/*.json ------------------

  /** scalars.v1.json#/$defs/Uuid — {@code pattern}. */
  private static final Pattern UUID_PATTERN =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

  /** account-registered.v1.json#/$defs/AccountRegisteredEnvelopeVersion — {@code pattern} (envelope MAJOR pinned to 1). */
  private static final Pattern ENVELOPE_MAJOR_ONE = Pattern.compile("^1\\.\\d+\\.\\d+$");

  /** scalars.v1.json#/$defs/LineageId — {@code pattern}; separate {@code minLength} 1 / {@code maxLength} 64. */
  private static final Pattern LINEAGE_ID = Pattern.compile("^[A-Za-z0-9_-]+$");

  private static final int LINEAGE_MIN = 1;
  private static final int LINEAGE_MAX = 64;

  /** scalars.v1.json#/$defs/W3CTraceparent — {@code pattern} (verbatim). */
  private static final Pattern W3C_TRACEPARENT =
      Pattern.compile(
          "^(?:00-(?!0{32}-)[0-9a-f]{32}-(?!0{16}-)[0-9a-f]{16}-[0-9a-f]{2}"
              + "|(?!ff-)(?!00-)[0-9a-f]{2}-(?!0{32}-)[0-9a-f]{32}-(?!0{16}-)[0-9a-f]{16}-[0-9a-f]{2}(?:-.*)?)$");

  /** scalars.v1.json#/$defs/Tracestate — {@code pattern}; separate {@code minLength} 1 / {@code maxLength} 512. */
  private static final Pattern TRACESTATE = Pattern.compile("^[ -~]*[!-~][ -~]*$");

  private static final int TRACESTATE_MIN = 1;
  private static final int TRACESTATE_MAX = 512;

  /** The RESOLVED required key set: EventEnvelope ∪ EnrichedEventEnvelope ∪ account-registered.v1.json. */
  private static final String[] REQUIRED_KEYS = {
    "eventId", "type", "version", "occurredAt", "traceId", "producer",
    "payload", "correlationId", "causationId", "aggregateType", "aggregateId"
  };

  /** account-registered.v1.json — {@code aggregateType} is documented "Always \"account\"". */
  private static final String AGGREGATE_TYPE = "account";

  private final ObjectMapper objectMapper;

  public RegistrationEventValidator(ObjectMapper objectMapper) {
    this.objectMapper = objectMapper;
  }

  public ValidatedRegistrationEvent validate(String envelopeJson) {
    JsonNode root = parse(envelopeJson);
    requireEveryKeyPresent(root);

    requireType(root);
    requireEnvelopeMajorOne(root);
    UUID eventId = requireUuid(root, "eventId", Reason.MALFORMED_EVENT_ID);
    Instant occurredAt = requireOccurredAt(root);
    requireNonEmptyString(root, "producer");
    requireNonEmptyString(root, "traceId");
    requireAggregateType(root);

    UUID aggregateId = requireUuid(root, "aggregateId", Reason.MALFORMED_ENVELOPE);
    UUID userId = requirePayloadUserId(root);
    if (!aggregateId.equals(userId)) {
      throw reject(Reason.PAYLOAD_MISMATCH, "aggregateId and payload.userId must be the same account sub");
    }

    String correlationId = requireLineageId(root, "correlationId");
    String causationId = requireCausationId(root, eventId, correlationId);

    String traceparent = validateTraceparent(root);
    String tracestate = validateTracestate(root);
    validateAggregateVersion(root);

    return new ValidatedRegistrationEvent(eventId, userId, correlationId, causationId, occurredAt, traceparent, tracestate);
  }

  // ---- field rules -----------------------------------------------------

  private JsonNode parse(String json) {
    if (json == null || json.isEmpty()) {
      throw reject(Reason.UNPARSEABLE_JSON, "empty backbone envelope");
    }
    JsonNode node;
    try {
      node = objectMapper.readTree(json);
    } catch (Exception notJson) {
      throw reject(Reason.UNPARSEABLE_JSON, "backbone envelope is not parseable JSON");
    }
    if (node == null || !node.isObject()) {
      throw reject(Reason.MALFORMED_ENVELOPE, "backbone envelope is not a JSON object");
    }
    return node;
  }

  private void requireEveryKeyPresent(JsonNode root) {
    for (String key : REQUIRED_KEYS) {
      if (!root.has(key)) {
        Reason reason =
            switch (key) {
              case "eventId" -> Reason.MISSING_EVENT_ID;
              case "type" -> Reason.WRONG_TYPE;
              case "version" -> Reason.WRONG_VERSION;
              case "payload" -> Reason.MISSING_USER_ID;
              case "causationId" -> Reason.INVALID_CAUSATION_ID;
              case "occurredAt" -> Reason.INVALID_TIMESTAMP;
              default -> Reason.MISSING_REQUIRED_FIELD;
            };
        throw reject(reason, "envelope is missing the required key: " + key);
      }
    }
  }

  private void requireType(JsonNode root) {
    JsonNode node = root.get("type");
    if (!node.isTextual()) {
      throw reject(Reason.WRONG_TYPE, "envelope type must be a string");
    }
    try {
      AccountRegisteredEventType.fromWire(node.textValue()); // generated discriminant is the authority
    } catch (IllegalArgumentException wrong) {
      throw reject(Reason.WRONG_TYPE, "envelope type is not the registration event type");
    }
  }

  private void requireEnvelopeMajorOne(JsonNode root) {
    JsonNode node = root.get("version");
    if (!node.isTextual() || !ENVELOPE_MAJOR_ONE.matcher(node.textValue()).matches()) {
      throw reject(Reason.WRONG_VERSION, "envelope version MAJOR must be 1 (MAJOR.MINOR.PATCH)");
    }
  }

  private UUID requireUuid(JsonNode root, String field, Reason reason) {
    JsonNode node = root.get(field);
    if (!node.isTextual()) {
      throw reject(reason, field + " must be a string");
    }
    String raw = node.textValue(); // NO strip / trim
    if (!UUID_PATTERN.matcher(raw).matches()) {
      throw reject(reason, field + " is not a canonical UUID");
    }
    return UUID.fromString(raw);
  }

  private Instant requireOccurredAt(JsonNode root) {
    JsonNode node = root.get("occurredAt");
    if (!node.isTextual()) {
      throw reject(Reason.INVALID_TIMESTAMP, "occurredAt must be a string");
    }
    try {
      return OffsetDateTime.parse(node.textValue()).toInstant(); // RFC 3339 date-time (offset required)
    } catch (DateTimeParseException notRfc3339) {
      throw reject(Reason.INVALID_TIMESTAMP, "occurredAt is not an RFC 3339 date-time");
    }
  }

  private void requireNonEmptyString(JsonNode root, String field) {
    JsonNode node = root.get(field);
    if (!node.isTextual() || node.textValue().isEmpty()) {
      throw reject(Reason.MISSING_REQUIRED_FIELD, "envelope " + field + " must be a non-empty string");
    }
  }

  private void requireAggregateType(JsonNode root) {
    JsonNode node = root.get("aggregateType");
    if (!node.isTextual() || node.textValue().isEmpty()) {
      throw reject(Reason.MISSING_REQUIRED_FIELD, "aggregateType must be a non-empty string");
    }
    if (!AGGREGATE_TYPE.equals(node.textValue())) {
      throw reject(Reason.MALFORMED_ENVELOPE, "aggregateType must be \"account\" for a registration event");
    }
  }

  private UUID requirePayloadUserId(JsonNode root) {
    JsonNode payload = root.get("payload");
    if (!payload.isObject()) {
      throw reject(Reason.MISSING_USER_ID, "payload must be an object");
    }
    if (!payload.has("userId")) {
      throw reject(Reason.MISSING_USER_ID, "payload.userId is missing");
    }
    JsonNode userId = payload.get("userId");
    if (!userId.isTextual()) {
      throw reject(Reason.MISSING_USER_ID, "payload.userId must be a string");
    }
    String raw = userId.textValue(); // NO strip / trim
    if (!UUID_PATTERN.matcher(raw).matches()) {
      throw reject(Reason.INVALID_USER_UUID, "payload.userId is not a canonical UUID");
    }
    return UUID.fromString(raw);
  }

  private String requireLineageId(JsonNode root, String field) {
    JsonNode node = root.get(field);
    if (!node.isTextual()) {
      throw reject(Reason.INVALID_LINEAGE, field + " must be a string");
    }
    String value = node.textValue();
    if (value.length() < LINEAGE_MIN || value.length() > LINEAGE_MAX || !LINEAGE_ID.matcher(value).matches()) {
      throw reject(Reason.INVALID_LINEAGE, field + " must be a strict bounded LineageId (1..64 of [A-Za-z0-9_-])");
    }
    return value;
  }

  /** REQUIRED KEY, may be null. Missing key was already rejected in {@link #requireEveryKeyPresent}. */
  private String requireCausationId(JsonNode root, UUID eventId, String correlationId) {
    JsonNode node = root.get("causationId");
    if (node.isNull()) {
      return null; // explicit null — a genuine root; schema permits ["string","null"]
    }
    if (!node.isTextual()) {
      throw reject(Reason.INVALID_CAUSATION_ID, "causationId must be a string or null");
    }
    String value = node.textValue();
    if (value.length() < LINEAGE_MIN || value.length() > LINEAGE_MAX || !LINEAGE_ID.matcher(value).matches()) {
      throw reject(Reason.INVALID_CAUSATION_ID, "causationId must be a strict bounded LineageId or null");
    }
    if (value.equalsIgnoreCase(eventId.toString()) || value.equals(correlationId)) {
      throw reject(Reason.INVALID_CAUSATION_ID, "causationId must not equal eventId or correlationId (§O10)");
    }
    return value;
  }

  /** OPTIONAL (absent or explicit null ⇒ not supplied). A non-null value must match the W3C traceparent domain. */
  private String validateTraceparent(JsonNode root) {
    if (!root.has("traceparent") || root.get("traceparent").isNull()) {
      return null;
    }
    JsonNode node = root.get("traceparent");
    if (!node.isTextual() || !W3C_TRACEPARENT.matcher(node.textValue()).matches()) {
      throw reject(Reason.INVALID_TRACEPARENT, "traceparent must be a valid W3C Trace Context traceparent");
    }
    return node.textValue();
  }

  /** OPTIONAL (absent or explicit null ⇒ not supplied). A non-null value must be a 1..512 printable-ASCII tracestate (NEVER trimmed). */
  private String validateTracestate(JsonNode root) {
    if (!root.has("tracestate") || root.get("tracestate").isNull()) {
      return null;
    }
    JsonNode node = root.get("tracestate");
    if (!node.isTextual()) {
      throw reject(Reason.INVALID_TRACESTATE, "tracestate must be a string");
    }
    String value = node.textValue();
    if (value.length() < TRACESTATE_MIN || value.length() > TRACESTATE_MAX || !TRACESTATE.matcher(value).matches()) {
      throw reject(Reason.INVALID_TRACESTATE, "tracestate must be 1..512 printable-ASCII characters with a non-space");
    }
    return value;
  }

  /** OPTIONAL (absent or explicit null ⇒ not supplied). A non-null value must be a non-negative integer (§C9 aggregate_version, minimum 0). */
  private void validateAggregateVersion(JsonNode root) {
    if (!root.has("aggregateVersion") || root.get("aggregateVersion").isNull()) {
      return;
    }
    JsonNode node = root.get("aggregateVersion");
    if (!node.isIntegralNumber() || node.asLong() < 0) {
      throw reject(Reason.INVALID_AGGREGATE_VERSION, "aggregateVersion must be an integer >= 0");
    }
  }

  private static RegistrationEventRejection reject(Reason reason, String message) {
    return new RegistrationEventRejection(reason, message);
  }
}
