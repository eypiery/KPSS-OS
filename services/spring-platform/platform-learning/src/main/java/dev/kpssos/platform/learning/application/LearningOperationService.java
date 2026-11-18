package dev.kpssos.platform.learning.application;

import dev.kpssos.contracts.generated.SrItemFactState;
import dev.kpssos.contracts.generated.SrItemStateChangedPayload;
import dev.kpssos.contracts.generated.SrReviewFactReview;
import dev.kpssos.contracts.generated.SrReviewRecordedChange;
import dev.kpssos.contracts.generated.SrReviewRecordedPayload;
import dev.kpssos.contracts.generated.StudySessionFactState;
import dev.kpssos.contracts.generated.StudySessionStateChangedPayload;
import dev.kpssos.contracts.generated.TagsDigest;
import dev.kpssos.contracts.generated.TextDigest;
import dev.kpssos.contracts.generated.TextDigestOrNull;
import dev.kpssos.contracts.generated.TopicProgressChangedPayload;
import dev.kpssos.contracts.generated.TopicProgressFactState;
import dev.kpssos.contracts.generated.WrongAnswerChangedPayload;
import dev.kpssos.contracts.generated.WrongAnswerFactState;
import dev.kpssos.platform.learning.concept.ConceptStage;
import dev.kpssos.platform.learning.concept.ConceptStageInput;
import dev.kpssos.platform.learning.concept.ConceptStageResult;
import dev.kpssos.platform.learning.concept.ConceptStateWriter;
import dev.kpssos.platform.learning.domain.sr.LegacySrItem;
import dev.kpssos.platform.learning.domain.sr.LegacyWrongAnswerTopic;
import dev.kpssos.platform.learning.persistence.CanonicalJson;
import dev.kpssos.platform.learning.persistence.CanonicalMirrorForm;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ConceptResolutionPort;
import dev.kpssos.platform.learning.port.MigratedPreparationPort;
import dev.kpssos.platform.learning.port.PreparationScope;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.EvidenceStore;
import dev.kpssos.platform.learning.store.EvidenceStore.EvidenceRow;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.GlobalSrStore;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.LegacyMirrorStore;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.DigestedTags;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.DigestedText;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.MirrorMeta;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.MirrorRow;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import dev.kpssos.platform.learning.store.RevisionKind;
import dev.kpssos.platform.learning.store.ShadowCursorStore.IncidentKind;
import dev.kpssos.platform.learning.store.SrMergeAuditStore;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/**
 * The §C5 operation applier of the Learning shadow (WAVE7_EXECUTION_BRIEF §4 W7-F, T7 / T9 / T19 / T20 / T21): ONE
 * {@code learning_fact_stream} fact becomes, inside the consumer's transaction (savepoint),
 *
 * <ol>
 *   <li>the mirror update of the fact's row in canonical mirror form ({@link CanonicalMirrorForm}, the backfill's own
 *       function, so a tail row and a baseline row of one legacy row hash identically); a mirror row written from a fact
 *       carries digests and NULL raw text (T19) and {@code source_position} = the fact's stream position;
 *   <li>the evidence revision of a study session, a review or a wrong answer (T7, origin {@code LIVE_TAIL}): a create of
 *       a ref with no live revision appends {@code recorded} at the next revision (re-creation after a retraction
 *       included), an edit {@code superseded}, a delete {@code retracted} carrying the retracted payload;
 *   <li>the topic-level {@code preparation_progress} row of a {@code topic.progress.changed} fact ({@code completed_at} =
 *       the fact's {@code occurredAt} for a live completion, kept while it stays completed, never invented);
 *   <li>— only when mapping readiness is READY — W7-E's {@link ConceptStage} for every affected {@code (user, concept)}
 *       (incl. the old AND the new concept of a re-topicked wrong answer or item, every concept of a topic whose
 *       progress changed), written through W7-E's {@link ConceptStateWriter}. The {@code ConceptFanIn} comes from
 *       {@link ConceptResolutionPort#conceptFanIn} once per consumer pass ({@link ApplyPass}); {@code Unavailable} (or no
 *       MAPPED resolution) writes zero concept rows, as NOT_READY (T9). GLK / merge orchestration is never
 *       re-implemented here (T21).
 * </ol>
 *
 * A fact that contradicts the mirror (a tombstone or a review of a row the mirror does not hold) is a typed {@code
 * STALE_PRIOR_STATE} refusal; a learner without an attributed baseline Preparation is {@code APPLY_REJECTED}. Every
 * refusal leaves the consumer to roll back to its savepoint and halt the learner's stream — nothing is guessed.
 */
public final class LearningOperationService implements LearningShadowApplier {

  /** Legacy {@code study_sessions.date} is an Istanbul calendar day (T7: evidence occurs at Istanbul midnight). */
  static final ZoneId ISTANBUL = ZoneId.of("Europe/Istanbul");

  private static final String UNREPRESENTABLE = "UNREPRESENTABLE";
  private static final String KONU = "konu";
  private static final String YANLIS = "yanlis";

  private final LegacyMirrorStore mirrors;
  private final EvidenceStore evidence;
  private final PreparationProgressStore progress;
  private final MigratedPreparationPort preparations;
  private final ConceptResolutionPort concepts;
  private final ConceptStage conceptStage;
  private final ConceptStateWriter conceptWriter;
  private final Clock clock;

  public LearningOperationService(
      LegacyMirrorStore mirrors,
      EvidenceStore evidence,
      PreparationProgressStore progress,
      GlkStore glk,
      GlobalSrStore globalSr,
      SrMergeAuditStore audits,
      MigratedPreparationPort preparations,
      ConceptResolutionPort concepts,
      ConceptStage conceptStage,
      Clock clock) {
    this.mirrors = Objects.requireNonNull(mirrors, "mirrors");
    this.evidence = Objects.requireNonNull(evidence, "evidence");
    this.progress = Objects.requireNonNull(progress, "progress");
    this.preparations = Objects.requireNonNull(preparations, "preparations");
    this.concepts = Objects.requireNonNull(concepts, "concepts");
    this.conceptStage = Objects.requireNonNull(conceptStage, "conceptStage");
    this.conceptWriter = new ConceptStateWriter(glk, globalSr, audits, progress);
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  @Override
  public ApplyOutcome apply(LearningFact fact, ApplyPass pass) {
    Objects.requireNonNull(fact, "fact");
    Objects.requireNonNull(pass, "pass");
    PreparationScope scope = pass.scope(fact.userId(), preparations::scopeOf);
    if (!(scope instanceof PreparationScope.Attributed attributed)) {
      return new ApplyOutcome.Rejected(
          IncidentKind.APPLY_REJECTED,
          "the learner has no attributed migrated baseline preparation (" + scope.getClass().getSimpleName() + ")",
          List.of(fact.userId().toString()));
    }
    Op op = new Op(fact, attributed, pass, clock.instant());
    try {
      return switch (fact) {
        case LearningFact.StudySessionStateChanged f -> studySession(op, f.payload());
        case LearningFact.WrongAnswerChanged f -> wrongAnswer(op, f.payload());
        case LearningFact.SrReviewRecorded f -> srReview(op, f.payload());
        case LearningFact.SrItemStateChanged f -> srItem(op, f.payload());
        case LearningFact.TopicProgressChanged f -> topicProgress(op, f.payload());
      };
    } catch (ConceptStageRejectedException rejected) {
      return new ApplyOutcome.Rejected(IncidentKind.DOMAIN_RULE_DIVERGENCE, rejected.getMessage(), List.of(fact.userId().toString()));
    }
  }

  /** The working state of one operation. */
  private record Op(LearningFact fact, PreparationScope.Attributed scope, ApplyPass pass, Instant now) {
    UUID user() {
      return fact.userId();
    }

    long position() {
      return fact.sequence();
    }
  }

  // ------------------------------------------------------------------------------------------------ study sessions

  private ApplyOutcome studySession(Op op, StudySessionStateChangedPayload p) {
    UUID id = UUID.fromString(p.getStudySessionId());
    Optional<MirrorRow> pre = mirrors.find(LearningDataset.STUDY_SESSION, op.user(), id.toString());
    Set<String> affected = new LinkedHashSet<>();
    pre.map(r -> ((LegacyMirrorStore.StudySession) r).topicId()).ifPresent(affected::add);
    if (p.getDeleted()) {
      if (pre.isEmpty()) {
        return stale(op, "a study session tombstone names a row the mirror does not hold", id.toString());
      }
      mirrors.delete(LearningDataset.STUDY_SESSION, op.user(), id.toString());
      Optional<ApplyOutcome> retracted = retract(op, EvidenceKind.STUDY_SESSION, id.toString());
      if (retracted.isPresent()) {
        return retracted.get();
      }
      return new ApplyOutcome.Applied(List.copyOf(affected));
    }
    StudySessionFactState s = p.getState();
    DigestedText source = digest(s.getSource());
    UUID taskId = s.getTaskId() == null ? null : UUID.fromString(s.getTaskId());
    Integer duration = s.getDurationMin() == null ? null : s.getDurationMin().intValue();
    String sha =
        CanonicalJson.sha256(
            CanonicalMirrorForm.studySessionJson(
                id, op.user(), s.getDate(), s.getSubjectId(), s.getTopicId(), taskId, (int) s.getQuestionCount(), (int) s.getCorrect(),
                (int) s.getWrong(), (int) s.getBlank(), duration, source, s.getCreatedAt()));
    LegacyMirrorStore.StudySession row =
        new LegacyMirrorStore.StudySession(
            id, op.user(), s.getDate(), s.getSubjectId(), s.getTopicId(), taskId, (int) s.getQuestionCount(), (int) s.getCorrect(),
            (int) s.getWrong(), (int) s.getBlank(), duration, source, s.getCreatedAt(), meta(op, sha, pre));
    mirrors.upsert(row);
    record(op, EvidenceKind.STUDY_SESSION, id.toString(), row, s.getTopicId(), sessionOccurredAt(s.getDate()), s.getDate());
    affected.add(s.getTopicId());
    return new ApplyOutcome.Applied(List.copyOf(affected));
  }

  // ------------------------------------------------------------------------------------------------ wrong answers

  private ApplyOutcome wrongAnswer(Op op, WrongAnswerChangedPayload p) {
    UUID id = UUID.fromString(p.getWrongAnswerId());
    Optional<MirrorRow> pre = mirrors.find(LearningDataset.WRONG_ANSWER, op.user(), id.toString());
    Set<String> conceptRefs = new LinkedHashSet<>();
    pre.map(r -> ((LegacyMirrorStore.WrongAnswer) r).topicId()).ifPresent(conceptRefs::add);
    if (p.getDeleted()) {
      if (pre.isEmpty()) {
        return stale(op, "a wrong answer tombstone names a row the mirror does not hold", id.toString());
      }
      mirrors.delete(LearningDataset.WRONG_ANSWER, op.user(), id.toString());
      Optional<ApplyOutcome> retracted = retract(op, EvidenceKind.WRONG_ANSWER, id.toString());
      if (retracted.isPresent()) {
        return retracted.get();
      }
    } else {
      WrongAnswerFactState s = p.getState();
      DigestedText source = digest(s.getSource());
      DigestedText reasoning = digest(s.getCorrectReasoning());
      DigestedTags tags = digest(s.getTags());
      UUID examId = s.getExamId() == null ? null : UUID.fromString(s.getExamId());
      String sha =
          CanonicalJson.sha256(
              CanonicalMirrorForm.wrongAnswerJson(
                  id, op.user(), s.getSubjectId(), s.getTopicId(), s.getHasPhoto(), source, s.getDifficulty(), s.getMistakeReason(), reasoning,
                  tags, s.getStatus(), (int) s.getConsecutiveCorrect(), examId, s.getCreatedAt(), s.getUpdatedAt()));
      LegacyMirrorStore.WrongAnswer row =
          new LegacyMirrorStore.WrongAnswer(
              id, op.user(), s.getSubjectId(), s.getTopicId(), s.getHasPhoto(), source, s.getDifficulty(), s.getMistakeReason(), reasoning,
              tags, s.getStatus(), (int) s.getConsecutiveCorrect(), examId, s.getCreatedAt(), s.getUpdatedAt(), meta(op, sha, pre));
      mirrors.upsert(row);
      record(op, EvidenceKind.WRONG_ANSWER, id.toString(), row, s.getTopicId(), timestamp(s.getCreatedAt()), s.getCreatedAt());
      conceptRefs.add(s.getTopicId());
    }
    // a yanlis item resolves through its wrong answer's topic: a re-topic re-merges the old AND the new concepts (C10)
    recomputeConcepts(op, conceptRefs);
    return new ApplyOutcome.Applied(List.of());
  }

  // ------------------------------------------------------------------------------------------------ reviews

  private ApplyOutcome srReview(Op op, SrReviewRecordedPayload p) {
    UUID id = UUID.fromString(p.getSrReviewId());
    UUID itemId = UUID.fromString(p.getReviewItemId());
    Optional<MirrorRow> pre = mirrors.find(LearningDataset.SR_REVIEW, op.user(), id.toString());
    if (p.getChange() == SrReviewRecordedChange.Removed) {
      if (pre.isEmpty()) {
        return stale(op, "a removed review names a row the mirror does not hold", id.toString());
      }
      mirrors.delete(LearningDataset.SR_REVIEW, op.user(), id.toString());
      Optional<ApplyOutcome> retracted = retract(op, EvidenceKind.SR_REVIEW, id.toString());
      return retracted.orElseGet(() -> new ApplyOutcome.Applied(List.of()));
    }
    SrReviewFactReview r = p.getReview();
    String sha =
        CanonicalJson.sha256(
            CanonicalMirrorForm.srReviewJson(id, op.user(), itemId, r.getReviewedAt(), r.getResult(), (int) r.getStepBefore(), (int) r.getStepAfter()));
    LegacyMirrorStore.SrReview row =
        new LegacyMirrorStore.SrReview(
            id, op.user(), itemId, r.getReviewedAt(), r.getResult(), (int) r.getStepBefore(), (int) r.getStepAfter(), meta(op, sha, pre));
    mirrors.upsert(row);
    // as the backfill (LearningBackfillService): an sr_reviews row has no topic column, so its evidence names no topic
    record(op, EvidenceKind.SR_REVIEW, id.toString(), row, null, timestamp(r.getReviewedAt()), r.getReviewedAt());
    return new ApplyOutcome.Applied(List.of());
  }

  // ------------------------------------------------------------------------------------------------ review items

  private ApplyOutcome srItem(Op op, SrItemStateChangedPayload p) {
    UUID id = UUID.fromString(p.getReviewItemId());
    Optional<MirrorRow> pre = mirrors.find(LearningDataset.SR_ITEM, op.user(), id.toString());
    Set<String> affected = new LinkedHashSet<>();
    Set<String> conceptRefs = new LinkedHashSet<>();
    pre.map(r -> (LegacyMirrorStore.SrItem) r)
        .ifPresent(
            item -> {
              if (KONU.equals(item.refType()) && item.topicId() != null) {
                affected.add(item.topicId());
              }
              conceptRef(op, item.refType(), item.topicId(), item.wrongAnswerId()).ifPresent(conceptRefs::add);
            });
    if (p.getDeleted()) {
      if (pre.isEmpty()) {
        // incl. a cross-learner tombstone of an item this learner's mirror does not hold
        return stale(op, "a review item tombstone names an item the mirror does not hold", id.toString());
      }
      mirrors.delete(LearningDataset.SR_ITEM, op.user(), id.toString());
    } else {
      SrItemFactState s = p.getState();
      UUID wrongAnswerId = s.getWrongAnswerId() == null ? null : UUID.fromString(s.getWrongAnswerId());
      String sha =
          CanonicalJson.sha256(
              CanonicalMirrorForm.srItemJson(
                  id, op.user(), s.getRefType(), s.getTopicId(), wrongAnswerId, (int) s.getCurrentStep(), s.getNextReviewDate(), s.getStatus(),
                  (int) s.getLapseCount(), s.getCreatedAt(), s.getUpdatedAt()));
      mirrors.upsert(
          new LegacyMirrorStore.SrItem(
              id, op.user(), s.getRefType(), s.getTopicId(), wrongAnswerId, (int) s.getCurrentStep(), s.getNextReviewDate(), s.getStatus(),
              (int) s.getLapseCount(), s.getCreatedAt(), s.getUpdatedAt(), meta(op, sha, pre)));
      if (KONU.equals(s.getRefType()) && s.getTopicId() != null) {
        affected.add(s.getTopicId());
      }
      conceptRef(op, s.getRefType(), s.getTopicId(), wrongAnswerId).ifPresent(conceptRefs::add);
    }
    recomputeConcepts(op, conceptRefs);
    return new ApplyOutcome.Applied(List.copyOf(affected));
  }

  /**
   * The raw topic ref an item contributes through, exactly as {@code EarliestDueAnchorMergePolicyV1} resolves it: a
   * {@code konu} item through its own {@code topic_id}; a {@code yanlis} item ONLY through its wrong answer's {@code
   * topic_id} (via the mirror; the item's own {@code topic_id} is ignored, even when non-null); any other ref type
   * contributes nowhere.
   */
  private Optional<String> conceptRef(Op op, String refType, String topicId, UUID wrongAnswerId) {
    if (KONU.equals(refType)) {
      return Optional.ofNullable(topicId);
    }
    if (!YANLIS.equals(refType) || wrongAnswerId == null) {
      return Optional.empty();
    }
    return mirrors.find(LearningDataset.WRONG_ANSWER, op.user(), wrongAnswerId.toString())
        .map(w -> ((LegacyMirrorStore.WrongAnswer) w).topicId());
  }

  // ------------------------------------------------------------------------------------------------ topic progress

  private ApplyOutcome topicProgress(Op op, TopicProgressChangedPayload p) {
    String topicKey = p.getTopicKey();
    Optional<MirrorRow> pre = mirrors.find(LearningDataset.TOPIC_PROGRESS, op.user(), topicKey);
    TopicRefResolution topicRef = concepts.curriculumTopicId(op.scope().curriculumVersionId(), topicKey);
    UUID curriculumTopicId = topicRef.curriculumTopicId();
    if (p.getDeleted()) {
      if (pre.isEmpty()) {
        return stale(op, "a topic progress tombstone names a row the mirror does not hold", topicKey);
      }
      mirrors.delete(LearningDataset.TOPIC_PROGRESS, op.user(), topicKey);
      if (curriculumTopicId != null) {
        progress.deleteTopic(op.scope().preparationId(), curriculumTopicId);
      }
    } else {
      TopicProgressFactState s = p.getState();
      DigestedText components = digest(s.getMasteryComponents());
      boolean calculated = s.getMasteryCalculatedAt() != null;
      String sha =
          CanonicalJson.sha256(
              CanonicalMirrorForm.topicProgressJson(
                  op.user(), topicKey, s.getIsCompleted(), (int) s.getMasteryScore(), components, calculated, s.getCreatedAt()));
      mirrors.upsert(
          new LegacyMirrorStore.TopicProgress(
              op.user(), topicKey, s.getIsCompleted(), (int) s.getMasteryScore(), components, calculated, s.getMasteryCalculatedAt(),
              p.getCause().wireValue(), op.position(), s.getCreatedAt(), meta(op, sha, pre)));
      if (curriculumTopicId != null) {
        writeTopicLevel(op, topicKey, curriculumTopicId, s.getIsCompleted());
      }
    }
    // every concept the topic maps to: GLK re-derived (new derivation, full contributor set) + concept progress
    recomputeConcepts(op, Set.of(topicKey));
    return new ApplyOutcome.Applied(List.of());
  }

  private void writeTopicLevel(Op op, String topicKey, UUID curriculumTopicId, boolean completed) {
    UUID preparationId = op.scope().preparationId();
    PreparationProgressStore.TopicProgressRow existing =
        progress.topics(preparationId).stream().filter(r -> r.curriculumTopicId().equals(curriculumTopicId)).findFirst().orElse(null);
    Instant completedAt = null;
    if (completed) {
      completedAt = existing != null && existing.isCompleted() ? existing.completedAt() : op.fact().occurredAt();
    }
    LearningOrigin origin = existing != null ? existing.origin() : LearningOrigin.LIVE_TAIL;
    Instant migratedAt = existing != null ? existing.migratedAt() : null;
    PreparationProgressStore.Provenance provenance =
        existing != null ? existing.provenance() : PreparationProgressStore.Provenance.OBSERVED;
    progress.upsertTopic(
        new PreparationProgressStore.TopicProgressRow(
            preparationId, curriculumTopicId, op.user(), topicKey, completed, completedAt, origin, migratedAt, provenance, op.now()));
  }

  // ------------------------------------------------------------------------------------------------ concepts

  /**
   * Re-derives the concept-keyed state of every concept the given raw topic refs map to (READY only; T9 / T21). The
   * stage sees the learner's WHOLE mirror state and the mapping's whole fan-in; only the affected concepts are written.
   */
  private void recomputeConcepts(Op op, Set<String> rawRefs) {
    UUID curriculumVersionId = op.scope().curriculumVersionId();
    Set<UUID> affected = new TreeSet<>(ConceptStage.ID_ORDER);
    UUID mappingId = null;
    for (String ref : rawRefs) {
      if (ref == null) {
        continue;
      }
      ConceptResolution r = concepts.resolve(curriculumVersionId, ref);
      if (r.outcome() == ResolutionOutcome.MAPPED) {
        affected.addAll(r.conceptIds());
        mappingId = mappingId == null ? r.mappingId() : mappingId;
      }
    }
    if (affected.isEmpty() || mappingId == null) {
      // NOT_READY, unmapped or a topic outside the mapping: zero concept rows
      return;
    }
    ConceptFanInResult fanIn = op.pass().fanIn(mappingId, concepts::conceptFanIn);
    if (!(fanIn instanceof ConceptFanInResult.Available)) {
      return;
    }

    List<ConceptStageInput.TopicState> topics = new ArrayList<>();
    List<LegacySrItem> items = new ArrayList<>();
    List<LegacyWrongAnswerTopic> wrongAnswers = new ArrayList<>();
    Set<String> refs = new LinkedHashSet<>();
    for (MirrorRow row : mirrors.listForUser(LearningDataset.TOPIC_PROGRESS, op.user())) {
      LegacyMirrorStore.TopicProgress t = (LegacyMirrorStore.TopicProgress) row;
      topics.add(new ConceptStageInput.TopicState(t.topicKey(), t.isCompleted(), t.masteryScore(), t.masteryCalculated()));
      refs.add(t.topicKey());
    }
    for (MirrorRow row : mirrors.listForUser(LearningDataset.SR_ITEM, op.user())) {
      LegacyMirrorStore.SrItem i = (LegacyMirrorStore.SrItem) row;
      items.add(
          new LegacySrItem(
              op.user(), i.id().toString(), i.refType(), i.topicId(), i.wrongAnswerId() == null ? null : i.wrongAnswerId().toString(),
              i.currentStep(), i.nextReviewDate(), i.status(), i.lapseCount()));
      if (KONU.equals(i.refType()) && i.topicId() != null) {
        // as the backfill: only a konu item resolves through its own topic_id (a yanlis item's own one is ignored)
        refs.add(i.topicId());
      }
    }
    for (MirrorRow row : mirrors.listForUser(LearningDataset.WRONG_ANSWER, op.user())) {
      LegacyMirrorStore.WrongAnswer w = (LegacyMirrorStore.WrongAnswer) row;
      wrongAnswers.add(new LegacyWrongAnswerTopic(op.user(), w.id().toString(), w.subjectId(), w.topicId()));
      refs.add(w.topicId());
    }
    Map<String, ConceptResolution> resolutions = new HashMap<>();
    Map<String, TopicRefResolution> topicIds = new HashMap<>();
    for (String ref : refs) {
      resolutions.put(ref, concepts.resolve(curriculumVersionId, ref));
      topicIds.put(ref, concepts.curriculumTopicId(curriculumVersionId, ref));
    }
    ConceptStageResult result =
        conceptStage.derive(
            new ConceptStageInput(
                op.user(),
                op.scope().preparationId(),
                curriculumVersionId,
                topics,
                items,
                wrongAnswers,
                resolutions,
                topicIds,
                fanIn,
                Optional.of(affected)));
    if (result.status() == ConceptStageResult.Status.RULE_INPUT_REJECTED) {
      throw new ConceptStageRejectedException(result.reason());
    }
    conceptWriter.write(
        op.user(), op.scope().preparationId(), result, LearningOrigin.LIVE_TAIL, null, "{\"learningFactStream\":" + op.position() + "}", op.now());
  }

  /** The concept stage refused contradictory port answers: the consumer files it as an incident (never guessed around). */
  static final class ConceptStageRejectedException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    ConceptStageRejectedException(String reason) {
      super("the concept stage rejected its input: " + reason);
    }
  }

  // ------------------------------------------------------------------------------------------------ evidence

  /** Appends {@code recorded} (no live revision) or {@code superseded} (an edit of a live ref) at the next revision. */
  private void record(Op op, EvidenceKind kind, String ref, MirrorRow row, String topicKey, Instant occurredAt, String sourceDateToken) {
    Optional<EvidenceRow> latest = evidence.latest(kind, ref);
    int revision = latest.map(r -> r.sourceRevision() + 1).orElse(1);
    RevisionKind revisionKind = latest.isPresent() && latest.get().revisionKind().live() ? RevisionKind.SUPERSEDED : RevisionKind.RECORDED;
    String payload = CanonicalMirrorForm.json(row);
    UUID curriculumTopicId = topicKey == null ? null : concepts.curriculumTopicId(op.scope().curriculumVersionId(), topicKey).curriculumTopicId();
    evidence.append(
        List.of(
            new EvidenceRow(
                UUID.randomUUID(),
                op.user(),
                op.scope().preparationId(),
                kind,
                ref,
                revision,
                revisionKind,
                topicKey,
                curriculumTopicId,
                null,
                occurredAt,
                LearningOrigin.LIVE_TAIL,
                null,
                provenance(op, sourceDateToken, occurredAt),
                payload,
                CanonicalJson.sha256(payload),
                op.now())));
  }

  /** Appends {@code retracted} at the next revision, carrying the retracted payload; refuses a ref with no live revision. */
  private Optional<ApplyOutcome> retract(Op op, EvidenceKind kind, String ref) {
    Optional<EvidenceRow> latest = evidence.latest(kind, ref);
    if (latest.isEmpty() || !latest.get().revisionKind().live()) {
      return Optional.of(stale(op, "a delete names an evidence ref with no live revision", ref));
    }
    EvidenceRow last = latest.get();
    evidence.append(
        List.of(
            new EvidenceRow(
                UUID.randomUUID(),
                op.user(),
                op.scope().preparationId(),
                kind,
                ref,
                last.sourceRevision() + 1,
                RevisionKind.RETRACTED,
                last.legacyTopicKey(),
                last.curriculumTopicId(),
                last.conceptIds(),
                last.occurredAt(),
                LearningOrigin.LIVE_TAIL,
                null,
                provenance(op, null, last.occurredAt()),
                last.payloadJson(),
                last.payloadSha256(),
                op.now())));
    return Optional.empty();
  }

  private static String provenance(Op op, String sourceDateToken, Instant occurredAt) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("origin", LearningOrigin.LIVE_TAIL.name());
    m.put("streamPosition", op.position());
    m.put("eventId", op.fact().eventId());
    m.put("eventType", op.fact().eventType());
    if (occurredAt == null && UNREPRESENTABLE.equals(sourceDateToken)) {
      // T22 d: the source date has no ISO form; occurred_at is NULL and the token is kept here
      m.put("sourceDateToken", UNREPRESENTABLE);
    }
    return CanonicalJson.write(m);
  }

  // ------------------------------------------------------------------------------------------------ helpers

  private static MirrorMeta meta(Op op, String sha, Optional<MirrorRow> pre) {
    LearningOrigin origin = pre.map(r -> r.meta().origin()).orElse(LearningOrigin.LIVE_TAIL);
    Instant migratedAt = pre.map(r -> r.meta().migratedAt()).orElse(null);
    return new MirrorMeta(sha, op.position(), origin, migratedAt, op.now());
  }

  private static ApplyOutcome stale(Op op, String detail, String ref) {
    return new ApplyOutcome.Rejected(IncidentKind.STALE_PRIOR_STATE, detail, List.of(ref));
  }

  /** A fact digest as a mirror value: the digest pair, raw text unknown (T19). */
  static DigestedText digest(TextDigestOrNull d) {
    return d == null ? null : new DigestedText(null, d.getSha256(), Math.toIntExact(d.getLength()));
  }

  static DigestedText digest(TextDigest d) {
    return new DigestedText(null, d.getSha256(), Math.toIntExact(d.getLength()));
  }

  static DigestedTags digest(TagsDigest d) {
    return new DigestedTags(null, d.getSha256(), Math.toIntExact(d.getCount()));
  }

  /** {@code study_sessions.date} at Istanbul midnight (T7); {@code null} for an unrepresentable date (T22 d). */
  static Instant sessionOccurredAt(String dateToken) {
    if (dateToken == null || UNREPRESENTABLE.equals(dateToken)) {
      return null;
    }
    try {
      return LocalDate.parse(dateToken).atStartOfDay(ISTANBUL).toInstant();
    } catch (DateTimeParseException e) {
      return null;
    }
  }

  /** A T22 timestamp token as an instant; {@code null} for {@code UNREPRESENTABLE}. */
  static Instant timestamp(String token) {
    if (token == null || UNREPRESENTABLE.equals(token)) {
      return null;
    }
    try {
      return Instant.parse(token);
    } catch (DateTimeParseException e) {
      return null;
    }
  }
}
