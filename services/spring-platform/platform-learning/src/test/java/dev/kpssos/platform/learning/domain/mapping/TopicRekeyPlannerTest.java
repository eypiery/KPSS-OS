package dev.kpssos.platform.learning.domain.mapping;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-D2 — {@link TopicRekeyPlanner} (WAVE7_EXECUTION_BRIEF §4 W7-D2 {@code TopicRekeyPlannerTest}): exact outputs per
 * dataset and class, sum of input refs = sum over classes, permutation determinism, N:1 contributor lists,
 * subject/topic mismatches keyed by topic, and the two synthetic fixtures (READY never blocks; NOT_READY blocks exactly
 * its {@code needs_concept} topics — pure-policy coverage, T9).
 */
class TopicRekeyPlannerTest {

  private static final UUID U1 = UUID.fromString("11111111-1111-4111-8111-111111111111");
  private static final UUID U2 = UUID.fromString("22222222-2222-4222-8222-222222222222");
  private static final UUID C1 = UUID.fromString("c0000000-0000-4000-8000-000000000001");
  private static final UUID C2 = UUID.fromString("c0000000-0000-4000-8000-000000000002");
  private static final UUID C3 = UUID.fromString("c0000000-0000-4000-8000-000000000003");
  private static final UUID C4 = UUID.fromString("c0000000-0000-4000-8000-000000000004");

  private final TopicRekeyPlanner planner = new TopicRekeyPlanner();

  static MappingShape shape() {
    return MappingShape.fromResolutions(Map.of(
        "t11", TopicResolution.mapped("matematik", List.of(C1)),
        "t1n", TopicResolution.mapped("matematik", List.of(C3, C2)),
        "tn1a", TopicResolution.mapped("matematik", List.of(C4)),
        "tn1b", TopicResolution.mapped("matematik", List.of(C4)),
        "tneed", TopicResolution.unmapped("guncel", TopicResolutionOutcome.NEEDS_CONCEPT),
        "tamb", TopicResolution.unmapped(null, TopicResolutionOutcome.UNRESOLVED_AMBIGUOUS)));
  }

  static LegacyTopicRow row(String ref, String subject, String topic) {
    return new LegacyTopicRow(U1, ref, subject, topic);
  }

  static LegacySrRef sr(String id, String refType, String topic, String wa) {
    return new LegacySrRef(U1, id, refType, topic, wa);
  }

  static TopicRekeyInput input() {
    return new TopicRekeyInput(
        List.of(row("s1", "matematik", "t11"), row("s2", "tarih", "t1n"), row("s3", "matematik", "tn1a"),
            row("s4", "matematik", "unknown-topic")),
        List.of(row("w1", "matematik", "tn1b"), row("w2", "guncel", "tneed"), row("w3", null, "tamb")),
        List.of(row("t11", null, "t11"), row("tn1a", null, "tn1a")),
        List.of(sr("k1", "konu", "t11", null), sr("k2", "konu", null, null), sr("y1", "yanlis", "t11", "w1"),
            sr("y2", "yanlis", null, null), sr("y3", "yanlis", null, "w-missing"), sr("x1", "", "t11", null),
            sr("x2", "topic", "t11", null)),
        shape());
  }

  private static RekeyEntry e(RekeyDataset d, String ref, String topic, RekeyClass c, List<UUID> concepts,
      TopicResolutionOutcome outcome, RekeyNote note, boolean mismatch) {
    return new RekeyEntry(d, U1, ref, topic, c, concepts, outcome, note, mismatch);
  }

  @Test
  void exact_outputs_per_dataset_and_class() {
    TopicRekeyPlan plan = planner.plan(input());
    var M = TopicResolutionOutcome.MAPPED;
    assertThat(plan.entries()).containsExactly(
        e(RekeyDataset.STUDY_SESSIONS, "s1", "t11", RekeyClass.REKEY_1_1, List.of(C1), M, null, false),
        e(RekeyDataset.STUDY_SESSIONS, "s2", "t1n", RekeyClass.SPLIT_1_N, List.of(C2, C3), M, null, true),
        e(RekeyDataset.STUDY_SESSIONS, "s3", "tn1a", RekeyClass.MERGE_N_1, List.of(C4), M, null, false),
        e(RekeyDataset.STUDY_SESSIONS, "s4", "unknown-topic", RekeyClass.QUARANTINE_UNKNOWN_REF, List.of(),
            TopicResolutionOutcome.UNKNOWN_TOPIC_KEY, null, false),
        e(RekeyDataset.WRONG_ANSWERS, "w1", "tn1b", RekeyClass.MERGE_N_1, List.of(C4), M, null, false),
        e(RekeyDataset.WRONG_ANSWERS, "w2", "tneed", RekeyClass.BLOCKED_NEEDS_CONCEPT, List.of(),
            TopicResolutionOutcome.NEEDS_CONCEPT, null, false),
        e(RekeyDataset.WRONG_ANSWERS, "w3", "tamb", RekeyClass.QUARANTINE_UNKNOWN_REF, List.of(),
            TopicResolutionOutcome.UNRESOLVED_AMBIGUOUS, null, false),
        e(RekeyDataset.USER_TOPIC_PROGRESS, "t11", "t11", RekeyClass.REKEY_1_1, List.of(C1), M, null, false),
        e(RekeyDataset.USER_TOPIC_PROGRESS, "tn1a", "tn1a", RekeyClass.MERGE_N_1, List.of(C4), M, null, false),
        e(RekeyDataset.SR_KONU, "k1", "t11", RekeyClass.REKEY_1_1, List.of(C1), M, null, false),
        e(RekeyDataset.SR_KONU, "k2", null, RekeyClass.QUARANTINE_INVALID_SR_ITEM, List.of(), null,
            RekeyNote.KONU_WITHOUT_TOPIC, false),
        // y1 routes through its wrong answer (tn1b), never its own topic_id (t11)
        e(RekeyDataset.SR_YANLIS, "y1", "tn1b", RekeyClass.MERGE_N_1, List.of(C4), M, null, false),
        e(RekeyDataset.SR_YANLIS, "y2", null, RekeyClass.QUARANTINE_INVALID_SR_ITEM, List.of(), null,
            RekeyNote.YANLIS_WITHOUT_WRONG_ANSWER, false),
        e(RekeyDataset.SR_YANLIS, "y3", null, RekeyClass.QUARANTINE_UNKNOWN_REF, List.of(), null,
            RekeyNote.UNKNOWN_WRONG_ANSWER, false),
        e(RekeyDataset.SR_UNKNOWN_REF_TYPE, "x1", null, RekeyClass.QUARANTINE_INVALID_SR_ITEM, List.of(), null,
            RekeyNote.UNKNOWN_REF_TYPE, false),
        e(RekeyDataset.SR_UNKNOWN_REF_TYPE, "x2", null, RekeyClass.QUARANTINE_INVALID_SR_ITEM, List.of(), null,
            RekeyNote.UNKNOWN_REF_TYPE, false));

    assertThat(plan.counts().get(RekeyDataset.STUDY_SESSIONS)).containsAllEntriesOf(Map.of(
        RekeyClass.REKEY_1_1, 1, RekeyClass.SPLIT_1_N, 1, RekeyClass.MERGE_N_1, 1, RekeyClass.QUARANTINE_UNKNOWN_REF, 1,
        RekeyClass.BLOCKED_NEEDS_CONCEPT, 0, RekeyClass.QUARANTINE_INVALID_SR_ITEM, 0));
    assertThat(plan.counts().get(RekeyDataset.SR_YANLIS)).containsAllEntriesOf(Map.of(
        RekeyClass.MERGE_N_1, 1, RekeyClass.QUARANTINE_INVALID_SR_ITEM, 1, RekeyClass.QUARANTINE_UNKNOWN_REF, 1));
    assertThat(plan.counts()).hasSize(RekeyDataset.values().length);
    plan.counts().values().forEach(m -> assertThat(m).hasSize(RekeyClass.values().length));

    assertThat(plan.mergeGroups()).containsExactly(
        new MergeGroup(RekeyDataset.STUDY_SESSIONS, U1, C4, List.of("s3"), List.of("tn1a"), List.of("tn1a", "tn1b")),
        new MergeGroup(RekeyDataset.WRONG_ANSWERS, U1, C4, List.of("w1"), List.of("tn1b"), List.of("tn1a", "tn1b")),
        new MergeGroup(RekeyDataset.USER_TOPIC_PROGRESS, U1, C4, List.of("tn1a"), List.of("tn1a"), List.of("tn1a", "tn1b")),
        new MergeGroup(RekeyDataset.SR_YANLIS, U1, C4, List.of("y1"), List.of("tn1b"), List.of("tn1a", "tn1b")));

    assertThat(plan.subjectMismatches()).containsExactly(
        new SubjectMismatch("t1n", "matematik", List.of("tarih"), List.of("STUDY_SESSIONS:s2")));
  }

  @Test
  void the_sum_of_input_refs_equals_the_sum_over_classes() {
    TopicRekeyInput in = input();
    TopicRekeyPlan plan = planner.plan(in);
    assertThat(plan.entries()).hasSize(in.inputRefCount());
    assertThat(plan.total()).isEqualTo(in.inputRefCount());
    int byClass = 0;
    for (RekeyClass c : RekeyClass.values()) byClass += plan.total(c);
    assertThat(byClass).isEqualTo(in.inputRefCount());
  }

  @Test
  void the_plan_is_independent_of_input_order() {
    TopicRekeyInput in = input();
    TopicRekeyPlan expected = planner.plan(in);
    Random r = new Random(11);
    for (int p = 0; p < 500; p++) {
      List<LegacyTopicRow> ss = new ArrayList<>(in.studySessions());
      List<LegacyTopicRow> wa = new ArrayList<>(in.wrongAnswers());
      List<LegacyTopicRow> tp = new ArrayList<>(in.topicProgress());
      List<LegacySrRef> sr = new ArrayList<>(in.srItems());
      Collections.shuffle(ss, r);
      Collections.shuffle(wa, r);
      Collections.shuffle(tp, r);
      Collections.shuffle(sr, r);
      assertThat(planner.plan(new TopicRekeyInput(ss, wa, tp, sr, in.mapping()))).isEqualTo(expected);
    }
  }

  @Test
  void learners_are_kept_apart_and_duplicates_fail_closed() {
    TopicRekeyPlan plan = planner.plan(new TopicRekeyInput(
        List.of(), List.of(new LegacyTopicRow(U2, "w1", "matematik", "t11")), List.of(),
        List.of(new LegacySrRef(U1, "y1", "yanlis", null, "w1")), shape()));
    assertThat(plan.entries()).extracting(RekeyEntry::rekeyClass)
        .containsExactly(RekeyClass.REKEY_1_1, RekeyClass.QUARANTINE_UNKNOWN_REF);
    assertThatThrownBy(() -> planner.plan(new TopicRekeyInput(
        List.of(row("s1", "matematik", "t11"), row("s1", "matematik", "t11")), List.of(), List.of(), List.of(), shape())))
        .hasMessageContaining("twice");
    assertThatThrownBy(() -> new MappingShape(Map.of("t11", TopicResolution.mapped("matematik", List.of(C1))), Map.of()))
        .hasMessageContaining("fan-in");
  }

  @Test
  void the_ready_fixture_never_blocks_and_the_not_ready_fixture_blocks_exactly_its_needs_concept_topics() {
    for (SyntheticMappingFixture.Variant v : SyntheticMappingFixture.Variant.values()) {
      SyntheticMappingFixture f = SyntheticMappingFixture.load(v);
      List<LegacyTopicRow> sessions = new ArrayList<>();
      List<LegacyTopicRow> progress = new ArrayList<>();
      List<LegacySrRef> items = new ArrayList<>();
      int i = 0;
      for (SyntheticMappingFixture.Topic t : f.topics()) {
        sessions.add(new LegacyTopicRow(U1, "s-" + i, t.subjectKey(), t.topicKey()));
        progress.add(new LegacyTopicRow(U1, t.topicKey(), null, t.topicKey()));
        items.add(new LegacySrRef(U1, "k-" + i, "konu", t.topicKey(), null));
        i++;
      }
      TopicRekeyPlan plan = planner.plan(new TopicRekeyInput(sessions, List.of(), progress, items, f.mappingShape()));
      int blocked = f.needsConceptTopics().size();
      for (RekeyDataset d : List.of(RekeyDataset.STUDY_SESSIONS, RekeyDataset.USER_TOPIC_PROGRESS, RekeyDataset.SR_KONU)) {
        Map<RekeyClass, Integer> c = plan.counts().get(d);
        assertThat(c.get(RekeyClass.BLOCKED_NEEDS_CONCEPT)).as(v + " " + d).isEqualTo(blocked);
        assertThat(c.get(RekeyClass.QUARANTINE_UNKNOWN_REF)).isZero();
        assertThat(c.get(RekeyClass.REKEY_1_1)).isPositive();
        assertThat(c.get(RekeyClass.SPLIT_1_N)).isPositive();
        assertThat(c.get(RekeyClass.MERGE_N_1)).isPositive();
      }
      assertThat(plan.subjectMismatches()).isEmpty();
      assertThat(plan.total()).isEqualTo(3 * 104);
    }
    assertThat(SyntheticMappingFixture.load(SyntheticMappingFixture.Variant.READY).needsConceptTopics()).isEmpty();
  }
}
