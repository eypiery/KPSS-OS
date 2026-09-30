package dev.kpssos.platform.examcatalog;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Application service: publishes an {@link ExamVersion} — the LOCAL import from {@link
 * KpssExamSource} (MIGRATION_ROADMAP §M13.1/§M13.2) — and wires the {@code ExamVersionPublished}
 * event through the transactional outbox (§M9.3).
 *
 * <p><b>Idempotent by content, not just by id:</b> re-publishing the SAME id with IDENTICAL
 * content is a safe no-op (no duplicate row, no duplicate outbox event — restart-safe);
 * re-publishing the SAME id with DIFFERENT content fails closed with {@link
 * ExamVersionConflictException} (a published version is immutable — a real change must be a NEW
 * version). {@code publishedAt} is deliberately excluded from the content-equality check — see
 * platform-curriculum's {@code CurriculumPublicationService.sameContent} for the identical
 * rationale (a fresh {@code Instant.now()} on every call + a documented sub-microsecond pgjdbc
 * TIMESTAMPTZ round-trip artifact).
 */
public final class ExamCatalogPublicationService {

  private static final String EVENT_TYPE = "examCatalog.examVersionPublished";
  private static final String EVENT_CONTRACT_VERSION = "1.0.0"; // MAJOR pinned to the accepted W3-A contract
  private static final String AGGREGATE_TYPE = "examVersion";
  private static final String PRODUCER = "platform-exam-catalog";

  private final ExamCatalogRepository repository;
  private final KpssExamSource examSource;

  public ExamCatalogPublicationService(ExamCatalogRepository repository, KpssExamSource examSource) {
    this.repository = repository;
    this.examSource = examSource;
  }

  /** The deterministic {@link ExamDefinition} the current KPSS source describes. */
  public ExamDefinition buildDefinitionFromExamSource() {
    KpssExamSource.KpssExamBaseline baseline = examSource.load();
    return new ExamDefinition(ExamCatalogIdentity.examDefinitionId(baseline.examCode()), baseline.examCode(), baseline.examName());
  }

  /** The deterministic {@link ExamVersion} the current KPSS source describes, without publishing it. */
  public ExamVersion buildVersionFromExamSource() {
    return toExamVersion(examSource.load());
  }

  /**
   * Deterministically builds the {@link ExamDefinition} + {@link ExamVersion} the CURRENT KPSS
   * source describes — same ids every time for the same source content — and publishes them
   * (idempotent no-op on an identical re-run).
   */
  public ExamVersion importFromExamSource(String correlationId) {
    KpssExamSource.KpssExamBaseline baseline = examSource.load();
    ExamDefinition definition =
        new ExamDefinition(ExamCatalogIdentity.examDefinitionId(baseline.examCode()), baseline.examCode(), baseline.examName());
    ExamVersion candidate = toExamVersion(baseline);
    return publish(definition, candidate, correlationId);
  }

  /** Publishes an already-built {@link ExamVersion} (e.g. from the generic publish command). */
  public ExamVersion publish(ExamDefinition definition, ExamVersion candidate, String correlationId) {
    Optional<ExamVersion> existing = repository.findVersionById(candidate.id());
    if (existing.isPresent()) {
      if (sameContent(existing.get(), candidate)) {
        return existing.get(); // idempotent replay — no duplicate row, no duplicate event
      }
      throw new ExamVersionConflictException(
          "ExamVersion " + candidate.id() + " is already published with different content"
              + " — an exam change must publish a NEW version (MIGRATION_ROADMAP §M13.2)");
    }

    repository.publish(definition, candidate, publishedEvent(candidate, correlationId));
    return candidate;
  }

  private static boolean sameContent(ExamVersion a, ExamVersion b) {
    return a.id().equals(b.id()) && a.examDefinitionId().equals(b.examDefinitionId()) && a.sections().equals(b.sections());
  }

  private static ExamVersion toExamVersion(KpssExamSource.KpssExamBaseline baseline) {
    UUID definitionId = ExamCatalogIdentity.examDefinitionId(baseline.examCode());
    UUID versionId = ExamCatalogIdentity.examVersionId(baseline.examCode(), baseline.examVersionMarker());

    List<ExamVersionSection> sections = new ArrayList<>();
    for (KpssExamSource.ExamSectionInput input : baseline.sections()) {
      sections.add(
          new ExamVersionSection(input.curriculumSubjectId(), input.questionCount(), input.categoryGroup(), input.sortOrder()));
    }

    // Truncated to microseconds — PostgreSQL TIMESTAMPTZ's own storage grain (see
    // CurriculumPublicationService for the identical, documented rationale).
    return new ExamVersion(versionId, definitionId, Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS), sections);
  }

  private static OutboxEnvelope publishedEvent(ExamVersion version, String correlationId) {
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
        null, // aggregateVersion — ExamVersion is create-once, not an ordered stream
        null,
        null,
        java.util.Map.of("examVersionId", version.id().toString(), "examDefinitionId", version.examDefinitionId().toString()));
  }
}
