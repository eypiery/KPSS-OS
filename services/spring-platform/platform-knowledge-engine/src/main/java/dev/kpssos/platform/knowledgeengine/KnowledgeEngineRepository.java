package dev.kpssos.platform.knowledgeengine;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.util.OptionalInt;
import java.util.UUID;

/**
 * The Knowledge Engine persistence port — a THIN W5-A seam. Every implementation owns the
 * {@code knowledge_engine} schema exclusively: no cross-domain table, no cross-domain FK, no other
 * context's repository (§M28). Backfill, publication and shadow apply build on it in later slices.
 */
public interface KnowledgeEngineRepository {

  /**
   * Row count of one V016 table — bounded operational evidence.
   *
   * @throws IllegalArgumentException if {@code table} is not one of the closed V016 tables
   */
  long countRows(String table);

  /** The highest {@code publish_sequence} recorded for the artifact, if any. */
  OptionalInt latestPublishSequence(String artifactKind, UUID artifactId);

  /**
   * Appends ONE immutable ContentVersion and exactly one outbox row for {@code publishedEvent} in ONE
   * local transaction (state + outbox record, §M9.3 / FTA17: no dual-write). Either both commit or
   * neither does. Called inside an existing transaction on the same DataSource, it JOINS that
   * transaction (propagation REQUIRED), so the caller's commit or rollback decides both rows.
   */
  void appendContentVersion(ContentVersionRecord version, OutboxEnvelope publishedEvent);
}
