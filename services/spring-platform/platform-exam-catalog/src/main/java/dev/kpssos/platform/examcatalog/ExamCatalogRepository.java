package dev.kpssos.platform.examcatalog;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.util.Optional;
import java.util.UUID;

/**
 * The Exam Catalog persistence port. Every implementation owns the {@code exam_catalog} schema
 * exclusively — no cross-domain table, no cross-domain FK (§M28).
 */
public interface ExamCatalogRepository {

  /** @return the ExamDefinition for {@code id}, or empty if none exists. */
  Optional<ExamDefinition> findDefinitionById(UUID id);

  /** @return the full published ExamVersion for {@code id}, or empty if no such version exists. */
  Optional<ExamVersion> findVersionById(UUID id);

  /**
   * Persists a NEW {@link ExamDefinition} if it does not already exist (idempotent — a repeat
   * call with the same id is a safe no-op), a NEW, immutable {@link ExamVersion} (with its full
   * section layout), and appends exactly one outbox row for {@code publishedEvent} — in ONE
   * local database transaction (state mutation + outbox record, §M9.3).
   */
  void publish(ExamDefinition definition, ExamVersion version, OutboxEnvelope publishedEvent);
}
