package dev.kpssos.platform.account.shadow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.AccountRegisteredEventType;
import dev.kpssos.platform.account.shadow.RegistrationEventRejection.Reason;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Strict {@code account.registered} contract parsing against the accepted W2-A contract
 * ({@code contracts/schema/events/account-registered.v1.json}) and the generated neutral
 * discriminant {@link AccountRegisteredEventType}. Every backbone message is validated BEFORE
 * the handler runs — a malformed / wrong-type (any type other than the registration one) /
 * wrong-version / inconsistent event is rejected ({@link RegistrationEventRejection}) and
 * never reaches {@code AccountStanding}.
 *
 * <p>The contract is {@code tolerant-reader} (x-contract.compatibility) so an unknown extra
 * field is NOT a rejection; every REQUIRED field and every value pattern IS enforced.
 */
public final class RegistrationEventValidator {

  /** Envelope MAJOR pinned to the contract's x-contract.version (1). */
  private static final Pattern ENVELOPE_VERSION = Pattern.compile("^1\\.\\d+\\.\\d+$");

  /** §O10 strict LineageId (also the contract's correlationId / causationId pattern + bound). */
  private static final Pattern LINEAGE_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

  private static final Pattern CANONICAL_UUID =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

  private static final String AGGREGATE_TYPE = "account";

  private final ObjectMapper objectMapper;

  public RegistrationEventValidator(ObjectMapper objectMapper) {
    this.objectMapper = objectMapper;
  }

  public ValidatedRegistrationEvent validate(String envelopeJson) {
    JsonNode root = parse(envelopeJson);

    requireType(root);
    requireEnvelopeVersion(root);
    UUID eventId = requireEventId(root);
    Instant occurredAt = requireOccurredAt(root);
    requireNonBlank(root, "producer", Reason.MALFORMED_ENVELOPE);
    requireNonBlank(root, "traceId", Reason.MALFORMED_ENVELOPE);
    requireAggregateType(root);

    UUID aggregateId = requireCanonicalUuid(text(root, "aggregateId"), Reason.MALFORMED_ENVELOPE, "aggregateId");
    UUID userId = requirePayloadUserId(root);
    if (!aggregateId.equals(userId)) {
      throw reject(Reason.PAYLOAD_MISMATCH, "aggregateId and payload.userId must be the same account sub");
    }

    String correlationId = text(root, "correlationId");
    if (correlationId == null || !LINEAGE_ID.matcher(correlationId).matches()) {
      throw reject(Reason.INVALID_LINEAGE, "correlationId must be a strict bounded LineageId");
    }
    String causationId = root.hasNonNull("causationId") ? root.get("causationId").asText() : null;
    if (causationId != null) {
      if (!LINEAGE_ID.matcher(causationId).matches()
          || causationId.equals(eventId.toString())
          || causationId.equals(correlationId)) {
        throw reject(Reason.INVALID_LINEAGE, "causationId must be a strict LineageId, not equal to eventId or correlationId");
      }
    }

    String traceparent = text(root, "traceparent");
    String tracestate = text(root, "tracestate");
    return new ValidatedRegistrationEvent(eventId, userId, correlationId, causationId, occurredAt, traceparent, tracestate);
  }

  // ---- field rules --------------------------------------------------------

  private JsonNode parse(String json) {
    if (json == null || json.isBlank()) {
      throw reject(Reason.UNPARSEABLE_JSON, "empty backbone envelope");
    }
    try {
      JsonNode node = objectMapper.readTree(json);
      if (node == null || !node.isObject()) {
        throw reject(Reason.MALFORMED_ENVELOPE, "backbone envelope is not a JSON object");
      }
      return node;
    } catch (RegistrationEventRejection rejection) {
      throw rejection;
    } catch (Exception notJson) {
      throw reject(Reason.UNPARSEABLE_JSON, "backbone envelope is not parseable JSON");
    }
  }

  private void requireType(JsonNode root) {
    String type = text(root, "type");
    if (type == null) {
      throw reject(Reason.WRONG_TYPE, "envelope type is missing");
    }
    try {
      AccountRegisteredEventType.fromWire(type); // the generated discriminant is the authority
    } catch (IllegalArgumentException wrong) {
      throw reject(Reason.WRONG_TYPE, "envelope type is not account.registered");
    }
  }

  private void requireEnvelopeVersion(JsonNode root) {
    String version = text(root, "version");
    if (version == null || !ENVELOPE_VERSION.matcher(version).matches()) {
      throw reject(Reason.WRONG_VERSION, "envelope version MAJOR must be 1 (MAJOR.MINOR.PATCH)");
    }
  }

  private UUID requireEventId(JsonNode root) {
    String raw = text(root, "eventId");
    if (raw == null) {
      throw reject(Reason.MISSING_EVENT_ID, "envelope eventId is missing");
    }
    return requireCanonicalUuid(raw, Reason.MALFORMED_EVENT_ID, "eventId");
  }

  private Instant requireOccurredAt(JsonNode root) {
    String raw = text(root, "occurredAt");
    if (raw == null) {
      throw reject(Reason.INVALID_TIMESTAMP, "envelope occurredAt is missing");
    }
    try {
      return Instant.parse(raw);
    } catch (DateTimeParseException notIso) {
      throw reject(Reason.INVALID_TIMESTAMP, "envelope occurredAt is not ISO-8601 UTC");
    }
  }

  private void requireAggregateType(JsonNode root) {
    if (!AGGREGATE_TYPE.equals(text(root, "aggregateType"))) {
      throw reject(Reason.MALFORMED_ENVELOPE, "aggregateType must be \"account\"");
    }
  }

  private UUID requirePayloadUserId(JsonNode root) {
    JsonNode payload = root.get("payload");
    if (payload == null || !payload.isObject()) {
      throw reject(Reason.MISSING_USER_ID, "payload is missing or not an object");
    }
    JsonNode userId = payload.get("userId");
    if (userId == null || userId.isNull() || !userId.isTextual() || userId.asText().isBlank()) {
      throw reject(Reason.MISSING_USER_ID, "payload.userId is missing");
    }
    return requireCanonicalUuid(userId.asText(), Reason.INVALID_USER_UUID, "payload.userId");
  }

  private void requireNonBlank(JsonNode root, String field, Reason reason) {
    if (text(root, field) == null) {
      throw reject(reason, "envelope " + field + " is required");
    }
  }

  private static UUID requireCanonicalUuid(String raw, Reason reason, String field) {
    if (raw == null || !CANONICAL_UUID.matcher(raw.strip()).matches()) {
      throw reject(reason, field + " is not a canonical UUID");
    }
    try {
      return UUID.fromString(raw.strip().toLowerCase());
    } catch (IllegalArgumentException notUuid) {
      throw reject(reason, field + " is not a canonical UUID");
    }
  }

  private static String text(JsonNode root, String field) {
    JsonNode node = root.get(field);
    if (node == null || node.isNull() || !node.isTextual()) {
      return null;
    }
    String value = node.asText();
    return value.isBlank() ? null : value;
  }

  private static RegistrationEventRejection reject(Reason reason, String message) {
    return new RegistrationEventRejection(reason, message);
  }
}
