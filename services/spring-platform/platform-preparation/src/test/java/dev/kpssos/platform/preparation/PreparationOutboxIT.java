package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.RelayResult;
import dev.kpssos.platform.preparation.PreparationRepository.BaselineCandidate;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

/**
 * Real PostgreSQL 17 — {@code PreparationCreated} is wired through the EXISTING transactional-outbox
 * convention (§M9.3), reusing {@code OutboxStore} / {@code OutboxRelay} unchanged against
 * Preparation's own schema-pinned outbox: state + outbox record in ONE transaction, at-least-once
 * relay publication, and an envelope compatible with the accepted W3-A contract
 * ({@code contracts/schema/events/preparation-created.v1.json}).
 */
class PreparationOutboxIT {

  private static final Pattern LINEAGE_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");
  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;
  private static final ObjectMapper JSON = new ObjectMapper();

  // ---- contract compatibility ----------------------------------------------------------------------------

  private static JsonNode envelopeFor(PreparationStack s, UUID preparationId) throws Exception {
    String json =
        s.ds.jdbc().sql("SELECT envelope::text FROM preparation.platform_outbox WHERE aggregate_id = ?").param(preparationId.toString()).query(String.class).single();
    return JSON.readTree(json);
  }

  private static void assertEnvelopeMatchesTheAcceptedContract(JsonNode e, Preparation p, String expectedCorrelationId) {
    assertThat(e.path("type").asText()).isEqualTo("preparation.preparationCreated");
    assertThat(e.path("version").asText()).matches("^1\\.\\d+\\.\\d+$");
    assertThat(e.path("producer").asText()).isEqualTo("platform-preparation");
    assertThat(UUID.fromString(e.path("eventId").asText())).isNotNull();
    assertThat(e.path("occurredAt").asText()).isNotBlank();

    assertThat(e.has("correlationId")).isTrue();
    assertThat(e.path("correlationId").asText()).isEqualTo(expectedCorrelationId);
    assertThat(LINEAGE_ID.matcher(e.path("correlationId").asText()).matches()).isTrue();
    assertThat(e.has("causationId")).as("REQUIRED key; null only at a genuine root").isTrue();
    assertThat(e.path("causationId").isNull()).isTrue();

    assertThat(e.path("aggregateType").asText()).isEqualTo("preparation");
    assertThat(e.path("aggregateId").asText()).isEqualTo(p.id().toString());

    JsonNode payload = e.path("payload");
    assertThat(payload.path("preparationId").asText()).isEqualTo(p.id().toString());
    assertThat(payload.path("userId").asText()).isEqualTo(p.userId().toString());
    assertThat(payload.path("examVersionId").asText()).isEqualTo(p.examVersionId().toString());
    assertThat(payload.path("curriculumVersionId").asText()).isEqualTo(p.curriculumVersionId().toString());
    assertThat(payload.size()).as("bounded payload: the four stable identifiers only").isEqualTo(4);
  }

  @Test
  void aUserCreatedPreparationPublishesAContractCompatibleEnvelope() throws Exception {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      Preparation created = s.create(SyntheticLearners.U1);

      assertThat(s.count("platform_outbox")).isEqualTo(1);
      assertEnvelopeMatchesTheAcceptedContract(envelopeFor(s, created.id()), created, "it-req");
    }
  }

  @Test
  void aMigrationBaselinePublishesAContractCompatibleEnvelopeCorrelatedToTheRunKey() throws Exception {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      s.migration.run(new SyntheticLearners.FixtureSource(List.of(SyntheticLearners.learner(SyntheticLearners.U1))), 10);
      Preparation baseline = s.repo.findByUser(SyntheticLearners.U1).get(0);

      assertEnvelopeMatchesTheAcceptedContract(envelopeFor(s, baseline.id()), baseline, "kpss-single-user-v1");
    }
  }

  // ---- atomicity: no dual-write -------------------------------------------------------------------------------

  /** An envelope that violates the outbox size CHECK, so the outbox INSERT fails AFTER the state rows were written. */
  private static OutboxEnvelope oversizedEventFor(Preparation preparation) {
    StringBuilder blob = new StringBuilder();
    while (blob.length() < 30_000) blob.append(UUID.randomUUID()); // incompressible
    return new OutboxEnvelope(
        UUID.randomUUID().toString(),
        "preparation.preparationCreated",
        "1.0.0",
        Instant.now().toString(),
        "platform-preparation",
        "atomicity-it",
        null,
        "preparation",
        preparation.id().toString(),
        null,
        null,
        null,
        Map.of("preparationId", preparation.id().toString(), "blob", blob.toString()));
  }

  @Test
  void aFailedOutboxAppendRollsBackAUserCreatedPreparation() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      Preparation prep = Preparation.userCreated(UUID.randomUUID(), SyntheticLearners.U1, PreparationStack.EXAM, PreparationStack.CURRICULUM, Instant.now());

      assertThatThrownBy(() -> s.repo.createUserPreparation(prep, oversizedEventFor(prep))).isInstanceOf(RuntimeException.class);

      assertThat(s.count("preparation")).as("no Preparation without its event").isZero();
      assertThat(s.count("platform_outbox")).isZero();
      // and the very same Preparation is still cleanly creatable afterwards
      s.repo.createUserPreparation(prep, PreparationEvents.created(prep, "atomicity-it-retry", Instant.now()));
      assertThat(s.count("preparation")).isEqualTo(1);
      assertThat(s.count("platform_outbox")).isEqualTo(1);
    }
  }

  @Test
  void aFailedOutboxAppendRollsBackTheWholeBaselineBatchIncludingMapPointerAndCheckpoint() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      Instant now = Instant.parse("2026-09-30T12:00:00Z");
      Preparation first = baselineFor(SyntheticLearners.U1, now);
      Preparation second = baselineFor(SyntheticLearners.U2, now);
      // the FIRST learner is fully valid; the SECOND learner's event is bad — so the first one's
      // already-inserted rows must be rolled back with it
      List<BaselineCandidate> batch =
          List.of(
              new BaselineCandidate(first, PreparationEvents.created(first, TARGET.migratedFrom(), now)),
              new BaselineCandidate(second, oversizedEventFor(second)));

      s.repo.startOrResumeCheckpoint(TARGET.migratedFrom(), now);
      assertThatThrownBy(() -> s.repo.applyBaselineBatch(TARGET.migratedFrom(), batch, SyntheticLearners.U2, now)).isInstanceOf(RuntimeException.class);

      assertThat(s.count("preparation")).isZero();
      assertThat(s.count("legacy_user_preparation_map")).isZero();
      assertThat(s.count("selected_preparation")).isZero();
      assertThat(s.count("platform_outbox")).isZero();
      var cp = s.repo.findCheckpoint(TARGET.migratedFrom()).orElseThrow();
      assertThat(cp.lastUserId()).as("the cursor did not advance past a failed batch").isNull();
      assertThat(cp.processedCount()).isZero();
    }
  }

  private static Preparation baselineFor(UUID user, Instant at) {
    return Preparation.migrationBaseline(TARGET.baselinePreparationId(user), user, TARGET.examVersionId(), TARGET.curriculumVersionId(), at, TARGET.migratedFrom());
  }

  // ---- relay: at-least-once, retry, idempotent replay ---------------------------------------------------------------

  private static final class RecordingBackbone implements EventBackbone {
    final List<OutboxEnvelope> delivered = new ArrayList<>();
    private final Set<String> seen = new HashSet<>();
    private int failuresRemaining;

    RecordingBackbone failFirst(int n) {
      this.failuresRemaining = n;
      return this;
    }

    @Override
    public PublishOutcome publish(OutboxEnvelope envelope) {
      if (failuresRemaining > 0) {
        failuresRemaining--;
        throw new IllegalStateException("simulated transport failure");
      }
      if (!seen.add(envelope.eventId())) return PublishOutcome.ALREADY_PRESENT;
      delivered.add(envelope);
      return PublishOutcome.PUBLISHED;
    }
  }

  @Test
  void theExistingRelayDrainsEveryBaselineEventAtLeastOnce() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(5);
      s.migration.run(new SyntheticLearners.FixtureSource(learners), 2);

      RecordingBackbone backbone = new RecordingBackbone();
      OutboxRelay relay = new OutboxRelay(s.outbox, backbone, new DataSourceTransactionManager(s.ds.dataSource()));
      RelayResult result = relay.drainOnce(50);

      assertThat(result.claimed()).isEqualTo(5);
      assertThat(result.published()).isEqualTo(5);
      assertThat(backbone.delivered).extracting(OutboxEnvelope::aggregateId).containsExactlyInAnyOrderElementsOf(
          learners.stream().map(l -> TARGET.baselinePreparationId(l.userId()).toString()).toList());
      assertThat(backbone.delivered).allSatisfy(e -> {
        assertThat(e.type()).isEqualTo("preparation.preparationCreated");
        assertThat(e.correlationId()).isEqualTo("kpss-single-user-v1");
        assertThat(e.causationId()).isNull();
      });
      assertThat(s.ds.jdbc().sql("SELECT count(*)::bigint FROM preparation.platform_outbox WHERE processed_at IS NULL").query(Long.class).single()).isZero();
    }
  }

  @Test
  void aTransportFailureLeavesTheEventPendingAndTheNextDrainDeliversItThenReplayIsIdempotent() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      Preparation created = s.create(SyntheticLearners.U1);
      RecordingBackbone backbone = new RecordingBackbone().failFirst(1);
      OutboxRelay relay = new OutboxRelay(s.outbox, backbone, new DataSourceTransactionManager(s.ds.dataSource()));

      RelayResult first = relay.drainOnce(10);
      assertThat(first.failed()).isEqualTo(1);
      assertThat(first.published()).isZero();
      assertThat(s.ds.jdbc().sql("SELECT count(*)::bigint FROM preparation.platform_outbox WHERE processed_at IS NULL").query(Long.class).single())
          .as("still pending after a transport failure")
          .isEqualTo(1);
      assertThat(s.ds.jdbc().sql("SELECT attempt_count FROM preparation.platform_outbox WHERE aggregate_id = ?").param(created.id().toString()).query(Integer.class).single())
          .isEqualTo(1);

      RelayResult second = relay.drainOnce(10);
      assertThat(second.published()).isEqualTo(1);
      assertThat(backbone.delivered).hasSize(1);

      // the backbone is handed the same event id again (a replay): ALREADY_PRESENT, never a duplicate
      assertThat(backbone.publish(backbone.delivered.get(0))).isEqualTo(EventBackbone.PublishOutcome.ALREADY_PRESENT);
      assertThat(backbone.delivered).hasSize(1);
    }
  }
}
