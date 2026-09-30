package dev.kpssos.platform.examcatalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — the LOCAL KPSS exam import path end to end (MIGRATION_ROADMAP §M13.1/
 * §M13.2): deterministic ids, idempotent/restartable repeat import, exam-specific legacy
 * relocation (questionCount/categoryGroup/order), CurriculumSubject ID resolution WITHOUT any
 * cross-context DB access (proven structurally — this test never opens a connection to
 * curriculum_registry at all), and node-for-node reconciliation against the real KPSS source.
 */
class ExamCatalogImportIT {

  private ContextBoundDataSource runtime(ExamCatalogProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "exam-catalog", p.adminUrl, ExamCatalogProvisioning.SCHEMA, ExamCatalogProvisioning.RUNTIME_ROLE, ExamCatalogProvisioning.RUNTIME_PW, 4));
  }

  private ExamCatalogPublicationService service(ContextBoundDataSource ds, KpssExamSource source) {
    OutboxStore outboxStore = new OutboxStore(ds.jdbc(), new ObjectMapper());
    ExamCatalogRepository repo = new PostgresExamCatalogRepository(ds.dataSource(), outboxStore);
    return new ExamCatalogPublicationService(repo, source);
  }

  @Test
  void importingTheRealKpssBaselinePersistsAllSixSectionsWithDeterministicIds() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      KpssExamSource realSource = new CanonicalKpssExamSource(new ObjectMapper());
      ExamCatalogPublicationService svc = service(runtime, realSource);

      ExamVersion published = svc.importFromExamSource("exam-import-1");

      assertThat(published.id())
          .isEqualTo(ExamCatalogIdentity.examVersionId(CanonicalKpssExamSource.EXAM_CODE, CanonicalKpssExamSource.EXAM_VERSION_MARKER));
      assertThat(published.examDefinitionId()).isEqualTo(ExamCatalogIdentity.examDefinitionId(CanonicalKpssExamSource.EXAM_CODE));
      assertThat(published.sections()).hasSize(6);
      int totalQuestions = published.sections().stream().mapToInt(ExamVersionSection::questionCount).sum();
      assertThat(totalQuestions).isEqualTo(120);

      ExamCatalogRepository repo = new PostgresExamCatalogRepository(runtime.dataSource(), new OutboxStore(runtime.jdbc(), new ObjectMapper()));
      Optional<ExamVersion> reread = repo.findVersionById(published.id());
      assertThat(reread).isPresent();
      // id + full section layout round-trip exactly; publishedAt is compared with a tolerance —
      // PostgreSQL TIMESTAMPTZ round-trips through pgjdbc with a documented sub-microsecond
      // text-protocol reconstruction artifact (see CurriculumPublicationService for the identical rationale).
      assertThat(reread.get().id()).isEqualTo(published.id());
      assertThat(reread.get().sections()).isEqualTo(published.sections());
      assertThat(java.time.Duration.between(published.publishedAt(), reread.get().publishedAt()).abs()).isLessThan(java.time.Duration.ofMillis(1));

      Optional<ExamDefinition> definition = repo.findDefinitionById(published.examDefinitionId());
      assertThat(definition).isPresent();
      assertThat(definition.get().code()).isEqualTo("kpss");
    }
  }

  @Test
  void repeatedImportIsIdempotentNoDuplicateRowsNoDuplicateOutboxEvent() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      KpssExamSource source = new SyntheticKpssExamSource();
      ExamCatalogPublicationService svc = service(runtime, source);

      ExamVersion first = svc.importFromExamSource("import-run-1");
      ExamVersion second = svc.importFromExamSource("import-run-2"); // simulates a restart

      assertThat(second.id()).isEqualTo(first.id());
      assertThat(second.sections()).isEqualTo(first.sections());

      long versionRows =
          runtime.jdbc().sql("SELECT count(*)::bigint FROM exam_catalog.exam_version WHERE id = ?::uuid").param(first.id().toString()).query(Long.class).single();
      assertThat(versionRows).as("no duplicate ExamVersion row after a restarted import").isEqualTo(1);

      long definitionRows =
          runtime
              .jdbc()
              .sql("SELECT count(*)::bigint FROM exam_catalog.exam_definition WHERE id = ?::uuid")
              .param(first.examDefinitionId().toString())
              .query(Long.class)
              .single();
      assertThat(definitionRows).as("the ExamDefinition insert is also idempotent (ON CONFLICT DO NOTHING)").isEqualTo(1);

      long outboxRows =
          runtime.jdbc().sql("SELECT count(*)::bigint FROM exam_catalog.platform_outbox WHERE aggregate_id = ?").param(first.id().toString()).query(Long.class).single();
      assertThat(outboxRows).as("exactly one publish event — the idempotent replay did not re-emit").isEqualTo(1);
    }
  }

  /**
   * A REAL restart: the connection pool, repository, outbox store, source and service are all
   * discarded and rebuilt between the two runs — only the database survives. The second import
   * must return the STORED version (same publishedAt), never mint or duplicate anything.
   */
  @Test
  void aRestartedImportThroughBrandNewInstancesIsAnIdempotentNoOp() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated()) {
      ExamVersion first;
      try (ContextBoundDataSource before = runtime(p)) {
        first = service(before, new CanonicalKpssExamSource(new ObjectMapper())).importFromExamSource("restart-run-1");
      }

      try (ContextBoundDataSource after = runtime(p)) {
        ExamVersion second = service(after, new CanonicalKpssExamSource(new ObjectMapper())).importFromExamSource("restart-run-2");

        assertThat(second.id()).isEqualTo(first.id());
        assertThat(second.sections()).isEqualTo(first.sections());
        assertThat(java.time.Duration.between(first.publishedAt(), second.publishedAt()).abs())
            .as("the restart returned the ORIGINAL stored publishedAt — it published nothing new")
            .isLessThan(java.time.Duration.ofMillis(1));

        assertThat(count(after, "exam_definition")).isEqualTo(1);
        assertThat(count(after, "exam_version")).isEqualTo(1);
        assertThat(count(after, "exam_version_section")).isEqualTo(6);
        assertThat(count(after, "platform_outbox")).as("exactly one ExamVersionPublished across both runs").isEqualTo(1);
      }
    }
  }

  private static long count(ContextBoundDataSource ds, String table) {
    return ds.jdbc().sql("SELECT count(*)::bigint FROM exam_catalog." + table).query(Long.class).single();
  }

  @Test
  void republishingTheSameIdWithDifferentContentFailsClosed() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      KpssExamSource source = new SyntheticKpssExamSource();
      ExamCatalogPublicationService svc = service(runtime, source);
      ExamVersion original = svc.importFromExamSource("import-run-1");
      ExamDefinition definition =
          new ExamDefinition(original.examDefinitionId(), "syn_exam", "Synthetic Exam");

      ExamVersion tampered =
          new ExamVersion(
              original.id(),
              original.examDefinitionId(),
              original.publishedAt(),
              List.of(new ExamVersionSection(original.sections().get(0).curriculumSubjectId(), 999, "gy", 0)));

      assertThatThrownBy(() -> svc.publish(definition, tampered, "import-run-2")).isInstanceOf(ExamVersionConflictException.class);

      ExamCatalogRepository repo = new PostgresExamCatalogRepository(runtime.dataSource(), new OutboxStore(runtime.jdbc(), new ObjectMapper()));
      Optional<ExamVersion> stillStored = repo.findVersionById(original.id());
      assertThat(stillStored).isPresent();
      assertThat(stillStored.get().sections()).isEqualTo(original.sections());
    }
  }

  @Test
  void curriculumSubjectIdResolutionRequiresNoCurriculumRegistryConnection() {
    // Structural proof: the import path only ever opens a connection to THIS context's own
    // ContextBoundDataSource. curriculumSubjectId comes entirely from the KpssExamSource input
    // (CurriculumSubjectReference, a pure function — see its javadoc), never a repository call.
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      KpssExamSource source = new SyntheticKpssExamSource();
      ExamCatalogPublicationService svc = service(runtime, source);
      ExamVersion published = svc.importFromExamSource("import-run-1");

      assertThat(published.sections()).extracting(ExamVersionSection::curriculumSubjectId)
          .containsExactlyInAnyOrder(SyntheticKpssExamSource.SYN_SUBJECT_A, SyntheticKpssExamSource.SYN_SUBJECT_B);
    }
  }

  @Test
  void theRealImportReconcilesExactlyAgainstTheKpssBaseline() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      KpssExamSource realSource = new CanonicalKpssExamSource(new ObjectMapper());
      ExamCatalogPublicationService svc = service(runtime, realSource);
      ExamVersion published = svc.importFromExamSource("import-run-1");

      // Reconcile what PostgreSQL actually STORED (re-read), not the in-memory return value.
      ExamCatalogRepository repo = new PostgresExamCatalogRepository(runtime.dataSource(), new OutboxStore(runtime.jdbc(), new ObjectMapper()));
      ExamVersion persisted = repo.findVersionById(published.id()).orElseThrow();

      ExamCatalogReconciliationReport report = ExamCatalogReconciler.reconcile(persisted, realSource.load());
      assertThat(report.isExactMatch()).as(String.join("; ", report.mismatches())).isTrue();
      assertThat(report.sourceTotalQuestionCount()).isEqualTo(120);
      assertThat(report.importedTotalQuestionCount()).isEqualTo(120);

      // ...and pin the stored rows against the LITERAL legacy `subjects` values (subjects.ts /
      // curriculum-data.ts: exam_question_count, category, sort_order), independent of the
      // source class that produced them.
      assertThat(persisted.sections())
          .extracting(ExamVersionSection::questionCount, ExamVersionSection::categoryGroup, ExamVersionSection::order)
          .containsExactly(
              org.assertj.core.groups.Tuple.tuple(30, "gy", 1),
              org.assertj.core.groups.Tuple.tuple(30, "gy", 2),
              org.assertj.core.groups.Tuple.tuple(27, "gk", 3),
              org.assertj.core.groups.Tuple.tuple(18, "gk", 4),
              org.assertj.core.groups.Tuple.tuple(9, "gk", 5),
              org.assertj.core.groups.Tuple.tuple(6, "gk", 6));
    }
  }

  @Test
  void anUnknownExamVersionIsNotFound() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      ExamCatalogRepository repo = new PostgresExamCatalogRepository(runtime.dataSource(), new OutboxStore(runtime.jdbc(), new ObjectMapper()));
      assertThat(repo.findVersionById(UUID.randomUUID())).isEmpty();
    }
  }
}
