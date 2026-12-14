package dev.kpssos.platform.planner.shadow;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.module.SimpleModule;
import dev.kpssos.contracts.generated.PlannerFactCause;
import dev.kpssos.contracts.generated.PlannerProgramDayStateChangedPayload;
import dev.kpssos.contracts.generated.PlannerTaskStateChangedPayload;
import dev.kpssos.platform.planner.application.PlannerFact;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * W8-F — validates one backbone row as a {@code learner_planner_facts} fact (WAVE8_EXECUTION_BRIEF §4 W8-F, the WAVE6 §4
 * W6-S / WAVE7 §4 W7-F method — no JSON-Schema library):
 *
 * <ol>
 *   <li>a hand-written walk of the CLOSED payload against {@link #PAYLOADS}: every property present (all are required;
 *       nullable ones may be {@code null}), no unknown property at any depth, and the T22 bounds — open codes at most 32
 *       code points, keys at most 128, {@code LegacySmallint} in -32 768..32 767, {@code LegacyDate} / {@code
 *       LegacyTimestamp} by pattern or {@code "UNREPRESENTABLE"}, {@code TextDigest} closed {@code {sha256, length}},
 *       the recorded inputs within the IEEE-754 safe integers — plus the three task couplings ({@code topicKey} non-null
 *       ⇒ {@code topicKeyOversize} null; {@code carryInput} only on a {@code carryover} fact; {@code reconcileInput}
 *       exactly on a {@code reconciled} fact). No enum is closed for a legacy column, so an open code, {@code day_number
 *       83} or an {@code UNREPRESENTABLE} date never fails validation;
 *   <li>Jackson deserialization of the payload into W8-C's generated type on a dedicated {@link ObjectMapper} with
 *       {@code FAIL_ON_UNKNOWN_PROPERTIES} and {@code FAIL_ON_NULL_FOR_PRIMITIVES} enabled ({@code cause} through {@code
 *       PlannerFactCause.fromWire});
 *   <li>the row digest: {@code payload.rowSha256} must equal the {@code planner.row-digest.v1} digest of the payload's row
 *       state (W8-D's {@code PlannerRowDigest} canonical JSON), so a fact whose state and digest disagree is never
 *       mirrored;
 *   <li>the envelope's identity: {@code eventId} = the backbone row id, {@code type} = the backbone row type, {@code
 *       aggregateType} {@code learner_planner_facts}, {@code aggregateId} = {@code payload.userId}, {@code
 *       aggregateVersion} at least 1, the bounded lineage keys. The producer identity is not checked beyond its bounded
 *       shape (T4: the registered type is the trust boundary). The ENVELOPE stays a tolerant reader; only the payload
 *       and its nested objects are closed.
 * </ol>
 *
 * The table is proven equal to {@code contracts/schema/events/planner-*.v1.json} by {@code
 * PlannerFactEnvelopeSchemaParityTest}, and the validator against every W8-C golden vector by {@code
 * PlannerFactEnvelopeValidatorTest}. An invalid envelope raises {@link InvalidPlannerEnvelopeException}, whose message
 * names a fixed category and a field path, never a value.
 */
public final class PlannerFactEnvelopeValidator {

  /** The {@code aggregateType} of the one Wave 8 per-learner Planner fact stream (T4). */
  public static final String AGGREGATE_TYPE = "learner_planner_facts";

  public static final String PROGRAM_DAY_STATE_CHANGED = "planner.program-day.state.changed";
  public static final String TASK_STATE_CHANGED = "planner.task.state.changed";

  /** {@code PlannerFactCause} wire values, in contract order. */
  public static final List<String> CAUSES =
      List.of("provisioned", "task_status_set", "rest_day", "carryover", "sealed", "reconciled", "appended", "imported");

  /** The largest JSON integer the producer may carry ({@code Number.MAX_SAFE_INTEGER}). */
  static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;

  /** The value kinds of the closed payload table (each maps to one schema shape, see the parity test). */
  public enum Kind {
    /** {@code scalars.v1.json#/$defs/Uuid}. */
    UUID,
    /** Inline {@code type: [string, null]}, {@code format: uuid} + the Uuid pattern. */
    UUID_OR_NULL,
    /** {@code type: boolean}. */
    BOOLEAN,
    /** Inline {@code type: string, maxLength: 32} (raw open VARCHAR(32) code). */
    CODE32,
    /** Inline {@code type: [string, null], maxLength: 128}. */
    STRING128_OR_NULL,
    /** {@code LegacySmallint}. */
    SMALLINT,
    /** Inline {@code type: [integer, null]}, -32 768..32 767. */
    SMALLINT_OR_NULL,
    /** Inline {@code type: integer}, the IEEE-754 safe integers. */
    SAFE_INTEGER,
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
    /** Inline {@code type: string, pattern ^[0-9a-f]{64}$}. */
    SHA256,
    /** A closed enum ({@code PlannerFactCause}). */
    ENUM,
    /** A local closed nested object that is {@code null} or an object ({@code carryInput}, {@code reconcileInput}). */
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

    static Field enumOf(String name, List<String> values) {
      return new Field(name, Kind.ENUM, values, null);
    }

    static Field object(String name, ObjectSpec nested) {
      return new Field(name, Kind.OBJECT_OR_NULL, null, Objects.requireNonNull(nested, "nested"));
    }
  }

  /** A closed object of the schema: its {@code $defs} name and its properties, ALL of which are required. */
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

  /** One event type's contract: the schema file and the payload spec. */
  public record EventSpec(String eventType, String schemaFile, ObjectSpec payload) {}

  private static final ObjectSpec CARRY_INPUT =
      new ObjectSpec(
          "PlannerTaskCarryInput",
          List.of(
              Field.of("completedQuestions", Kind.SAFE_INTEGER),
              Field.of("carryCountBefore", Kind.SMALLINT),
              Field.of("targetQuestionsBefore", Kind.SMALLINT_OR_NULL)));

  private static final ObjectSpec RECONCILE_INPUT =
      new ObjectSpec("PlannerTaskReconcileInput", List.of(Field.of("progressTotal", Kind.SAFE_INTEGER)));

  /** The two payload contracts, keyed by event type (closed; proven against the schema files). */
  public static final Map<String, EventSpec> PAYLOADS = payloads();

  private static Map<String, EventSpec> payloads() {
    Map<String, EventSpec> m = new LinkedHashMap<>();
    m.put(
        PROGRAM_DAY_STATE_CHANGED,
        new EventSpec(
            PROGRAM_DAY_STATE_CHANGED,
            "events/planner-program-day-state-changed.v1.json",
            new ObjectSpec(
                "PlannerProgramDayStateChangedPayload",
                List.of(
                    Field.of("userId", Kind.UUID),
                    Field.of("programDayId", Kind.UUID),
                    Field.enumOf("cause", CAUSES),
                    Field.of("dayDate", Kind.DATE),
                    Field.of("dayNumber", Kind.SMALLINT),
                    Field.of("phase", Kind.CODE32),
                    Field.of("isBuffer", Kind.BOOLEAN),
                    Field.of("isExamDay", Kind.BOOLEAN),
                    Field.of("isRestDay", Kind.BOOLEAN),
                    Field.of("note", Kind.TEXT_DIGEST_OR_NULL),
                    Field.of("editNote", Kind.TEXT_DIGEST_OR_NULL),
                    Field.of("editedAt", Kind.TIMESTAMP_OR_NULL),
                    Field.of("closedAt", Kind.TIMESTAMP_OR_NULL),
                    Field.of("createdAt", Kind.TIMESTAMP),
                    Field.of("updatedAt", Kind.TIMESTAMP),
                    Field.of("rowSha256", Kind.SHA256)))));
    m.put(
        TASK_STATE_CHANGED,
        new EventSpec(
            TASK_STATE_CHANGED,
            "events/planner-task-state-changed.v1.json",
            new ObjectSpec(
                "PlannerTaskStateChangedPayload",
                List.of(
                    Field.of("userId", Kind.UUID),
                    Field.of("taskId", Kind.UUID),
                    Field.of("programDayId", Kind.UUID),
                    Field.enumOf("cause", CAUSES),
                    Field.of("subjectKey", Kind.STRING128_OR_NULL),
                    Field.of("topicKey", Kind.STRING128_OR_NULL),
                    Field.of("topicKeyOversize", Kind.TEXT_DIGEST_OR_NULL),
                    Field.of("type", Kind.CODE32),
                    Field.of("title", Kind.TEXT_DIGEST),
                    Field.of("targetQuestions", Kind.SMALLINT_OR_NULL),
                    Field.of("status", Kind.CODE32),
                    Field.of("carriedFromTaskId", Kind.UUID_OR_NULL),
                    Field.of("carryCount", Kind.SMALLINT),
                    Field.of("sortOrder", Kind.SMALLINT),
                    Field.of("completedAt", Kind.TIMESTAMP_OR_NULL),
                    Field.of("cancelNote", Kind.TEXT_DIGEST_OR_NULL),
                    Field.of("createdAt", Kind.TIMESTAMP),
                    Field.of("updatedAt", Kind.TIMESTAMP),
                    Field.of("rowSha256", Kind.SHA256),
                    Field.object("carryInput", CARRY_INPUT),
                    Field.object("reconcileInput", RECONCILE_INPUT)))));
    return Collections.unmodifiableMap(m);
  }

  /** The envelope keys every Wave 8 fact carries (the schema's {@code EventEnvelope} + the W8-C {@code required}). */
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
   * @throws InvalidPlannerEnvelopeException when the row is not a valid fact (fixed category, no values)
   */
  public PlannerFact validate(PlannerBackboneMessage message) {
    Objects.requireNonNull(message, "message");
    JsonNode envelope;
    try {
      envelope = TREE.readTree(message.envelopeJson() == null ? "" : message.envelopeJson());
    } catch (IOException | RuntimeException e) {
      throw new InvalidPlannerEnvelopeException("the envelope is not JSON");
    }
    if (envelope == null || !envelope.isObject()) {
      throw new InvalidPlannerEnvelopeException("the envelope is not a JSON object");
    }
    for (String key : REQUIRED_ENVELOPE_KEYS) {
      if (!envelope.has(key)) {
        throw new InvalidPlannerEnvelopeException("missing required envelope key " + key);
      }
    }
    String type = text(envelope, "type", "envelope.type");
    EventSpec spec = PAYLOADS.get(type);
    if (spec == null) {
      throw new InvalidPlannerEnvelopeException("envelope.type is not a learner_planner_facts type");
    }
    if (!type.equals(message.eventType())) {
      throw new InvalidPlannerEnvelopeException("envelope.type differs from the backbone event_type");
    }
    UUID eventId = uuid(text(envelope, "eventId", "envelope.eventId"), "envelope.eventId");
    if (message.eventId() == null || !eventId.equals(uuidOrNull(message.eventId()))) {
      throw new InvalidPlannerEnvelopeException("envelope.eventId differs from the backbone event_id");
    }
    String version = text(envelope, "version", "envelope.version");
    if (version.length() > 16 || !ENVELOPE_VERSION.matcher(version).matches()) {
      throw new InvalidPlannerEnvelopeException("envelope.version is not a 1.x.y version");
    }
    Instant occurredAt = isoDateTime(text(envelope, "occurredAt", "envelope.occurredAt"), "envelope.occurredAt");
    lineage(envelope.get("traceId"), "envelope.traceId", false);
    String producer = text(envelope, "producer", "envelope.producer");
    if (producer.isEmpty() || producer.length() > 64 || !PRODUCER.matcher(producer).matches()) {
      throw new InvalidPlannerEnvelopeException("envelope.producer is out of bounds");
    }
    lineage(envelope.get("correlationId"), "envelope.correlationId", false);
    lineage(envelope.get("causationId"), "envelope.causationId", true);
    if (!AGGREGATE_TYPE.equals(text(envelope, "aggregateType", "envelope.aggregateType"))) {
      throw new InvalidPlannerEnvelopeException("envelope.aggregateType is not " + AGGREGATE_TYPE);
    }
    UUID aggregateId = uuid(text(envelope, "aggregateId", "envelope.aggregateId"), "envelope.aggregateId");
    JsonNode versionNode = envelope.get("aggregateVersion");
    if (versionNode == null || !versionNode.isIntegralNumber() || !versionNode.canConvertToLong() || versionNode.asLong() < 1) {
      throw new InvalidPlannerEnvelopeException("envelope.aggregateVersion is not an integer >= 1");
    }
    long sequence = versionNode.asLong();
    optionalString(envelope, "traceparent", TRACEPARENT, 1, Integer.MAX_VALUE);
    optionalString(envelope, "tracestate", TRACESTATE, 1, 512);

    JsonNode payload = envelope.get("payload");
    walkObject(payload, spec.payload(), "payload", false);
    UUID payloadUser = uuid(payload.get("userId").asText(), "payload.userId");
    if (!payloadUser.equals(aggregateId)) {
      throw new InvalidPlannerEnvelopeException("envelope.aggregateId differs from payload.userId");
    }

    PlannerFact.Header header = new PlannerFact.Header(eventId, type, aggregateId, sequence, occurredAt, digest(message.envelopeJson()));
    if (TASK_STATE_CHANGED.equals(type)) {
      taskCouplings(payload);
    }
    if (!rowSha256Of(payload).equals(payload.get("rowSha256").asText())) {
      throw new InvalidPlannerEnvelopeException("payload.rowSha256 does not match the canonical row state");
    }
    return TASK_STATE_CHANGED.equals(type)
        ? new PlannerFact.TaskStateChanged(header, strict(payload, PlannerTaskStateChangedPayload.class))
        : new PlannerFact.ProgramDayStateChanged(header, strict(payload, PlannerProgramDayStateChangedPayload.class));
  }

  /** The payload properties that are NOT part of the row state (contract: {@code rowSha256} description). */
  static final Set<String> NOT_ROW_STATE = Set.of("cause", "rowSha256", "carryInput", "reconcileInput");

  /**
   * The {@code planner.row-digest.v1} digest of a VALIDATED payload, exactly as the contract defines it: sha256 of the
   * canonical JSON (W8-D {@link PlannerRowDigest#canonicalJson}, the planner-api {@code canonical-json.ts} rules) of every
   * payload property except {@link #NOT_ROW_STATE}, free text already in its digest form. Computed over the JSON tree
   * (integers as {@code long}), so every contract-valid value — a digest {@code length} up to 2^53 - 1 included — is
   * digested as the producer digested it.
   */
  static String rowSha256Of(JsonNode payload) {
    Map<String, Object> state = new LinkedHashMap<>();
    for (Iterator<Map.Entry<String, JsonNode>> it = payload.fields(); it.hasNext(); ) {
      Map.Entry<String, JsonNode> e = it.next();
      if (!NOT_ROW_STATE.contains(e.getKey())) {
        state.put(e.getKey(), plain(e.getValue()));
      }
    }
    return PlannerRowDigest.sha256Hex(PlannerRowDigest.utf8(PlannerRowDigest.canonicalJson(state)));
  }

  private static Object plain(JsonNode v) {
    if (v.isNull()) {
      return null;
    }
    if (v.isTextual()) {
      return v.asText();
    }
    if (v.isBoolean()) {
      return v.asBoolean();
    }
    if (v.isIntegralNumber() && v.canConvertToLong()) {
      return v.asLong();
    }
    if (v.isObject()) {
      Map<String, Object> m = new LinkedHashMap<>();
      v.fields().forEachRemaining(e -> m.put(e.getKey(), plain(e.getValue())));
      return m;
    }
    throw new InvalidPlannerEnvelopeException("a row-state value has no canonical form");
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
   * The learner of an envelope, best effort, for filing an INVALID envelope on its stream: {@code envelope.aggregateId}
   * when it is a UUID string; otherwise {@code payload.userId} when it is a UUID string; otherwise {@code null} (V020 has
   * no stream to hold the incident). A valid {@code aggregateId} always wins.
   */
  public static Attribution attribution(PlannerBackboneMessage message) {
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
  public static UUID attributableUser(PlannerBackboneMessage message) {
    Attribution a = attribution(message);
    return a == null ? null : a.userId();
  }

  /** The {@code aggregateVersion} of an envelope, best effort, or {@code null}. */
  public static Long attributableSequence(PlannerBackboneMessage message) {
    try {
      JsonNode envelope = TREE.readTree(message.envelopeJson());
      JsonNode v = envelope == null ? null : envelope.get("aggregateVersion");
      return v != null && v.isIntegralNumber() && v.canConvertToLong() && v.asLong() >= 1 ? v.asLong() : null;
    } catch (IOException | RuntimeException e) {
      return null;
    }
  }

  // ---------------------------------------------------------------------------------------------------------------

  private static UUID uuidText(JsonNode node) {
    if (node == null || !node.isTextual() || !UUID_PATTERN.matcher(node.asText()).matches()) {
      return null;
    }
    return UUID.fromString(node.asText());
  }

  private static void taskCouplings(JsonNode payload) {
    if (!payload.get("topicKey").isNull() && !payload.get("topicKeyOversize").isNull()) {
      throw new InvalidPlannerEnvelopeException("payload.topicKeyOversize must be null when payload.topicKey is non-null");
    }
    String cause = payload.get("cause").asText();
    if (!"carryover".equals(cause) && !payload.get("carryInput").isNull()) {
      throw new InvalidPlannerEnvelopeException("payload.carryInput must be null unless payload.cause is carryover");
    }
    if ("reconciled".equals(cause) == payload.get("reconcileInput").isNull()) {
      throw new InvalidPlannerEnvelopeException("payload.reconcileInput must be non-null iff payload.cause is reconciled");
    }
  }

  private static void walkObject(JsonNode node, ObjectSpec spec, String path, boolean nullable) {
    if (node == null || node.isNull()) {
      if (nullable) {
        return;
      }
      throw new InvalidPlannerEnvelopeException(path + " must be an object");
    }
    if (!node.isObject()) {
      throw new InvalidPlannerEnvelopeException(path + " must be an object");
    }
    for (Iterator<String> names = node.fieldNames(); names.hasNext(); ) {
      String name = names.next();
      if (spec.field(name) == null) {
        throw new InvalidPlannerEnvelopeException("unknown property " + path + "." + name);
      }
    }
    for (Field field : spec.fields()) {
      if (!node.has(field.name())) {
        throw new InvalidPlannerEnvelopeException("missing required property " + path + "." + field.name());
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
          throw new InvalidPlannerEnvelopeException(path + " must be a boolean");
        }
      }
      case CODE32 -> requireString(v, path, 32, null, false);
      case STRING128_OR_NULL -> requireString(v, path, 128, null, true);
      case SMALLINT -> requireInteger(v, path, Short.MIN_VALUE, Short.MAX_VALUE, false);
      case SMALLINT_OR_NULL -> requireInteger(v, path, Short.MIN_VALUE, Short.MAX_VALUE, true);
      case SAFE_INTEGER -> requireInteger(v, path, -MAX_SAFE_INTEGER, MAX_SAFE_INTEGER, false);
      case DATE -> requireString(v, path, Integer.MAX_VALUE, LEGACY_DATE, false);
      case TIMESTAMP -> requireString(v, path, Integer.MAX_VALUE, LEGACY_TIMESTAMP, false);
      case TIMESTAMP_OR_NULL -> requireString(v, path, Integer.MAX_VALUE, LEGACY_TIMESTAMP, true);
      case TEXT_DIGEST -> digestObject(v, path, false);
      case TEXT_DIGEST_OR_NULL -> digestObject(v, path, true);
      case SHA256 -> requireString(v, path, 64, SHA256, false);
      case ENUM -> {
        if (!v.isTextual() || !field.enumValues().contains(v.asText())) {
          throw new InvalidPlannerEnvelopeException(path + " is not one of the closed values");
        }
      }
      case OBJECT_OR_NULL -> walkObject(v, field.nested(), path, true);
    }
  }

  private static void digestObject(JsonNode v, String path, boolean nullable) {
    if (v.isNull()) {
      if (nullable) {
        return;
      }
      throw new InvalidPlannerEnvelopeException(path + " must be a digest object");
    }
    if (!v.isObject()) {
      throw new InvalidPlannerEnvelopeException(path + " must be a digest object");
    }
    for (Iterator<String> names = v.fieldNames(); names.hasNext(); ) {
      String name = names.next();
      if (!name.equals("sha256") && !name.equals("length")) {
        throw new InvalidPlannerEnvelopeException("unknown property " + path + "." + name);
      }
    }
    JsonNode sha = v.get("sha256");
    if (sha == null || !sha.isTextual() || !SHA256.matcher(sha.asText()).matches()) {
      throw new InvalidPlannerEnvelopeException(path + ".sha256 is not a lowercase hex sha256");
    }
    JsonNode length = v.get("length");
    if (length == null || !length.isIntegralNumber() || !length.canConvertToLong() || length.asLong() < 0) {
      throw new InvalidPlannerEnvelopeException(path + ".length is not an integer >= 0");
    }
  }

  private static void requireUuid(JsonNode v, String path, boolean nullable) {
    if (v.isNull() && nullable) {
      return;
    }
    if (!v.isTextual() || !UUID_PATTERN.matcher(v.asText()).matches()) {
      throw new InvalidPlannerEnvelopeException(path + " is not a uuid");
    }
  }

  private static void requireString(JsonNode v, String path, int maxCodePoints, Pattern pattern, boolean nullable) {
    if (v.isNull() && nullable) {
      return;
    }
    if (!v.isTextual()) {
      throw new InvalidPlannerEnvelopeException(path + " must be a string");
    }
    String s = v.asText();
    if (s.codePointCount(0, s.length()) > maxCodePoints) {
      throw new InvalidPlannerEnvelopeException(path + " exceeds " + maxCodePoints + " code points");
    }
    if (pattern != null && !pattern.matcher(s).matches()) {
      throw new InvalidPlannerEnvelopeException(path + " does not match its pattern");
    }
  }

  private static void requireInteger(JsonNode v, String path, long min, long max, boolean nullable) {
    if (v.isNull() && nullable) {
      return;
    }
    if (!v.isIntegralNumber() || !v.canConvertToLong() || v.asLong() < min || v.asLong() > max) {
      throw new InvalidPlannerEnvelopeException(path + " is not an integer in " + min + ".." + max);
    }
  }

  private static <T> T strict(JsonNode payload, Class<T> type) {
    try {
      return STRICT.treeToValue(payload, type);
    } catch (IOException | RuntimeException e) {
      throw new InvalidPlannerEnvelopeException("the payload does not deserialize into " + type.getSimpleName());
    }
  }

  private static String text(JsonNode envelope, String key, String path) {
    JsonNode v = envelope.get(key);
    if (v == null || !v.isTextual()) {
      throw new InvalidPlannerEnvelopeException(path + " must be a string");
    }
    return v.asText();
  }

  private static UUID uuid(String text, String path) {
    if (text == null || !UUID_PATTERN.matcher(text).matches()) {
      throw new InvalidPlannerEnvelopeException(path + " is not a uuid");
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
      throw new InvalidPlannerEnvelopeException(path + " is not an RFC 3339 date-time");
    }
  }

  private static void lineage(JsonNode v, String path, boolean nullable) {
    if (v == null) {
      throw new InvalidPlannerEnvelopeException("missing required " + path);
    }
    if (v.isNull() && nullable) {
      return;
    }
    if (!v.isTextual()) {
      throw new InvalidPlannerEnvelopeException(path + " must be a string");
    }
    String s = v.asText();
    if (s.isEmpty() || s.length() > 64 || !LINEAGE_ID.matcher(s).matches()) {
      throw new InvalidPlannerEnvelopeException(path + " is not a bounded lineage id");
    }
  }

  private static void optionalString(JsonNode envelope, String key, Pattern pattern, int min, int max) {
    if (!envelope.has(key)) {
      return;
    }
    JsonNode v = envelope.get(key);
    if (!v.isTextual()) {
      throw new InvalidPlannerEnvelopeException("envelope." + key + " must be a string when present");
    }
    String s = v.asText();
    if (s.length() < min || s.length() > max || !pattern.matcher(s).find()) {
      throw new InvalidPlannerEnvelopeException("envelope." + key + " is out of bounds");
    }
  }

  private static SimpleModule wireEnums() {
    SimpleModule module = new SimpleModule("w8f-wire-enums");
    module.addDeserializer(
        PlannerFactCause.class,
        new JsonDeserializer<>() {
          @Override
          public PlannerFactCause deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
            if (p.currentToken() != JsonToken.VALUE_STRING) {
              throw new IOException("a wire enum is a string");
            }
            try {
              return PlannerFactCause.fromWire(p.getText());
            } catch (IllegalArgumentException unknown) {
              throw new IOException("unknown wire value");
            }
          }
        });
    return module;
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
