package dev.kpssos.platform.curriculum;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Application service: publishes a {@link CurriculumVersion} — either the LOCAL import from
 * {@link LegacyCurriculumSource} (MIGRATION_ROADMAP §M13.2), or a directly-supplied tree
 * (the {@code curriculum.publishCurriculumVersion} neutral contract, W3-A) — and wires the
 * {@code CurriculumVersionPublished} event through the transactional outbox (§M9.3).
 *
 * <p><b>Idempotent by content, not just by id:</b> re-publishing the SAME id with IDENTICAL
 * content is a safe no-op (no duplicate row, no duplicate outbox event — restart-safe, §M13.2
 * "restartable"); re-publishing the SAME id with DIFFERENT content fails closed with {@link
 * CurriculumVersionConflictException} (a published version is immutable — a real change must be
 * a NEW version).
 */
public final class CurriculumPublicationService {

  private static final String EVENT_TYPE = "curriculum.curriculumVersionPublished";
  private static final String EVENT_CONTRACT_VERSION = "1.0.0"; // MAJOR pinned to the accepted W3-A contract
  private static final String AGGREGATE_TYPE = "curriculumVersion";
  private static final String PRODUCER = "platform-curriculum";

  private final CurriculumRegistryRepository repository;
  private final LegacyCurriculumSource legacySource;

  public CurriculumPublicationService(CurriculumRegistryRepository repository, LegacyCurriculumSource legacySource) {
    this.repository = repository;
    this.legacySource = legacySource;
  }

  /**
   * Deterministically builds the {@link CurriculumVersion} tree the CURRENT legacy source
   * describes — same ids every time for the same source content — and publishes it (idempotent
   * no-op on an identical re-run).
   */
  public CurriculumVersion importFromLegacySource(String correlationId) {
    LegacyCurriculumSource.LegacyCurriculumTree legacy = legacySource.load();
    CurriculumVersion candidate = toCurriculumVersion(legacy);
    return publish(candidate, correlationId);
  }

  /** Builds the deterministic {@link CurriculumVersion} the legacy source describes, without publishing it. */
  public CurriculumVersion buildFromLegacySource() {
    return toCurriculumVersion(legacySource.load());
  }

  /** Publishes an already-built {@link CurriculumVersion} (e.g. from the generic publish command). */
  public CurriculumVersion publish(CurriculumVersion candidate, String correlationId) {
    Optional<CurriculumVersion> existing = repository.findById(candidate.id());
    if (existing.isPresent()) {
      if (sameContent(existing.get(), candidate)) {
        return existing.get(); // idempotent replay — no duplicate row, no duplicate event
      }
      throw new CurriculumVersionConflictException(
          "CurriculumVersion " + candidate.id() + " is already published with different content"
              + " — a curriculum change must publish a NEW version (MIGRATION_ROADMAP §M13.2)");
    }

    repository.publish(candidate, publishedEvent(candidate, correlationId));
    return candidate;
  }

  /**
   * Content equality for idempotency purposes — {@code id} + the subject/topic tree only,
   * deliberately EXCLUDING {@code publishedAt}. Two reasons: (1) {@link
   * #toCurriculumVersion(LegacyCurriculumSource.LegacyCurriculumTree)} stamps a fresh {@code
   * Instant.now()} on every call, so two calls describing the identical source content would
   * otherwise never compare equal; (2) a value round-tripped through PostgreSQL {@code
   * TIMESTAMPTZ} can differ from the original in-memory {@link java.time.Instant} by a few
   * hundred nanoseconds (a documented pgjdbc text-protocol fractional-second reconstruction
   * artifact) — {@code publishedAt} is therefore never part of the identity comparison.
   */
  private static boolean sameContent(CurriculumVersion a, CurriculumVersion b) {
    return a.id().equals(b.id()) && a.subjects().equals(b.subjects());
  }

  private static CurriculumVersion toCurriculumVersion(LegacyCurriculumSource.LegacyCurriculumTree legacy) {
    UUID versionId = CurriculumIdentity.versionId(legacy.curriculumVersionMarker());
    List<CurriculumSubject> subjects = new ArrayList<>();
    for (LegacyCurriculumSource.LegacySubject legacySubject : legacy.subjects()) {
      UUID subjectId = CurriculumIdentity.subjectId(legacy.curriculumVersionMarker(), legacySubject.key());
      List<CurriculumTopic> topics = new ArrayList<>();
      for (LegacyCurriculumSource.LegacyTopic legacyTopic : legacySubject.topics()) {
        UUID topicId =
            CurriculumIdentity.topicId(legacy.curriculumVersionMarker(), legacySubject.key(), legacyTopic.key());
        topics.add(
            new CurriculumTopic(
                topicId,
                subjectId,
                legacySubject.legacySubjectId(),
                legacyTopic.legacyTopicId(),
                legacyTopic.name(),
                legacyTopic.sortOrder()));
      }
      subjects.add(
          new CurriculumSubject(
              subjectId, versionId, legacySubject.legacySubjectId(), legacySubject.name(), legacySubject.sortOrder(), topics));
    }
    // Truncated to microseconds — PostgreSQL TIMESTAMPTZ's own storage grain; keeps the
    // in-memory value from carrying JVM-clock precision the column could never hold anyway.
    return new CurriculumVersion(versionId, Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS), subjects);
  }

  private static OutboxEnvelope publishedEvent(CurriculumVersion version, String correlationId) {
    return new OutboxEnvelope(
        UUID.randomUUID().toString(),
        EVENT_TYPE,
        EVENT_CONTRACT_VERSION,
        Instant.now().toString(),
        PRODUCER,
        correlationId,
        null, // causationId — this is a root fact (a local import/publish call), never caused by another event
        AGGREGATE_TYPE,
        version.id().toString(),
        null, // aggregateVersion — CurriculumVersion is create-once, not an ordered stream
        null,
        null,
        java.util.Map.of("curriculumVersionId", version.id().toString()));
  }
}
