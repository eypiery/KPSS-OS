package dev.kpssos.platform.learning.backfill;

import dev.kpssos.platform.learning.concept.ConceptStage;
import dev.kpssos.platform.learning.concept.ConceptStageInput;
import dev.kpssos.platform.learning.concept.ConceptStageResult;
import dev.kpssos.platform.learning.concept.ConceptStateWriter;
import dev.kpssos.platform.learning.domain.evidence.ChainStep;
import dev.kpssos.platform.learning.domain.evidence.EvidenceChain;
import dev.kpssos.platform.learning.domain.evidence.EvidenceKey;
import dev.kpssos.platform.learning.domain.evidence.EvidenceRevision;
import dev.kpssos.platform.learning.domain.sr.LegacySrItem;
import dev.kpssos.platform.learning.domain.sr.LegacySrValues;
import dev.kpssos.platform.learning.domain.sr.LegacyWrongAnswerTopic;
import dev.kpssos.platform.learning.persistence.CanonicalJson;
import dev.kpssos.platform.learning.persistence.CanonicalMirrorForm;
import dev.kpssos.platform.learning.persistence.LearningStores;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ConceptResolutionPort;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.LearnerBaselinePage;
import dev.kpssos.platform.learning.port.LearnerEligibility;
import dev.kpssos.platform.learning.port.LearnerEligibilityPort;
import dev.kpssos.platform.learning.port.MigratedPreparationPort;
import dev.kpssos.platform.learning.port.PreparationScope;
import dev.kpssos.platform.learning.port.ProgressBaselinePort;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import dev.kpssos.platform.learning.port.StreamWatermark;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore.CheckpointRow;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore.CheckpointStatus;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore.RejectionReason;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.EvidenceStore.EvidenceRow;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.MirrorRow;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import dev.kpssos.platform.learning.store.RevisionKind;
import dev.kpssos.platform.learning.store.UnmappedStore.UnmappedRow;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W7-E — the Learning baseline backfill and the per-user re-baseline (WAVE7_EXECUTION_BRIEF §4 W7-E, §2 T6 / T7 / T8 /
 * T9 / T19 / T21, §1 C23 / C24).
 *
 * <p><b>Run.</b> Pages {@link ProgressBaselinePort} in ascending {@code user_id} keyset order (no OFFSET). Per learner:
 * {@link LearnerEligibilityPort} first ({@code INELIGIBLE} → checkpoint {@code rejected INELIGIBLE}; {@code
 * NOT_ESTABLISHED} → {@code rejected ELIGIBILITY_NOT_ESTABLISHED}; nothing imported, counted), then {@link
 * MigratedPreparationPort} ({@code NoBaseline} → {@code rejected NO_BASELINE}; {@code IntegrityViolation} → {@code
 * rejected INTEGRITY_VIOLATION}). An attributed learner is imported in ONE transaction on the backfill pool: checkpoint
 * {@code in_progress} at the page's watermark → mirrors → baseline evidence → topic-level {@code preparation_progress}
 * → the concept stage (only under READY) → checkpoint {@code completed}. A crash leaves no partial learner, and a
 * resumed run (same run key) skips every finished learner. Any port failure other than the typed answers propagates
 * (fail closed).
 *
 * <p><b>Reconcile, idempotent.</b> Each import reconciles the learner's Learning state to the baseline: mirrors are
 * upserted in canonical form (unchanged rows are not written) and rows absent from the baseline are deleted; evidence
 * follows each ref's {@link EvidenceChain} (a new ref → {@code recorded}, a changed one → {@code superseded}, a vanished
 * one → {@code retracted}, a re-created one → {@code recorded} at the NEXT revision, T7); concept-keyed rows are
 * rewritten only when they change. A re-run over the same legacy state therefore writes zero data rows. The same path is
 * {@link #rebaselineUser} (C24). Baseline rows carry {@code origin = MIGRATION_BASELINE} and {@code migrated_at} = the
 * run time; no fact is emitted, and the shadow cursor is never touched (the shadow consumer opens / rebases it onto the
 * newest completed checkpoint, V019 {@code learning_shadow_open_cursor}).
 *
 * <p><b>Quarantine (D-W7-12).</b> A legacy topic reference that does not resolve to a curriculum topic ({@code
 * UNKNOWN_REFERENCE} / {@code NOT_IN_VERSION}) and a structurally invalid SR item ({@code konu} without topic, unknown
 * {@code ref_type}, {@code yanlis} without / with an unknown wrong answer) are appended to {@code learning_unmapped}
 * with the run key; the legacy row is still mirrored (mirrors follow legacy exactly), never dropped or guessed.
 *
 * <p><b>Concept stage (T9 / T21).</b> Every concept-resolution port answer (resolutions, and the fan-in read once per
 * run per mapping) is cached for ONE invocation of {@link #run} / {@link #rebaselineUser} only, never across
 * invocations, so each run re-reads readiness. A refusal ({@code NOT_READY} / {@code NO_EFFECTIVE_MAPPING}) from any of
 * the learner's references, or an {@code Unavailable} fan-in → {@code MAPPING_NOT_SEALED}. No reference resolving
 * {@code MAPPED} and none refused → {@code noMappedTopic} (nothing derivable). A typed rule rejection → a quarantine row
 * {@code (topic_progress, "concept-stage", <rejection>)}. In every case that does not derive, the learner's current
 * concept-keyed rows (GLK, Global SR state, concept-level progress of the attributed Preparation) are DELETED, so a
 * reconcile leaves zero concept rows unless READY (T9) and never keeps a derivation it cannot re-confirm; append-only
 * history (merge audits, earlier derivations' GLK contributor rows) stays. The outcome depends only on the learner's
 * baseline and this invocation's port answers, never on which learners were processed before.
 */
public final class LearningBackfillService {

  /** The Istanbul calendar of {@code study_sessions.date} (evidence {@code occurred_at} = that day's local midnight). */
  public static final ZoneId STUDY_SESSION_ZONE = ZoneId.of("Europe/Istanbul");

  /** The {@code legacy_ref} of a concept-stage rejection's quarantine row. */
  public static final String CONCEPT_STAGE_REF = "concept-stage";

  private final ProgressBaselinePort baseline;
  private final LearnerEligibilityPort eligibility;
  private final MigratedPreparationPort preparations;
  private final ConceptResolutionPort concepts;
  private final LearningStores stores;
  private final ConceptStage stage;
  private final ConceptStateWriter conceptWriter;
  private final Clock clock;
  private final int pageSize;

  public LearningBackfillService(
      ProgressBaselinePort baseline,
      LearnerEligibilityPort eligibility,
      MigratedPreparationPort preparations,
      ConceptResolutionPort concepts,
      LearningStores stores,
      ConceptStage stage,
      Clock clock,
      int pageSize) {
    this.baseline = Objects.requireNonNull(baseline, "baseline");
    this.eligibility = Objects.requireNonNull(eligibility, "eligibility");
    this.preparations = Objects.requireNonNull(preparations, "preparations");
    this.concepts = Objects.requireNonNull(concepts, "concepts");
    this.stores = Objects.requireNonNull(stores, "stores");
    this.stage = Objects.requireNonNull(stage, "stage");
    this.clock = Objects.requireNonNull(clock, "clock");
    if (pageSize < 1 || pageSize > LearnerBaselinePage.MAX_LEARNERS) {
      throw new IllegalArgumentException("pageSize must be 1.." + LearnerBaselinePage.MAX_LEARNERS);
    }
    this.pageSize = pageSize;
    this.conceptWriter =
        new ConceptStateWriter(stores.glk(), stores.globalSr(), stores.srMergeAudit(), stores.preparationProgress());
  }

  // ============================================================================================ run

  /** Runs (or resumes) the backfill under {@code runKey} over every learner of the baseline. */
  public BackfillSummary run(String runKey) {
    requireRunKey(runKey);
    Tally tally = new Tally(runKey);
    PortAnswers answers = new PortAnswers();
    stores.checkpoints().startOrResumeRun(runKey, now());
    UUID after = null;
    do {
      LearnerBaselinePage page = baseline.fetchPage(after, pageSize);
      for (LearnerBaseline learner : page.learners()) {
        processLearner(runKey, learner, tally, answers);
      }
      after = page.nextAfterUserId();
      if (after == null && !page.learners().isEmpty() && page.hasNext()) {
        throw new IllegalStateException("baseline page without a keyset cursor");
      }
    } while (after != null);
    int[] counts = stores.checkpoints().counts(runKey);
    stores.checkpoints().completeRun(runKey, counts[0], counts[1], now());
    return tally.summary();
  }

  /**
   * Re-baselines one learner (C24) under a fresh run key {@code rebaseline:<userId>:<epoch-millis>}: their Learning state
   * is reconciled to a fresh baseline read, and a new completed checkpoint carries the new watermark (the shadow rebases
   * its cursor onto it).
   */
  public BackfillSummary rebaselineUser(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    return rebaselineUser("rebaseline:" + userId + ":" + clock.millis(), userId);
  }

  /** Re-baselines one learner under {@code runKey}. Fails closed when the baseline does not list the learner. */
  public BackfillSummary rebaselineUser(String runKey, UUID userId) {
    requireRunKey(runKey);
    Objects.requireNonNull(userId, "userId");
    LearnerBaselinePage page = baseline.fetchPage(predecessor(userId), 1);
    LearnerBaseline learner =
        page.learners().stream()
            .filter(l -> l.userId().equals(userId))
            .findFirst()
            .orElseThrow(() -> new IllegalStateException("the progress baseline does not list the learner; nothing re-baselined"));
    Tally tally = new Tally(runKey);
    stores.checkpoints().startOrResumeRun(runKey, now());
    processLearner(runKey, learner, tally, new PortAnswers());
    int[] counts = stores.checkpoints().counts(runKey);
    stores.checkpoints().completeRun(runKey, counts[0], counts[1], now());
    return tally.summary();
  }

  /** The uuid immediately below {@code id} in PostgreSQL uuid order (the keyset cursor that fetches exactly {@code id}). */
  static UUID predecessor(UUID id) {
    long msb = id.getMostSignificantBits();
    long lsb = id.getLeastSignificantBits();
    if (msb == 0 && lsb == 0) {
      return null;
    }
    if (lsb == 0) {
      msb--;
    }
    lsb--;
    return new UUID(msb, lsb);
  }

  // ============================================================================================ one learner

  private void processLearner(String runKey, LearnerBaseline learner, Tally tally, PortAnswers answers) {
    UUID user = learner.userId();
    Optional<CheckpointRow> existing = stores.checkpoints().checkpoint(runKey, user);
    if (existing.isPresent() && existing.get().status() != CheckpointStatus.IN_PROGRESS) {
      tally.skipped++;
      return;
    }
    StreamWatermark watermark = learner.watermark();
    LearnerEligibility e = Objects.requireNonNull(eligibility.eligibilityOf(user), "eligibility");
    if (e != LearnerEligibility.ELIGIBLE) {
      reject(runKey, user, e == LearnerEligibility.INELIGIBLE ? RejectionReason.INELIGIBLE : RejectionReason.ELIGIBILITY_NOT_ESTABLISHED,
          watermark, tally);
      return;
    }
    PreparationScope scope = Objects.requireNonNull(preparations.scopeOf(user), "scope");
    switch (scope) {
      case PreparationScope.NoBaseline n -> reject(runKey, user, RejectionReason.NO_BASELINE, watermark, tally);
      case PreparationScope.IntegrityViolation v -> reject(runKey, user, RejectionReason.INTEGRITY_VIOLATION, watermark, tally);
      case PreparationScope.Attributed a -> {
        Instant now = now();
        LearnerOutcome outcome =
            stores.transactions().execute(
                status -> {
                  stores.checkpoints().beginLearner(runKey, user, watermark, now);
                  LearnerOutcome o = importLearner(runKey, learner, a, now, answers);
                  stores.checkpoints().completeLearner(runKey, user, now);
                  return o;
                });
        tally.imported++;
        tally.quarantined += outcome.quarantined;
        switch (outcome.stage) {
          case DERIVED -> {}
          case MAPPING_NOT_SEALED -> tally.mappingNotSealed++;
          case NO_MAPPED_TOPIC -> tally.noMappedTopic++;
          case RULE_INPUT_REJECTED -> tally.conceptStageRejected++;
        }
      }
    }
  }

  private void reject(String runKey, UUID user, RejectionReason reason, StreamWatermark watermark, Tally tally) {
    stores.checkpoints().rejectLearner(runKey, user, reason, watermark, now());
    tally.rejected.merge(reason, 1, Integer::sum);
  }

  private record LearnerOutcome(StageOutcome stage, int quarantined) {}

  /** How a learner's concept stage ended (every non-DERIVED outcome leaves zero concept rows). */
  private enum StageOutcome {
    DERIVED,
    MAPPING_NOT_SEALED,
    NO_MAPPED_TOPIC,
    RULE_INPUT_REJECTED
  }

  private LearnerOutcome importLearner(
      String runKey, LearnerBaseline b, PreparationScope.Attributed scope, Instant now, PortAnswers answers) {
    UUID user = b.userId();
    UUID pin = scope.curriculumVersionId();
    StreamWatermark wm = b.watermark();
    Quarantine quarantine = new Quarantine(runKey, user, now);

    // 1. deterministic curriculum topic ids (topic level; needs no concept mapping)
    Map<String, TopicRefResolution> topicIds = new HashMap<>();
    for (LearnerBaseline.StudySessionRow r : b.studySessions()) {
      resolveTopic(pin, r.topicId(), topicIds, quarantine, LearningDataset.STUDY_SESSION, r.id().toString());
    }
    for (LearnerBaseline.WrongAnswerRow r : b.wrongAnswers()) {
      resolveTopic(pin, r.topicId(), topicIds, quarantine, LearningDataset.WRONG_ANSWER, r.id().toString());
    }
    Set<String> wrongAnswerIds = new HashSet<>();
    b.wrongAnswers().forEach(w -> wrongAnswerIds.add(w.id().toString()));
    for (LearnerBaseline.SrItemRow r : b.srItems()) {
      String invalid = invalidSrItem(r, wrongAnswerIds);
      if (invalid != null) {
        quarantine.add(LearningDataset.SR_ITEM, r.id().toString(), invalid);
      } else if (LegacySrValues.REF_TYPE_KONU.equals(r.refType())) {
        resolveTopic(pin, r.topicId(), topicIds, quarantine, LearningDataset.SR_ITEM, r.id().toString());
      }
    }
    for (LearnerBaseline.TopicProgressRow r : b.topicProgress()) {
      resolveTopic(pin, r.topicKey(), topicIds, quarantine, LearningDataset.TOPIC_PROGRESS, r.topicKey());
    }

    // 2. mirrors (canonical form; rows absent from the baseline follow the legacy deletion)
    List<MirrorRow> desired = CanonicalMirrorForm.mirrorRows(b, now);
    Map<LearningDataset, Set<String>> desiredRefs = new EnumMap<>(LearningDataset.class);
    for (LearningDataset d : LearningDataset.values()) {
      desiredRefs.put(d, new HashSet<>());
    }
    desired.forEach(r -> desiredRefs.get(r.dataset()).add(r.legacyRef()));
    for (LearningDataset d : LearningDataset.values()) {
      for (MirrorRow existing : stores.mirrors().listForUser(d, user)) {
        if (!desiredRefs.get(d).contains(existing.legacyRef())) {
          stores.mirrors().delete(d, user, existing.legacyRef());
        }
      }
    }
    desired.forEach(stores.mirrors()::upsert);

    // 3. baseline evidence (T7 revisions; payload = the canonical mirror form)
    Map<String, String> rowSha = new HashMap<>();
    desired.forEach(r -> rowSha.put(r.dataset().name() + ":" + r.legacyRef(), r.meta().rowSha256()));
    List<EvidenceRow> evidence = new ArrayList<>();
    Map<String, EvidenceSource> sessions = new LinkedHashMap<>();
    for (LearnerBaseline.StudySessionRow r : b.studySessions()) {
      String date = r.date();
      Instant occurred = LearnerBaseline.UNREPRESENTABLE.equals(date) ? null : LocalDate.parse(date).atStartOfDay(STUDY_SESSION_ZONE).toInstant();
      sessions.put(r.id().toString(), new EvidenceSource(rowSha.get("STUDY_SESSION:" + r.id()), r.topicId(), topicId(topicIds, r.topicId()), occurred, date));
    }
    Map<String, EvidenceSource> reviews = new LinkedHashMap<>();
    for (LearnerBaseline.SrReviewRow r : b.srReviews()) {
      reviews.put(r.id().toString(), new EvidenceSource(rowSha.get("SR_REVIEW:" + r.id()), null, null, timestamp(r.reviewedAt()), r.reviewedAt()));
    }
    Map<String, EvidenceSource> wrongs = new LinkedHashMap<>();
    for (LearnerBaseline.WrongAnswerRow r : b.wrongAnswers()) {
      wrongs.put(r.id().toString(), new EvidenceSource(rowSha.get("WRONG_ANSWER:" + r.id()), r.topicId(), topicId(topicIds, r.topicId()), timestamp(r.createdAt()), r.createdAt()));
    }
    Map<String, String> payloads = new HashMap<>();
    desired.forEach(r -> payloads.put(r.meta().rowSha256(), CanonicalMirrorForm.json(r)));
    evidence.addAll(evidenceFor(EvidenceKind.STUDY_SESSION, user, scope, sessions, payloads, runKey, wm, now));
    evidence.addAll(evidenceFor(EvidenceKind.SR_REVIEW, user, scope, reviews, payloads, runKey, wm, now));
    evidence.addAll(evidenceFor(EvidenceKind.WRONG_ANSWER, user, scope, wrongs, payloads, runKey, wm, now));
    if (!evidence.isEmpty()) {
      stores.evidence().append(evidence);
    }

    // 4. topic-level preparation_progress (needs only the deterministic curriculum topic id)
    Map<UUID, String> topicOwner = new TreeMap<>(ConceptStage.ID_ORDER);
    List<LearnerBaseline.TopicProgressRow> topicRows = new ArrayList<>(b.topicProgress());
    topicRows.sort(java.util.Comparator.comparing(LearnerBaseline.TopicProgressRow::topicKey));
    for (LearnerBaseline.TopicProgressRow r : topicRows) {
      UUID id = topicId(topicIds, r.topicKey());
      if (id == null) {
        continue; // quarantined in step 1
      }
      if (topicOwner.putIfAbsent(id, r.topicKey()) != null) {
        quarantine.add(LearningDataset.TOPIC_PROGRESS, r.topicKey(), "DUPLICATE_CURRICULUM_TOPIC");
        continue;
      }
      stores.preparationProgress().upsertTopic(
          new PreparationProgressStore.TopicProgressRow(
              scope.preparationId(), id, user, r.topicKey(), r.isCompleted(), null, LearningOrigin.MIGRATION_BASELINE, now,
              PreparationProgressStore.Provenance.IMPORTED_AGGREGATE, now));
    }
    for (PreparationProgressStore.TopicProgressRow existing : stores.preparationProgress().topics(scope.preparationId())) {
      if (!topicOwner.containsKey(existing.curriculumTopicId())) {
        stores.preparationProgress().deleteTopic(scope.preparationId(), existing.curriculumTopicId());
      }
    }

    // 5. the concept stage (readiness-gated; zero concept rows unless READY)
    StageRun stageRun = conceptStage(b, scope, topicIds, answers);
    ConceptStageResult result = stageRun.result();
    if (result.status() == ConceptStageResult.Status.RULE_INPUT_REJECTED) {
      quarantine.add(LearningDataset.TOPIC_PROGRESS, CONCEPT_STAGE_REF, result.reason());
    }
    if (result.derived()) {
      conceptWriter.write(user, scope.preparationId(), result, LearningOrigin.MIGRATION_BASELINE, now, wm.toJson(), now);
    } else {
      clearConceptState(user, scope.preparationId());
    }

    quarantine.flush();
    return new LearnerOutcome(stageRun.outcome(), quarantine.written);
  }

  /**
   * Deletes the learner's current concept-keyed rows (GLK, Global SR state, concept-level progress of the attributed
   * Preparation): a reconcile whose concept stage did not derive leaves zero concept rows (T9). Append-only history
   * (merge audits, earlier derivations' GLK contributor rows) is kept. Writes nothing when no such row exists.
   */
  private void clearConceptState(UUID user, UUID preparationId) {
    stores.glk().forUser(user).forEach(r -> stores.glk().delete(user, r.conceptId()));
    stores.globalSr().forUser(user).forEach(r -> stores.globalSr().delete(user, r.conceptId()));
    stores.preparationProgress().concepts(preparationId)
        .forEach(r -> stores.preparationProgress().deleteConcept(preparationId, r.conceptId()));
  }

  // ============================================================================================ concept stage

  /**
   * The concept-resolution port answers of ONE invocation of {@link #run} / {@link #rebaselineUser} (the fan-in is read
   * once per run per mapping, T3). Never shared across invocations, so a later run re-reads readiness; confined to the
   * invoking thread.
   */
  private static final class PortAnswers {
    final Map<String, ConceptResolution> resolutions = new HashMap<>();
    final Map<UUID, ConceptFanInResult> fanIns = new HashMap<>();
  }

  private record StageRun(ConceptStageResult result, StageOutcome outcome) {}

  private StageRun conceptStage(
      LearnerBaseline b, PreparationScope.Attributed scope, Map<String, TopicRefResolution> topicIds, PortAnswers answers) {
    UUID pin = scope.curriculumVersionId();
    Set<String> refs = new LinkedHashSet<>();
    b.topicProgress().forEach(r -> refs.add(r.topicKey()));
    b.srItems().forEach(r -> {
      if (LegacySrValues.REF_TYPE_KONU.equals(r.refType()) && r.topicId() != null) {
        refs.add(r.topicId());
      }
    });
    b.wrongAnswers().forEach(r -> refs.add(r.topicId()));
    Map<String, ConceptResolution> resolutions = new HashMap<>();
    Map<String, TopicRefResolution> ids = new HashMap<>();
    UUID mappingId = null;
    ResolutionOutcome refusal = null;
    for (String ref : refs) {
      ConceptResolution r = answers.resolutions.computeIfAbsent(pin + "\u0000" + ref, k -> Objects.requireNonNull(concepts.resolve(pin, ref)));
      resolutions.put(ref, r);
      TopicRefResolution id = topicIds.containsKey(ref) ? topicIds.get(ref) : resolveId(pin, ref, topicIds);
      ids.put(ref, id);
      if (r.outcome() == ResolutionOutcome.MAPPED && mappingId == null) {
        mappingId = r.mappingId();
      } else if (r.outcome() == ResolutionOutcome.NO_EFFECTIVE_MAPPING || r.outcome() == ResolutionOutcome.NOT_READY) {
        refusal = refusal == ResolutionOutcome.NO_EFFECTIVE_MAPPING ? refusal : r.outcome();
      }
    }
    ConceptFanInResult fanIn;
    StageOutcome notDerived;
    if (refusal != null) {
      // any refusing reference (also next to MAPPED ones: readiness changed between answers) -> fail closed, no fan-in read
      fanIn = new ConceptFanInResult.Unavailable(refusal);
      notDerived = StageOutcome.MAPPING_NOT_SEALED;
    } else if (mappingId == null) {
      // no reference resolves MAPPED and none refused: nothing derivable for this learner (zero concept rows)
      fanIn = new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY);
      notDerived = StageOutcome.NO_MAPPED_TOPIC;
    } else {
      fanIn = answers.fanIns.computeIfAbsent(mappingId, k -> Objects.requireNonNull(concepts.conceptFanIn(k)));
      notDerived = StageOutcome.MAPPING_NOT_SEALED;
    }

    List<ConceptStageInput.TopicState> topics = new ArrayList<>();
    b.topicProgress().forEach(r -> topics.add(new ConceptStageInput.TopicState(r.topicKey(), r.isCompleted(), r.masteryScore(), r.masteryCalculatedAt() != null)));
    List<LegacySrItem> items = new ArrayList<>();
    b.srItems().forEach(r -> items.add(new LegacySrItem(b.userId(), r.id().toString(), r.refType(), r.topicId(),
        r.wrongAnswerId() == null ? null : r.wrongAnswerId().toString(), r.currentStep(), r.nextReviewDate(), r.status(), r.lapseCount())));
    List<LegacyWrongAnswerTopic> wrongs = new ArrayList<>();
    b.wrongAnswers().forEach(r -> wrongs.add(new LegacyWrongAnswerTopic(b.userId(), r.id().toString(), r.subjectId(), r.topicId())));

    Optional<Set<UUID>> affected = Optional.empty();
    if (fanIn instanceof ConceptFanInResult.Available a) {
      Set<UUID> all = new TreeSet<>(ConceptStage.ID_ORDER);
      all.addAll(a.fanIn().fanIn().keySet());
      stores.glk().forUser(b.userId()).forEach(r -> all.add(r.conceptId()));
      stores.globalSr().forUser(b.userId()).forEach(r -> all.add(r.conceptId()));
      stores.preparationProgress().concepts(scope.preparationId()).forEach(r -> all.add(r.conceptId()));
      affected = Optional.of(all);
    }
    ConceptStageResult result =
        stage.derive(new ConceptStageInput(b.userId(), scope.preparationId(), pin, topics, items, wrongs, resolutions, ids, fanIn, affected));
    StageOutcome outcome =
        switch (result.status()) {
          case DERIVED -> StageOutcome.DERIVED;
          case RULE_INPUT_REJECTED -> StageOutcome.RULE_INPUT_REJECTED;
          case NOT_READY -> notDerived;
        };
    return new StageRun(result, outcome);
  }

  private TopicRefResolution resolveId(UUID pin, String ref, Map<String, TopicRefResolution> topicIds) {
    TopicRefResolution r = Objects.requireNonNull(concepts.curriculumTopicId(pin, ref), "curriculumTopicId");
    topicIds.put(ref, r);
    return r;
  }

  // ============================================================================================ evidence

  private record EvidenceSource(String sha256, String topicKey, UUID curriculumTopicId, Instant occurredAt, String sourceDate) {}

  private List<EvidenceRow> evidenceFor(
      EvidenceKind kind,
      UUID user,
      PreparationScope.Attributed scope,
      Map<String, EvidenceSource> present,
      Map<String, String> payloads,
      String runKey,
      StreamWatermark wm,
      Instant now) {
    dev.kpssos.platform.learning.domain.evidence.EvidenceKind domainKind =
        dev.kpssos.platform.learning.domain.evidence.EvidenceKind.valueOf(kind.name());
    Map<String, List<EvidenceRow>> stored = new TreeMap<>();
    for (EvidenceRow row : stores.evidence().forUser(user, kind)) {
      stored.computeIfAbsent(row.sourceRef(), k -> new ArrayList<>()).add(row);
    }
    Set<String> refs = new TreeSet<>(stored.keySet());
    refs.addAll(present.keySet());
    List<EvidenceRow> out = new ArrayList<>();
    for (String ref : refs) {
      EvidenceKey key = new EvidenceKey(domainKind, ref);
      List<EvidenceRow> rows = stored.getOrDefault(ref, List.of());
      List<EvidenceRevision> revisions = new ArrayList<>();
      for (EvidenceRow r : rows) {
        revisions.add(new EvidenceRevision(
            key, r.sourceRevision(), dev.kpssos.platform.learning.domain.evidence.RevisionKind.valueOf(r.revisionKind().name()), r.payloadSha256()));
      }
      EvidenceChain chain = EvidenceChain.of(key, revisions);
      EvidenceSource src = present.get(ref);
      ChainStep step = chain.observe(src == null ? Optional.empty() : Optional.of(src.sha256()));
      if (!(step instanceof ChainStep.Appended appended)) {
        if (step instanceof ChainStep.Rejected rejected) {
          throw new IllegalStateException("evidence chain of " + kind.dbValue() + " refuses " + rejected.reason());
        }
        continue;
      }
      EvidenceRevision rev = appended.revision();
      EvidenceRow previous = rows.isEmpty() ? null : rows.get(rows.size() - 1);
      String payload;
      String topicKey;
      UUID topicId;
      Instant occurred;
      String sourceDate;
      if (src != null) {
        payload = payloads.get(src.sha256());
        topicKey = src.topicKey();
        topicId = src.curriculumTopicId();
        occurred = src.occurredAt();
        sourceDate = src.sourceDate();
      } else {
        payload = previous.payloadJson();
        topicKey = previous.legacyTopicKey();
        topicId = previous.curriculumTopicId();
        occurred = previous.occurredAt();
        sourceDate = null;
      }
      out.add(new EvidenceRow(
          rev.evidenceId(), user, scope.preparationId(), kind, ref, rev.revision(), RevisionKind.valueOf(rev.kind().name()),
          topicKey, topicId, null, occurred, LearningOrigin.MIGRATION_BASELINE, now, provenance(runKey, wm, sourceDate), payload,
          rev.payloadSha256(), now));
    }
    return out;
  }

  private static String provenance(String runKey, StreamWatermark wm, String sourceDate) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("origin", LearningOrigin.MIGRATION_BASELINE.name());
    m.put("runKey", runKey);
    Map<String, Object> w = new LinkedHashMap<>();
    w.put("studySessionStream", wm.studySessionStream());
    w.put("reviewItemStream", wm.reviewItemStream());
    w.put("learningFactStream", wm.learningFactStream());
    m.put("watermark", w);
    if (sourceDate != null) {
      m.put("sourceDate", sourceDate);
    }
    return CanonicalJson.write(m);
  }

  private static Instant timestamp(String token) {
    return LearnerBaseline.UNREPRESENTABLE.equals(token) ? null : Instant.parse(token);
  }

  // ============================================================================================ topic refs / quarantine

  private void resolveTopic(
      UUID pin, String ref, Map<String, TopicRefResolution> topicIds, Quarantine quarantine, LearningDataset dataset, String legacyRef) {
    TopicRefResolution r = topicIds.containsKey(ref) ? topicIds.get(ref) : resolveId(pin, ref, topicIds);
    if (!r.outcome().resolved()) {
      quarantine.add(dataset, legacyRef, r.outcome().name());
    }
  }

  private static UUID topicId(Map<String, TopicRefResolution> topicIds, String ref) {
    TopicRefResolution r = topicIds.get(ref);
    return r == null ? null : r.curriculumTopicId();
  }

  /** The structural reason an SR item names no resolvable topic, or {@code null} (D2's planner class QUARANTINE_INVALID_SR_ITEM). */
  private static String invalidSrItem(LearnerBaseline.SrItemRow r, Set<String> wrongAnswerIds) {
    if (LegacySrValues.REF_TYPE_KONU.equals(r.refType())) {
      return r.topicId() == null ? "KONU_WITHOUT_TOPIC" : null;
    }
    if (LegacySrValues.REF_TYPE_YANLIS.equals(r.refType())) {
      if (r.wrongAnswerId() == null) {
        return "YANLIS_WITHOUT_WRONG_ANSWER";
      }
      return wrongAnswerIds.contains(r.wrongAnswerId().toString()) ? null : "UNKNOWN_WRONG_ANSWER";
    }
    return "UNKNOWN_REF_TYPE";
  }

  private final class Quarantine {
    private final String runKey;
    private final UUID user;
    private final Instant now;
    private final Set<String> seen = new LinkedHashSet<>();
    private final List<UnmappedRow> rows = new ArrayList<>();
    private int written;

    Quarantine(String runKey, UUID user, Instant now) {
      this.runKey = runKey;
      this.user = user;
      this.now = now;
    }

    void add(LearningDataset dataset, String legacyRef, String outcome) {
      if (seen.add(dataset + "\u0000" + legacyRef + "\u0000" + outcome)) {
        rows.add(new UnmappedRow(UUID.randomUUID(), runKey, user, dataset, legacyRef, outcome, now));
      }
    }

    void flush() {
      rows.forEach(stores.unmapped()::append);
      written = rows.size();
    }
  }

  // ============================================================================================ misc

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  private static void requireRunKey(String runKey) {
    if (runKey == null || runKey.isBlank() || runKey.length() > 200) {
      throw new IllegalArgumentException("a backfill run key is 1-200 characters");
    }
  }

  private static final class Tally {
    final String runKey;
    int imported;
    int skipped;
    int mappingNotSealed;
    int noMappedTopic;
    int conceptStageRejected;
    int quarantined;
    final Map<RejectionReason, Integer> rejected = new EnumMap<>(RejectionReason.class);

    Tally(String runKey) {
      this.runKey = runKey;
    }

    BackfillSummary summary() {
      return new BackfillSummary(runKey, imported, rejected, skipped, mappingNotSealed, noMappedTopic, conceptStageRejected, quarantined);
    }
  }
}
