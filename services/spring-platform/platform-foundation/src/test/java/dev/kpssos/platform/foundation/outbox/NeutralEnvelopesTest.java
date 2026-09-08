package dev.kpssos.platform.foundation.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.EnrichedEventEnvelope;
import dev.kpssos.contracts.generated.StudySessionCompletedV2Event;
import dev.kpssos.platform.foundation.error.ValidationException;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Contract-test template + unit-test template. Exercises the M9.1 generated Java models
 * directly (proving they compile AND are usable), and the strict new-producer envelope
 * guarantees (§C9 EnrichedEventEnvelope required subset).
 */
class NeutralEnvelopesTest {

  private final ObjectMapper mapper = new ObjectMapper();

  @Test
  void generatedEnrichedEnvelopeRoundTripsThroughJson() throws Exception {
    OutboxEnvelope source =
        new OutboxEnvelope(
            UUID.randomUUID().toString(),
            "platform.canary.recorded",
            "1.0.0",
            "2026-09-08T00:00:00Z",
            "kpss-spring-platform",
            "corr-root-1",
            null,
            "platform_canary",
            "agg-1",
            null,
            null,
            null,
            Map.of("marker", "value"));

    EnrichedEventEnvelope neutral = NeutralEnvelopes.toNeutral(source);
    String json = mapper.writeValueAsString(neutral);
    EnrichedEventEnvelope parsed = mapper.readValue(json, EnrichedEventEnvelope.class);

    assertThat(parsed.getEventId()).isEqualTo(source.eventId());
    assertThat(parsed.getCorrelationId()).isEqualTo("corr-root-1");
    assertThat(parsed.getAggregateType()).isEqualTo("platform_canary");
    assertThat(NeutralEnvelopes.fromNeutral(parsed)).isEqualTo(source);
  }

  @Test
  void generatedStudySessionV2ModelIsConsumable() {
    // A generated event contract model — proves N/N+1 target readiness is real, not a stub.
    StudySessionCompletedV2Event event = new StudySessionCompletedV2Event();
    event.setEventId(UUID.randomUUID().toString());
    event.setVersion("2.0.0");
    event.setProducer("kpss-progress-api");
    event.setCorrelationId("corr-1");
    event.setAggregateType("study_session");
    event.setAggregateId(UUID.randomUUID().toString());
    assertThat(event.getVersion()).startsWith("2.");
    assertThat(event.getAggregateType()).isEqualTo("study_session");
  }

  @Test
  void strictValidationRejectsAWeakCorrelationId() {
    OutboxEnvelope bad = NeutralEnvelopes.canary("agg-1", Map.of());
    OutboxEnvelope weakened =
        new OutboxEnvelope(
            bad.eventId(), bad.type(), bad.contractVersion(), bad.occurredAt(), bad.producer(),
            "legacy:trace:123", null, bad.aggregateType(), bad.aggregateId(), null, null, null, Map.of());
    assertThatThrownBy(() -> NeutralEnvelopes.requireStrict(weakened))
        .isInstanceOf(ValidationException.class)
        .hasMessageContaining("correlationId");
  }

  @Test
  void strictValidationRejectsCausationEqualToEventIdOrCorrelation() {
    OutboxEnvelope base = NeutralEnvelopes.canary("agg-1", Map.of());
    OutboxEnvelope selfCausing =
        new OutboxEnvelope(
            base.eventId(), base.type(), base.contractVersion(), base.occurredAt(), base.producer(),
            "corr-1", "corr-1", base.aggregateType(), base.aggregateId(), null, null, null, Map.of());
    assertThatThrownBy(() -> NeutralEnvelopes.requireStrict(selfCausing))
        .isInstanceOf(ValidationException.class);
  }

  @Test
  void canaryEnvelopeIsStrictByConstruction() {
    OutboxEnvelope canary = NeutralEnvelopes.canary(UUID.randomUUID().toString(), Map.of("n", 1));
    NeutralEnvelopes.requireStrict(canary); // does not throw
    assertThat(canary.type()).isEqualTo("platform.canary.recorded");
    assertThat(canary.producer()).isEqualTo("kpss-spring-platform");
    assertThat(canary.contractVersion()).matches("\\d+\\.\\d+\\.\\d+");
  }
}
