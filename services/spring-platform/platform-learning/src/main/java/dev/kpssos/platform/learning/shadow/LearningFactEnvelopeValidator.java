package dev.kpssos.platform.learning.shadow;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.module.SimpleModule;
import dev.kpssos.contracts.generated.SrItemStateChangedPayload;
import dev.kpssos.contracts.generated.SrReviewRecordedChange;
import dev.kpssos.contracts.generated.SrReviewRecordedPayload;
import dev.kpssos.contracts.generated.StudySessionStateChangedPayload;
import dev.kpssos.contracts.generated.TopicProgressChangedCause;
import dev.kpssos.contracts.generated.TopicProgressChangedPayload;
import dev.kpssos.contracts.generated.WrongAnswerChangedPayload;
import dev.kpssos.platform.learning.application.LearningFact;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Validates one backbone row as a {@code learning_fact_stream} fact (WAVE7_EXECUTION_BRIEF §4 W7-F, the WAVE6 §4 W6-S
 * method — no JSON-Schema library):
 *
 * <ol>
 *   <li>a hand-written walk of the CLOSED payload against {@link #PAYLOADS} — every property the schema lists as {@code
 *       required} present (nullable ones may be {@code null}), no unknown property at any depth, and the T22 bounds:
 *       {@code LegacyCode24} at most 24 code points, {@code LegacyKey128} at most 128, {@code LegacySmallint} in
 *       -32 768..32 767, {@code LegacyDate} / {@code LegacyTimestamp} by pattern or {@code "UNREPRESENTABLE"}, {@code
 *       TextDigest.sha256} {@code ^[0-9a-f]{64}$}, plus the {@code state}/{@code deleted} and {@code review}/{@code
 *       change} coupling. No enum is closed for a legacy column, so an open code or an {@code UNREPRESENTABLE} date never
 *       fails validation;
 *   <li>Jackson deserialization of the payload into C's generated type on a dedicated {@link ObjectMapper} with {@code
 *       FAIL_ON_UNKNOWN_PROPERTIES} (and {@code FAIL_ON_NULL_FOR_PRIMITIVES}) enabled;
 *   <li>the envelope's identity: {@code eventId} = the backbone row id, {@code type} = the backbone row type, {@code
 *       aggregateType} {@code learner_learning_facts}, {@code aggregateId} = {@code payload.userId}, {@code
 *       aggregateVersion} at least 1, the bounded lineage keys. The ENVELOPE stays a tolerant reader (the schemas keep it
 *       open on top of {@code EventEnvelope}); only the payload and its nested objects are closed.
 * </ol>
 *
 * The table is proven equal to {@code contracts/schema/**} by {@code LearningFactEnvelopeSchemaParityTest}, which walks
 * the schema files by repo-relative path. An invalid envelope raises {@link InvalidLearningEnvelopeException}, whose
 * message names a fixed category and a field path, never a value.
 */
public final class LearningFactEnvelopeValidator {

  /** The {@code aggregateType} of the one Wave 7 per-learner stream (T4). */
  public static final String AGGREGATE_TYPE = "learner_learning_facts";

  public static final String TOPIC_PROGRESS_CHANGED = "topic.progress.changed";
  public static final String WRONG_ANSWER_CHANGED = "wrong.answer.changed";
  public static final String SR_REVIEW_RECORDED = "sr.review.recorded";
  public static final String STUDY_SESSION_STATE_CHANGED = "study.session.state.changed";
  public static final String SR_ITEM_STATE_CHANGED = "sr.item.state.changed";

  /** The value kinds of the closed payload table (each maps to one schema shape, see the parity test). */
  public enum Kind {
    /** {@code scalars.v1.json#/$defs/Uuid}. */
    UUID,
    /** Inline {@code type: [string, null]}, {@code format: uuid} + the Uuid pattern. */
    UUID_OR_NULL,
    /** {@code type: boolean}. */
    BOOLEAN,
    /** {@code LegacyCode24}: string, at most 24 code points (empty allowed). */
    CODE24,
    /** {@code LegacyKey128}: string, at most 128 code points. */
    KEY128,
    /** Inline {@code type: string, maxLength: 128}. */
    STRING128,
    /** Inline {@code type: [string, null], maxLength: 128}. */
    STRING128_OR_NULL,
    /** {@code LegacySmallint}. */
    SMALLINT,
    /** Inline {@code type: [integer, null]}, -32 768..32 767. */
    SMALLINT_OR_NULL,
    /** {@code LegacyDate}. */
    DATE,
    /** {@code LegacyTimestamp}. */
    TIMESTAMP,
    /** Inline {@code type: [string, null]} + the LegacyTimestamp pattern. */
    TIMESTAMP_OR_NULL,
    /** {@code TextDigest}: closed {@code {sha256, length}}. */
    TEXT_DIGEST,
    /** {@code TextDigestOrNull}. */
    TEXT_DIGEST_OR_NULL,
    /** {@code TagsDigest}: closed {@code {sha256, count}}. */
    TAGS_DIGEST,
    /** A local closed enum ({@code cause}, {@code change}). */
    ENUM,
    /** A local closed nested object that is {@code null} or an object ({@code state}, {@code review}). */
    OBJECT_OR_NULL
  }

  /** One payload property: name, kind, and (for {@link Kind#ENUM}) its values or (for {@link Kind#OBJECT_OR_NULL}) its spec. */
  public record Field(String name, Kind kind, List<String> enumValues, ObjectSpec nested) {
    public Field {
      Objects.requireNonNull(name, "name");
      Objects.requireNonNull(kind, "kind");
      enumValues = enumValues == null ? List.of() : List.copyOf(enumValues);
    }

    static Field of(String name, Kind kind) {
      return new Field(name, kind, null, null);
    }

    static Field enumOf(String name, String... values) {
      return new Field(name, Kind.ENUM, List.of(values), null);
    }

    static Field object(String name, ObjectSpec nested) {
      return new Field(name, Kind.OBJECT_OR_NULL, null, Objects.requireNonNull(nested, "nested"));
    }
  }

  /**
   * A closed object of the schema: its {@code $defs} name and its properties, ALL of which are required (every Wave 7
   * payload object lists every property as required; nullability is per kind).
   */
  public record ObjectSpec(String defName, List<Field> fields) {
    public ObjectSpec {
      Objects.requireNonNull(defName, "defName");
      fields = List.copyOf(fields);
    }

    public Field field(String name) {
      for (Field f : fields) {
        if (f.name().equals(name)) {
          return f;
        }
      }
      return null;
    }
  }

  /**
   * One event type's contract: the schema file, the payload spec, and the coupling (the {@code state} / {@code review}
   * property that is {@code null} iff the discriminator says the row is gone).
   */
  public record EventSpec(String eventType, String schemaFile, ObjectSpec payload, String nullableProperty, String discriminator, String goneValue) {}

  private static final ObjectSpec TOPIC_PROGRESS_STATE =
      new ObjectSpec(
          "TopicProgressFactState",
          List.of(
              Field.of("isCompleted", Kind.BOOLEAN),
              Field.of("masteryScore", Kind.SMALLINT),
              Field.of("masteryComponents", Kind.TEXT_DIGEST_OR_NULL),
              Field.of("masteryCalculatedAt", Kind.TIMESTAMP_OR_NULL),
              Field.of("createdAt", Kind.TIMESTAMP),
              Field.of("updatedAt", Kind.TIMESTAMP)));

  private static final ObjectSpec WRONG_ANSWER_STATE =
      new ObjectSpec(
          "WrongAnswerFactState",
          List.of(
              Field.of("subjectId", Kind.KEY128),
              Field.of("topicId", Kind.KEY128),
              Field.of("source", Kind.TEXT_DIGEST_OR_NULL),
              Field.of("difficulty", Kind.CODE24),
              Field.of("mistakeReason", Kind.STRING128),
              Field.of("correctReasoning", Kind.TEXT_DIGEST),
              Field.of("tags", Kind.TAGS_DIGEST),
              Field.of("status", Kind.CODE24),
              Field.of("consecutiveCorrect", Kind.SMALLINT),
              Field.of("examId", Kind.UUID_OR_NULL),
              Field.of("hasPhoto", Kind.BOOLEAN),
              Field.of("createdAt", Kind.TIMESTAMP),
              Field.of("updatedAt", Kind.TIMESTAMP)));

  private static final ObjectSpec SR_REVIEW =
      new ObjectSpec(
          "SrReviewFactReview",
          List.of(
              Field.of("result", Kind.CODE24),
              Field.of("stepBefore", Kind.SMALLINT),
              Field.of("stepAfter", Kind.SMALLINT),
              Field.of("reviewedAt", Kind.TIMESTAMP)));

  private static final ObjectSpec STUDY_SESSION_STATE =
      new ObjectSpec(
          "StudySessionFactState",
          List.of(
              Field.of("date", Kind.DATE),
              Field.of("subjectId", Kind.KEY128),
              Field.of("topicId", Kind.KEY128),
              Field.of("taskId", Kind.UUID_OR_NULL),
              Field.of("questionCount", Kind.SMALLINT),
              Field.of("correct", Kind.SMALLINT),
              Field.of("wrong", Kind.SMALLINT),
              Field.of("blank", Kind.SMALLINT),
              Field.of("durationMin", Kind.SMALLINT_OR_NULL),
              Field.of("source", Kind.TEXT_DIGEST_OR_NULL),
              Field.of("createdAt", Kind.TIMESTAMP)));

  private static final ObjectSpec SR_ITEM_STATE =
      new ObjectSpec(
          "SrItemFactState",
          List.of(
              Field.of("refType", Kind.CODE24),
              Field.of("topicId", Kind.STRING128_OR_NULL),
              Field.of("wrongAnswerId", Kind.UUID_OR_NULL),
              Field.of("currentStep", Kind.SMALLINT),
              Field.of("nextReviewDate", Kind.DATE),
              Field.of("status", Kind.CODE24),
              Field.of("lapseCount", Kind.SMALLINT),
              Field.of("createdAt", Kind.TIMESTAMP),
              Field.of("updatedAt", Kind.TIMESTAMP)));

  /** The five payload contracts, keyed by event type (closed; proven against the schema files). */
  public static final Map<String, EventSpec> PAYLOADS = payloads();

  private static Map<String, EventSpec> payloads() {
    Map<String, EventSpec> m = new LinkedHashMap<>();
    m.put(
        TOPIC_PROGRESS_CHANGED,
        new EventSpec(
            TOPIC_PROGRESS_CHANGED,
            "events/topic-progress-changed.v1.json",
            new ObjectSpec(
                "TopicProgressChangedPayload",
                List.of(
                    Field.of("userId", Kind.UUID),
                    Field.of("topicKey", Kind.KEY128),
                    Field.of("deleted", Kind.BOOLEAN),
                    Field.enumOf("cause", "topic_completed", "mastery_updated", "cron_mastery", "import_backup"),
                    Field.object("state", TOPIC_PROGRESS_STATE))),
            "state",
            "deleted",
            "true"));
    m.put(
        WRONG_ANSWER_CHANGED,
        new EventSpec(
            WRONG_ANSWER_CHANGED,
            "events/wrong-answer-changed.v1.json",
            new ObjectSpec(
                "WrongAnswerChangedPayload",
                List.of(
                    Field.of("userId", Kind.UUID),
                    Field.of("wrongAnswerId", Kind.UUID),
                    Field.of("deleted", Kind.BOOLEAN),
                    Field.object("state", WRONG_ANSWER_STATE))),
            "state",
            "deleted",
            "true"));
    m.put(
        SR_REVIEW_RECORDED,
        new EventSpec(
            SR_REVIEW_RECORDED,
            "events/sr-review-recorded.v1.json",
            new ObjectSpec(
                "SrReviewRecordedPayload",
                List.of(
                    Field.of("userId", Kind.UUID),
                    Field.of("srReviewId", Kind.UUID),
                    Field.of("reviewItemId", Kind.UUID),
                    Field.enumOf("change", "recorded", "removed"),
                    Field.object("review", SR_REVIEW))),
            "review",
            "change",
            "removed"));
    m.put(
        STUDY_SESSION_STATE_CHANGED,
        new EventSpec(
            STUDY_SESSION_STATE_CHANGED,
            "events/study-session-state-changed.v1.json",
            new ObjectSpec(
                "StudySessionStateChangedPayload",
                List.of(
                    Field.of("userId", Kind.UUID),
                    Field.of("studySessionId", Kind.UUID),
                    Field.of("deleted", Kind.BOOLEAN),
                    Field.object("state", STUDY_SESSION_STATE))),
            "state",
            "deleted",
            "true"));
    m.put(
        SR_ITEM_STATE_CHANGED,
        new EventSpec(
            SR_ITEM_STATE_CHANGED,
            "events/sr-item-state-changed.v1.json",
            new ObjectSpec(
                "SrItemStateChangedPayload",
                List.of(
                    Field.of("userId", Kind.UUID),
                    Field.of("reviewItemId", Kind.UUID),
                    Field.of("deleted", Kind.BOOLEAN),
                    Field.object("state", SR_ITEM_STATE))),
            "state",
            "deleted",
            "true"));
    return java.util.Collections.unmodifiableMap(m);
  }

  /** The envelope keys every Wave 7 fact carries (the schema's {@code EventEnvelope} + Wave 7 {@code required}). */
  public static final Set<String> REQUIRED_ENVELOPE_KEYS =
      Set.of(
          "eventId",
          "type",
          "version",
          "occurredAt",
          "traceId",
          "producer",
          "payload",
          "correlationId",
          "causationId",
          "aggregateType",
          "aggregateId",
          "aggregateVersion");

  static final Pattern UUID_PATTERN = Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
  static final Pattern SHA256 = Pattern.compile("^[0-9a-f]{64}$");
  static final Pattern LEGACY_DATE = Pattern.compile("^(?:\\d{4}-\\d{2}-\\d{2}|UNREPRESENTABLE)$");
  static final Pattern LEGACY_TIMESTAMP = Pattern.compile("^(?:\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z|UNREPRESENTABLE)$");
  static final Pattern LINEAGE_ID = Pattern.compile("^[A-Za-z0-9_-]+$");
  static final Pattern PRODUCER = Pattern.compile("^[a-z][a-z0-9-]*$");
  static final Pattern ENVELOPE_VERSION = Pattern.compile("^1\\.\\d+\\.\\d+$");
  static final Pattern TRACEPARENT =
      Pattern.compile(
          "^(?:00-(?!0{32}-)[0-9a-f]{32}-(?!0{16}-)[0-9a-f]{16}-[0-9a-f]{2}|(?!ff-)(?!00-)[0-9a-f]{2}-(?!0{32}-)[0-9a-f]{32}-(?!0{16}-)[0-9a-f]{16}-[0-9a-f]{2}(?:-.*)?)$");
  static final Pattern TRACESTATE = Pattern.compile("^[ -~]*[!-~][ -~]*$");
  static final Pattern NON_BLANK = Pattern.compile("\\S");

  private static final ObjectMapper TREE = new ObjectMapper();

  /** The dedicated strict mapper (never the shared application mapper). */
  private static final ObjectMapper STRICT =
      new ObjectMapper()
          .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
          .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
          .enable(DeserializationFeature.FAIL_ON_NUMBERS_FOR_ENUMS)
          .registerModule(wireEnums());

  /**
   * Validates one backbone row.
   *
   * @param message the raw row
   * @return the validated fact
   * @throws InvalidLearningEnvelopeException when the row is not a valid fact (fixed category, no values)
   */
  public LearningFact validate(LearningBackboneMessage message) {
    Objects.requireNonNull(message, "message");
    JsonNode envelope;
    try {
      envelope = TREE.readTree(message.envelopeJson() == null ? "" : message.envelopeJson());
    } catch (IOException | RuntimeException e) {
      throw new InvalidLearningEnvelopeException("the envelope is not JSON");
    }
    if (envelope == null || !envelope.isObject()) {
      throw new InvalidLearningEnvelopeException("the envelope is not a JSON object");
    }
    for (String key : REQUIRED_ENVELOPE_KEYS) {
      if (!envelope.has(key)) {
        throw new InvalidLearningEnvelopeException("missing required envelope key " + key);
      }
    }
    String type = text(envelope, "type", "envelope.type");
    EventSpec spec = PAYLOADS.get(type);
    if (spec == null) {
      throw new InvalidLearningEnvelopeException("envelope.type is not a learning_fact_stream type");
    }
    if (!type.equals(message.eventType())) {
      throw new InvalidLearningEnvelopeException("envelope.type differs from the backbone event_type");
    }
    String eventIdText = text(envelope, "eventId", "envelope.eventId");
    UUID eventId = uuid(eventIdText, "envelope.eventId");
    if (message.eventId() == null || !eventId.equals(uuidOrNull(message.eventId()))) {
      throw new InvalidLearningEnvelopeException("envelope.eventId differs from the backbone event_id");
    }
    String version = text(envelope, "version", "envelope.version");
    if (version.length() > 16 || !ENVELOPE_VERSION.matcher(version).matches()) {
      throw new InvalidLearningEnvelopeException("envelope.version is not a 1.x.y version");
    }
    Instant occurredAt = isoDateTime(text(envelope, "occurredAt", "envelope.occurredAt"), "envelope.occurredAt");
    lineage(envelope.get("traceId"), "envelope.traceId", false);
    String producer = text(envelope, "producer", "envelope.producer");
    if (producer.isEmpty() || producer.length() > 64 || !PRODUCER.matcher(producer).matches()) {
      throw new InvalidLearningEnvelopeException("envelope.producer is out of bounds");
    }
    lineage(envelope.get("correlationId"), "envelope.correlationId", false);
    lineage(envelope.get("causationId"), "envelope.causationId", true);
    if (!AGGREGATE_TYPE.equals(text(envelope, "aggregateType", "envelope.aggregateType"))) {
      throw new InvalidLearningEnvelopeException("envelope.aggregateType is not " + AGGREGATE_TYPE);
    }
    UUID aggregateId = uuid(text(envelope, "aggregateId", "envelope.aggregateId"), "envelope.aggregateId");
    JsonNode versionNode = envelope.get("aggregateVersion");
    if (versionNode == null || !versionNode.isIntegralNumber() || !versionNode.canConvertToLong() || versionNode.asLong() < 1) {
      throw new InvalidLearningEnvelopeException("envelope.aggregateVersion is not an integer >= 1");
    }
    long sequence = versionNode.asLong();
    optionalString(envelope, "traceparent", TRACEPARENT, 1, Integer.MAX_VALUE);
    optionalString(envelope, "tracestate", TRACESTATE, 1, 512);

    JsonNode payload = envelope.get("payload");
    walkObject(payload, spec.payload(), "payload", false);
    coupling(payload, spec);
    UUID payloadUser = uuid(payload.get("userId").asText(), "payload.userId");
    if (!payloadUser.equals(aggregateId)) {
      throw new InvalidLearningEnvelopeException("envelope.aggregateId differs from payload.userId");
    }

    LearningFact.Header header = new LearningFact.Header(eventId, type, aggregateId, sequence, occurredAt, digest(message.envelopeJson()));
    return switch (type) {
      case TOPIC_PROGRESS_CHANGED -> new LearningFact.TopicProgressChanged(header, strict(payload, TopicProgressChangedPayload.class));
      case WRONG_ANSWER_CHANGED -> new LearningFact.WrongAnswerChanged(header, strict(payload, WrongAnswerChangedPayload.class));
      case SR_REVIEW_RECORDED -> new LearningFact.SrReviewRecorded(header, strict(payload, SrReviewRecordedPayload.class));
      case STUDY_SESSION_STATE_CHANGED ->
          new LearningFact.StudySessionStateChanged(header, strict(payload, StudySessionStateChangedPayload.class));
      case SR_ITEM_STATE_CHANGED -> new LearningFact.SrItemStateChanged(header, strict(payload, SrItemStateChangedPayload.class));
      default -> throw new InvalidLearningEnvelopeException("envelope.type is not a learning_fact_stream type");
    };
  }

  /** sha256 (lowercase hex) of the backbone row's canonical envelope text: the receipt / incident payload digest. */
  public static String digest(String envelopeJson) {
    try {
      MessageDigest sha = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(sha.digest((envelopeJson == null ? "" : envelopeJson).getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 is unavailable", e);
    }
  }

  /** Where the learner of an INVALID envelope was read from. */
  public enum AttributionSource {
    /** {@code envelope.aggregateId} (the stream key the producer wrote, T4). */
    AGGREGATE_ID,
    /** {@code payload.userId}, because {@code envelope.aggregateId} is missing or not a UUID. */
    PAYLOAD_USER_ID
  }

  /** The learner an INVALID envelope is filed on, and where it was read from. */
  public record Attribution(UUID userId, AttributionSource source) {}

  /**
   * The learner of an envelope, best effort, for filing an INVALID envelope on its stream (W7-F incident closure):
   * {@code envelope.aggregateId} when it is a UUID string; otherwise {@code payload.userId} when it is a UUID string
   * (every T4 payload carries it and the producer writes {@code aggregateId = payload.userId}); otherwise {@code null} (no
   * learner can be derived, V019 has no stream to hold the incident). A valid {@code aggregateId} always wins, also when
   * {@code payload.userId} differs from it: the row sits on the {@code aggregateId} stream.
   */
  public static Attribution attribution(LearningBackboneMessage message) {
    try {
      JsonNode envelope = TREE.readTree(message.envelopeJson());
      if (envelope == null || !envelope.isObject()) {
        return null;
      }
      UUID byAggregate = uuidText(envelope.get("aggregateId"));
      if (byAggregate != null) {
        return new Attribution(byAggregate, AttributionSource.AGGREGATE_ID);
      }
      JsonNode payload = envelope.get("payload");
      UUID byPayload = payload == null || !payload.isObject() ? null : uuidText(payload.get("userId"));
      return byPayload == null ? null : new Attribution(byPayload, AttributionSource.PAYLOAD_USER_ID);
    } catch (IOException | RuntimeException e) {
      return null;
    }
  }

  /** The learner of an envelope ({@link #attribution}), or {@code null}. */
  public static UUID attributableUser(LearningBackboneMessage message) {
    Attribution a = attribution(message);
    return a == null ? null : a.userId();
  }

  private static UUID uuidText(JsonNode node) {
    if (node == null || !node.isTextual() || !UUID_PATTERN.matcher(node.asText()).matches()) {
      return null;
    }
    return UUID.fromString(node.asText());
  }

  /** The {@code aggregateVersion} of an envelope, best effort, or {@code null}. */
  public static Long attributableSequence(LearningBackboneMessage message) {
    try {
      JsonNode envelope = TREE.readTree(message.envelopeJson());
      JsonNode v = envelope == null ? null : envelope.get("aggregateVersion");
      return v != null && v.isIntegralNumber() && v.canConvertToLong() && v.asLong() >= 1 ? v.asLong() : null;
    } catch (IOException | RuntimeException e) {
      return null;
    }
  }

  // ---------------------------------------------------------------------------------------------------------------

  private static void walkObject(JsonNode node, ObjectSpec spec, String path, boolean nullable) {
    if (node == null || node.isNull()) {
      if (nullable) {
        return;
      }
      throw new InvalidLearningEnvelopeException(path + " must be an object");
    }
    if (!node.isObject()) {
      throw new InvalidLearningEnvelopeException(path + " must be an object");
    }
    for (Iterator<String> names = node.fieldNames(); names.hasNext(); ) {
      String name = names.next();
      if (spec.field(name) == null) {
        throw new InvalidLearningEnvelopeException("unknown property " + path + "." + name);
      }
    }
    for (Field field : spec.fields()) {
      if (!node.has(field.name())) {
        throw new InvalidLearningEnvelopeException("missing required property " + path + "." + field.name());
      }
      checkValue(node.get(field.name()), field, path + "." + field.name());
    }
  }

  private static void checkValue(JsonNode v, Field field, String path) {
    switch (field.kind()) {
      case UUID -> requireUuid(v, path, false);
      case UUID_OR_NULL -> requireUuid(v, path, true);
      case BOOLEAN -> {
        if (!v.isBoolean()) {
          throw new InvalidLearningEnvelopeException(path + " must be a boolean");
        }
      }
      case CODE24 -> requireString(v, path, 24, null, false);
      case KEY128, STRING128 -> requireString(v, path, 128, null, false);
      case STRING128_OR_NULL -> requireString(v, path, 128, null, true);
      case SMALLINT -> requireSmallint(v, path, false);
      case SMALLINT_OR_NULL -> requireSmallint(v, path, true);
      case DATE -> requireString(v, path, Integer.MAX_VALUE, LEGACY_DATE, false);
      case TIMESTAMP -> requireString(v, path, Integer.MAX_VALUE, LEGACY_TIMESTAMP, false);
      case TIMESTAMP_OR_NULL -> requireString(v, path, Integer.MAX_VALUE, LEGACY_TIMESTAMP, true);
      case TEXT_DIGEST -> digestObject(v, path, "length", false);
      case TEXT_DIGEST_OR_NULL -> digestObject(v, path, "length", true);
      case TAGS_DIGEST -> digestObject(v, path, "count", false);
      case ENUM -> {
        if (!v.isTextual() || !field.enumValues().contains(v.asText())) {
          throw new InvalidLearningEnvelopeException(path + " is not one of the closed values");
        }
      }
      case OBJECT_OR_NULL -> walkObject(v, field.nested(), path, true);
    }
  }

  private static void digestObject(JsonNode v, String path, String countField, boolean nullable) {
    if (v.isNull()) {
      if (nullable) {
        return;
      }
      throw new InvalidLearningEnvelopeException(path + " must be a digest object");
    }
    if (!v.isObject()) {
      throw new InvalidLearningEnvelopeException(path + " must be a digest object");
    }
    for (Iterator<String> names = v.fieldNames(); names.hasNext(); ) {
      String name = names.next();
      if (!name.equals("sha256") && !name.equals(countField)) {
        throw new InvalidLearningEnvelopeException("unknown property " + path + "." + name);
      }
    }
    JsonNode sha = v.get("sha256");
    if (sha == null || !sha.isTextual() || !SHA256.matcher(sha.asText()).matches()) {
      throw new InvalidLearningEnvelopeException(path + ".sha256 is not a lowercase hex sha256");
    }
    JsonNode count = v.get(countField);
    if (count == null || !count.isIntegralNumber() || !count.canConvertToLong() || count.asLong() < 0) {
      throw new InvalidLearningEnvelopeException(path + "." + countField + " is not an integer >= 0");
    }
  }

  private static void requireUuid(JsonNode v, String path, boolean nullable) {
    if (v.isNull() && nullable) {
      return;
    }
    if (!v.isTextual() || !UUID_PATTERN.matcher(v.asText()).matches()) {
      throw new InvalidLearningEnvelopeException(path + " is not a uuid");
    }
  }

  private static void requireString(JsonNode v, String path, int maxCodePoints, Pattern pattern, boolean nullable) {
    if (v.isNull() && nullable) {
      return;
    }
    if (!v.isTextual()) {
      throw new InvalidLearningEnvelopeException(path + " must be a string");
    }
    String s = v.asText();
    if (s.codePointCount(0, s.length()) > maxCodePoints) {
      throw new InvalidLearningEnvelopeException(path + " exceeds " + maxCodePoints + " code points");
    }
    if (pattern != null && !pattern.matcher(s).matches()) {
      throw new InvalidLearningEnvelopeException(path + " does not match its pattern");
    }
  }

  private static void requireSmallint(JsonNode v, String path, boolean nullable) {
    if (v.isNull() && nullable) {
      return;
    }
    if (!v.isIntegralNumber() || !v.canConvertToLong() || v.asLong() < Short.MIN_VALUE || v.asLong() > Short.MAX_VALUE) {
      throw new InvalidLearningEnvelopeException(path + " is not a SMALLINT");
    }
  }

  private static void coupling(JsonNode payload, EventSpec spec) {
    JsonNode discriminator = payload.get(spec.discriminator());
    boolean gone = discriminator.isBoolean() ? Boolean.toString(discriminator.asBoolean()).equals(spec.goneValue()) : discriminator.asText().equals(spec.goneValue());
    boolean isNull = payload.get(spec.nullableProperty()).isNull();
    if (gone != isNull) {
      throw new InvalidLearningEnvelopeException(
          "payload." + spec.nullableProperty() + " must be null iff payload." + spec.discriminator() + " is " + spec.goneValue());
    }
  }

  private static <T> T strict(JsonNode payload, Class<T> type) {
    try {
      return STRICT.treeToValue(payload, type);
    } catch (IOException | RuntimeException e) {
      throw new InvalidLearningEnvelopeException("the payload does not deserialize into " + type.getSimpleName());
    }
  }

  private static String text(JsonNode envelope, String key, String path) {
    JsonNode v = envelope.get(key);
    if (v == null || !v.isTextual()) {
      throw new InvalidLearningEnvelopeException(path + " must be a string");
    }
    return v.asText();
  }

  private static UUID uuid(String text, String path) {
    if (text == null || !UUID_PATTERN.matcher(text).matches()) {
      throw new InvalidLearningEnvelopeException(path + " is not a uuid");
    }
    return UUID.fromString(text);
  }

  private static UUID uuidOrNull(String text) {
    return text != null && UUID_PATTERN.matcher(text).matches() ? UUID.fromString(text) : null;
  }

  private static Instant isoDateTime(String text, String path) {
    try {
      return OffsetDateTime.parse(text, DateTimeFormatter.ISO_OFFSET_DATE_TIME).toInstant();
    } catch (DateTimeParseException e) {
      throw new InvalidLearningEnvelopeException(path + " is not an RFC 3339 date-time");
    }
  }

  private static void lineage(JsonNode v, String path, boolean nullable) {
    if (v == null) {
      throw new InvalidLearningEnvelopeException("missing required " + path);
    }
    if (v.isNull() && nullable) {
      return;
    }
    if (!v.isTextual()) {
      throw new InvalidLearningEnvelopeException(path + " must be a string");
    }
    String s = v.asText();
    if (s.isEmpty() || s.length() > 64 || !LINEAGE_ID.matcher(s).matches()) {
      throw new InvalidLearningEnvelopeException(path + " is not a bounded lineage id");
    }
  }

  private static void optionalString(JsonNode envelope, String key, Pattern pattern, int min, int max) {
    if (!envelope.has(key)) {
      return;
    }
    JsonNode v = envelope.get(key);
    if (!v.isTextual()) {
      throw new InvalidLearningEnvelopeException("envelope." + key + " must be a string when present");
    }
    String s = v.asText();
    if (s.length() < min || s.length() > max || !pattern.matcher(s).find()) {
      throw new InvalidLearningEnvelopeException("envelope." + key + " is out of bounds");
    }
  }

  private static SimpleModule wireEnums() {
    SimpleModule module = new SimpleModule("w7f-wire-enums");
    module.addDeserializer(TopicProgressChangedCause.class, wire(TopicProgressChangedCause::fromWire));
    module.addDeserializer(SrReviewRecordedChange.class, wire(SrReviewRecordedChange::fromWire));
    return module;
  }

  private static <E> JsonDeserializer<E> wire(Function<String, E> fromWire) {
    return new JsonDeserializer<>() {
      @Override
      public E deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
        if (!p.currentToken().isScalarValue() || !p.currentToken().equals(com.fasterxml.jackson.core.JsonToken.VALUE_STRING)) {
          throw new IOException("a wire enum is a string");
        }
        try {
          return fromWire.apply(p.getText());
        } catch (IllegalArgumentException unknown) {
          throw new IOException("unknown wire value");
        }
      }
    };
  }

  /** Every field path of a spec, depth-first (diagnostics and tests). */
  static List<String> paths(ObjectSpec spec, String prefix) {
    List<String> out = new ArrayList<>();
    for (Field f : spec.fields()) {
      out.add(prefix + f.name());
      if (f.nested() != null) {
        out.addAll(paths(f.nested(), prefix + f.name() + "."));
      }
    }
    return out;
  }
}
