package dev.kpssos.platform.learning.parity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryRecompute;
import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture;
import dev.kpssos.platform.learning.persistence.CanonicalMirrorForm;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.GlobalSrStore;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LearningParityReadStore;
import dev.kpssos.platform.learning.store.LegacyMirrorStore;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import dev.kpssos.platform.learning.store.RevisionKind;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.junit.jupiter.api.Test;

/**
 * W7-K — every seeded drift is detected and classified, every legitimate legacy state stays CLEAN, and the verdict
 * semantics never read CLEAN over zero compared learners (WAVE7_EXECUTION_BRIEF §4 W7-K "Tests"). Fakes only: the
 * synthetic sealed mapping (T9 fixture (a), (b) for NOT_READY) behind the concept port, and an in-memory Spring side
 * filled faithfully by {@link ParityTestWorld#backfill}.
 */
class LearningParityReconcilerTest {

  // fixture (a) topics with known shapes (W7-D2 README "Mapping shape")
  static final String T11 = "anayasa-hukuku-giris"; // 1:1
  static final String TA = "ataturk-donemi-dis-politika"; // N:1 (3 topics -> one concept)
  static final String TB = "ataturk-donemi-ic-politika";
  static final String TC = "ataturk-ilkeleri"; // the N:1 fan-in topic the learner never touches
  static final String T1N = "sozcukte-anlam"; // 1:N (3 concepts)
  static final UUID N1_CONCEPT = UUID.fromString("494fa06d-4e05-4ff7-951e-92b699c9da06");
  static final String D0 = "2026-11-01";
  static final long W = 10;

  static final UUID U1 = UUID.fromString("11111111-1111-4111-8111-111111111111");
  static final UUID U2 = UUID.fromString("22222222-2222-4222-8222-222222222222");
  static final UUID U3 = UUID.fromString("33333333-3333-4333-8333-333333333333");
  static final UUID U4 = UUID.fromString("44444444-4444-4444-8444-444444444444");

  static UUID id(String n) {
    return UUID.nameUUIDFromBytes(("w7k-test:" + n).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  }

  /** The base legacy learner: 1:1, N:1 (one untouched fan-in topic, one uncomputed) and 1:N topics, items of every status. */
  static final class Learner {
    final UUID user;
    long lfs = W;
    final List<LearnerBaseline.StudySessionRow> sessions = new ArrayList<>();
    final List<LearnerBaseline.WrongAnswerRow> wrongAnswers = new ArrayList<>();
    final List<LearnerBaseline.SrItemRow> items = new ArrayList<>();
    final List<LearnerBaseline.SrReviewRow> reviews = new ArrayList<>();
    final List<LearnerBaseline.TopicProgressRow> topics = new ArrayList<>();

    Learner(UUID user) {
      this.user = user;
      String p = user.toString().substring(0, 4);
      sessions.add(new LearnerBaseline.StudySessionRow(id(p + "s1"), D0, "vatandaslik", T11, null, 20, 15, 4, 1, 30, "manual", ParityTestWorld.ts(D0, 1)));
      sessions.add(new LearnerBaseline.StudySessionRow(id(p + "s2"), "2026-10-30", "tarih", TA, id(p + "task"), 10, 6, 3, 1, null, null, ParityTestWorld.ts("2026-10-30", 2)));
      wrongAnswers.add(new LearnerBaseline.WrongAnswerRow(id(p + "wa1"), "vatandaslik", T11, true, "deneme", "orta", "dikkat", "Çünkü anayasa \"üstün\"dür.\n", new ArrayList<>(java.util.Arrays.asList("a", null, "ç")), "acik", 1, null, ParityTestWorld.ts(D0, 3), ParityTestWorld.ts(D0, 4)));
      items.add(item(p + "i1", "konu", T11, null, 3, D0, "aktif", 0));
      items.add(item(p + "i2", "yanlis", null, id(p + "wa1"), 1, "2026-11-03", "aktif", 1));
      items.add(item(p + "i3", "konu", TA, null, 7, "2026-11-06", "aktif", 0));
      items.add(item(p + "i4", "konu", TB, null, 30, D0, "kalici", 2));
      items.add(item(p + "i5", "konu", T1N, null, 1, "2026-11-02", "aktif", 0));
      reviews.add(new LearnerBaseline.SrReviewRow(id(p + "r1"), id(p + "i1"), ParityTestWorld.ts("2026-10-20", 5), "hatirladim", 1, 3));
      reviews.add(new LearnerBaseline.SrReviewRow(id(p + "r2"), id(p + "i1"), ParityTestWorld.ts("2026-10-25", 6), "kismen", 3, 3));
      topics.add(new LearnerBaseline.TopicProgressRow(T11, true, 60, "{\"accuracy\": 75}", ParityTestWorld.ts("2026-10-31", 7), ParityTestWorld.ts("2026-10-01", 7)));
      topics.add(new LearnerBaseline.TopicProgressRow(TA, true, 40, "{\"accuracy\": 60}", ParityTestWorld.ts("2026-10-31", 8), ParityTestWorld.ts("2026-10-01", 8)));
      topics.add(new LearnerBaseline.TopicProgressRow(TB, true, 0, null, null, ParityTestWorld.ts("2026-10-01", 9)));
      topics.add(new LearnerBaseline.TopicProgressRow(T1N, true, 70, "{}", ParityTestWorld.ts("2026-10-31", 10), ParityTestWorld.ts("2026-10-01", 10)));
    }

    LearnerBaseline.SrItemRow item(String n, String refType, String topic, UUID wa, int step, String due, String status, int lapse) {
      return new LearnerBaseline.SrItemRow(id(n), refType, topic, wa, step, due, status, lapse, ParityTestWorld.ts("2026-10-01", 11), ParityTestWorld.ts("2026-10-29", 12));
    }

    LearnerBaseline build() {
      return new LearnerBaseline(user, ParityTestWorld.watermark(lfs), sessions, wrongAnswers, items, reviews, topics);
    }
  }

  static ParityTestWorld world(SyntheticMappingFixture.Variant variant, Learner... learners) {
    ParityTestWorld w = new ParityTestWorld(variant);
    for (Learner l : learners) {
      w.putLegacy(l.build());
      w.backfill(l.user);
    }
    return w;
  }

  static ParityTestWorld cleanWorld() {
    return world(SyntheticMappingFixture.Variant.READY, new Learner(U1));
  }

  static LearningParityReport report(ParityTestWorld w) throws InterruptedException {
    return w.run().report();
  }

  static void assertDrift(ParityTestWorld w, LearningParityReport.Check check) throws InterruptedException {
    LearningParityReport r = report(w);
    assertThat(r.verdict()).as(r.toJson()).isEqualTo(LearningParityReport.Verdict.MISMATCH);
    LearningParityReport.LearnerResult l = r.learners().get(0);
    assertThat(l.status()).isEqualTo(LearningParityReport.LearnerStatus.MISMATCH);
    assertThat(l.findings()).as(r.toJson()).extracting(LearningParityReport.Finding::check).contains(check);
  }

  static void assertClean(ParityTestWorld w) throws InterruptedException {
    LearningParityReport r = report(w);
    assertThat(r.verdict()).as(r.toJson()).isEqualTo(LearningParityReport.Verdict.CLEAN);
    assertThat(r.compared()).isEqualTo(r.legacyLearners() - r.notComparedCount());
  }

  /** Replaces one Spring mirror row through a mutation, re-hashed with W7-E's canonical form. */
  static void mutateMirror(ParityTestWorld w, UUID user, LearningDataset d, String ref, UnaryOperator<LegacyMirrorStore.MirrorRow> f) {
    LegacyMirrorStore.MirrorRow mutated = f.apply(w.spring.mirrors.find(d, user, ref).orElseThrow());
    w.putMirror(rehash(mutated));
  }

  static LegacyMirrorStore.MirrorRow rehash(LegacyMirrorStore.MirrorRow r) {
    LegacyMirrorStore.MirrorMeta m = ParityTestWorld.meta(CanonicalMirrorForm.sha256(r));
    return switch (r) {
      case LegacyMirrorStore.StudySession s -> new LegacyMirrorStore.StudySession(s.id(), s.userId(), s.date(), s.subjectId(), s.topicId(), s.taskId(), s.questionCount(), s.correct(), s.wrong(), s.blank(), s.durationMin(), s.source(), s.createdAt(), m);
      case LegacyMirrorStore.WrongAnswer a -> new LegacyMirrorStore.WrongAnswer(a.id(), a.userId(), a.subjectId(), a.topicId(), a.hasPhoto(), a.source(), a.difficulty(), a.mistakeReason(), a.correctReasoning(), a.tags(), a.status(), a.consecutiveCorrect(), a.examId(), a.createdAt(), a.updatedAt(), m);
      case LegacyMirrorStore.SrItem i -> new LegacyMirrorStore.SrItem(i.id(), i.userId(), i.refType(), i.topicId(), i.wrongAnswerId(), i.currentStep(), i.nextReviewDate(), i.status(), i.lapseCount(), i.createdAt(), i.updatedAt(), m);
      case LegacyMirrorStore.SrReview v -> new LegacyMirrorStore.SrReview(v.id(), v.userId(), v.srItemId(), v.reviewedAt(), v.result(), v.stepBefore(), v.stepAfter(), m);
      case LegacyMirrorStore.TopicProgress t -> new LegacyMirrorStore.TopicProgress(t.userId(), t.topicKey(), t.isCompleted(), t.masteryScore(), t.masteryComponents(), t.masteryCalculated(), t.masteryCalculatedAt(), t.masteryCause(), t.masteryPosition(), t.createdAt(), m);
    };
  }

  static LegacyMirrorStore.SrItem srItem(LegacyMirrorStore.MirrorRow r, String refType, String due, String updatedAt) {
    LegacyMirrorStore.SrItem i = (LegacyMirrorStore.SrItem) r;
    return new LegacyMirrorStore.SrItem(i.id(), i.userId(), refType == null ? i.refType() : refType, i.topicId(), i.wrongAnswerId(), i.currentStep(), due == null ? i.nextReviewDate() : due, i.status(), i.lapseCount(), i.createdAt(), updatedAt == null ? i.updatedAt() : updatedAt, i.meta());
  }

  static String p(UUID u) {
    return u.toString().substring(0, 4);
  }

  static ParityTestWorld.Key key(UUID concept) {
    return new ParityTestWorld.Key(U1, concept);
  }

  static List<UUID> conceptsOf(ParityTestWorld w, String topicKey) {
    return w.port.resolve(SyntheticConceptResolutionPort.CURRICULUM_VERSION_ID, topicKey).conceptIds();
  }

  // ===================================================================================================================
  // CLEAN baseline
  // ===================================================================================================================

  @Test
  void a_faithful_backfill_is_clean_with_every_section_ready() throws Exception {
    ParityTestWorld w = cleanWorld();
    LearningParityReconciler.RunResult run = w.run();
    LearningParityReport r = run.report();
    assertThat(r.verdict()).as(r.toJson()).isEqualTo(LearningParityReport.Verdict.CLEAN);
    assertThat(r.compared()).isEqualTo(1);
    assertThat(r.conceptSection()).isEqualTo(LearningParityReport.ConceptSectionStatus.CLEAN);
    LearningParityReport.LearnerResult l = r.learners().get(0);
    assertThat(l.conceptStatus()).isEqualTo("READY");
    assertThat(l.datasetChecksums()).containsOnlyKeys("study_session", "wrong_answer", "sr_item", "sr_review", "topic_progress");
    assertThat(run.humanReviewSampleJson()).contains("\"label\":\"NEEDS_HUMAN\"").contains(N1_CONCEPT.toString());
    // the N:1 concept with an untouched fan-in topic is written is_completed = false with the WHOLE fan-in (D-W7-29)
    PreparationProgressStore.ConceptProgressRow n1 =
        w.spring.conceptProgress.get(U1).stream().filter(c -> c.conceptId().equals(N1_CONCEPT)).findFirst().orElseThrow();
    assertThat(n1.isCompleted()).isFalse();
    assertThat(n1.contributingTopicIds()).hasSize(3);
    // the run is deterministic: a second run yields byte-identical artifacts
    assertThat(w.run().report().toJson()).isEqualTo(r.toJson());
  }

  // ===================================================================================================================
  // Seeded drifts
  // ===================================================================================================================

  @Test
  void missing_evidence_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.evidence(U1, EvidenceKind.STUDY_SESSION).remove(id(p(U1) + "s1").toString());
    assertDrift(w, LearningParityReport.Check.EVIDENCE_MISSING);
  }

  @Test
  void a_fabricated_mirror_row_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    LegacyMirrorStore.StudySession s = (LegacyMirrorStore.StudySession) w.spring.mirrors.find(LearningDataset.STUDY_SESSION, U1, id(p(U1) + "s1").toString()).orElseThrow();
    w.putMirror(rehash(new LegacyMirrorStore.StudySession(id("fabricated"), U1, s.date(), s.subjectId(), s.topicId(), null, 1, 1, 0, 0, null, null, s.createdAt(), s.meta())));
    assertDrift(w, LearningParityReport.Check.MIRROR_COUNT);
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
  }

  @Test
  void a_live_evidence_ref_with_no_legacy_row_and_no_mirror_change_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    String sha = "a".repeat(64);
    w.spring.evidence(U1, EvidenceKind.STUDY_SESSION).put("ghost", new LearningParityReadStore.EvidenceRevisionView("ghost", 1, RevisionKind.RECORDED, sha));
    LearningParityReport r = report(w);
    assertThat(r.verdict()).isEqualTo(LearningParityReport.Verdict.MISMATCH);
    assertThat(r.learners().get(0).findings()).extracting(LearningParityReport.Finding::check).containsOnly(LearningParityReport.Check.EVIDENCE_EXTRA);
  }

  @Test
  void an_n_to_1_glk_row_missing_a_contributor_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    List<GlkStore.GlkContributorRow> cs = w.spring.contributors.get(key(N1_CONCEPT));
    assertThat(cs).hasSize(2);
    cs.removeIf(c -> c.legacyTopicKey().equals(TB));
    assertDrift(w, LearningParityReport.Check.GLK_CONTRIBUTORS);
  }

  @Test
  void a_1_to_n_contributor_with_a_wrong_fan_out_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    UUID concept = conceptsOf(w, T1N).get(1);
    List<GlkStore.GlkContributorRow> cs = w.spring.contributors.get(key(concept));
    GlkStore.GlkContributorRow c = cs.get(0);
    assertThat(c.fanOut()).isEqualTo(3);
    cs.set(0, new GlkStore.GlkContributorRow(c.derivationId(), c.userId(), c.conceptId(), c.legacyTopicKey(), c.curriculumTopicId(), c.computed(), c.contributorMasteryScore(), 1, c.ruleId(), c.mappingId(), c.origin(), c.migratedAt(), c.recordedAt()));
    assertDrift(w, LearningParityReport.Check.GLK_CONTRIBUTORS);
  }

  static void replaceConceptProgress(ParityTestWorld w, UUID concept, UnaryOperator<PreparationProgressStore.ConceptProgressRow> f) {
    List<PreparationProgressStore.ConceptProgressRow> rows = w.spring.conceptProgress.get(U1);
    for (int i = 0; i < rows.size(); i++) if (rows.get(i).conceptId().equals(concept)) rows.set(i, f.apply(rows.get(i)));
  }

  static PreparationProgressStore.ConceptProgressRow progress(PreparationProgressStore.ConceptProgressRow r, boolean completed, List<UUID> topics) {
    return new PreparationProgressStore.ConceptProgressRow(r.preparationId(), r.conceptId(), r.userId(), completed, topics, r.ruleId(), r.mappingId(), r.origin(), r.migratedAt(), r.updatedAt());
  }

  @Test
  void an_n_to_1_concept_completed_while_one_contributor_is_not_is_a_mismatch() throws Exception {
    Learner l = new Learner(U1);
    l.topics.removeIf(t -> t.topicKey().equals(TB));
    l.topics.add(new LearnerBaseline.TopicProgressRow(TB, false, 0, null, null, ParityTestWorld.ts("2026-10-01", 9)));
    l.topics.add(new LearnerBaseline.TopicProgressRow(TC, true, 0, null, null, ParityTestWorld.ts("2026-10-01", 13)));
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, l);
    replaceConceptProgress(w, N1_CONCEPT, r -> progress(r, true, r.contributingTopicIds()));
    assertDrift(w, LearningParityReport.Check.CONCEPT_PROGRESS);
  }

  @Test
  void an_n_to_1_concept_with_an_untouched_fan_in_topic_written_completed_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld(); // TA, TB completed; TC has no legacy row
    replaceConceptProgress(w, N1_CONCEPT, r -> progress(r, true, r.contributingTopicIds()));
    assertDrift(w, LearningParityReport.Check.CONCEPT_PROGRESS);
  }

  @Test
  void the_untouched_fan_in_topic_missing_from_contributing_topic_ids_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    UUID tc = SyntheticConceptResolutionPort.topicId("tarih", TC);
    replaceConceptProgress(w, N1_CONCEPT, r -> progress(r, false, r.contributingTopicIds().stream().filter(t -> !t.equals(tc)).toList()));
    assertDrift(w, LearningParityReport.Check.CONCEPT_PROGRESS);
  }

  @Test
  void a_1_to_n_topic_completed_but_one_of_its_concepts_not_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    UUID concept = conceptsOf(w, T1N).get(2);
    replaceConceptProgress(w, concept, r -> progress(r, false, r.contributingTopicIds()));
    assertDrift(w, LearningParityReport.Check.CONCEPT_PROGRESS);
  }

  @Test
  void a_wrong_topic_completion_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.completion.get(U1).put(T11, false);
    assertDrift(w, LearningParityReport.Check.COMPLETION);
  }

  @Test
  void mastery_off_by_one_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    LearningParityReadStore.MirroredMastery m = w.spring.mastery.get(U1).get(T11);
    w.spring.mastery.get(U1).put(T11, new LearningParityReadStore.MirroredMastery(T11, m.masteryScore() + 1, m.masteryComponentsSha256(), true, null, null));
    assertDrift(w, LearningParityReport.Check.MASTERY_EXACT);
  }

  @Test
  void a_mirrored_next_review_date_one_day_late_is_caught_by_the_sr_item_checksum() throws Exception {
    ParityTestWorld w = cleanWorld();
    mutateMirror(w, U1, LearningDataset.SR_ITEM, id(p(U1) + "i1").toString(), r -> srItem(r, null, "2026-11-02", null));
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
  }

  @Test
  void a_global_sr_due_date_one_day_late_is_caught_by_the_due_set_check() throws Exception {
    ParityTestWorld w = cleanWorld();
    UUID concept = conceptsOf(w, T11).get(0); // i1 due today (and the yanlis i2 on the same topic)
    GlobalSrStore.GlobalSrRow s = w.spring.sr.get(key(concept));
    assertThat(s.nextReviewDate()).hasToString(D0);
    w.spring.sr.put(key(concept), ParityTestWorld.srRow(U1, concept, s.status(), s.currentStep(), s.nextReviewDate().plusDays(1), s.lapseCount(), s.mappingId()));
    assertDrift(w, LearningParityReport.Check.GSR_DUE_SET);
  }

  @Test
  void a_graduated_kalici_only_concept_counted_as_due_is_a_mismatch() throws Exception {
    Learner l = new Learner(U1);
    l.items.removeIf(i -> i.id().equals(id(p(U1) + "i3"))); // the N:1 concept keeps only the kalici i4 -> GRADUATED
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, l);
    GlobalSrStore.GlobalSrRow s = w.spring.sr.get(key(N1_CONCEPT));
    assertThat(s.status()).isEqualTo(GlobalSrStore.ScheduleStatus.GRADUATED);
    w.spring.sr.put(key(N1_CONCEPT), ParityTestWorld.srRow(U1, N1_CONCEPT, GlobalSrStore.ScheduleStatus.ACTIVE, 30, ParityTestWorld.TODAY, s.lapseCount(), s.mappingId()));
    assertDrift(w, LearningParityReport.Check.GSR_DUE_SET);
  }

  @Test
  void an_n_to_1_concept_not_anchored_at_the_earliest_aktif_contributor_is_a_mismatch() throws Exception {
    Learner l = new Learner(U1);
    l.items.add(l.item(p(U1) + "i6", "konu", TB, null, 1, D0, "aktif", 0)); // due today, i3 due +5
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, l);
    GlobalSrStore.GlobalSrRow s = w.spring.sr.get(key(N1_CONCEPT));
    assertThat(s.nextReviewDate()).isEqualTo(ParityTestWorld.TODAY);
    w.spring.sr.put(key(N1_CONCEPT), ParityTestWorld.srRow(U1, N1_CONCEPT, s.status(), 7, ParityTestWorld.TODAY.plusDays(5), s.lapseCount(), s.mappingId()));
    assertDrift(w, LearningParityReport.Check.GSR_DUE_SET);
  }

  @Test
  void two_active_clocks_for_one_legacy_item_are_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    UUID other = conceptsOf(w, "devlet-ve-hukumet-sistemleri").get(0); // a concept no legacy item maps to
    w.spring.sr.put(key(other), ParityTestWorld.srRow(U1, other, GlobalSrStore.ScheduleStatus.ACTIVE, 1, ParityTestWorld.TODAY.plusDays(2), 1, w.port.mappingId()));
    assertDrift(w, LearningParityReport.Check.GSR_STATE);
  }

  @Test
  void a_version_gap_in_the_applied_receipts_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.cursors.put(U1, ParityTestWorld.cursor(U1, 6, W)); // receipts 7..10 expected
    w.receiptPositions.put(U1, List.of(7L, 8L, 10L));
    assertDrift(w, LearningParityReport.Check.APPLIED_SEQUENCE);
  }

  @Test
  void contiguous_receipts_after_the_base_watermark_are_clean() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.cursors.put(U1, ParityTestWorld.cursor(U1, 6, W));
    w.receiptPositions.put(U1, List.of(7L, 8L, 9L, 10L));
    assertClean(w);
  }

  static void halt(ParityTestWorld w, UUID user, long applied, ShadowCursorStore.IncidentKind kind, String detailCode, Long position) {
    ShadowCursorStore.CursorRow c = ParityTestWorld.cursor(user, W, W);
    UUID incident = id("incident:" + user);
    w.spring.cursors.put(user, new ShadowCursorStore.CursorRow(c.consumerName(), user, c.baseRunKey(), Math.min(W, applied), applied, null, ShadowCursorStore.CursorStatus.HALTED, null, 0, incident, 0, 0));
    w.spring.incidents.put(incident, new LearningParityReadStore.IncidentView(incident, kind, position, id("event:" + user), "study.session.state.changed", detailCode));
  }

  /** D-W7-F-incident-2 (a): a halted stream is INCIDENT, never compared, with the halting incident as its finding. */
  @Test
  void a_halted_stream_at_the_page_watermark_is_an_incident_not_a_clean_comparison() throws Exception {
    ParityTestWorld w = cleanWorld();
    halt(w, U1, W, ShadowCursorStore.IncidentKind.REPLAY_CONFLICT, null, W);
    LearningParityReport r = report(w);
    LearningParityReport.LearnerResult l = r.learners().get(0);
    assertThat(l.status()).isEqualTo(LearningParityReport.LearnerStatus.INCIDENT);
    assertThat(l.findings()).singleElement().satisfies(f -> {
      assertThat(f.check()).isEqualTo(LearningParityReport.Check.STREAM_HALTED);
      assertThat(f.detail()).contains("kind=REPLAY_CONFLICT").contains("position=" + W);
    });
    assertThat(r.incidents()).isEqualTo(1);
    assertThat(r.compared()).isZero();
    assertThat(r.verdict()).as("an INCIDENT learner is never compared: zero compared stays NO_COMPARABLE_LEARNERS")
        .isEqualTo(LearningParityReport.Verdict.NO_COMPARABLE_LEARNERS);
  }

  /**
   * D-W7-F-incident-2 (a): a learner halted by an invalid envelope (V019 kind INVALID_FACT) below the page watermark was
   * LAGGING forever (retried every run, never named); it is INCIDENT, not retried, and the run is never CLEAN.
   */
  @Test
  void a_learner_halted_by_an_invalid_fact_below_the_watermark_is_an_incident_never_lagging_and_never_retried() throws Exception {
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, new Learner(U1), new Learner(U2));
    halt(w, U2, W - 3, ShadowCursorStore.IncidentKind.INVALID_FACT, "INVALID_ENVELOPE", W - 2);
    LearningParityReport r = w.reconciler(5).run().report();
    assertThat(r.verdict()).as(r.toJson()).isEqualTo(LearningParityReport.Verdict.INCIDENT);
    assertThat(r.lagging()).isZero();
    assertThat(r.incidents()).isEqualTo(1);
    assertThat(r.compared()).isEqualTo(1);
    assertThat(w.fetches).as("an INCIDENT learner is never re-fetched").isEqualTo(1);
    LearningParityReport.LearnerResult u2 = r.learners().stream().filter(x -> x.userId().equals(U2)).findFirst().orElseThrow();
    assertThat(u2.status()).isEqualTo(LearningParityReport.LearnerStatus.INCIDENT);
    assertThat(u2.findings()).singleElement().satisfies(f -> {
      assertThat(f.check()).isEqualTo(LearningParityReport.Check.STREAM_HALTED);
      assertThat(f.ref()).isEqualTo("stream:" + U2);
      assertThat(f.detail()).contains("kind=INVALID_FACT").contains("code=INVALID_ENVELOPE").contains("position=" + (W - 2));
    });
    ShadowCursorStore.ParityReport row = r.toParityReportRow(10);
    assertThat(row.verdict()).isEqualTo(ShadowCursorStore.ParityVerdict.DRIFT);
    assertThat(row.driftCount()).isEqualTo(1);
    assertThat(row.summaryJson()).contains("\"incident\":1");
  }

  /** D-W7-F-incident-2 (b): an invalid envelope that names no learner is a global finding: the run is never CLEAN. */
  @Test
  void a_consumer_incident_naming_no_learner_is_a_global_finding_and_the_run_is_never_clean() throws Exception {
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, new Learner(U1), new Learner(U2));
    assertClean(w);
    UUID backboneRow = id("orphan-row");
    w.spring.consumerIncidents.add(new LearningParityReadStore.ConsumerIncidentView(
        id("consumer-incident"), ShadowCursorStore.ConsumerIncidentKind.INVALID_ENVELOPE, backboneRow, 4242L, "study.session.state.changed", "c".repeat(64)));
    LearningParityReport r = report(w);
    assertThat(r.verdict()).as(r.toJson()).isEqualTo(LearningParityReport.Verdict.INCIDENT);
    assertThat(r.compared()).isEqualTo(2);
    assertThat(r.learners()).allSatisfy(l -> assertThat(l.status()).isEqualTo(LearningParityReport.LearnerStatus.CLEAN));
    assertThat(r.globalFindingCount()).isEqualTo(1);
    assertThat(r.globalFindings()).singleElement().satisfies(g -> {
      assertThat(g.kind()).isEqualTo("INVALID_ENVELOPE");
      assertThat(g.ref()).isEqualTo("backbone:" + backboneRow);
      assertThat(g.detail()).contains("appendXid=4242").contains("payloadDigest=" + "c".repeat(64));
    });
    ShadowCursorStore.ParityReport row = r.toParityReportRow(10);
    assertThat(row.verdict()).isEqualTo(ShadowCursorStore.ParityVerdict.DRIFT);
    assertThat(row.driftCount()).isEqualTo(1);
    assertThat(row.summaryJson()).contains("\"globalFindingCount\":1").contains("backbone:" + backboneRow);
    assertThat(r.toJson()).contains("backbone:" + backboneRow);
  }

  @Test
  void a_clean_report_cannot_carry_an_incident_or_a_global_finding() {
    assertThatThrownBy(() -> new LearningParityReport(LearningParityReport.Verdict.CLEAN, 1, 1, new java.util.TreeMap<>(), 0, 0, 0, 1, 0, List.of(),
            LearningParityReport.ConceptSectionStatus.NOT_APPLICABLE, List.of(), LearningParityReport.Profile.REAL_DATA))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new LearningParityReport(LearningParityReport.Verdict.CLEAN, 1, 1, new java.util.TreeMap<>(), 0, 0, 0, 0, 1, List.of(),
            LearningParityReport.ConceptSectionStatus.NOT_APPLICABLE, List.of(), LearningParityReport.Profile.REAL_DATA))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void an_uncomputed_topic_imported_as_zero_is_a_mismatch() throws Exception {
    Learner l = new Learner(U1);
    l.topics.removeIf(t -> t.topicKey().equals(TA)); // the N:1 concept now has only the uncomputed TB -> no GLK row
    l.sessions.removeIf(s -> s.topicId().equals(TA));
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, l);
    assertThat(w.spring.glk).doesNotContainKey(key(N1_CONCEPT));
    w.putGlk(U1, new dev.kpssos.platform.learning.domain.glk.GlkBaselineRow(N1_CONCEPT, 0, "MIGRATION_BASELINE", "imported_aggregate", "migration_estimate", "glk-baseline-v1", w.port.mappingId(), SyntheticConceptResolutionPort.CURRICULUM_VERSION_ID, List.of(new dev.kpssos.platform.learning.domain.glk.GlkContributor(TB, SyntheticConceptResolutionPort.topicId("tarih", TB), true, 0, 1))), w.port.mappingId());
    assertDrift(w, LearningParityReport.Check.GLK);
  }

  @Test
  void a_wrong_answer_re_topic_without_a_re_merge_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    // legacy re-topics wa1 from T11 to TC (the mirror follows), but the Global SR state of the yanlis item is not re-merged
    Learner l = new Learner(U1);
    LearnerBaseline.WrongAnswerRow wa = l.wrongAnswers.get(0);
    l.wrongAnswers.set(0, new LearnerBaseline.WrongAnswerRow(wa.id(), "tarih", TC, wa.hasPhoto(), wa.source(), wa.difficulty(), wa.mistakeReason(), wa.correctReasoning(), wa.tags(), wa.status(), wa.consecutiveCorrect(), wa.examId(), wa.createdAt(), wa.updatedAt()));
    w.putLegacy(l.build());
    for (LegacyMirrorStore.MirrorRow row : CanonicalMirrorForm.mirrorRows(l.build(), ParityTestWorld.NOW)) w.putMirror(row);
    w.spring.evidence(U1, EvidenceKind.WRONG_ANSWER).put(wa.id().toString(), new LearningParityReadStore.EvidenceRevisionView(wa.id().toString(), 2, RevisionKind.SUPERSEDED, w.spring.mirrors.find(LearningDataset.WRONG_ANSWER, U1, wa.id().toString()).orElseThrow().meta().rowSha256()));
    LearningParityReport r = report(w);
    assertThat(r.verdict()).isEqualTo(LearningParityReport.Verdict.MISMATCH);
    assertThat(r.learners().get(0).findings()).extracting(LearningParityReport.Finding::check)
        .contains(LearningParityReport.Check.GSR_STATE)
        .doesNotContain(LearningParityReport.Check.MIRROR_ROW, LearningParityReport.Check.EVIDENCE_DIGEST);
  }

  @Test
  void a_removed_sr_review_that_was_not_retracted_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    Learner l = new Learner(U1);
    l.reviews.remove(1);
    w.putLegacy(l.build());
    w.spring.mirrors.rows(U1, LearningDataset.SR_REVIEW).remove(id(p(U1) + "r2").toString()); // the mirror follows the delete
    assertDrift(w, LearningParityReport.Check.EVIDENCE_EXTRA);
  }

  @Test
  void a_reordered_review_sequence_changes_the_per_item_hash_while_the_count_matches() throws Exception {
    ParityTestWorld w = cleanWorld();
    String r1 = id(p(U1) + "r1").toString();
    String r2 = id(p(U1) + "r2").toString();
    LegacyMirrorStore.SrReview a = (LegacyMirrorStore.SrReview) w.spring.mirrors.find(LearningDataset.SR_REVIEW, U1, r1).orElseThrow();
    LegacyMirrorStore.SrReview b = (LegacyMirrorStore.SrReview) w.spring.mirrors.find(LearningDataset.SR_REVIEW, U1, r2).orElseThrow();
    w.putMirror(rehash(new LegacyMirrorStore.SrReview(a.id(), U1, a.srItemId(), b.reviewedAt(), a.result(), a.stepBefore(), a.stepAfter(), a.meta())));
    w.putMirror(rehash(new LegacyMirrorStore.SrReview(b.id(), U1, b.srItemId(), a.reviewedAt(), b.result(), b.stepBefore(), b.stepAfter(), b.meta())));
    LearningParityReport r = report(w);
    assertThat(r.learners().get(0).findings()).extracting(LearningParityReport.Finding::check)
        .contains(LearningParityReport.Check.REVIEW_SEQUENCE)
        .doesNotContain(LearningParityReport.Check.MIRROR_COUNT);
  }

  @Test
  void a_tail_session_with_a_wrong_created_at_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    mutateMirror(w, U1, LearningDataset.STUDY_SESSION, id(p(U1) + "s1").toString(), r -> {
      LegacyMirrorStore.StudySession s = (LegacyMirrorStore.StudySession) r;
      return new LegacyMirrorStore.StudySession(s.id(), U1, s.date(), s.subjectId(), s.topicId(), s.taskId(), s.questionCount(), s.correct(), s.wrong(), s.blank(), s.durationMin(), new LegacyMirrorStore.DigestedText(null, s.source().sha256(), s.source().length()), "2026-11-01T08:00:01.123000Z", s.meta());
    });
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
  }

  @Test
  void a_tail_item_with_a_wrong_updated_at_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    mutateMirror(w, U1, LearningDataset.SR_ITEM, id(p(U1) + "i3").toString(), r -> srItem(r, null, null, "2026-10-29T08:00:12.000000Z"));
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
  }

  @Test
  void a_wrong_correct_reasoning_digest_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    mutateMirror(w, U1, LearningDataset.WRONG_ANSWER, id(p(U1) + "wa1").toString(), r -> {
      LegacyMirrorStore.WrongAnswer a = (LegacyMirrorStore.WrongAnswer) r;
      return new LegacyMirrorStore.WrongAnswer(a.id(), U1, a.subjectId(), a.topicId(), a.hasPhoto(), a.source(), a.difficulty(), a.mistakeReason(), CanonicalMirrorForm.text("Çünkü anayasa \"üstün\"dür."), a.tags(), a.status(), a.consecutiveCorrect(), a.examId(), a.createdAt(), a.updatedAt(), a.meta());
    });
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
  }

  @Test
  void a_wrong_mastery_components_digest_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    LearningParityReadStore.MirroredMastery m = w.spring.mastery.get(U1).get(TA);
    w.spring.mastery.get(U1).put(TA, new LearningParityReadStore.MirroredMastery(TA, m.masteryScore(), CanonicalMirrorForm.text("{\"accuracy\":60}").sha256(), true, null, null));
    assertDrift(w, LearningParityReport.Check.MASTERY_EXACT);
  }

  @Test
  void a_mirrored_placeholder_where_legacy_holds_an_empty_ref_type_is_a_mismatch() throws Exception {
    Learner l = new Learner(U1);
    l.items.add(l.item(p(U1) + "i7", "", T11, null, 1, D0, "aktif", 0));
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, l);
    mutateMirror(w, U1, LearningDataset.SR_ITEM, id(p(U1) + "i7").toString(), r -> srItem(r, "konu", null, null));
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
  }

  @Test
  void a_date_token_where_legacy_holds_a_real_date_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    mutateMirror(w, U1, LearningDataset.SR_ITEM, id(p(U1) + "i5").toString(), r -> srItem(r, null, LearnerBaseline.UNREPRESENTABLE, null));
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
  }

  @Test
  void a_cron_score_that_is_not_the_formula_is_a_mismatch_on_a_cron_written_topic() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.mastery.get(U1).put(T11, new LearningParityReadStore.MirroredMastery(T11, 60, w.spring.mastery.get(U1).get(T11).masteryComponentsSha256(), true, "cron_mastery", 9L));
    assertDrift(w, LearningParityReport.Check.MASTERY_FORMULA);
  }

  @Test
  void concept_rows_under_a_not_ready_mapping_are_a_mismatch() throws Exception {
    ParityTestWorld ready = cleanWorld();
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.NOT_READY, new Learner(U1));
    w.spring.glk.putAll(ready.spring.glk);
    assertDrift(w, LearningParityReport.Check.CONCEPT_ROWS_WITHOUT_READINESS);
  }

  // ===================================================================================================================
  // Legitimate legacy states that stay CLEAN
  // ===================================================================================================================

  static int formulaScore(Learner l, String topic) {
    List<LegacyMasteryRecompute.RecomputeSession> sessions = new ArrayList<>();
    for (LearnerBaseline.StudySessionRow s : l.sessions) sessions.add(new LegacyMasteryRecompute.RecomputeSession(s.topicId(), s.date(), s.createdAt(), s.questionCount(), s.correct()));
    List<LegacyMasteryRecompute.RecomputeSrItem> items = new ArrayList<>();
    for (LearnerBaseline.SrItemRow i : l.items) items.add(new LegacyMasteryRecompute.RecomputeSrItem(i.refType(), i.topicId(), i.updatedAt(), i.currentStep(), i.status()));
    return (int) ((LegacyMasteryRecompute.Recomputed) LegacyMasteryRecompute.recompute(topic, sessions, items)).masteryScore();
  }

  /** A learner whose T11 mastery was last written by the cron, with the formula's value. */
  static Learner cronWritten() {
    Learner l = new Learner(U1);
    int score = formulaScore(l, T11);
    l.topics.removeIf(t -> t.topicKey().equals(T11));
    l.topics.add(new LearnerBaseline.TopicProgressRow(T11, true, score, "{\"accuracy\": 75}", ParityTestWorld.ts("2026-10-31", 7), ParityTestWorld.ts("2026-10-01", 7)));
    return l;
  }

  static void markCron(ParityTestWorld w, String topic, long position) {
    LearningParityReadStore.MirroredMastery m = w.spring.mastery.get(U1).get(topic);
    w.spring.mastery.get(U1).put(topic, new LearningParityReadStore.MirroredMastery(topic, m.masteryScore(), m.masteryComponentsSha256(), m.masteryCalculated(), "cron_mastery", position));
  }

  @Test
  void a_cron_no_op_with_no_later_input_is_formula_checked_and_clean() throws Exception {
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, cronWritten());
    markCron(w, T11, 9);
    LearningParityReport r = report(w);
    assertThat(r.verdict()).as(r.toJson()).isEqualTo(LearningParityReport.Verdict.CLEAN);
    assertThat(r.learners().get(0).formulaChecked()).isEqualTo(1);
  }

  @Test
  void a_session_written_after_the_last_cron_counts_formula_not_applicable() throws Exception {
    Learner l = new Learner(U1); // stored 60 is not the formula over the current sessions
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, l);
    markCron(w, T11, 8);
    w.spring.affecting.get(U1).put(T11, 9L);
    LearningParityReport r = report(w);
    assertThat(r.verdict()).as(r.toJson()).isEqualTo(LearningParityReport.Verdict.CLEAN);
    assertThat(r.learners().get(0).formulaChecked()).isZero();
    assertThat(r.learners().get(0).formulaNotApplicable()).isEqualTo(4);
  }

  @Test
  void a_post_cron_session_re_topic_away_from_a_cron_written_topic_is_not_applicable_through_the_pre_image() throws Exception {
    Learner l = new Learner(U1);
    LearnerBaseline.StudySessionRow s = l.sessions.get(0); // the session moved T11 -> TA after the cron
    l.sessions.set(0, new LearnerBaseline.StudySessionRow(s.id(), s.date(), "tarih", TA, s.taskId(), s.questionCount(), s.correct(), s.wrong(), s.blank(), s.durationMin(), s.source(), s.createdAt()));
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, l);
    markCron(w, T11, 8);
    w.spring.affecting.get(U1).put(T11, 9L); // receipt affected_topic_keys = {T11 (pre-image), TA}
    w.spring.affecting.get(U1).put(TA, 9L);
    assertClean(w);
  }

  @Test
  void a_post_cron_session_delete_on_a_cron_written_topic_is_not_applicable() throws Exception {
    Learner l = new Learner(U1);
    l.sessions.remove(0);
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, l);
    markCron(w, T11, 8);
    w.spring.affecting.get(U1).put(T11, 9L);
    assertClean(w);
  }

  @Test
  void import_backup_and_update_mastery_scores_are_not_formula_checked() throws Exception {
    ParityTestWorld w = cleanWorld();
    LearningParityReadStore.MirroredMastery a = w.spring.mastery.get(U1).get(T11);
    w.spring.mastery.get(U1).put(T11, new LearningParityReadStore.MirroredMastery(T11, a.masteryScore(), a.masteryComponentsSha256(), true, "import_backup", 9L));
    LearningParityReadStore.MirroredMastery b = w.spring.mastery.get(U1).get(TA);
    w.spring.mastery.get(U1).put(TA, new LearningParityReadStore.MirroredMastery(TA, b.masteryScore(), b.masteryComponentsSha256(), true, "mastery_updated", 10L));
    LearningParityReport r = report(w);
    assertThat(r.verdict()).isEqualTo(LearningParityReport.Verdict.CLEAN);
    assertThat(r.learners().get(0).formulaChecked()).isZero();
  }

  @Test
  void an_import_round_trip_with_preserved_ids_is_clean_by_latest_revision() throws Exception {
    ParityTestWorld w = cleanWorld();
    Map<String, LearningParityReadStore.EvidenceRevisionView> sessions = w.spring.evidence(U1, EvidenceKind.STUDY_SESSION);
    for (Map.Entry<String, LearningParityReadStore.EvidenceRevisionView> e : sessions.entrySet()) {
      e.setValue(new LearningParityReadStore.EvidenceRevisionView(e.getKey(), 3, RevisionKind.RECORDED, e.getValue().payloadSha256()));
    }
    assertClean(w);
  }

  @Test
  void a_retracted_ref_absent_from_legacy_is_clean_and_present_in_legacy_is_missing() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.evidence(U1, EvidenceKind.SR_REVIEW).put("deleted-review", new LearningParityReadStore.EvidenceRevisionView("deleted-review", 2, RevisionKind.RETRACTED, "b".repeat(64)));
    assertClean(w);
    String r1 = id(p(U1) + "r1").toString();
    w.spring.evidence(U1, EvidenceKind.SR_REVIEW).put(r1, new LearningParityReadStore.EvidenceRevisionView(r1, 2, RevisionKind.RETRACTED, "b".repeat(64)));
    assertDrift(w, LearningParityReport.Check.EVIDENCE_MISSING);
  }

  @Test
  void t22_degraded_rows_mirrored_exactly_are_clean_and_counted_unrepresentable() throws Exception {
    Learner l = new Learner(U1);
    l.items.add(l.item(p(U1) + "d1", "", T11, null, 1, D0, "", 0));
    l.items.add(l.item(p(U1) + "d2", "konu", T11, null, 3, D0, "aktif", -5));
    l.items.add(l.item(p(U1) + "d3", "konu", TA, null, 3, LearnerBaseline.UNREPRESENTABLE, "aktif", 0));
    l.items.add(l.item(p(U1) + "d4", "konu", TA, null, 3, D0, "gizemli", 0));
    l.items.add(l.item(p(U1) + "d5", "konu", T11, null, 2, D0, "aktif", 0)); // off-ladder step
    l.reviews.add(new LearnerBaseline.SrReviewRow(id(p(U1) + "d6"), id(p(U1) + "d2"), ParityTestWorld.ts("2026-10-26", 14), "bilinmeyen", -1, 40));
    LearnerBaseline.WrongAnswerRow wa = l.wrongAnswers.get(0);
    l.wrongAnswers.set(0, new LearnerBaseline.WrongAnswerRow(wa.id(), wa.subjectId(), wa.topicId(), wa.hasPhoto(), wa.source(), "çokzor", wa.mistakeReason(), wa.correctReasoning(), wa.tags(), "garip", wa.consecutiveCorrect(), wa.examId(), wa.createdAt(), wa.updatedAt()));
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, l);
    LearningParityReport r = report(w);
    assertThat(r.verdict()).as(r.toJson()).isEqualTo(LearningParityReport.Verdict.CLEAN);
    assertThat(r.learners().get(0).unrepresentableSrContributors()).isEqualTo(3); // unknown status x1 (d4), UNREPRESENTABLE date (d3), off-ladder (d5)
  }

  @Test
  void an_unknown_topic_key_is_quarantined_not_compared_as_progress() throws Exception {
    Learner l = new Learner(U1);
    l.topics.add(new LearnerBaseline.TopicProgressRow("0f3c9b54-unknown", true, 10, null, null, ParityTestWorld.ts("2026-10-01", 15)));
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, l);
    assertThat(w.spring.completion.get(U1)).doesNotContainKey("0f3c9b54-unknown");
    assertClean(w);
  }

  // ===================================================================================================================
  // Verdict semantics
  // ===================================================================================================================

  @Test
  void an_empty_page_is_no_comparable_learners_never_clean() throws Exception {
    ParityTestWorld w = new ParityTestWorld(SyntheticMappingFixture.Variant.READY);
    LearningParityReport r = report(w);
    assertThat(r.verdict()).isEqualTo(LearningParityReport.Verdict.NO_COMPARABLE_LEARNERS);
    assertThat(r.toParityReportRow(10).verdict()).isEqualTo(ShadowCursorStore.ParityVerdict.NO_COMPARABLE_LEARNERS);
  }

  static void park(ParityTestWorld w, UUID user, BackfillCheckpointStore.RejectionReason reason) {
    LearnerBaseline b = w.legacy.get(user.toString());
    w.spring.checkpoints.put(user, new BackfillCheckpointStore.CheckpointRow(ParityTestWorld.RUN_KEY, user, BackfillCheckpointStore.CheckpointStatus.REJECTED, reason, b.watermark(), ParityTestWorld.NOW, ParityTestWorld.NOW, null));
    w.spring.cursors.remove(user);
  }

  @Test
  void a_page_whose_every_learner_is_parked_is_no_comparable_learners() throws Exception {
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, new Learner(U1), new Learner(U2));
    park(w, U1, BackfillCheckpointStore.RejectionReason.ELIGIBILITY_NOT_ESTABLISHED);
    park(w, U2, BackfillCheckpointStore.RejectionReason.ELIGIBILITY_NOT_ESTABLISHED);
    LearningParityReport r = report(w);
    assertThat(r.verdict()).isEqualTo(LearningParityReport.Verdict.NO_COMPARABLE_LEARNERS);
    assertThat(r.compared()).isZero();
    assertThat(r.notCompared()).containsEntry(LearningParityReport.NotComparedReason.ELIGIBILITY_NOT_ESTABLISHED, 2);
  }

  @Test
  void two_clean_learners_plus_two_parked_ones_is_clean_with_compared_two() throws Exception {
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, new Learner(U1), new Learner(U2), new Learner(U3), new Learner(U4));
    park(w, U3, BackfillCheckpointStore.RejectionReason.ELIGIBILITY_NOT_ESTABLISHED);
    park(w, U4, BackfillCheckpointStore.RejectionReason.INELIGIBLE);
    LearningParityReport r = report(w);
    assertThat(r.verdict()).as(r.toJson()).isEqualTo(LearningParityReport.Verdict.CLEAN);
    assertThat(r.legacyLearners()).isEqualTo(4);
    assertThat(r.compared()).isEqualTo(2);
    assertThat(r.notCompared())
        .containsExactlyInAnyOrderEntriesOf(Map.of(
            LearningParityReport.NotComparedReason.ELIGIBILITY_NOT_ESTABLISHED, 1, LearningParityReport.NotComparedReason.INELIGIBLE, 1));
    assertThat(r.learners()).filteredOn(x -> x.userId().equals(U3) || x.userId().equals(U4))
        .allSatisfy(x -> assertThat(x.status()).isEqualTo(LearningParityReport.LearnerStatus.NOT_COMPARED));
    ShadowCursorStore.ParityReport row = r.toParityReportRow(10);
    assertThat(row.verdict()).isEqualTo(ShadowCursorStore.ParityVerdict.CLEAN);
    assertThat(row.comparedCount()).isEqualTo(2);
    assertThat(row.notComparedCount()).isEqualTo(2);
    assertThat(w.fetches).isEqualTo(2); // page size 2 over four learners
  }

  @Test
  void a_legacy_learner_with_no_checkpoint_is_not_compared_no_checkpoint() throws Exception {
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, new Learner(U1), new Learner(U2));
    w.spring.checkpoints.remove(U2);
    w.spring.cursors.remove(U2);
    LearningParityReport r = report(w);
    assertThat(r.verdict()).isEqualTo(LearningParityReport.Verdict.CLEAN);
    assertThat(r.learners()).filteredOn(x -> x.userId().equals(U2)).singleElement()
        .satisfies(x -> assertThat(x.notComparedReason()).isEqualTo(LearningParityReport.NotComparedReason.NO_CHECKPOINT));
  }

  @Test
  void an_in_progress_checkpoint_is_not_compared() throws Exception {
    ParityTestWorld w = cleanWorld();
    LearnerBaseline b = w.legacy.get(U1.toString());
    w.spring.checkpoints.put(U1, new BackfillCheckpointStore.CheckpointRow(ParityTestWorld.RUN_KEY, U1, BackfillCheckpointStore.CheckpointStatus.IN_PROGRESS, null, b.watermark(), ParityTestWorld.NOW, ParityTestWorld.NOW, null));
    LearningParityReport r = report(w);
    assertThat(r.verdict()).isEqualTo(LearningParityReport.Verdict.NO_COMPARABLE_LEARNERS);
    assertThat(r.notCompared()).containsEntry(LearningParityReport.NotComparedReason.BACKFILL_IN_PROGRESS, 1);
  }

  @Test
  void a_lagging_learner_is_retried_never_compared_and_never_clean() throws Exception {
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.READY, new Learner(U1), new Learner(U2));
    w.spring.cursors.put(U2, ParityTestWorld.cursor(U2, W, W - 1));
    LearningParityReport r = w.reconciler(2).run().report();
    assertThat(r.verdict()).isEqualTo(LearningParityReport.Verdict.LAGGING);
    assertThat(r.lagging()).isEqualTo(1);
    assertThat(r.compared()).isEqualTo(1);
    assertThat(w.fetches).isEqualTo(1 + 2);
    assertThat(r.toParityReportRow(10).verdict()).isEqualTo(ShadowCursorStore.ParityVerdict.DRIFT);
  }

  @Test
  void no_cursor_yet_compares_at_the_checkpoint_watermark() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.cursors.remove(U1);
    assertClean(w);
    Learner moved = new Learner(U1);
    moved.lfs = W + 1; // a live write the cursor has not applied (it is not even open)
    w.putLegacy(moved.build());
    assertThat(report(w).verdict()).isEqualTo(LearningParityReport.Verdict.NO_COMPARABLE_LEARNERS);
  }

  @Test
  void a_not_ready_mapping_is_blocked_mapping_never_pass_while_the_mapping_independent_checks_are_clean() throws Exception {
    ParityTestWorld w = world(SyntheticMappingFixture.Variant.NOT_READY, new Learner(U1));
    LearningParityReport r = report(w);
    assertThat(r.verdict()).isEqualTo(LearningParityReport.Verdict.CLEAN);
    assertThat(r.conceptSection()).isEqualTo(LearningParityReport.ConceptSectionStatus.BLOCKED_MAPPING);
    assertThat(r.learners().get(0).status()).isEqualTo(LearningParityReport.LearnerStatus.BLOCKED_MAPPING);
    assertThat(r.learners().get(0).conceptStatus()).isEqualTo("BLOCKED_MAPPING:NOT_READY");
    assertThat(r.blockedMapping()).isEqualTo(1);
  }

  @Test
  void the_report_row_and_summary_hold_counts_and_digests_only() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.completion.get(U1).put(T11, false);
    LearningParityReport r = report(w);
    ShadowCursorStore.ParityReport row = r.toParityReportRow(10);
    assertThat(row.verdict()).isEqualTo(ShadowCursorStore.ParityVerdict.DRIFT);
    assertThat(row.driftCount()).isEqualTo(1);
    assertThat(row.artifactSha256()).isEqualTo(ParityDigests.sha256(r.toJson()));
    assertThat(row.summaryJson()).contains("\"schema\":\"kpss.learning-parity-report.v1\"").doesNotContain("anayasa \\\"üstün");
    assertThat(r.toJson()).doesNotContain("Çünkü").doesNotContain("deneme");
  }

  // ===================================================================================================================
  // Review fixes: recomputed mirror digests, recorded profile, a cursor that moves mid-reconcile
  // ===================================================================================================================

  /** A column that drifted while the stored row_sha256 stayed correct (no re-hash): the recomputed digest catches it. */
  @Test
  void a_session_created_at_drift_under_a_still_correct_stored_hash_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    LegacyMirrorStore.StudySession s =
        (LegacyMirrorStore.StudySession) w.spring.mirrors.find(LearningDataset.STUDY_SESSION, U1, id(p(U1) + "s1").toString()).orElseThrow();
    w.putMirror(new LegacyMirrorStore.StudySession(s.id(), U1, s.date(), s.subjectId(), s.topicId(), s.taskId(), s.questionCount(), s.correct(), s.wrong(), s.blank(), s.durationMin(), s.source(), "2026-11-01T08:00:01.123000Z", s.meta()));
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
    assertThat(report(w).toJson()).contains("STORED_ROW_SHA256_IS_NOT_THE_COLUMNS").contains("ROW_SHA256_DIFFERS");
  }

  @Test
  void a_topic_mastery_drift_under_a_still_correct_stored_hash_is_a_mirror_mismatch_too() throws Exception {
    ParityTestWorld w = cleanWorld();
    LegacyMirrorStore.TopicProgress t = (LegacyMirrorStore.TopicProgress) w.spring.mirrors.find(LearningDataset.TOPIC_PROGRESS, U1, T11).orElseThrow();
    w.putMirror(new LegacyMirrorStore.TopicProgress(t.userId(), t.topicKey(), t.isCompleted(), t.masteryScore() + 1, t.masteryComponents(), t.masteryCalculated(), t.masteryCalculatedAt(), t.masteryCause(), t.masteryPosition(), t.createdAt(), t.meta()));
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
    assertThat(report(w).toJson()).contains("topic_progress:" + T11);
  }

  @Test
  void a_review_reviewed_at_drift_under_a_still_correct_stored_hash_breaks_the_review_sequence() throws Exception {
    ParityTestWorld w = cleanWorld();
    LegacyMirrorStore.SrReview v = (LegacyMirrorStore.SrReview) w.spring.mirrors.find(LearningDataset.SR_REVIEW, U1, id(p(U1) + "r1").toString()).orElseThrow();
    w.putMirror(new LegacyMirrorStore.SrReview(v.id(), U1, v.srItemId(), ParityTestWorld.ts("2026-10-20", 6), v.result(), v.stepBefore(), v.stepAfter(), v.meta()));
    assertDrift(w, LearningParityReport.Check.REVIEW_SEQUENCE);
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
  }

  @Test
  void a_stored_row_sha256_that_is_not_the_digest_of_its_columns_is_a_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    LegacyMirrorStore.SrItem i = (LegacyMirrorStore.SrItem) w.spring.mirrors.find(LearningDataset.SR_ITEM, U1, id(p(U1) + "i1").toString()).orElseThrow();
    // the columns are faithful, but the stored row_sha256 is another digest: the recomputed side stays equal to legacy
    w.putMirror(new LegacyMirrorStore.SrItem(i.id(), U1, i.refType(), i.topicId(), i.wrongAnswerId(), i.currentStep(), i.nextReviewDate(), i.status(), i.lapseCount(), i.createdAt(), i.updatedAt(), ParityTestWorld.meta("0".repeat(64))));
    assertDrift(w, LearningParityReport.Check.MIRROR_ROW);
    assertThat(report(w).toJson()).contains("STORED_ROW_SHA256_IS_NOT_THE_COLUMNS").doesNotContain("ROW_SHA256_DIFFERS\"");
  }

  @Test
  void the_profile_is_recorded_in_the_artifact_and_in_the_report_row_summary() throws Exception {
    LearningParityReport r = report(cleanWorld());
    assertThat(r.profile()).isEqualTo(LearningParityReport.Profile.TEST_PROFILE);
    assertThat(r.toJson()).contains("\"profile\":\"TEST_PROFILE\"");
    assertThat(r.toParityReportRow(10).summaryJson()).contains("\"profile\":\"TEST_PROFILE\"");
    LearningParityReport real = LearningParityReport.of(r.learners(), LearningParityReport.Profile.REAL_DATA);
    assertThat(real.toParityReportRow(10).summaryJson()).contains("\"profile\":\"REAL_DATA\"");
    assertThat(real.toParityReportRow(10).artifactSha256()).isNotEqualTo(r.toParityReportRow(10).artifactSha256());
  }

  /** The shadow consumer applies L+1 (rows and cursor in one transaction) while the learner is being read: LAGGING, not MISMATCH. */
  @Test
  void a_cursor_that_advances_mid_reconcile_is_lagging_never_a_false_mismatch() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.afterFirstMirrorChecksums = () -> {
      LegacyMirrorStore.StudySession s =
          (LegacyMirrorStore.StudySession) w.spring.mirrors.find(LearningDataset.STUDY_SESSION, U1, id(p(U1) + "s1").toString()).orElseThrow();
      LegacyMirrorStore.MirrorMeta m = s.meta();
      w.putMirror(new LegacyMirrorStore.StudySession(s.id(), U1, s.date(), s.subjectId(), s.topicId(), s.taskId(), s.questionCount() + 1, s.correct(), s.wrong(), s.blank(), s.durationMin(), s.source(), s.createdAt(), m));
      w.putMirror(rehashAt(w.spring.mirrors.find(LearningDataset.STUDY_SESSION, U1, id(p(U1) + "s1").toString()).orElseThrow(), W + 1));
      w.spring.cursors.put(U1, ParityTestWorld.cursor(U1, W, W + 1));
    };
    LearningParityReport r = report(w);
    assertThat(r.verdict()).as(r.toJson()).isEqualTo(LearningParityReport.Verdict.NO_COMPARABLE_LEARNERS);
    assertThat(r.lagging()).isEqualTo(1);
    assertThat(r.mismatched()).isZero();
    assertThat(r.learners().get(0).status()).isEqualTo(LearningParityReport.LearnerStatus.LAGGING);
    assertThat(r.learners().get(0).findings()).isEmpty();
  }

  @Test
  void a_cursor_that_opens_mid_reconcile_is_lagging() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.cursors.remove(U1);
    w.spring.afterFirstMirrorChecksums = () -> w.spring.cursors.put(U1, ParityTestWorld.cursor(U1, W, W));
    LearningParityReport r = report(w);
    assertThat(r.learners().get(0).status()).isEqualTo(LearningParityReport.LearnerStatus.LAGGING);
  }

  @Test
  void a_new_backfill_run_mid_reconcile_is_lagging() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.afterFirstMirrorChecksums = () -> {
      BackfillCheckpointStore.CheckpointRow cp = w.spring.checkpoints.get(U1);
      w.spring.checkpoints.put(U1, new BackfillCheckpointStore.CheckpointRow("w7k-run-2", U1, cp.status(), null, cp.watermark(), cp.startedAt(), cp.updatedAt(), cp.completedAt()));
    };
    assertThat(report(w).learners().get(0).status()).isEqualTo(LearningParityReport.LearnerStatus.LAGGING);
  }

  @Test
  void hold_bookkeeping_that_changes_no_learning_row_does_not_make_a_learner_lagging() throws Exception {
    ParityTestWorld w = cleanWorld();
    w.spring.afterFirstMirrorChecksums = () -> {
      ShadowCursorStore.CursorRow c = w.spring.cursors.get(U1);
      w.spring.cursors.put(U1, new ShadowCursorStore.CursorRow(c.consumerName(), U1, c.baseRunKey(), c.baseWatermark(), c.appliedSequence(), c.lastEventId(), ShadowCursorStore.CursorStatus.HOLDING, ParityTestWorld.NOW, 3, null, c.appliedCount(), c.rebaseCount()));
    };
    assertClean(w);
  }

  static LegacyMirrorStore.MirrorRow rehashAt(LegacyMirrorStore.MirrorRow r, long sourcePosition) {
    LegacyMirrorStore.MirrorRow h = rehash(r);
    LegacyMirrorStore.StudySession s = (LegacyMirrorStore.StudySession) h;
    LegacyMirrorStore.MirrorMeta m = new LegacyMirrorStore.MirrorMeta(s.meta().rowSha256(), sourcePosition, s.meta().origin(), s.meta().migratedAt(), s.meta().mirroredAt());
    return new LegacyMirrorStore.StudySession(s.id(), s.userId(), s.date(), s.subjectId(), s.topicId(), s.taskId(), s.questionCount(), s.correct(), s.wrong(), s.blank(), s.durationMin(), s.source(), s.createdAt(), m);
  }
}
