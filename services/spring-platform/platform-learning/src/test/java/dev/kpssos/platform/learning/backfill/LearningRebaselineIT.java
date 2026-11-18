package dev.kpssos.platform.learning.backfill;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.LearningProvisioning;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FakeBaseline;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FakeEligibility;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FakePreparations;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FixtureConceptPort;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.MappingState;
import dev.kpssos.platform.learning.concept.ConceptStage;
import dev.kpssos.platform.learning.persistence.JdbcShadowCursorStore;
import dev.kpssos.platform.learning.persistence.LearningStores;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.EvidenceStore.EvidenceRow;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LegacyMirrorStore;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.DigestedTags;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.DigestedText;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.WrongAnswer;
import dev.kpssos.platform.learning.store.RevisionKind;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W7-E — {@code LearningRebaselineIT} (WAVE7_EXECUTION_BRIEF §4 W7-E, §1 C24, §2 T7 / T19): a direct-SQL legacy change
 * (simulated by a changed baseline read) is reconciled by {@code rebaselineUser}; a delete-and-restore of the same ids
 * re-records at the NEXT revision; a tail-updated mirror row with NULL raw text gets its raw text back with an unchanged
 * {@code row_sha256}; the shadow (runtime role) rebases its cursor onto the re-baseline checkpoint.
 */
class LearningRebaselineIT {

  static final UUID USER = UUID.fromString("20000000-0000-4000-8000-000000000001");
  static final String CONSUMER = "learning-shadow";

  @Test
  void rebaseline_reconciles_direct_sql_changes_and_re_records_restored_ids_at_the_next_revision() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource backfillPool = p.newBackfillDataSource();
        ContextBoundDataSource runtimePool = p.newRuntimeDataSource()) {
      JdbcClient owner = p.owner();
      FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
      LearningBackfillIT.Picks picks = LearningBackfillIT.Picks.of(port);
      String topic = picks.oneToOne().topicKey();
      String subject = picks.oneToOne().subjectKey();
      UUID s1 = W7eBaselines.id("rb-s1");
      UUID s2 = W7eBaselines.id("rb-s2");
      UUID s3 = W7eBaselines.id("rb-s3");
      UUID w1 = W7eBaselines.id("rb-w1");
      UUID i1 = W7eBaselines.id("rb-i1");

      FakeBaseline baseline = new FakeBaseline();
      baseline.put(W7eBaselines.learner(USER).watermark(2, 1, 5)
          .session(s1, subject, topic, 20, "kaynak")
          .session(s2, subject, topic, 10, null)
          .wrongAnswer(w1, subject, topic, "uzun gerekçe metni", Arrays.asList("a", "b"))
          .srItem(i1, "yanlis", null, w1, 1, "2026-11-19", "aktif", 0)
          .topic(topic, false, 50, true)
          .build());
      LearningStores stores = LearningStores.over(backfillPool.dataSource());
      LearningBackfillService service =
          new LearningBackfillService(baseline, new FakeEligibility(), new FakePreparations(), port, stores, ConceptStage.v1(),
              Clock.systemUTC(), 20);
      service.run("rb-run-1");

      JdbcShadowCursorStore cursors = new JdbcShadowCursorStore(runtimePool.dataSource());
      ShadowCursorStore.CursorRow opened = cursors.open(CONSUMER, USER);
      assertThat(opened.baseRunKey()).isEqualTo("rb-run-1");
      assertThat(opened.baseWatermark()).isEqualTo(5);

      // direct-SQL changes in progress-api: s1 edited, w1 (and its yanlis item, by cascade) deleted, s3 inserted, topic completed
      baseline.put(W7eBaselines.learner(USER).watermark(2, 1, 9)
          .session(s1, subject, topic, 30, "kaynak")
          .session(s2, subject, topic, 10, null)
          .session(s3, subject, topic, 15, null)
          .topic(topic, true, 50, true)
          .build());
      BackfillSummary rb = service.rebaselineUser("rb-run-2", USER);
      assertThat(rb.imported()).isEqualTo(1);

      assertThat(stores.mirrors().listForUser(LearningDataset.STUDY_SESSION, USER)).extracting(LegacyMirrorStore.MirrorRow::legacyRef)
          .containsExactlyInAnyOrder(s1.toString(), s2.toString(), s3.toString());
      assertThat(stores.mirrors().listForUser(LearningDataset.WRONG_ANSWER, USER)).isEmpty();
      assertThat(stores.mirrors().listForUser(LearningDataset.SR_ITEM, USER)).isEmpty();
      assertThat(chain(stores, EvidenceKind.STUDY_SESSION, s1)).containsExactly(RevisionKind.RECORDED, RevisionKind.SUPERSEDED);
      assertThat(chain(stores, EvidenceKind.STUDY_SESSION, s2)).containsExactly(RevisionKind.RECORDED);
      assertThat(chain(stores, EvidenceKind.STUDY_SESSION, s3)).containsExactly(RevisionKind.RECORDED);
      assertThat(chain(stores, EvidenceKind.WRONG_ANSWER, w1)).containsExactly(RevisionKind.RECORDED, RevisionKind.RETRACTED);
      assertThat(stores.preparationProgress().topics(W7eFakePorts.preparationOf(USER))).singleElement()
          .satisfies(r -> assertThat(r.isCompleted()).isTrue());
      assertThat(stores.checkpoints().latestCompleted(USER).orElseThrow().runKey()).isEqualTo("rb-run-2");

      // the shadow rebases its cursor onto the newer checkpoint (the backfill never touched it)
      ShadowCursorStore.CursorRow rebased = cursors.open(CONSUMER, USER);
      assertThat(rebased.baseRunKey()).isEqualTo("rb-run-2");
      assertThat(rebased.baseWatermark()).isEqualTo(9);
      assertThat(rebased.rebaseCount()).isEqualTo(1);

      // a delete-and-restore of the same id re-records at the NEXT revision, never a second revision 1
      baseline.put(W7eBaselines.learner(USER).watermark(2, 1, 10)
          .session(s1, subject, topic, 30, "kaynak")
          .session(s3, subject, topic, 15, null)
          .topic(topic, true, 50, true)
          .build());
      service.rebaselineUser("rb-run-3", USER);
      baseline.put(W7eBaselines.learner(USER).watermark(2, 1, 11)
          .session(s1, subject, topic, 30, "kaynak")
          .session(s2, subject, topic, 10, null)
          .session(s3, subject, topic, 15, null)
          .topic(topic, true, 50, true)
          .build());
      service.rebaselineUser("rb-run-4", USER);
      List<EvidenceRow> s2Chain = stores.evidence().chain(EvidenceKind.STUDY_SESSION, s2.toString());
      assertThat(s2Chain).extracting(EvidenceRow::sourceRevision).containsExactly(1, 2, 3);
      assertThat(s2Chain).extracting(EvidenceRow::revisionKind)
          .containsExactly(RevisionKind.RECORDED, RevisionKind.RETRACTED, RevisionKind.RECORDED);
      assertThat(s2Chain.get(2).payloadSha256()).isEqualTo(s2Chain.get(0).payloadSha256());
      assertThat(owner.sql("SELECT count(*) FROM learning.learning_evidence WHERE origin <> 'MIGRATION_BASELINE' OR migrated_at IS NULL")
          .query(Integer.class).single()).isZero();

      assertThatThrownBy(() -> service.rebaselineUser("rb-run-x", UUID.fromString("20000000-0000-4000-8000-0000000000ff")))
          .hasMessageContaining("does not list the learner");
    }
  }

  @Test
  void a_tail_updated_row_with_null_raw_text_gets_its_raw_text_back_with_an_unchanged_row_sha256() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource backfillPool = p.newBackfillDataSource();
        ContextBoundDataSource runtimePool = p.newRuntimeDataSource()) {
      FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
      LearningBackfillIT.Picks picks = LearningBackfillIT.Picks.of(port);
      UUID w1 = W7eBaselines.id("tail-w1");
      FakeBaseline baseline = new FakeBaseline();
      baseline.put(W7eBaselines.learner(USER)
          .wrongAnswer(w1, picks.oneToOne().subjectKey(), picks.oneToOne().topicKey(), "Gerekçe: ğüşöçı", Arrays.asList("x", null))
          .build());
      LearningStores stores = LearningStores.over(backfillPool.dataSource());
      LearningBackfillService service =
          new LearningBackfillService(baseline, new FakeEligibility(), new FakePreparations(), port, stores, ConceptStage.v1(),
              Clock.systemUTC(), 20);
      service.run("tail-run-1");
      WrongAnswer baselineRow = (WrongAnswer) stores.mirrors().find(LearningDataset.WRONG_ANSWER, USER, w1.toString()).orElseThrow();
      assertThat(baselineRow.correctReasoning().raw()).isEqualTo("Gerekçe: ğüşöçı");

      // a tail fact (runtime role, W7-F) rewrites the row with digests only: raw text NULL, same canonical digest
      LearningStores runtime = LearningStores.over(runtimePool.dataSource());
      WrongAnswer tail =
          new WrongAnswer(baselineRow.id(), USER, baselineRow.subjectId(), baselineRow.topicId(), baselineRow.hasPhoto(),
              new DigestedText(null, baselineRow.source().sha256(), baselineRow.source().length()), baselineRow.difficulty(),
              baselineRow.mistakeReason(),
              new DigestedText(null, baselineRow.correctReasoning().sha256(), baselineRow.correctReasoning().length()),
              new DigestedTags(null, baselineRow.tags().sha256(), baselineRow.tags().count()), baselineRow.status(),
              baselineRow.consecutiveCorrect(), baselineRow.examId(), baselineRow.createdAt(), baselineRow.updatedAt(),
              new LegacyMirrorStore.MirrorMeta(baselineRow.meta().rowSha256(), 12, dev.kpssos.platform.learning.store.LearningOrigin.LIVE_TAIL,
                  null, Instant.now().atOffset(ZoneOffset.UTC).toInstant()));
      runtime.mirrors().upsert(tail);
      WrongAnswer afterTail = (WrongAnswer) stores.mirrors().find(LearningDataset.WRONG_ANSWER, USER, w1.toString()).orElseThrow();
      assertThat(afterTail.correctReasoning().raw()).isNull();
      assertThat(afterTail.tags().raw()).isNull();
      assertThat(afterTail.meta().origin()).as("the first write's origin is kept").isEqualTo(dev.kpssos.platform.learning.store.LearningOrigin.MIGRATION_BASELINE);

      service.rebaselineUser("tail-run-2", USER);
      WrongAnswer restored = (WrongAnswer) stores.mirrors().find(LearningDataset.WRONG_ANSWER, USER, w1.toString()).orElseThrow();
      assertThat(restored.correctReasoning().raw()).isEqualTo("Gerekçe: ğüşöçı");
      assertThat(restored.source().raw()).isEqualTo("deneme kitabı");
      assertThat(restored.tags().raw()).containsExactly("x", null);
      assertThat(restored.meta().rowSha256()).isEqualTo(baselineRow.meta().rowSha256());
      assertThat(stores.evidence().chain(EvidenceKind.WRONG_ANSWER, w1.toString())).as("same digest: no new revision").hasSize(1);
    }
  }

  /**
   * WAVE7 §7 D-SW4-TAGS: a multi-dimensional {@code tags} value (W7-C's golden shape, plus quoting edge cases) is
   * mirrored into the TEXT[] column with its exact dimensions, read back losslessly, digested byte-exactly as {@code
   * JSON.stringify} of {@code to_jsonb(tags)} with {@code tags_count = cardinality(tags)}, a re-run writes nothing, and a
   * tail-nulled raw value is restored by {@code rebaselineUser} with an unchanged {@code row_sha256}.
   */
  @Test
  void a_multi_dimensional_tags_value_round_trips_losslessly_through_the_mirror() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource backfillPool = p.newBackfillDataSource();
        ContextBoundDataSource runtimePool = p.newRuntimeDataSource()) {
      JdbcClient owner = p.owner();
      FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
      LearningBackfillIT.Picks picks = LearningBackfillIT.Picks.of(port);
      UUID w1 = W7eBaselines.id("md-w1");
      UUID w2 = W7eBaselines.id("md-w2");
      List<Object> golden = List.of(List.of("a", "b"), Arrays.asList("c", null));
      List<Object> quoted = List.of(List.of("a\"b", "c\\d"), Arrays.asList("NULL", null), List.of("{x,y}", ""));
      FakeBaseline baseline = new FakeBaseline();
      baseline.put(W7eBaselines.learner(USER)
          .wrongAnswer(w1, picks.oneToOne().subjectKey(), picks.oneToOne().topicKey(), "gerekçe", golden)
          .wrongAnswer(w2, picks.oneToOne().subjectKey(), picks.oneToOne().topicKey(), "gerekçe", quoted)
          .build());
      LearningStores stores = LearningStores.over(backfillPool.dataSource());
      LearningBackfillService service =
          new LearningBackfillService(baseline, new FakeEligibility(), new FakePreparations(), port, stores, ConceptStage.v1(),
              Clock.systemUTC(), 20);
      service.run("md-run-1");

      assertThat(owner.sql("SELECT array_dims(tags) || '|' || cardinality(tags) || '|' || tags_count || '|' || tags_sha256"
              + " || '|' || (tags IS NOT DISTINCT FROM ARRAY[['a','b'],['c',NULL]]::text[]) FROM learning.legacy_wrong_answer WHERE id = :id")
          .param("id", w1).query(String.class).single())
          .isEqualTo("[1:2][1:2]|4|4|42e9b6566486613b53f9dba551eaa9aa343d17c397ef8de53ad8205275b9fea5|true");
      assertThat(owner.sql("SELECT array_dims(tags) || '|' || tags_count || '|' || (tags IS NOT DISTINCT FROM"
              + " ARRAY[['a\"b','c\\d'],['NULL',NULL],['{x,y}','']]::text[]) || '|' || (tags[2][1] IS NULL) || '|' || (tags[2][2] IS NULL)"
              + " FROM learning.legacy_wrong_answer WHERE id = :id")
          .param("id", w2).query(String.class).single())
          .as("quotes, backslashes, braces, the text NULL and the empty text survive; only the SQL NULL is NULL")
          .isEqualTo("[1:3][1:2]|6|true|false|true");

      WrongAnswer m1 = (WrongAnswer) stores.mirrors().find(LearningDataset.WRONG_ANSWER, USER, w1.toString()).orElseThrow();
      WrongAnswer m2 = (WrongAnswer) stores.mirrors().find(LearningDataset.WRONG_ANSWER, USER, w2.toString()).orElseThrow();
      assertThat(m1.tags().raw()).isEqualTo(golden);
      assertThat(m2.tags().raw()).isEqualTo(quoted);
      assertThat(m1.tags().count()).isEqualTo(4);
      assertThat(m1.meta().rowSha256()).as("the stored row re-hashes to its row_sha256")
          .isEqualTo(dev.kpssos.platform.learning.persistence.CanonicalMirrorForm.sha256(m1));
      assertThat(m2.meta().rowSha256()).isEqualTo(dev.kpssos.platform.learning.persistence.CanonicalMirrorForm.sha256(m2));

      // a re-baseline of the identical page writes no new revision
      service.rebaselineUser("md-run-2", USER);
      assertThat(stores.evidence().chain(EvidenceKind.WRONG_ANSWER, w1.toString())).hasSize(1);
      assertThat(stores.evidence().chain(EvidenceKind.WRONG_ANSWER, w2.toString())).hasSize(1);

      // a tail write (digest only) nulls the raw value; the re-baseline restores it exactly
      LearningStores runtime = LearningStores.over(runtimePool.dataSource());
      runtime.mirrors().upsert(
          new WrongAnswer(m1.id(), USER, m1.subjectId(), m1.topicId(), m1.hasPhoto(),
              new DigestedText(null, m1.source().sha256(), m1.source().length()), m1.difficulty(), m1.mistakeReason(),
              new DigestedText(null, m1.correctReasoning().sha256(), m1.correctReasoning().length()),
              new DigestedTags(null, m1.tags().sha256(), m1.tags().count()), m1.status(), m1.consecutiveCorrect(), m1.examId(),
              m1.createdAt(), m1.updatedAt(),
              new LegacyMirrorStore.MirrorMeta(m1.meta().rowSha256(), 12, dev.kpssos.platform.learning.store.LearningOrigin.LIVE_TAIL,
                  null, Instant.now())));
      assertThat(((WrongAnswer) stores.mirrors().find(LearningDataset.WRONG_ANSWER, USER, w1.toString()).orElseThrow()).tags().raw()).isNull();
      service.rebaselineUser("md-run-3", USER);
      WrongAnswer restored = (WrongAnswer) stores.mirrors().find(LearningDataset.WRONG_ANSWER, USER, w1.toString()).orElseThrow();
      assertThat(restored.tags().raw()).isEqualTo(golden);
      assertThat(restored.meta().rowSha256()).isEqualTo(m1.meta().rowSha256());
      assertThat(stores.evidence().chain(EvidenceKind.WRONG_ANSWER, w1.toString())).hasSize(1);
    }
  }

  private static List<RevisionKind> chain(LearningStores stores, EvidenceKind kind, UUID ref) {
    return stores.evidence().chain(kind, ref.toString()).stream().map(EvidenceRow::revisionKind).toList();
  }
}
