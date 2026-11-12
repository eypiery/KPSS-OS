package dev.kpssos.platform.knowledgeengine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.outbox.RelayResult;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning.Fixtures;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real PostgreSQL 17 — the Knowledge Engine outbox is wired through the EXISTING transactional-outbox
 * convention (§M9.3), reusing {@code OutboxStore} / {@code OutboxRelay} unchanged against the
 * context's own schema-pinned {@code knowledge_engine.platform_outbox}: a ContentVersion and its
 * publication event commit in ONE transaction (FTA17), the relay publishes at least once, and the
 * 16384-byte envelope cap (brief C12) admits an identity + hash event but refuses a body-carrying one.
 */
class KnowledgeEngineOutboxIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Instant AT = Instant.parse("2026-11-12T10:00:00Z");

  /** A content_version.published-shaped envelope: identity, hash, kind, sequence, timestamps — never the body. */
  private static OutboxEnvelope publishedEvent(ContentVersionRecord v, Object extraPayloadField) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("contentVersionId", v.id().toString());
    payload.put("artifactKind", v.artifactKind());
    payload.put("artifactId", v.artifactId().toString());
    payload.put("publishSequence", v.publishSequence());
    payload.put("contentHash", v.contentHash());
    payload.put("origin", v.origin());
    payload.put("publishedAt", v.publishedAt().toString());
    if (extraPayloadField != null) payload.put("body", extraPayloadField);
    return new OutboxEnvelope(
        UUID.randomUUID().toString(),
        "knowledge_engine.content_version.published",
        "1.0.0",
        AT.toString(),
        "platform-knowledge-engine",
        "w5a-outbox-it",
        null,
        "knowledge_engine_content_version",
        v.id().toString(),
        null,
        null,
        null,
        payload);
  }

  private static ContentVersionRecord version(UUID id, int sequence) {
    return new ContentVersionRecord(
        id,
        "block",
        Fixtures.BLOCK,
        sequence,
        "1.0.0",
        "{\"kind\":\"block\"}",
        "a".repeat(64),
        sequence == 1 ? "MIGRATION_BASELINE" : "LEGACY_SHADOW",
        AT,
        sequence == 1 ? "MIGRATION_TIME" : "LEGACY_FACT");
  }

  private static String incompressible(int length) {
    StringBuilder blob = new StringBuilder();
    while (blob.length() < length) blob.append(UUID.randomUUID());
    return blob.toString();
  }

  private record Stack(ContextBoundDataSource ds, OutboxStore outbox, PostgresKnowledgeEngineRepository repo) implements AutoCloseable {
    static Stack of(KnowledgeEngineProvisioning p) {
      ContextBoundDataSource ds = p.newRuntimeDataSource();
      OutboxStore outbox = new OutboxStore(ds.jdbc(), new ObjectMapper());
      return new Stack(ds, outbox, new PostgresKnowledgeEngineRepository(ds.dataSource(), outbox));
    }

    @Override
    public void close() {
      ds.close();
    }
  }

  // ---- atomicity: no dual-write -----------------------------------------------------------------------

  @Test
  void aContentVersionAndItsPublicationEventCommitTogether() throws Exception {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Fixtures.parents(s.ds().jdbc());
      ContentVersionRecord v = version(UUID.randomUUID(), 1);
      s.repo().appendContentVersion(v, publishedEvent(v, null));

      assertThat(s.repo().countRows("content_version")).isEqualTo(1);
      assertThat(s.repo().countRows("platform_outbox")).isEqualTo(1);
      assertThat(s.repo().latestPublishSequence("block", Fixtures.BLOCK)).isEqualTo(OptionalInt.of(1));
      assertThat(s.repo().latestPublishSequence("block", UUID.randomUUID())).isEmpty();

      JsonNode e =
          JSON.readTree(
              s.ds().jdbc().sql("SELECT envelope::text FROM knowledge_engine.platform_outbox WHERE aggregate_id = ?").param(v.id().toString()).query(String.class).single());
      assertThat(e.path("type").asText()).isEqualTo("knowledge_engine.content_version.published");
      assertThat(e.path("payload").path("contentHash").asText()).isEqualTo(v.contentHash());
      assertThat(e.path("payload").has("body")).as("never the body").isFalse();
    }
  }

  @Test
  void aFailedOutboxAppendRollsTheContentVersionBack() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Fixtures.parents(s.ds().jdbc());
      ContentVersionRecord v = version(UUID.randomUUID(), 1);

      assertThatThrownBy(() -> s.repo().appendContentVersion(v, publishedEvent(v, incompressible(30_000))))
          .as("a body-carrying event breaks the 16384-byte cap")
          .hasStackTraceContaining("chk_knowledge_engine_outbox_envelope_size");

      assertThat(s.repo().countRows("content_version")).as("no ContentVersion without its event").isZero();
      assertThat(s.repo().countRows("platform_outbox")).isZero();

      s.repo().appendContentVersion(v, publishedEvent(v, null));
      assertThat(s.repo().countRows("content_version")).isEqualTo(1);
      assertThat(s.repo().countRows("platform_outbox")).isEqualTo(1);
    }
  }

  @Test
  void aRejectedContentVersionLeavesNoOrphanEvent() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Fixtures.parents(s.ds().jdbc());
      ContentVersionRecord first = version(UUID.randomUUID(), 1);
      s.repo().appendContentVersion(first, publishedEvent(first, null));

      ContentVersionRecord sameSequence = version(UUID.randomUUID(), 1);
      assertThatThrownBy(() -> s.repo().appendContentVersion(sameSequence, publishedEvent(sameSequence, null)))
          .hasStackTraceContaining("uq_content_version_sequence");
      assertThat(s.repo().countRows("content_version")).isEqualTo(1);
      assertThat(s.repo().countRows("platform_outbox")).as("the event of the rejected version rolled back with it").isEqualTo(1);
    }
  }

  /** W5-F advances its checkpoint in the SAME tx as the page it covers: the append must JOIN an outer tx. */
  @Test
  void anOuterTransactionRollbackTakesTheContentVersionAndItsEventWithIt() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Fixtures.parents(s.ds().jdbc());
      TransactionTemplate outer = new TransactionTemplate(new DataSourceTransactionManager(s.ds().dataSource()));
      ContentVersionRecord v = version(UUID.randomUUID(), 1);

      outer.executeWithoutResult(
          status -> {
            s.repo().appendContentVersion(v, publishedEvent(v, null));
            status.setRollbackOnly();
          });
      assertThat(s.repo().countRows("content_version")).as("no ContentVersion survives the caller's rollback").isZero();
      assertThat(s.repo().countRows("platform_outbox")).isZero();

      outer.executeWithoutResult(status -> s.repo().appendContentVersion(v, publishedEvent(v, null)));
      assertThat(s.repo().countRows("content_version")).isEqualTo(1);
      assertThat(s.repo().countRows("platform_outbox")).isEqualTo(1);
    }
  }

  @Test
  void aContentVersionRecordRejectsMissingOrMalformedValuesWithIllegalArgument() {
    UUID id = UUID.randomUUID();
    String hash = "a".repeat(64);
    assertThatThrownBy(() -> new ContentVersionRecord(id, null, Fixtures.BLOCK, 1, null, "{}", hash, "MIGRATION_BASELINE", AT, "MIGRATION_TIME"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new ContentVersionRecord(id, "block", Fixtures.BLOCK, 1, null, "{}", hash, null, AT, "MIGRATION_TIME"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new ContentVersionRecord(id, "block", Fixtures.BLOCK, 1, null, "{}", hash, "MIGRATION_BASELINE", AT, null))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new ContentVersionRecord(id, "block", Fixtures.BLOCK, 1, "1.0.0\n", "{}", hash, "MIGRATION_BASELINE", AT, "MIGRATION_TIME"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new ContentVersionRecord(id, "block", Fixtures.BLOCK, 1, null, "{}", hash + "\n", "MIGRATION_BASELINE", AT, "MIGRATION_TIME"))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void theRepositoryOnlyCountsTheClosedTableSet() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        Stack s = Stack.of(p)) {
      for (String table : KnowledgeEngineSchema.allTables()) {
        assertThat(s.repo().countRows(table)).as(table).isZero();
      }
      for (String bogus : new String[] {"preparation", "concept; DROP TABLE x", "public.platform_outbox", ""}) {
        assertThatThrownBy(() -> s.repo().countRows(bogus)).isInstanceOf(IllegalArgumentException.class);
      }
    }
  }

  // ---- relay: at-least-once, retry, idempotent replay -----------------------------------------------------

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
  void theExistingRelayDrainsEveryPublicationEventAtLeastOnceAndRetriesAfterATransportFailure() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        Stack s = Stack.of(p)) {
      Fixtures.parents(s.ds().jdbc());
      ContentVersionRecord v1 = version(UUID.randomUUID(), 1);
      ContentVersionRecord v2 = version(UUID.randomUUID(), 2);
      s.repo().appendContentVersion(v1, publishedEvent(v1, null));
      s.repo().appendContentVersion(v2, publishedEvent(v2, null));

      RecordingBackbone backbone = new RecordingBackbone().failFirst(1);
      OutboxRelay relay = new OutboxRelay(s.outbox(), backbone, new DataSourceTransactionManager(s.ds().dataSource()));

      RelayResult first = relay.drainOnce(10);
      assertThat(first.failed()).isEqualTo(1);
      RelayResult second = relay.drainOnce(10);
      assertThat(first.published() + second.published()).isEqualTo(2);
      assertThat(backbone.delivered).extracting(OutboxEnvelope::aggregateId).containsExactlyInAnyOrder(v1.id().toString(), v2.id().toString());
      assertThat(s.ds().jdbc().sql("SELECT count(*)::bigint FROM knowledge_engine.platform_outbox WHERE processed_at IS NULL").query(Long.class).single()).isZero();

      assertThat(backbone.publish(backbone.delivered.get(0))).isEqualTo(EventBackbone.PublishOutcome.ALREADY_PRESENT);
      assertThat(backbone.delivered).hasSize(2);
    }
  }
}
