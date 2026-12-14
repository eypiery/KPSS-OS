package dev.kpssos.platform.assessment.pinning;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The fields of one {@code question_bank.question_version.published} v1 envelope (contract {@code
 * events/question-bank-question-version-published.v1.json}) that pinning needs: the version identity and its content
 * hash. The event carries no answer key and no content; the pinned copy is DERIVED from the Question Bank in-process
 * (decision D-W9-2) and only checked against these fields.
 *
 * <p>Parsing is fail closed ({@link InvalidPinningEventException}): the type, the envelope MAJOR, the aggregate, the
 * lowercase UUIDs, the publish sequence and the hash format are all checked, and the envelope {@code eventId} must be the
 * backbone row's own {@code event_id}.
 */
public record PublishedQuestionEvent(String eventId, UUID questionVersionId, UUID questionId, int publishSequence, String contentHash) {

  public static final String EVENT_TYPE = "question_bank.question_version.published";
  public static final String AGGREGATE_TYPE = "question_bank_question";

  private static final Pattern LOWER_UUID = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
  private static final Pattern SHA256_HEX = Pattern.compile("^[0-9a-f]{64}$");
  private static final Pattern VERSION_V1 = Pattern.compile("^1\\.\\d+\\.\\d+$");

  public PublishedQuestionEvent {
    Objects.requireNonNull(eventId, "eventId");
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(questionId, "questionId");
    Objects.requireNonNull(contentHash, "contentHash");
    if (publishSequence < 1) throw new IllegalArgumentException("publishSequence must be >= 1");
    if (!SHA256_HEX.matcher(contentHash).matches()) throw new IllegalArgumentException("contentHash must be 64 lowercase hex");
  }

  /** Parses the backbone row {@code message}. */
  public static PublishedQuestionEvent parse(PinningBackboneMessage message, ObjectMapper json) {
    Objects.requireNonNull(message, "message");
    Objects.requireNonNull(json, "json");
    if (!EVENT_TYPE.equals(message.eventType())) {
      throw new InvalidPinningEventException("the backbone row is not a " + EVENT_TYPE + " row");
    }
    JsonNode envelope;
    try {
      envelope = json.readTree(message.envelopeJson());
    } catch (Exception e) {
      throw new InvalidPinningEventException("the envelope is not JSON");
    }
    if (envelope == null || !envelope.isObject()) throw new InvalidPinningEventException("the envelope is not a JSON object");
    if (!EVENT_TYPE.equals(text(envelope, "type"))) throw new InvalidPinningEventException("the envelope type is not " + EVENT_TYPE);
    String version = text(envelope, "version");
    if (version == null || !VERSION_V1.matcher(version).matches()) {
      throw new InvalidPinningEventException("the envelope version is not a v1 version");
    }
    if (!AGGREGATE_TYPE.equals(text(envelope, "aggregateType"))) {
      throw new InvalidPinningEventException("the envelope aggregate type is not " + AGGREGATE_TYPE);
    }
    String eventId = text(envelope, "eventId");
    if (eventId == null || !eventId.equalsIgnoreCase(message.eventId())) {
      throw new InvalidPinningEventException("the envelope eventId is not the backbone row event_id");
    }
    JsonNode payload = envelope.get("payload");
    if (payload == null || !payload.isObject()) throw new InvalidPinningEventException("the envelope has no payload object");
    UUID questionVersionId = lowerUuid(payload, "questionVersionId");
    UUID questionId = lowerUuid(payload, "questionId");
    String aggregateId = text(envelope, "aggregateId");
    if (!questionId.toString().equals(aggregateId)) {
      throw new InvalidPinningEventException("the envelope aggregateId is not payload.questionId");
    }
    JsonNode sequence = payload.get("publishSequence");
    if (sequence == null || !sequence.isIntegralNumber() || !sequence.canConvertToInt() || sequence.intValue() < 1) {
      throw new InvalidPinningEventException("payload.publishSequence is not a positive integer");
    }
    JsonNode aggregateVersion = envelope.get("aggregateVersion");
    if (aggregateVersion == null || !aggregateVersion.isIntegralNumber() || aggregateVersion.longValue() != sequence.longValue()) {
      throw new InvalidPinningEventException("the envelope aggregateVersion is not payload.publishSequence");
    }
    String contentHash = text(payload, "contentHash");
    if (contentHash == null || !SHA256_HEX.matcher(contentHash).matches()) {
      throw new InvalidPinningEventException("payload.contentHash is not 64 lowercase hex");
    }
    return new PublishedQuestionEvent(message.eventId(), questionVersionId, questionId, sequence.intValue(), contentHash);
  }

  private static String text(JsonNode node, String field) {
    JsonNode v = node.get(field);
    return v != null && v.isTextual() ? v.asText() : null;
  }

  private static UUID lowerUuid(JsonNode node, String field) {
    String v = text(node, field);
    if (v == null || !LOWER_UUID.matcher(v).matches()) {
      throw new InvalidPinningEventException("payload." + field + " is not a lowercase UUID");
    }
    return UUID.fromString(v);
  }
}
