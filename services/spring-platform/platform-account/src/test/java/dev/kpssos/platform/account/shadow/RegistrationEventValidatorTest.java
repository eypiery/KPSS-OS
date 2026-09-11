package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.shadow.RegistrationEventRejection.Reason;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Unit — the FULL {@code account.registered} contract-parity + attack matrix (no container).
 * Every REQUIRED key and every value constraint of the RESOLVED W2-A schema
 * (account-registered.v1 ∘ event-envelope.v1 ∘ scalars.v1) is enforced; wire values are never
 * trimmed; a schema-invalid event is rejected and never reaches {@code AccountStanding}.
 */
class RegistrationEventValidatorTest {

  private final RegistrationEventValidator validator = new RegistrationEventValidator(new ObjectMapper());

  private Reason rejectReason(String json) {
    try {
      validator.validate(json);
      return null;
    } catch (RegistrationEventRejection rejection) {
      return rejection.reason();
    }
  }

  private String json(Map<String, Object> overrides) {
    return RegistrationEventFixtures.rawJson(RegistrationEventFixtures.deterministicUser(1), overrides);
  }

  // ---- valid regression -----------------------------------------------

  @Test
  void aWellFormedRegistrationValidatesToATypedEvent() {
    UUID user = RegistrationEventFixtures.deterministicUser(7);
    String raw =
        RegistrationEventFixtures.rawJson(
            user,
            Map.of(
                "traceparent", RegistrationEventFixtures.VALID_TRACEPARENT,
                "tracestate", "kpss=1,other=2"));
    ValidatedRegistrationEvent event = validator.validate(raw);
    assertThat(event.userId()).isEqualTo(user);
    assertThat(event.eventId()).isNotNull();
    assertThat(event.occurredAt()).isBeforeOrEqualTo(Instant.now().plusSeconds(5));
    assertThat(event.traceparent()).isEqualTo(RegistrationEventFixtures.VALID_TRACEPARENT);
    assertThat(event.tracestate()).isEqualTo("kpss=1,other=2");
  }

  @Test
  void aRootEventWithExplicitNullCausationIdIsAccepted() {
    ValidatedRegistrationEvent event =
        validator.validate(json(Map.of("causationId", RegistrationEventFixtures.EXPLICIT_NULL)));
    assertThat(event.causationId()).isNull();
  }

  @Test
  void aWellFormedEventWithNoOptionalTraceContextValidates() {
    assertThat(validator.validate(json(Map.of()))).isNotNull(); // no traceparent / tracestate / aggregateVersion keys
  }

  @Test
  void anExplicitNullForAnOptionalNonNullableFieldIsRejected() {
    // W2-D remediation (second re-audit): aggregateVersion/traceparent/tracestate are
    // type:"integer"/"string" — NOT nullable. The accepted producer OMITS the key when unset
    // (PostgresEventBackbone); an explicit null on the wire is schema-invalid and REJECTED.
    // causationId is the unrelated, genuinely-nullable REQUIRED-KEY case (see the test above).
    assertThat(rejectReason(json(Map.of("aggregateVersion", RegistrationEventFixtures.EXPLICIT_NULL))))
        .isEqualTo(Reason.INVALID_AGGREGATE_VERSION);
    assertThat(rejectReason(json(Map.of("traceparent", RegistrationEventFixtures.EXPLICIT_NULL))))
        .isEqualTo(Reason.INVALID_TRACEPARENT);
    assertThat(rejectReason(json(Map.of("tracestate", RegistrationEventFixtures.EXPLICIT_NULL))))
        .isEqualTo(Reason.INVALID_TRACESTATE);
  }

  @Test
  void aWellFormedEventWithAValidAggregateVersionValidates() {
    assertThat(validator.validate(json(Map.of("aggregateVersion", 0)))).isNotNull();
    assertThat(validator.validate(json(Map.of("aggregateVersion", 7)))).isNotNull();
  }

  @Test
  void anUnknownExtraFieldIsToleratedAtEnvelopeAndPayloadLevel() {
    assertThat(validator.validate(json(Map.of("somethingNew", "ignored")))).isNotNull();
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("userId", RegistrationEventFixtures.deterministicUser(1).toString());
    payload.put("extra", "tolerated");
    assertThat(validator.validate(json(Map.of("payload", payload)))).isNotNull();
  }

  @Test
  void aSameMajorMinorPatchVersionValidates() {
    assertThat(validator.validate(json(Map.of("version", "1.7.3")))).isNotNull();
  }

  // ---- Codex four-event attack (each: rejected, precise reason) -------

  @Test
  void codexAttack1_missingCausationIdKeyIsRejected() {
    assertThat(rejectReason(json(Map.of("causationId", RegistrationEventFixtures.REMOVE))))
        .isEqualTo(Reason.INVALID_CAUSATION_ID);
  }

  @Test
  void codexAttack2_invalidTraceparentAndNonAsciiTracestateAreRejected() {
    assertThat(rejectReason(json(Map.of("traceparent", "00-abc-def-01")))).isEqualTo(Reason.INVALID_TRACEPARENT);
    assertThat(rejectReason(json(Map.of("tracestate", "kpss=é")))).isEqualTo(Reason.INVALID_TRACESTATE); // non-ASCII
  }

  @Test
  void codexAttack3_negativeAggregateVersionIsRejected() {
    assertThat(rejectReason(json(Map.of("aggregateVersion", -1)))).isEqualTo(Reason.INVALID_AGGREGATE_VERSION);
  }

  @Test
  void codexAttack4_whitespacePaddedUuidsAreRejectedNeverTrimmed() {
    UUID user = RegistrationEventFixtures.deterministicUser(1);
    String padded = " " + user + " ";
    assertThat(rejectReason(json(Map.of("aggregateId", padded)))).isEqualTo(Reason.MALFORMED_ENVELOPE);
    assertThat(rejectReason(json(Map.of("payload", Map.of("userId", padded))))).isEqualTo(Reason.INVALID_USER_UUID);
  }

  // ---- full invalid-contract matrix ---------------------------------

  @Test
  void unparseableOrNonObjectEnvelopeIsRejected() {
    assertThat(rejectReason("not json at all")).isEqualTo(Reason.UNPARSEABLE_JSON);
    assertThat(rejectReason("")).isEqualTo(Reason.UNPARSEABLE_JSON);
    assertThat(rejectReason("[1,2,3]")).isEqualTo(Reason.MALFORMED_ENVELOPE);
    assertThat(rejectReason("\"scalar\"")).isEqualTo(Reason.MALFORMED_ENVELOPE);
  }

  @Test
  void aWrongOrMissingEventTypeIsRejected() {
    assertThat(rejectReason(json(Map.of("type", "account.status.changed")))).isEqualTo(Reason.WRONG_TYPE);
    assertThat(rejectReason(json(Map.of("type", "account.deletion_requested")))).isEqualTo(Reason.WRONG_TYPE);
    assertThat(rejectReason(json(Map.of("type", RegistrationEventFixtures.REMOVE)))).isEqualTo(Reason.WRONG_TYPE);
    assertThat(rejectReason(json(Map.of("type", 5)))).isEqualTo(Reason.WRONG_TYPE);
  }

  @Test
  void aWrongMajorOrMalformedContractVersionIsRejected() {
    assertThat(rejectReason(json(Map.of("version", "2.0.0")))).isEqualTo(Reason.WRONG_VERSION);
    assertThat(rejectReason(json(Map.of("version", "1.0")))).isEqualTo(Reason.WRONG_VERSION);
    assertThat(rejectReason(json(Map.of("version", "1.0.0.0")))).isEqualTo(Reason.WRONG_VERSION);
    assertThat(rejectReason(json(Map.of("version", RegistrationEventFixtures.REMOVE)))).isEqualTo(Reason.WRONG_VERSION);
  }

  @Test
  void aMissingOrMalformedEventIdIsRejected() {
    assertThat(rejectReason(json(Map.of("eventId", RegistrationEventFixtures.REMOVE)))).isEqualTo(Reason.MISSING_EVENT_ID);
    assertThat(rejectReason(json(Map.of("eventId", "not-a-uuid")))).isEqualTo(Reason.MALFORMED_EVENT_ID);
    assertThat(rejectReason(json(Map.of("eventId", " " + UUID.randomUUID() + " ")))).isEqualTo(Reason.MALFORMED_EVENT_ID);
    assertThat(rejectReason(json(Map.of("eventId", 123)))).isEqualTo(Reason.MALFORMED_EVENT_ID);
  }

  @Test
  void aMissingOrInvalidPayloadUserIdIsRejected() {
    assertThat(rejectReason(json(Map.of("payload", RegistrationEventFixtures.REMOVE)))).isEqualTo(Reason.MISSING_USER_ID);
    assertThat(rejectReason(json(Map.of("payload", Map.of())))).isEqualTo(Reason.MISSING_USER_ID);
    assertThat(rejectReason(json(Map.of("payload", Map.of("userId", "nope"))))).isEqualTo(Reason.INVALID_USER_UUID);
  }

  @Test
  void aPayloadUserIdThatDisagreesWithAggregateIdIsRejected() {
    Map<String, Object> overrides = new LinkedHashMap<>();
    overrides.put("payload", Map.of("userId", RegistrationEventFixtures.deterministicUser(2).toString()));
    assertThat(rejectReason(json(overrides))).isEqualTo(Reason.PAYLOAD_MISMATCH);
  }

  @Test
  void aMissingOrWrongAggregateTypeIsRejected() {
    assertThat(rejectReason(json(Map.of("aggregateType", "user")))).isEqualTo(Reason.MALFORMED_ENVELOPE);
    assertThat(rejectReason(json(Map.of("aggregateType", RegistrationEventFixtures.REMOVE))))
        .isEqualTo(Reason.MISSING_REQUIRED_FIELD);
    assertThat(rejectReason(json(Map.of("aggregateType", "")))).isEqualTo(Reason.MISSING_REQUIRED_FIELD);
  }

  @Test
  void aMissingProducerOrTraceIdIsRejected() {
    assertThat(rejectReason(json(Map.of("producer", RegistrationEventFixtures.REMOVE))))
        .isEqualTo(Reason.MISSING_REQUIRED_FIELD);
    assertThat(rejectReason(json(Map.of("producer", "")))).isEqualTo(Reason.MISSING_REQUIRED_FIELD);
    assertThat(rejectReason(json(Map.of("traceId", RegistrationEventFixtures.REMOVE))))
        .isEqualTo(Reason.MISSING_REQUIRED_FIELD);
  }

  @Test
  void anInvalidOrMissingCorrelationIdIsRejected() {
    assertThat(rejectReason(json(Map.of("correlationId", "has spaces!")))).isEqualTo(Reason.INVALID_LINEAGE);
    assertThat(rejectReason(json(Map.of("correlationId", "x".repeat(65))))).isEqualTo(Reason.INVALID_LINEAGE);
    assertThat(rejectReason(json(Map.of("correlationId", "")))).isEqualTo(Reason.INVALID_LINEAGE);
    assertThat(rejectReason(json(Map.of("correlationId", RegistrationEventFixtures.REMOVE))))
        .isEqualTo(Reason.MISSING_REQUIRED_FIELD);
  }

  @Test
  void anInvalidCausationIdValueIsRejected() {
    assertThat(rejectReason(json(Map.of("causationId", "has spaces!")))).isEqualTo(Reason.INVALID_CAUSATION_ID);
    assertThat(rejectReason(json(Map.of("causationId", "x".repeat(65))))).isEqualTo(Reason.INVALID_CAUSATION_ID);
    assertThat(rejectReason(json(Map.of("causationId", 5)))).isEqualTo(Reason.INVALID_CAUSATION_ID);
  }

  @Test
  void aCausationIdEqualToEventIdOrCorrelationIdIsRejected() {
    String eventId = UUID.randomUUID().toString();
    assertThat(rejectReason(json(Map.of("eventId", eventId, "causationId", eventId))))
        .isEqualTo(Reason.INVALID_CAUSATION_ID);
    String corr = "root-correlation";
    assertThat(rejectReason(json(Map.of("correlationId", corr, "causationId", corr))))
        .isEqualTo(Reason.INVALID_CAUSATION_ID);
  }

  @Test
  void aNonRfc3339TimestampIsRejected() {
    assertThat(rejectReason(json(Map.of("occurredAt", "yesterday")))).isEqualTo(Reason.INVALID_TIMESTAMP);
    assertThat(rejectReason(json(Map.of("occurredAt", "2026-09-07T12:00:00")))).isEqualTo(Reason.INVALID_TIMESTAMP);
    assertThat(rejectReason(json(Map.of("occurredAt", RegistrationEventFixtures.REMOVE))))
        .isEqualTo(Reason.INVALID_TIMESTAMP);
  }

  // ---- RFC 3339 date-time parity matrix (W2-D remediation, second re-audit) -------------
  // Empirically verified against the LIVE contracts/codegen Ajv2020 + ajv-formats pipeline
  // (ajv-formats 3.0.1, full mode, strictTimeZone=true) — see RegistrationEventValidator's
  // ISO_DATE/ISO_TIME javadoc. java.time.OffsetDateTime#parse alone accepts/rejects a
  // DIFFERENT domain and must never be used for this field.

  @Test
  void aCanonicalDateTimeWithASecondsFieldAndZOffsetValidates() {
    assertThat(validator.validate(json(Map.of("occurredAt", "2026-09-11T00:00:00Z")))).isNotNull();
  }

  @Test
  void aCanonicalDateTimeWithFractionalSecondsValidates() {
    assertThat(validator.validate(json(Map.of("occurredAt", "2026-09-11T00:00:00.123Z")))).isNotNull();
  }

  @Test
  void aCanonicalDateTimeWithAnHourMinuteOffsetValidates() {
    assertThat(validator.validate(json(Map.of("occurredAt", "2026-09-11T00:00:00+03:00")))).isNotNull();
  }

  @Test
  void aCanonicalLeapSecondValidates() {
    // ajv-formats' full-mode "date-time" accepts a genuine UTC leap second.
    assertThat(validator.validate(json(Map.of("occurredAt", "1990-12-31T23:59:60Z")))).isNotNull();
  }

  @Test
  void aDateTimeMissingTheSecondsFieldIsRejected() {
    assertThat(rejectReason(json(Map.of("occurredAt", "2026-09-11T00:00Z")))).isEqualTo(Reason.INVALID_TIMESTAMP);
  }

  @Test
  void aDateTimeWithSecondsInTheOffsetIsRejected() {
    assertThat(rejectReason(json(Map.of("occurredAt", "2026-09-11T00:00:00+01:02:03"))))
        .isEqualTo(Reason.INVALID_TIMESTAMP);
  }

  @Test
  void aDateTimeMissingTheTimezoneIsRejected() {
    assertThat(rejectReason(json(Map.of("occurredAt", "2026-09-11T00:00:00")))).isEqualTo(Reason.INVALID_TIMESTAMP);
  }

  @Test
  void aDateTimeWithAnInvalidMonthIsRejected() {
    assertThat(rejectReason(json(Map.of("occurredAt", "2026-13-01T00:00:00Z")))).isEqualTo(Reason.INVALID_TIMESTAMP);
  }

  @Test
  void aDateTimeWithAnInvalidDayIsRejected() {
    assertThat(rejectReason(json(Map.of("occurredAt", "2026-09-32T00:00:00Z")))).isEqualTo(Reason.INVALID_TIMESTAMP);
    // 2026 is not a leap year — Feb 29 does not exist in it.
    assertThat(rejectReason(json(Map.of("occurredAt", "2026-02-29T00:00:00Z")))).isEqualTo(Reason.INVALID_TIMESTAMP);
    assertThat(validator.validate(json(Map.of("occurredAt", "2024-02-29T00:00:00Z")))).isNotNull(); // 2024 IS leap
  }

  @Test
  void aWhitespacePaddedDateTimeIsRejectedNeverTrimmed() {
    assertThat(rejectReason(json(Map.of("occurredAt", " 2026-09-11T00:00:00Z")))).isEqualTo(Reason.INVALID_TIMESTAMP);
    assertThat(rejectReason(json(Map.of("occurredAt", "2026-09-11T00:00:00Z ")))).isEqualTo(Reason.INVALID_TIMESTAMP);
  }

  @Test
  void aNonStringOccurredAtIsRejected() {
    assertThat(rejectReason(json(Map.of("occurredAt", 12345)))).isEqualTo(Reason.INVALID_TIMESTAMP);
  }

  @Test
  void aLowercaseSeparatorAndOffsetDesignatorValidates() {
    // the canonical validator's date-time split/offset match is case-insensitive.
    assertThat(validator.validate(json(Map.of("occurredAt", "2026-09-11t00:00:00z")))).isNotNull();
  }

  @Test
  void aSpaceSeparatedDateTimeValidates() {
    assertThat(validator.validate(json(Map.of("occurredAt", "2026-09-11 00:00:00Z")))).isNotNull();
  }

  @Test
  void anOffsetWithoutMinutesOrColonValidates() {
    assertThat(validator.validate(json(Map.of("occurredAt", "2026-09-11T00:00:00+01")))).isNotNull();
    assertThat(validator.validate(json(Map.of("occurredAt", "2026-09-11T00:00:00+0100")))).isNotNull();
  }

  @Test
  void anInvalidTraceparentIsRejected() {
    assertThat(rejectReason(json(Map.of("traceparent", "00-abc-def-01")))).isEqualTo(Reason.INVALID_TRACEPARENT);
    assertThat(rejectReason(json(Map.of("traceparent", "00-" + "0".repeat(32) + "-" + "1".repeat(16) + "-01"))))
        .as("all-zero trace-id is invalid")
        .isEqualTo(Reason.INVALID_TRACEPARENT);
    assertThat(rejectReason(json(Map.of("traceparent", "ff-" + "a".repeat(32) + "-" + "b".repeat(16) + "-01"))))
        .as("version ff is invalid")
        .isEqualTo(Reason.INVALID_TRACEPARENT);
  }

  @Test
  void anInvalidTracestateIsRejected() {
    assertThat(rejectReason(json(Map.of("tracestate", "kpss=é")))).isEqualTo(Reason.INVALID_TRACESTATE); // non-ASCII
    assertThat(rejectReason(json(Map.of("tracestate", "tab\there")))).isEqualTo(Reason.INVALID_TRACESTATE); // control char
    assertThat(rejectReason(json(Map.of("tracestate", "   ")))).isEqualTo(Reason.INVALID_TRACESTATE); // whitespace only
    assertThat(rejectReason(json(Map.of("tracestate", "x".repeat(513)))))
        .as("maxLength 512")
        .isEqualTo(Reason.INVALID_TRACESTATE);
  }

  @Test
  void anInvalidAggregateVersionIsRejected() {
    assertThat(rejectReason(json(Map.of("aggregateVersion", -1)))).isEqualTo(Reason.INVALID_AGGREGATE_VERSION);
    assertThat(rejectReason(json(Map.of("aggregateVersion", 1.5)))).isEqualTo(Reason.INVALID_AGGREGATE_VERSION);
    assertThat(rejectReason(json(Map.of("aggregateVersion", "5")))).isEqualTo(Reason.INVALID_AGGREGATE_VERSION);
    assertThat(rejectReason(json(Map.of("aggregateVersion", true)))).isEqualTo(Reason.INVALID_AGGREGATE_VERSION);
  }
}
