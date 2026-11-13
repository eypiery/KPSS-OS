package dev.kpssos.platform.questionbank.baseline;

import static dev.kpssos.platform.questionbank.baseline.StudyContentPoolSourceTest.item;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning;
import dev.kpssos.platform.questionbank.delivery.LearnerSafety;
import dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts;
import dev.kpssos.platform.questionbank.derivation.PostgresPublishedQuestionVersionReader;
import dev.kpssos.platform.questionbank.derivation.PostgresQuestionVersionSecretReader;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the W5-N baseline import of the checked-in {@code @kpss/study-content} pool, run entirely as the
 * context RUNTIME role ({@code kpss_question_bank_app}: it may INSERT the answer key but never SELECT it). The answer-key
 * table is read back only as the SECURE role (through the W5-M deriver) or the migration owner. Proves: counts 487 =
 * 116/157/105/109/0, every legacy id mapped, an idempotent re-run, the W5-M positional / derivation checks on the
 * imported rows, append-only re-import at a new revision, serialized concurrent runs, and fail-closed refusals.
 */
class BaselineQuestionImporterIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Instant AT = Instant.parse("2026-11-13T03:00:00.123456Z");
  private static final List<String> TABLES =
      List.of("question", "question_draft_revision", "question_review", "question_version", "question_version_secret", "legacy_item_map", "platform_outbox");

  /** A provisioned datastore + the importer constructed directly (not wired by this slice), on the runtime role. */
  private static final class Harness implements AutoCloseable {
    final QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
    final ContextBoundDataSource runtime = p.newRuntimeDataSource();
    final JdbcClient owner = JdbcClient.create(p.ownerConnection());
    final BaselineQuestionImporter importer = importer(AT);

    BaselineQuestionImporter importer(Instant at) {
      return new BaselineQuestionImporter(runtime.dataSource(), new OutboxStore(runtime.jdbc(), JSON), Clock.fixed(at, ZoneOffset.UTC));
    }

    long count(String table) {
      return owner.sql("SELECT count(*)::bigint FROM question_bank." + table).query(Long.class).single();
    }

    /** Every row of {@code table} as JSON text (the migration owner's view). */
    Set<String> rows(String table) {
      return new HashSet<>(owner.sql("SELECT row_to_json(t)::text FROM question_bank." + table + " t").query(String.class).list());
    }

    Map<String, Set<String>> snapshot() {
      Map<String, Set<String>> all = new HashMap<>();
      for (String t : TABLES) all.put(t, rows(t));
      return all;
    }

    @Override
    public void close() {
      runtime.close();
      p.close();
    }
  }

  private static Map<String, LegacyItemMapRow> byId(List<LegacyItemMapRow> rows) {
    Map<String, LegacyItemMapRow> m = new HashMap<>();
    rows.forEach(r -> m.put(r.legacyItemId(), r));
    return m;
  }

  // ---------------------------------------------------------------------------------------------------

  @Test
  void theRealPoolImportsCompletelyAndARerunWritesNothing() throws Exception {
    StudyContentPool pool = StudyContentPoolSourceTest.realPool();
    try (Harness h = new Harness()) {
      BaselineImportResult result = h.importer.importFrom(JsonStudyContentPoolSource.current());

      // counts 487 = 116/157/105/109/0
      assertThat(result.alreadyImported()).isFalse();
      assertThat(result.revision()).isEqualTo(pool.revision());
      assertThat(result.legacySource()).isEqualTo("@kpss/study-content");
      assertThat(result.versionsInserted()).isEqualTo(487);
      assertThat(result.insertedBySubject())
          .containsExactlyInAnyOrderEntriesOf(
              Map.of(
                  QuestionSubject.TURKCE, 116,
                  QuestionSubject.MATEMATIK, 157,
                  QuestionSubject.TARIH, 105,
                  QuestionSubject.COGRAFYA, 109,
                  QuestionSubject.VATANDASLIK, 0));
      assertThat(h.count("question")).isEqualTo(487);
      assertThat(h.count("question_version")).isEqualTo(487);
      assertThat(h.count("question_version_secret")).isEqualTo(487);
      assertThat(h.count("platform_outbox")).isEqualTo(487);
      assertThat(h.count("question_draft_revision")).isZero();
      assertThat(h.count("question_review")).isZero();
      Map<String, Long> bySubject =
          h.owner.sql("SELECT subject, count(*)::bigint FROM question_bank.question GROUP BY subject")
              .query((rs, n) -> Map.entry(rs.getString(1), rs.getLong(2)))
              .list()
              .stream()
              .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
      assertThat(bySubject).containsExactlyInAnyOrderEntriesOf(Map.of("turkce", 116L, "matematik", 157L, "tarih", 105L, "cografya", 109L));

      // every legacy id mapped: 487 QUESTION_VERSION + 142 NOT_IMPORTED (non-pool challenges), no true duplicate
      assertThat(result.rowsByDisposition())
          .containsExactlyInAnyOrderEntriesOf(
              Map.of(LegacyItemDisposition.QUESTION_VERSION, 487, LegacyItemDisposition.NOT_IMPORTED, 142, LegacyItemDisposition.DUPLICATE, 0));
      List<LegacyItemMapRow> stored = h.importer.mapRows(pool.revision());
      assertThat(byId(stored)).isEqualTo(byId(result.rows()));
      assertThat(stored.stream().map(LegacyItemMapRow::legacyItemId).collect(Collectors.toSet()))
          .isEqualTo(new HashSet<>(pool.allLegacyIds()))
          .hasSize(629);
      Map<String, LegacyItemMapRow> map = byId(stored);
      for (StudyContentPool.Item item : pool.items()) {
        LegacyItemMapRow row = map.get(item.legacyId());
        UUID qid = QuestionBankIdentity.legacyItemQuestionId(item.legacyId());
        assertThat(row.disposition()).isEqualTo(LegacyItemDisposition.QUESTION_VERSION);
        assertThat(row.questionId()).isEqualTo(qid);
        assertThat(row.questionVersionId()).isEqualTo(QuestionBankIdentity.questionVersionId(qid, 1));
      }
      for (StudyContentPool.NonPoolChallenge c : pool.nonPoolChallenges()) {
        assertThat(map.get(c.legacyId())).isEqualTo(new LegacyItemMapRow(c.legacyId(), LegacyItemDisposition.NOT_IMPORTED, null, null, c.reason()));
      }
      assertThat(stored.stream().filter(r -> r.reason() != null && r.reason().startsWith("stem shared with"))).hasSize(8);

      // V017 provenance of every baseline row
      assertThat(h.owner.sql(
                  "SELECT count(*)::bigint FROM question_bank.question WHERE status = 'published' AND origin = 'MIGRATION_BASELINE'"
                      + " AND created_by IS NULL AND unit_owner_id IS NULL AND domain_owner_id IS NULL")
              .query(Long.class)
              .single())
          .isEqualTo(487);
      assertThat(h.owner.sql(
                  "SELECT count(*)::bigint FROM question_bank.question_version WHERE publish_sequence = 1 AND origin = 'MIGRATION_BASELINE'"
                      + " AND source_revision IS NULL AND published_by IS NULL AND cardinality(concept_ids) = 0"
                      + " AND rationale_release_policy = 'AFTER_ANSWER' AND released_rationale IS NULL AND difficulty IS NULL"
                      + " AND published_at = '2026-11-13T03:00:00.123456Z'::timestamptz")
              .query(Long.class)
              .single())
          .isEqualTo(487);

      // one learner-safe published event per version, deterministic ids, root causation
      List<String> envelopes = h.owner.sql("SELECT envelope::text FROM question_bank.platform_outbox").query(String.class).list();
      Set<String> eventIds = new HashSet<>();
      for (String text : envelopes) {
        JsonNode e = JSON.readTree(text);
        assertThat(e.get("type").asText()).isEqualTo("question_bank.question_version.published");
        assertThat(e.get("aggregateVersion").asLong()).isEqualTo(1);
        assertThat(e.path("causationId").isNull() || e.path("causationId").isMissingNode()).isTrue();
        assertThat(e.get("correlationId").asText()).isEqualTo("w5n-baseline-" + pool.revision());
        JsonNode payload = e.get("payload");
        assertThat(payload.get("origin").asText()).isEqualTo("MIGRATION_BASELINE");
        assertThat(payload.get("conceptIds").size()).isZero();
        assertThat(LearnerSafety.forbiddenKeys(JSON.convertValue(payload, Map.class))).isEmpty();
        UUID versionId = UUID.fromString(payload.get("questionVersionId").asText());
        assertThat(e.get("eventId").asText()).isEqualTo(BaselineQuestionImporter.eventId(versionId).toString());
        eventIds.add(e.get("eventId").asText());
      }
      assertThat(eventIds).hasSize(487);

      // idempotent re-run (even at a later clock): the same map, nothing written
      Map<String, Set<String>> before = h.snapshot();
      BaselineImportResult again = h.importer(AT.plusSeconds(86_400)).importPool(pool);
      assertThat(again.alreadyImported()).isTrue();
      assertThat(again.versionsInserted()).isZero();
      assertThat(byId(again.rows())).isEqualTo(byId(result.rows()));
      assertThat(h.snapshot()).isEqualTo(before);
    }
  }

  @Test
  void theW5mPositionalAndDerivationChecksPassOnTheImportedBaseline() {
    StudyContentPool pool = StudyContentPoolSourceTest.realPool();
    try (Harness h = new Harness(); ContextBoundDataSource secure = h.p.newSecureDataSource()) {
      h.importer.importPool(pool);
      QuestionArtifactDeriver deriver =
          new QuestionArtifactDeriver(new PostgresPublishedQuestionVersionReader(h.runtime, JSON), new PostgresQuestionVersionSecretReader(secure, JSON));
      Set<Integer> positions = new HashSet<>();
      Map<Integer, Set<Integer>> positionsBySize = new HashMap<>();
      for (StudyContentPool.Item item : pool.items()) {
        UUID versionId = QuestionBankIdentity.questionVersionId(QuestionBankIdentity.legacyItemQuestionId(item.legacyId()), 1);
        DerivedQuestionArtifacts d = deriver.derive(versionId).orElseThrow();
        List<String> texts = d.learner().options().stream().map(o -> o.text()).toList();
        assertThat(texts).as(item.legacyId()).isEqualTo(BaselineQuestionMapper.optionOrder(item));
        int at = -1;
        for (int i = 0; i < d.learner().options().size(); i++) {
          if (d.learner().options().get(i).id().equals(d.grading().correctOptionId())) at = i;
        }
        assertThat(at).as(item.legacyId()).isGreaterThanOrEqualTo(0);
        assertThat(texts.get(at)).as(item.legacyId()).isEqualTo(item.correct());
        assertThat(d.learner().options().get(at).id()).isEqualTo(QuestionBankIdentity.optionId(versionId, at));
        // T7: the explanation is post-answer feedback, secure plane only
        assertThat(d.grading().unreleasedRationale()).isEqualTo(item.explanationText());
        assertThat(d.learner().releasedRationale()).isNull();
        assertThat(LearnerSafety.forbiddenKeys(d.learner().toJson())).isEmpty();
        assertThat(LearnerSafety.forbiddenKeys(d.attemptSnapshot().toJson())).isEmpty();
        assertThat(JSON.valueToTree(d.learner().toJson()).toString()).doesNotContain(item.explanationText());
        positions.add(at);
        positionsBySize.computeIfAbsent(texts.size(), k -> new HashSet<>()).add(at);
      }
      // the correct position is not constant (W5-M positional check), overall and per option count
      assertThat(positions).hasSizeGreaterThanOrEqualTo(4);
      assertThat(positionsBySize.values().stream().filter(s -> s.size() >= 3)).isNotEmpty();
    }
  }

  @Test
  void aReimportAtANewRevisionOnlyAppends() {
    StudyContentPool first = StudyContentPoolSourceTest.realPool();
    try (Harness h = new Harness()) {
      h.importer.importPool(first);
      Map<String, Set<String>> before = h.snapshot();

      List<StudyContentPool.Item> items = new ArrayList<>(first.items());
      StudyContentPool.Item changed = items.get(0);
      StudyContentPool.Item removed = items.get(1);
      StudyContentPool.Item demoted = items.get(2);
      StudyContentPool.Item edited =
          new StudyContentPool.Item(
              changed.legacyId(),
              changed.subject(),
              changed.topicSlug(),
              changed.prompt() + " (W5-N IT edit)",
              changed.correct(),
              changed.distractors(),
              changed.shape(),
              changed.explanationKind(),
              changed.explanationText());
      StudyContentPool.Item added = item("TAR-99-w5n-it#1", "Synthetic new item?", "new answer");
      items.set(0, edited);
      items.remove(removed);
      items.remove(demoted);
      items.add(added);
      List<StudyContentPool.NonPoolChallenge> nonPool = new ArrayList<>(first.nonPoolChallenges());
      nonPool.add(new StudyContentPool.NonPoolChallenge(demoted.legacyId(), demoted.subject(), demoted.topicSlug(), "synthetic: left the pool"));
      StudyContentPool second = StudyContentPool.of("rev-w5n-it-2", items, nonPool);

      BaselineImportResult result = h.importer(AT.plusSeconds(3600)).importPool(second);
      assertThat(result.alreadyImported()).isFalse();
      assertThat(result.versionsInserted()).isEqualTo(1);
      assertThat(result.rows()).hasSize(486 + 143);
      assertThat(result.rowsByDisposition())
          .containsExactlyInAnyOrderEntriesOf(
              Map.of(LegacyItemDisposition.QUESTION_VERSION, 485, LegacyItemDisposition.NOT_IMPORTED, 144, LegacyItemDisposition.DUPLICATE, 0));

      // only appends: every earlier row is still there, byte for byte; nothing else changed
      Map<String, Set<String>> after = h.snapshot();
      for (String t : TABLES) assertThat(after.get(t)).as(t).containsAll(before.get(t));
      assertThat(after.get("question").size() - before.get("question").size()).isEqualTo(1);
      assertThat(after.get("question_version").size() - before.get("question_version").size()).isEqualTo(1);
      assertThat(after.get("question_version_secret").size() - before.get("question_version_secret").size()).isEqualTo(1);
      assertThat(after.get("platform_outbox").size() - before.get("platform_outbox").size()).isEqualTo(1);
      assertThat(after.get("legacy_item_map").size() - before.get("legacy_item_map").size()).isEqualTo(629);

      Map<String, LegacyItemMapRow> firstMap = byId(h.importer.mapRows(first.revision()));
      Map<String, LegacyItemMapRow> secondMap = byId(h.importer.mapRows("rev-w5n-it-2"));
      assertThat(firstMap).hasSize(629);
      assertThat(secondMap.get(edited.legacyId()).disposition()).isEqualTo(LegacyItemDisposition.NOT_IMPORTED);
      assertThat(secondMap.get(edited.legacyId()).reason()).contains("learner content differs");
      assertThat(firstMap.get(edited.legacyId()).disposition()).isEqualTo(LegacyItemDisposition.QUESTION_VERSION);
      assertThat(secondMap).doesNotContainKey(removed.legacyId());
      assertThat(firstMap.get(removed.legacyId()).disposition()).isEqualTo(LegacyItemDisposition.QUESTION_VERSION);
      assertThat(secondMap.get(demoted.legacyId()).disposition()).isEqualTo(LegacyItemDisposition.NOT_IMPORTED);
      assertThat(secondMap.get(added.legacyId()).disposition()).isEqualTo(LegacyItemDisposition.QUESTION_VERSION);
      // an unchanged item's new row points at the version minted at the earlier revision
      StudyContentPool.Item unchanged = items.get(5);
      assertThat(secondMap.get(unchanged.legacyId())).isEqualTo(firstMap.get(unchanged.legacyId()));

      // and the second revision is itself idempotent
      Map<String, Set<String>> settled = h.snapshot();
      assertThat(h.importer(AT.plusSeconds(7200)).importPool(second).alreadyImported()).isTrue();
      assertThat(h.snapshot()).isEqualTo(settled);
    }
  }

  @Test
  void aTrueDuplicateIsMappedToTheImportedVersion() {
    StudyContentPool pool =
        StudyContentPool.of(
            "rev-w5n-dup",
            List.of(item("TAR-01-x#1", "Shared?", "same answer"), item("TAR-02-y#4", "Shared?", "same answer"), item("TAR-03-z#2", "Shared?", "other")),
            List.of());
    try (Harness h = new Harness()) {
      BaselineImportResult result = h.importer.importPool(pool);
      assertThat(result.versionsInserted()).isEqualTo(2);
      Map<String, LegacyItemMapRow> rows = byId(result.rows());
      LegacyItemMapRow canonical = rows.get("TAR-01-x#1");
      LegacyItemMapRow duplicate = rows.get("TAR-02-y#4");
      assertThat(duplicate.disposition()).isEqualTo(LegacyItemDisposition.DUPLICATE);
      assertThat(duplicate.questionVersionId()).isEqualTo(canonical.questionVersionId());
      assertThat(duplicate.questionId()).isEqualTo(canonical.questionId());
      assertThat(duplicate.reason()).contains("TAR-01-x#1");
      assertThat(canonical.reason()).contains("TAR-03-z#2");
      assertThat(h.count("question_version")).isEqualTo(2);
      assertThat(byId(h.importer.mapRows("rev-w5n-dup"))).isEqualTo(rows);
    }
  }

  @Test
  void concurrentImportsOfTheSameRevisionAreSerializedAndWriteOnce() throws Exception {
    List<StudyContentPool.Item> items = new ArrayList<>();
    for (int i = 1; i <= 25; i++) items.add(item("TAR-05-c#" + i, "Synthetic stem " + i + "?", "answer " + i));
    StudyContentPool pool = StudyContentPool.of("rev-w5n-race", items, List.of());
    try (Harness h = new Harness()) {
      ExecutorService pool2 = Executors.newFixedThreadPool(2);
      try {
        CountDownLatch go = new CountDownLatch(1);
        Callable<BaselineImportResult> run =
            () -> {
              go.await();
              return h.importer.importPool(pool);
            };
        Future<BaselineImportResult> a = pool2.submit(run);
        Future<BaselineImportResult> b = pool2.submit(run);
        go.countDown();
        BaselineImportResult ra = a.get(60, TimeUnit.SECONDS);
        BaselineImportResult rb = b.get(60, TimeUnit.SECONDS);
        assertThat(List.of(ra.alreadyImported(), rb.alreadyImported())).containsExactlyInAnyOrder(true, false);
        assertThat(byId(ra.rows())).isEqualTo(byId(rb.rows()));
      } finally {
        pool2.shutdownNow();
      }
      assertThat(h.count("question_version")).isEqualTo(25);
      assertThat(h.count("legacy_item_map")).isEqualTo(25);
      assertThat(h.count("platform_outbox")).isEqualTo(25);
    }
  }

  @Test
  void refusedRunsWriteNothing() {
    StudyContentPool good = StudyContentPool.of("rev-w5n-x", List.of(item("TAR-01-x#1", "Stem one?", "one")), List.of());
    try (Harness h = new Harness()) {
      // an item that breaks a Question Bank draft rule (an option repeated) aborts the whole run
      StudyContentPool invalid =
          StudyContentPool.of(
              "rev-w5n-bad", List.of(item("TAR-01-x#1", "Stem one?", "one"), item("TAR-01-x#2", "Stem two?", "dup", "dup", "b", "c")), List.of());
      assertThatThrownBy(() -> h.importer.importPool(invalid)).isInstanceOf(BaselineImportException.class).hasMessageContaining("TAR-01-x#2");
      for (String t : TABLES) assertThat(h.count(t)).as(t).isZero();

      // a different map for an already imported revision is refused
      h.importer.importPool(good);
      Map<String, Set<String>> before = h.snapshot();
      StudyContentPool conflicting =
          StudyContentPool.of("rev-w5n-x", List.of(item("TAR-01-x#1", "Stem one?", "one"), item("TAR-01-x#3", "Stem three?", "three")), List.of());
      assertThatThrownBy(() -> h.importer.importPool(conflicting)).isInstanceOf(BaselineImportException.class).hasMessageContaining("rev-w5n-x");
      assertThat(h.snapshot()).isEqualTo(before);
    }
  }
}
