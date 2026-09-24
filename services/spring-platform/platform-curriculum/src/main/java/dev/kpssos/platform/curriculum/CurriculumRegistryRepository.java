package dev.kpssos.platform.curriculum;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.util.Optional;
import java.util.UUID;

/**
 * The Curriculum Registry persistence port. Every implementation owns the {@code
 * curriculum_registry} schema exclusively — no cross-domain table, no cross-domain FK (§M28).
 */
public interface CurriculumRegistryRepository {

  /** @return the full published tree for {@code id}, or empty if no such version exists. */
  Optional<CurriculumVersion> findById(UUID id);

  /**
   * Persists a NEW, immutable {@link CurriculumVersion} (with its full subject/topic tree) and
   * appends exactly one outbox row for {@code publishedEvent} — in ONE local database
   * transaction (state mutation + outbox record, §M9.3). The caller MUST have already verified
   * {@code findById(version.id())} is empty (or is a genuine idempotent replay it chooses not to
   * re-persist) — this method always attempts a fresh INSERT and relies on the primary key to
   * fail closed on a true duplicate.
   */
  void publish(CurriculumVersion version, OutboxEnvelope publishedEvent);
}
