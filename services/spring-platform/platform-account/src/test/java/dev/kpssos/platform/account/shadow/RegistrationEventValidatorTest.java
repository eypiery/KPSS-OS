package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.shadow.RegistrationEventRejection.Reason;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Unit — strict {@code account.registered} contract parsing (no container). Every REQUIRED
 * field and value pattern is enforced; the tolerant-reader contract tolerates an unknown
 * extra field. A rejected event never reaches {@code AccountStanding}.
 */
class RegistrationEventValidatorTest {

  private final RegistrationEventValidator validator = new RegistrationEventValidator(new ObjectMapper());

  private Reason rejectReason(String json) {
    RegistrationEventRejection rejection =
        catchThrowableOfType(() -> validator.validate(json), RegistrationEventRejection.class);
    return rejection == null ? null : rejection.reason();
  }

  private String json(Map<String, Object> overrides) {
    return RegistrationEventFixtures.rawJson(RegistrationEventFixtures.deterministicUser(1), overrides);
  }

  @Test
  void aWellFormedRegistrationValidatesToATypedEvent() {
    UUID user = RegistrationEventFixtures.deterministicUser(7);
    String raw = RegistrationEventFixtures.rawJson(user, Map.of("traceparent", "00-abc-def-01", "tracestate", "x=1"));
    ValidatedRegistrationEvent event = validator.validate(raw);
    assertThat(event.userId()).isEqualTo(user);
    assertThat(event.eventId()).isNotNull();
    assertThat(event.occurredAt()).isBeforeOrEqualTo(Instant.now().plusSeconds(5));
    assertThat(event.traceparent()).isEqualTo("00-abc-def-01");
    assertThat(event.tracestate()).isEqualTo("x=1");
  }

  @Test
  void anUnknownExtraFieldIsToleratedTolerantReader() {
    ValidatedRegistrationEvent event = validator.validate(json(Map.of("somethingNew", "ignored")));
    assertThat(event).isNotNull();
  }

  @Test
  void unparseableJsonIsRejected() {
    assertThat(rejectReason("not json at all")).isEqualTo(Reason.UNPARSEABLE_JSON);
    assertThat(rejectReason("")).isEqualTo(Reason.UNPARSEABLE_JSON);
  }

  @Test
  void aNonObjectEnvelopeIsRejected() {
    assertThat(rejectReason("[1,2,3]")).isEqualTo(Reason.MALFORMED_ENVELOPE);
  }

  @Test
  void aWrongEventTypeIsRejected() {
    assertThat(rejectReason(json(Map.of("type", "account.status.changed")))).isEqualTo(Reason.WRONG_TYPE);
    assertThat(rejectReason(json(Map.of("type", "account.deletion_requested")))).isEqualTo(Reason.WRONG_TYPE);
    assertThat(rejectReason(json(Map.of("type", RegistrationEventFixtures.REMOVE)))).isEqualTo(Reason.WRONG_TYPE);
  }

  @Test
  void anEnvelopeMajorOtherThanOneIsRejected() {
    assertThat(rejectReason(json(Map.of("version", "2.0.0")))).isEqualTo(Reason.WRONG_VERSION);
    assertThat(rejectReason(json(Map.of("version", "1.0")))).isEqualTo(Reason.WRONG_VERSION);
    assertThat(rejectReason(json(Map.of("version", RegistrationEventFixtures.REMOVE)))).isEqualTo(Reason.WRONG_VERSION);
  }

  @Test
  void aMissingOrMalformedEventIdIsRejected() {
    assertThat(rejectReason(json(Map.of("eventId", RegistrationEventFixtures.REMOVE)))).isEqualTo(Reason.MISSING_EVENT_ID);
    assertThat(rejectReason(json(Map.of("eventId", "not-a-uuid")))).isEqualTo(Reason.MALFORMED_EVENT_ID);
  }

  @Test
  void aMissingOrInvalidPayloadUserIdIsRejected() {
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
  void aWrongAggregateTypeIsRejected() {
    assertThat(rejectReason(json(Map.of("aggregateType", "user")))).isEqualTo(Reason.MALFORMED_ENVELOPE);
  }

  @Test
  void aMissingProducerOrTraceIdIsRejected() {
    assertThat(rejectReason(json(Map.of("producer", RegistrationEventFixtures.REMOVE)))).isEqualTo(Reason.MALFORMED_ENVELOPE);
    assertThat(rejectReason(json(Map.of("traceId", RegistrationEventFixtures.REMOVE)))).isEqualTo(Reason.MALFORMED_ENVELOPE);
  }

  @Test
  void anInvalidLineageIsRejected() {
    assertThat(rejectReason(json(Map.of("correlationId", "has spaces!")))).isEqualTo(Reason.INVALID_LINEAGE);
    assertThat(rejectReason(json(Map.of("correlationId", "x".repeat(65))))).isEqualTo(Reason.INVALID_LINEAGE);
  }

  @Test
  void aCausationIdEqualToEventIdOrCorrelationIdIsRejected() {
    String eventId = UUID.randomUUID().toString();
    assertThat(rejectReason(json(Map.of("eventId", eventId, "causationId", eventId)))).isEqualTo(Reason.INVALID_LINEAGE);
    String corr = "root-correlation";
    assertThat(rejectReason(json(Map.of("correlationId", corr, "causationId", corr)))).isEqualTo(Reason.INVALID_LINEAGE);
  }

  @Test
  void aNonIsoTimestampIsRejected() {
    assertThat(rejectReason(json(Map.of("occurredAt", "yesterday")))).isEqualTo(Reason.INVALID_TIMESTAMP);
    assertThat(rejectReason(json(Map.of("occurredAt", RegistrationEventFixtures.REMOVE)))).isEqualTo(Reason.INVALID_TIMESTAMP);
  }

  @Test
  void aNullCausationIdIsAcceptedAsARoot() {
    Map<String, Object> overrides = new LinkedHashMap<>();
    overrides.put("causationId", RegistrationEventFixtures.REMOVE);
    ValidatedRegistrationEvent event = validator.validate(json(overrides));
    assertThat(event.causationId()).isNull();
  }
}
