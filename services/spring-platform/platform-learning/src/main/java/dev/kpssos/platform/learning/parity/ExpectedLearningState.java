package dev.kpssos.platform.learning.parity;

import dev.kpssos.platform.learning.domain.glk.GlkBaselineResult;
import dev.kpssos.platform.learning.persistence.CanonicalMirrorForm;
import dev.kpssos.platform.learning.store.LegacyMirrorStore;
import java.time.Instant;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineRuleV1;
import dev.kpssos.platform.learning.domain.glk.GlkTopicInput;
import dev.kpssos.platform.learning.domain.glk.GlkTopicOutcome;
import dev.kpssos.platform.learning.domain.mapping.TopicResolution;
import dev.kpssos.platform.learning.domain.mapping.TopicResolutionOutcome;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRow;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRuleV1;
import dev.kpssos.platform.learning.domain.progress.PrepTopicCompletion;
import dev.kpssos.platform.learning.domain.sr.EarliestDueAnchorMergePolicyV1;
import dev.kpssos.platform.learning.domain.sr.LegacySrItem;
import dev.kpssos.platform.learning.domain.sr.LegacySrValues;
import dev.kpssos.platform.learning.domain.sr.LegacyWrongAnswerTopic;
import dev.kpssos.platform.learning.domain.sr.SrMergeInput;
import dev.kpssos.platform.learning.domain.sr.SrMergeResult;
import dev.kpssos.platform.learning.port.ConceptFanIn;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ConceptResolutionPort;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.LearningDataset;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.SortedMap;
import java.util.SortedSet;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W7-K — the pure legacy-side recomputation of one learner (WAVE7_EXECUTION_BRIEF §4 W7-K): canonical mirror digests
 * (through W7-E's {@code persistence.CanonicalMirrorForm}, the same function behind every stored {@code row_sha256}),
 * review-sequence hashes, evidence payload digests, the completion set and the exact mastery values from the raw
 * baseline rows (T19); and, only when readiness is READY for the learner's mapping (T9), the concept section through the
 * D1 / D2 rules ({@code glk-baseline-v1}, {@code prep-concept-progress-v1}, {@code sr-merge-v1-earliest-due-anchor})
 * over the mapping's WHOLE fan-in ({@code ConceptResolutionPort.conceptFanIn}, T3), never re-implemented here. The
 * TypeScript twin is {@code src/lib/migration/learning/expected-learning-state.ts}.
 */
public final class ExpectedLearningState {

  /** The Global SR due-set horizons of §M20.3 (UTC days after today). */
  public static final List<Integer> DUE_SET_OFFSETS = List.of(0, 1, 3, 7, 30);

  private ExpectedLearningState() {}

  /**
   * Computes the expectation.
   *
   * @param curriculumVersionId the learner's pinned curriculum version (T8: the {@code BaselineTarget} pin)
   * @param today the UTC calendar date the due sets are anchored at (C17)
   */
  public static LegacyLearnerExpectation compute(
      LearnerBaseline b, ConceptResolutionPort port, UUID curriculumVersionId, LocalDate today) {
    Objects.requireNonNull(b, "baseline");
    Objects.requireNonNull(port, "port");
    Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
    Objects.requireNonNull(today, "today");
    UUID user = b.userId();

    Map<LearningDataset, SortedMap<String, String>> mirror = new EnumMap<>(LearningDataset.class);
    for (LearningDataset d : LearningDataset.values()) mirror.put(d, new TreeMap<>());
    List<ParityDigests.ReviewEntry> reviews = new ArrayList<>();
    for (LegacyMirrorStore.MirrorRow row : CanonicalMirrorForm.mirrorRows(b, Instant.EPOCH)) {
      mirror.get(row.dataset()).put(row.legacyRef(), row.meta().rowSha256());
      if (row instanceof LegacyMirrorStore.SrReview r) {
        reviews.add(new ParityDigests.ReviewEntry(r.srItemId().toString(), r.reviewedAt(), r.id().toString(), r.meta().rowSha256()));
      }
    }

    Map<EvidenceKind, SortedMap<String, String>> evidence = new EnumMap<>(EvidenceKind.class);
    evidence.put(EvidenceKind.STUDY_SESSION, new TreeMap<>(mirror.get(LearningDataset.STUDY_SESSION)));
    evidence.put(EvidenceKind.SR_REVIEW, new TreeMap<>(mirror.get(LearningDataset.SR_REVIEW)));
    evidence.put(EvidenceKind.WRONG_ANSWER, new TreeMap<>(mirror.get(LearningDataset.WRONG_ANSWER)));

    Map<String, TopicRefResolution> topicIds = new HashMap<>();
    TreeMap<String, Boolean> completion = new TreeMap<>();
    TreeMap<String, LegacyLearnerExpectation.Mastery> mastery = new TreeMap<>();
    for (LearnerBaseline.TopicProgressRow r : b.topicProgress()) {
      TopicRefResolution ref = topicIds.computeIfAbsent(r.topicKey(), k -> port.curriculumTopicId(curriculumVersionId, k));
      if (ref.outcome().resolved()) completion.put(r.topicKey(), r.isCompleted());
      LegacyMirrorStore.DigestedText components = CanonicalMirrorForm.text(r.masteryComponentsText());
      mastery.put(
          r.topicKey(),
          new LegacyLearnerExpectation.Mastery(
              r.masteryScore(), components == null ? null : components.sha256(), r.masteryCalculatedAt() != null));
    }

    LegacyLearnerExpectation.Concept concept = concept(b, port, curriculumVersionId, today, topicIds);
    return new LegacyLearnerExpectation(
        user,
        b.watermark().learningFactStream(),
        mirror,
        ParityDigests.reviewSequences(reviews),
        evidence,
        completion,
        mastery,
        concept);
  }

  private static LegacyLearnerExpectation.Concept concept(
      LearnerBaseline b, ConceptResolutionPort port, UUID cv, LocalDate today, Map<String, TopicRefResolution> topicIds) {
    TreeSet<String> refs = new TreeSet<>();
    for (LearnerBaseline.TopicProgressRow r : b.topicProgress()) refs.add(r.topicKey());
    for (LearnerBaseline.StudySessionRow r : b.studySessions()) refs.add(r.topicId());
    for (LearnerBaseline.WrongAnswerRow r : b.wrongAnswers()) refs.add(r.topicId());
    for (LearnerBaseline.SrItemRow r : b.srItems()) {
      if (r.topicId() != null) refs.add(r.topicId());
    }

    Map<String, ConceptResolution> resolutions = new TreeMap<>();
    ResolutionOutcome blocking = null;
    TreeSet<String> mappings = new TreeSet<>();
    for (String ref : refs) {
      ConceptResolution res = Objects.requireNonNull(port.resolve(cv, ref), "resolution of " + ref);
      resolutions.put(ref, res);
      switch (res.outcome()) {
        case NOT_READY, NO_EFFECTIVE_MAPPING, NEEDS_CONCEPT, UNRESOLVED_AMBIGUOUS -> {
          if (blocking == null || res.outcome().ordinal() < blocking.ordinal()) blocking = res.outcome();
        }
        case MAPPED -> mappings.add(res.mappingId().toString());
        default -> {}
      }
    }
    if (blocking != null) return new LegacyLearnerExpectation.Blocked(blocking.name());
    if (mappings.size() > 1) return new LegacyLearnerExpectation.Blocked("MULTIPLE_MAPPINGS");
    if (mappings.isEmpty()) return new LegacyLearnerExpectation.NoMappedTopics();
    UUID mappingId = UUID.fromString(mappings.first());

    ConceptFanInResult fanInResult = Objects.requireNonNull(port.conceptFanIn(mappingId), "conceptFanIn");
    if (fanInResult instanceof ConceptFanInResult.Unavailable u) {
      return new LegacyLearnerExpectation.Blocked(u.outcome().name());
    }
    ConceptFanIn fanIn = ((ConceptFanInResult.Available) fanInResult).fanIn();
    if (!fanIn.curriculumVersionId().equals(cv) || !fanIn.mappingId().equals(mappingId)) {
      return new LegacyLearnerExpectation.Blocked("FAN_IN_OF_ANOTHER_MAPPING");
    }

    List<String> rejections = new ArrayList<>();

    List<GlkTopicInput> glkInputs = new ArrayList<>();
    List<PrepTopicCompletion> completions = new ArrayList<>();
    for (LearnerBaseline.TopicProgressRow r : b.topicProgress()) {
      ConceptResolution res = resolutions.get(r.topicKey());
      TopicRefResolution ref = topicIds.computeIfAbsent(r.topicKey(), k -> port.curriculumTopicId(cv, k));
      UUID topicId = ref.curriculumTopicId();
      glkInputs.add(
          new GlkTopicInput(
              r.topicKey(), topicId, GlkTopicOutcome.valueOf(res.outcome().name()), res.conceptIds(), r.masteryScore(),
              r.masteryCalculatedAt() != null));
      if (topicId != null) completions.add(new PrepTopicCompletion(topicId, r.isCompleted()));
    }
    GlkBaselineResult glk = new GlkBaselineResult(List.of(), List.of());
    try {
      glk = new GlkBaselineRuleV1().apply(mappingId, cv, fanIn.fanIn(), glkInputs);
    } catch (GlkBaselineRuleV1.InputRejected e) {
      rejections.add("GLK_" + e.rejection().name());
    }
    List<PrepConceptProgressRow> progress = List.of();
    try {
      progress = new PrepConceptProgressRuleV1().apply(mappingId, fanIn.fanIn(), completions);
    } catch (PrepConceptProgressRuleV1.InputRejected e) {
      rejections.add("PREP_CONCEPT_PROGRESS_" + e.rejection().name());
    }

    Map<String, TopicResolution> topicResolutions = new HashMap<>();
    for (Map.Entry<String, ConceptResolution> e : resolutions.entrySet()) {
      ConceptResolution res = e.getValue();
      topicResolutions.put(
          e.getKey(), new TopicResolution(null, TopicResolutionOutcome.valueOf(res.outcome().name()), res.conceptIds()));
    }
    List<LegacySrItem> items = new ArrayList<>();
    for (LearnerBaseline.SrItemRow r : b.srItems()) items.add(srItem(b.userId(), r));
    Map<String, LearnerBaseline.WrongAnswerRow> wrongAnswersById = new HashMap<>();
    List<LegacyWrongAnswerTopic> wrongAnswers = new ArrayList<>();
    for (LearnerBaseline.WrongAnswerRow r : b.wrongAnswers()) {
      wrongAnswersById.put(r.id().toString(), r);
      wrongAnswers.add(new LegacyWrongAnswerTopic(b.userId(), r.id().toString(), r.subjectId(), r.topicId()));
    }
    SrMergeResult sr = new SrMergeResult(List.of(), List.of(), List.of());
    try {
      sr = new EarliestDueAnchorMergePolicyV1().merge(new SrMergeInput(items, wrongAnswers, topicResolutions));
    } catch (IllegalArgumentException e) {
      rejections.add("SR_MERGE_INPUT_REJECTED");
    }

    TreeMap<LocalDate, SortedSet<UUID>> due = new TreeMap<>();
    for (int offset : DUE_SET_OFFSETS) due.put(today.plusDays(offset), new TreeSet<>(ConceptResolution.CONCEPT_ORDER));
    for (LearnerBaseline.SrItemRow r : b.srItems()) {
      if (!LegacySrValues.STATUS_AKTIF.equals(r.status()) || !LegacySrValues.isLadderStep(r.currentStep())) continue;
      Optional<LocalDate> nextReview = LegacySrValues.parseDateToken(r.nextReviewDate());
      if (nextReview.isEmpty()) continue;
      String topic = null;
      if (LegacySrValues.REF_TYPE_KONU.equals(r.refType())) {
        topic = r.topicId();
      } else if (LegacySrValues.REF_TYPE_YANLIS.equals(r.refType()) && r.wrongAnswerId() != null) {
        LearnerBaseline.WrongAnswerRow wa = wrongAnswersById.get(r.wrongAnswerId().toString());
        topic = wa == null ? null : wa.topicId();
      }
      ConceptResolution res = topic == null ? null : resolutions.get(topic);
      if (res == null || res.outcome() != ResolutionOutcome.MAPPED) continue;
      for (Map.Entry<LocalDate, SortedSet<UUID>> d : due.entrySet()) {
        if (!nextReview.get().isAfter(d.getKey())) d.getValue().addAll(res.conceptIds());
      }
    }

    return new LegacyLearnerExpectation.Ready(
        mappingId, cv, fanIn, glk.rows(), progress, sr, due, rejections.isEmpty() ? null : String.join(",", rejections));
  }

  private static LegacySrItem srItem(UUID userId, LearnerBaseline.SrItemRow r) {
    return new LegacySrItem(
        userId,
        r.id().toString(),
        r.refType(),
        r.topicId(),
        r.wrongAnswerId() == null ? null : r.wrongAnswerId().toString(),
        r.currentStep(),
        r.nextReviewDate(),
        r.status(),
        r.lapseCount());
  }
}
