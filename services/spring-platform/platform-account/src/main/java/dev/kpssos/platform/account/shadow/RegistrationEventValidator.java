package dev.kpssos.platform.account.shadow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.AccountRegisteredEventType;
import dev.kpssos.platform.account.shadow.RegistrationEventRejection.Reason;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import java.util.regex.Matcher;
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
 * {@code traceparent}, {@code tracestate}): each is {@code type: "integer"} / {@code "string"}
 * in the canonical schema — NOT nullable. An ABSENT key means "not supplied" and passes; an
 * EXPLICIT JSON {@code null} does NOT satisfy that type and is REJECTED (W2-D remediation —
 * {@code W2_D_ENVELOPE_SCHEMA_VALIDATION_GAPS}, second re-audit). The accepted producer
 * ({@link dev.kpssos.platform.foundation.outbox.PostgresEventBackbone}) OMITS these keys
 * entirely when unset rather than emitting {@code null} — the wire-format side of the same
 * remediation — so this validator no longer needs (or accepts) a null≡absent tolerance for
 * them. {@code causationId} is a DIFFERENT, unrelated case: a REQUIRED KEY the schema
 * explicitly types {@code ["string","null"]}, so an explicit {@code null} there is genuinely
 * schema-valid (a root event) and stays accepted.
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

  /**
   * scalars.v1.json#/$defs/IsoDateTime — {@code format: "date-time"}. An EXACT hand-port of
   * the repository's canonical Draft 2020-12 validator behaviour — {@code ajv-formats}
   * "full" mode, {@code strictTimeZone = true} (see {@code contracts/codegen/resolve.mjs}:
   * {@code new Ajv2020(...); addFormats(ajv)} with no {@code mode} option, which selects
   * {@code fullFormats}) — NOT {@code java.time.OffsetDateTime#parse}, which accepts /
   * rejects a materially different domain: it tolerates a missing seconds field and a
   * seconds-bearing offset (both schema-invalid) and cannot represent a leap second at all
   * (schema-valid). Verbatim port of {@code ajv-formats/dist/formats.js}' {@code date()} +
   * {@code time(strictTimeZone=true)} (v3.0.1): split on the date/time SEPARATOR into
   * EXACTLY two parts (a whitespace-padded value therefore never matches — no trim/strip);
   * the date part is {@code yyyy-mm-dd} with real calendar-day bounds; the time part is
   * {@code hh:mm:ss(.fraction)?} — SECONDS ARE REQUIRED — followed by a REQUIRED offset,
   * {@code Z}/{@code z} or {@code [+-]HH(:?MM)?} (colon and minutes both optional; NO seconds
   * component in the offset); {@code hh:mm:60} is accepted ONLY as a genuine UTC leap second
   * (the offset-adjusted hour/minute must equal 23:59).
   *
   * <p><b>Separator domain (W2-D remediation, third re-audit —
   * {@code W2_D_ENVELOPE_SCHEMA_VALIDATION_GAPS}).</b> {@code ajv-formats}' separator regex
   * is {@code /t|\s/i} — ECMAScript {@code \s}, which is NOT Java's default {@code \s}
   * (ASCII-only: space/tab/LF/VT/FF/CR). ECMAScript {@code \s} = WhiteSpace ∪ LineTerminator
   * (ECMA-262 §12.2/§12.3): TAB, LF, VT, FF, CR, SPACE, NBSP, every Unicode {@code Zs}
   * (Space_Separator) codepoint, LINE SEPARATOR, PARAGRAPH SEPARATOR, and ZERO WIDTH
   * NO-BREAK SPACE (BOM). {@link #DATE_TIME_SEPARATOR} enumerates that exact fixed codepoint
   * set explicitly via {@code \\uXXXX} escapes (never Java's {@code \\s}, with or without
   * {@code UNICODE_CHARACTER_CLASS} — that flag's Unicode "White_Space" property additionally
   * includes NEXT LINE U+0085, which ECMAScript {@code \s} does NOT, so it would still
   * diverge). A character that LOOKS like whitespace but is NOT in this domain (e.g. ZERO
   * WIDTH SPACE U+200B, WORD JOINER U+2060, MONGOLIAN VOWEL SEPARATOR U+180E) is correctly
   * excluded and such a value is rejected. Empirically verified against the live {@code
   * contracts/codegen} Ajv 2020 + {@code ajv-formats} pipeline — see {@code
   * services/spring-platform/scripts/generate-datetime-differential-corpus.mjs} and {@code
   * RegistrationEventDateTimeOracleParityTest} (2700+-case differential corpus, 0
   * mismatches) plus the full RFC 3339 parity matrix in {@code RegistrationEventValidatorTest}.
   */
  private static final Pattern ISO_DATE = Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})$");

  /**
   * The ECMAScript {@code \s} codepoint domain {@code ajv-formats}' {@code /t|\s/i}
   * separator regex resolves to (see {@link #ISO_DATE} javadoc): {@code T}/{@code t} plus
   * every WhiteSpace/LineTerminator codepoint — TAB U+0009, LF U+000A, VT U+000B, FF U+000C,
   * CR U+000D, SPACE U+0020, NO-BREAK SPACE U+00A0, OGHAM SPACE MARK U+1680, EN QUAD..HAIR
   * SPACE U+2000-U+200A, LINE SEPARATOR U+2028, PARAGRAPH SEPARATOR U+2029, NARROW NO-BREAK
   * SPACE U+202F, MEDIUM MATHEMATICAL SPACE U+205F, IDEOGRAPHIC SPACE U+3000, ZERO WIDTH
   * NO-BREAK SPACE (BOM) U+FEFF — every character given as an explicit {@code \\uXXXX}
   * escape (LF/CR via the equivalent {@code \n}/{@code \r} Java escapes — a bare {@code
   * \\u000A}/{@code \\u000D} in Java SOURCE is a pre-lexical raw line terminator and would
   * break the enclosing string literal), never derived from any Java built-in character
   * class.
   */
  private static final Pattern DATE_TIME_SEPARATOR =
      Pattern.compile(
          "[Tt\u0020\t\n\u000B\f\r\u00A0\u1680"
              + "\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A"
              + "\u2028\u2029\u202F\u205F\u3000\uFEFF]");

  private static final Pattern ISO_TIME =
      Pattern.compile(
          "^(\\d{2}):(\\d{2}):(\\d{2}(?:\\.\\d+)?)(z|([+-])(\\d{2})(?::?(\\d{2}))?)?$", Pattern.CASE_INSENSITIVE);

  private static final int[] DAYS_IN_MONTH = {0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};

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
    Instant parsed = parseCanonicalDateTime(node.textValue()); // NO strip / trim
    if (parsed == null) {
      throw reject(Reason.INVALID_TIMESTAMP, "occurredAt is not a canonical Draft 2020-12 date-time");
    }
    return parsed;
  }

  /**
   * Returns the UTC instant for a canonically-valid {@code date-time} string per the {@link
   * #ISO_DATE} / {@link #DATE_TIME_SEPARATOR} / {@link #ISO_TIME} javadoc, or {@code null}
   * when it is not in that domain. Package-private (not {@code private}) so the parity test
   * matrix can exercise it directly.
   */
  static Instant parseCanonicalDateTime(String value) {
    String[] parts = DATE_TIME_SEPARATOR.split(value, -1); // JS String#split(/t|\s/i) keeps trailing empties
    if (parts.length != 2) {
      return null;
    }

    Matcher dateMatcher = ISO_DATE.matcher(parts[0]);
    if (!dateMatcher.matches()) {
      return null;
    }
    int year = Integer.parseInt(dateMatcher.group(1));
    int month = Integer.parseInt(dateMatcher.group(2));
    int day = Integer.parseInt(dateMatcher.group(3));
    if (month < 1 || month > 12) {
      return null;
    }
    int maxDay = (month == 2 && isLeapYear(year)) ? 29 : DAYS_IN_MONTH[month];
    if (day < 1 || day > maxDay) {
      return null;
    }

    Matcher timeMatcher = ISO_TIME.matcher(parts[1]);
    if (!timeMatcher.matches()) {
      return null;
    }
    int hour = Integer.parseInt(timeMatcher.group(1));
    int minute = Integer.parseInt(timeMatcher.group(2));
    double seconds = Double.parseDouble(timeMatcher.group(3));
    String offset = timeMatcher.group(4);
    if (offset == null) {
      return null; // strictTimeZone = true — the offset is REQUIRED
    }
    int tzHour = timeMatcher.group(6) != null ? Integer.parseInt(timeMatcher.group(6)) : 0;
    int tzMinute = timeMatcher.group(7) != null ? Integer.parseInt(timeMatcher.group(7)) : 0;
    if (tzHour > 23 || tzMinute > 59) {
      return null;
    }
    int tzSign = "-".equals(timeMatcher.group(5)) ? -1 : 1;

    boolean ordinary = hour <= 23 && minute <= 59 && seconds < 60;
    if (!ordinary) {
      int utcMinute = minute - tzMinute * tzSign;
      int utcHour = hour - tzHour * tzSign - (utcMinute < 0 ? 1 : 0);
      boolean leapSecond = (utcHour == 23 || utcHour == -1) && (utcMinute == 59 || utcMinute == -1) && seconds < 61;
      if (!leapSecond) {
        return null;
      }
    }

    // Calendar/offset shape is now proven canonical — build the Instant directly (never via
    // OffsetDateTime/ZoneOffset, whose +/-18h limit is narrower than the schema's +/-23:59).
    int secondsWhole = (int) seconds;
    long nanoAdjustment = Math.round((seconds - secondsWhole) * 1_000_000_000L);
    if (secondsWhole >= 60) {
      secondsWhole = 59; // a leap second has no java.time representation — clamp (non-authoritative metadata only)
      nanoAdjustment = 0;
    }
    long epochDay = LocalDate.of(year, month, day).toEpochDay();
    long localEpochSecond = epochDay * 86_400L + hour * 3_600L + minute * 60L + secondsWhole;
    long offsetSeconds = tzSign * (tzHour * 3_600L + tzMinute * 60L);
    return Instant.ofEpochSecond(localEpochSecond - offsetSeconds, nanoAdjustment);
  }

  private static boolean isLeapYear(int year) {
    return year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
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

  /**
   * OPTIONAL, NOT nullable (schema {@code type: "string"}). Absent ⇒ not supplied and passes;
   * an explicit {@code null} does NOT satisfy the type and is REJECTED. A present non-null
   * value must match the W3C traceparent domain.
   */
  private String validateTraceparent(JsonNode root) {
    if (!root.has("traceparent")) {
      return null;
    }
    JsonNode node = root.get("traceparent");
    if (!node.isTextual() || !W3C_TRACEPARENT.matcher(node.textValue()).matches()) {
      throw reject(Reason.INVALID_TRACEPARENT, "traceparent must be a valid W3C Trace Context traceparent");
    }
    return node.textValue();
  }

  /**
   * OPTIONAL, NOT nullable (schema {@code type: "string"}). Absent ⇒ not supplied and passes;
   * an explicit {@code null} does NOT satisfy the type and is REJECTED. A present non-null
   * value must be a 1..512 printable-ASCII tracestate (NEVER trimmed).
   */
  private String validateTracestate(JsonNode root) {
    if (!root.has("tracestate")) {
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

  /**
   * OPTIONAL, NOT nullable (schema {@code type: "integer"}). Absent ⇒ not supplied and passes;
   * an explicit {@code null} does NOT satisfy the type and is REJECTED. A present non-null
   * value must be a non-negative integer (§C9 aggregate_version, minimum 0).
   */
  private void validateAggregateVersion(JsonNode root) {
    if (!root.has("aggregateVersion")) {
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
