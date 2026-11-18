package dev.kpssos.platform.learning.parity;

import dev.kpssos.platform.learning.domain.evidence.LiveEvidenceSet;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineRow;
import dev.kpssos.platform.learning.domain.glk.GlkContributor;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryRecompute;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRow;
import dev.kpssos.platform.learning.domain.sr.GlobalSrStateDraft;
import dev.kpssos.platform.learning.domain.sr.SrMergeAudit;
import dev.kpssos.platform.learning.persistence.CanonicalMirrorForm;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ConceptResolutionPort;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.LearnerBaselinePage;
import dev.kpssos.platform.learning.port.ProgressBaselinePort;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.GlobalSrStore;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LearningParityReadStore;
import dev.kpssos.platform.learning.store.LegacyMirrorStore;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import dev.kpssos.platform.learning.store.SrMergeAuditStore;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.SortedMap;
import java.util.SortedSet;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W7-K — the Learning reconciliation (WAVE7_EXECUTION_BRIEF §4 W7-K; §M18.5 / §M33 Learning rows). It sees ONLY ports
 * and store interfaces: the legacy side is a fresh {@link ProgressBaselinePort} page, the concept side comes through the
 * {@link ConceptResolutionPort}, and every Spring-side value is a READ of {@link LearningParityReadStore} / {@link
 * LegacyMirrorStore#listForUser} / {@link ShadowReceiptReads}. It never writes Learning state; the only write is the
 * optional report row through {@link ShadowCursorStore#recordParityReport} ({@link #record}).
 *
 * <p>A learner is compared only when its single cursor has applied exactly the page's {@code learningFactStream} (C5);
 * with no cursor yet, the latest completed checkpoint's {@code learningFactStream} stands in (the cursor would open there).
 * Otherwise the learner is {@code LAGGING}: re-fetched up to {@link Options#lagRetries()} times, never compared. A learner
 * whose latest checkpoint is not {@code completed} is {@code NOT_COMPARED(reason)}. A learner whose cursor is HALTED by
 * an incident (e.g. {@code INVALID_FACT} for an invalid envelope) is {@code INCIDENT}: it would never catch up without a
 * re-baseline, so it is never LAGGING, never retried and never compared; the halting incident (kind, detail code,
 * position, event id) is its {@code STREAM_HALTED} finding (D-W7-F-incident-2).
 *
 * <p>Every consumer-level incident of the consumer ({@code learning_consumer_incident}: an invalid envelope that names
 * no learner) is a GLOBAL finding of the run: the overall verdict is then never CLEAN (D-W7-F-incident-2).
 *
 * <p>The Spring reads of one learner are separate statements, not one snapshot. The shadow consumer commits a learner's
 * rows and its cursor in one transaction, so after every read the cursor and the latest checkpoint are read AGAIN: if
 * either moved, some read may have seen a later state than the compared watermark, and the learner is {@code LAGGING}
 * (retried, never compared) instead of a false MISMATCH.
 *
 * <p>The Spring side of every mirror digest is RECOMPUTED from the stored columns with W7-E's canonical form ({@link
 * CanonicalMirrorForm#sha256}); a stored {@code row_sha256} that is not the digest of its own columns is a finding, so a
 * column that drifted under a still-correct stored hash never reads CLEAN (T19).
 */
public final class LearningParityReconciler {

  /** Pauses between LAGGING retries (tests pass a no-op). */
  @FunctionalInterface
  public interface Sleeper {
    void sleep(Duration duration) throws InterruptedException;
  }

  /**
   * @param consumerName the shadow consumer whose cursor and receipts are read
   * @param curriculumVersionId the pinned curriculum version (T8: {@code BaselineTarget.KPSS_V1})
   * @param pageSize baseline page size, 1..20
   * @param lagRetries re-fetches of a LAGGING learner (≥ 0)
   * @param lagPause the pause before each re-fetch
   * @param clock UTC "today" of the Global SR due sets (C17)
   * @param sampleSeed the fixed seed of the human-review sample
   * @param sampleCap the sample's entry cap
   * @param profile the run's data profile, recorded in the report (never inferred)
   */
  public record Options(
      String consumerName,
      UUID curriculumVersionId,
      int pageSize,
      int lagRetries,
      Duration lagPause,
      Clock clock,
      long sampleSeed,
      int sampleCap,
      LearningParityReport.Profile profile) {
    public Options {
      Objects.requireNonNull(consumerName, "consumerName");
      if (consumerName.isBlank()) throw new IllegalArgumentException("consumerName must not be blank");
      Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
      if (pageSize < 1 || pageSize > LearnerBaselinePage.MAX_LEARNERS) {
        throw new IllegalArgumentException("pageSize must be 1.." + LearnerBaselinePage.MAX_LEARNERS);
      }
      if (lagRetries < 0) throw new IllegalArgumentException("lagRetries must be >= 0");
      Objects.requireNonNull(lagPause, "lagPause");
      Objects.requireNonNull(clock, "clock");
      if (sampleCap < 1) throw new IllegalArgumentException("sampleCap must be >= 1");
      Objects.requireNonNull(profile, "profile");
    }
  }

  /** One run: the report and the deterministic {@code NEEDS_HUMAN} review sample (canonical JSON). */
  public record RunResult(LearningParityReport report, String humanReviewSampleJson) {
    public RunResult {
      Objects.requireNonNull(report, "report");
      Objects.requireNonNull(humanReviewSampleJson, "humanReviewSampleJson");
    }
  }

  private final ProgressBaselinePort baseline;
  private final ConceptResolutionPort concepts;
  private final LearningParityReadStore reads;
  private final LegacyMirrorStore mirrors;
  private final ShadowReceiptReads receipts;
  private final Options options;
  private final Sleeper sleeper;

  public LearningParityReconciler(
      ProgressBaselinePort baseline,
      ConceptResolutionPort concepts,
      LearningParityReadStore reads,
      LegacyMirrorStore mirrors,
      ShadowReceiptReads receipts,
      Options options,
      Sleeper sleeper) {
    this.baseline = Objects.requireNonNull(baseline, "baseline");
    this.concepts = Objects.requireNonNull(concepts, "concepts");
    this.reads = Objects.requireNonNull(reads, "reads");
    this.mirrors = Objects.requireNonNull(mirrors, "mirrors");
    this.receipts = Objects.requireNonNull(receipts, "receipts");
    this.options = Objects.requireNonNull(options, "options");
    this.sleeper = Objects.requireNonNull(sleeper, "sleeper");
  }

  /** Runs the reconciliation over every legacy learner (all pages). */
  public RunResult run() throws InterruptedException {
    List<LearningParityReport.LearnerResult> results = new ArrayList<>();
    List<HumanReviewSample.Candidate> candidates = new ArrayList<>();
    UUID after = null;
    do {
      LearnerBaselinePage page = Objects.requireNonNull(baseline.fetchPage(after, options.pageSize()), "baseline page");
      UUID predecessor = after;
      for (LearnerBaseline learner : page.learners()) {
        results.add(reconcileWithRetries(learner, predecessor, candidates));
        predecessor = learner.userId();
      }
      after = page.nextAfterUserId();
      if (after != null && page.learners().isEmpty()) {
        throw new IllegalStateException("an empty baseline page cannot announce a next page");
      }
    } while (after != null);
    // D-W7-F-incident-2 (fail closed, deliberately): every learning_consumer_incident row the consumer has EVER recorded is
    // a global finding, with no time/run/resolution filter. The table is append-only and has no acknowledge, resolve or
    // re-baseline path, so one recorded no-learner INVALID_ENVELOPE keeps every later verdict non-CLEAN in that
    // environment. This is intentional until the lead records a recovery path (escalated to WAVE7 §7 as an open
    // decision); never filter these rows here without one.
    long globalCount = reads.consumerIncidentCount(options.consumerName());
    List<LearningParityReport.GlobalFinding> global = new ArrayList<>();
    if (globalCount > 0) {
      for (LearningParityReadStore.ConsumerIncidentView i :
          reads.consumerIncidents(options.consumerName(), (int) Math.min(globalCount, LearningParityReport.MAX_GLOBAL_FINDINGS))) {
        global.add(
            new LearningParityReport.GlobalFinding(
                i.kind().name(),
                "backbone:" + i.backboneEventId(),
                "appendXid=" + i.backboneAppendXid() + " eventType=" + i.eventType() + " payloadDigest=" + i.payloadDigest()
                    + " incident=" + i.id()));
      }
    }
    LearningParityReport report =
        LearningParityReport.of(results, global, (int) Math.min(globalCount, Integer.MAX_VALUE), options.profile());
    return new RunResult(report, HumanReviewSample.build(candidates, options.sampleSeed(), options.sampleCap()));
  }

  /** Appends the report row through {@code learning_record_parity_report}. */
  public static UUID record(ShadowCursorStore store, LearningParityReport report) {
    return store.recordParityReport(report.toParityReportRow(50));
  }

  private LearningParityReport.LearnerResult reconcileWithRetries(
      LearnerBaseline learner, UUID predecessor, List<HumanReviewSample.Candidate> candidates) throws InterruptedException {
    LearnerBaseline current = learner;
    for (int attempt = 0; ; attempt++) {
      Outcome outcome = reconcile(current);
      if (outcome.result().status() != LearningParityReport.LearnerStatus.LAGGING || attempt >= options.lagRetries()) {
        candidates.addAll(outcome.candidates());
        return outcome.result();
      }
      sleeper.sleep(options.lagPause());
      LearnerBaselinePage again = baseline.fetchPage(predecessor, 1);
      if (again.learners().isEmpty() || !again.learners().get(0).userId().equals(learner.userId())) {
        return outcome.result(); // the learner left the legacy set between pages: stays LAGGING, never compared
      }
      current = again.learners().get(0);
    }
  }

  private record Outcome(LearningParityReport.LearnerResult result, List<HumanReviewSample.Candidate> candidates) {}

  private Outcome reconcile(LearnerBaseline legacy) {
    UUID user = legacy.userId();
    Optional<BackfillCheckpointStore.CheckpointRow> checkpoint = reads.latestCheckpoint(user);
    if (checkpoint.isEmpty()) return notCompared(user, LearningParityReport.NotComparedReason.NO_CHECKPOINT);
    BackfillCheckpointStore.CheckpointRow cp = checkpoint.get();
    switch (cp.status()) {
      case IN_PROGRESS -> {
        return notCompared(user, LearningParityReport.NotComparedReason.BACKFILL_IN_PROGRESS);
      }
      case REJECTED -> {
        return notCompared(user, LearningParityReport.NotComparedReason.valueOf(cp.rejectionReason().name()));
      }
      default -> {}
    }
    Optional<ShadowCursorStore.CursorRow> cursor = reads.learnerCursor(options.consumerName(), user);
    if (cursor.isPresent() && cursor.get().status() == ShadowCursorStore.CursorStatus.HALTED) {
      return halted(cursor.get());
    }
    long applied = cursor.map(ShadowCursorStore.CursorRow::appliedSequence).orElse(cp.watermark().learningFactStream());
    if (applied != legacy.watermark().learningFactStream()) return lagging(user);
    List<Object> stampBefore = readStamp(cursor, checkpoint);

    LocalDate today = LocalDate.now(options.clock().withZone(ZoneOffset.UTC));
    LegacyLearnerExpectation exp = ExpectedLearningState.compute(legacy, concepts, options.curriculumVersionId(), today);
    List<LearningParityReport.Finding> findings = new ArrayList<>();
    Map<LearningDataset, List<LegacyMirrorStore.MirrorRow>> mirrorRows = new HashMap<>();
    for (LearningDataset d : LearningDataset.values()) mirrorRows.put(d, List.copyOf(mirrors.listForUser(d, user)));

    checkMirrors(user, exp, mirrorRows, findings);
    checkReviewSequences(exp, mirrorRows.get(LearningDataset.SR_REVIEW), findings);
    checkEvidence(user, exp, findings);
    checkProvenance(user, applied, mirrorRows, findings);
    checkCompletion(user, exp, findings);
    int[] formula = checkMastery(user, exp, mirrorRows, findings);
    cursor.ifPresent(c -> checkAppliedSequence(c, cp, findings));

    List<HumanReviewSample.Candidate> sample = new ArrayList<>();
    String conceptStatus = checkConcepts(user, exp, findings, sample);

    // every Spring read is done: if the cursor or the checkpoint moved meanwhile, the reads are not one state (C5)
    if (!stampBefore.equals(readStamp(reads.learnerCursor(options.consumerName(), user), reads.latestCheckpoint(user)))) {
      return lagging(user);
    }

    SortedMap<String, String> checksums = new TreeMap<>();
    for (Map.Entry<LearningDataset, SortedMap<String, String>> e : exp.mirrorRows().entrySet()) {
      checksums.put(e.getKey().dbValue(), ParityDigests.datasetChecksum(e.getValue()));
    }
    int unrepresentable = 0;
    if (exp.concept() instanceof LegacyLearnerExpectation.Ready ready) {
      for (SrMergeAudit a : ready.srMerge().audits()) {
        unrepresentable += (int) a.count(dev.kpssos.platform.learning.domain.sr.ContributorDisposition.UNREPRESENTABLE);
      }
    }
    LearningParityReport.LearnerStatus status =
        !findings.isEmpty()
            ? LearningParityReport.LearnerStatus.MISMATCH
            : exp.concept() instanceof LegacyLearnerExpectation.Blocked
                ? LearningParityReport.LearnerStatus.BLOCKED_MAPPING
                : LearningParityReport.LearnerStatus.CLEAN;
    return new Outcome(
        new LearningParityReport.LearnerResult(
            user, status, null, findings, conceptStatus, checksums, formula[0], formula[1], unrepresentable),
        status == LearningParityReport.LearnerStatus.CLEAN ? sample : List.of());
  }

  /** A HALTED stream: INCIDENT, with the halting incident as its finding (never LAGGING, never compared). */
  private Outcome halted(ShadowCursorStore.CursorRow cursor) {
    UUID incidentId = cursor.haltedIncidentId();
    Optional<LearningParityReadStore.IncidentView> incident = incidentId == null ? Optional.empty() : reads.incident(incidentId);
    String detail =
        incident
            .map(
                i -> "HALTED_BY_INCIDENT " + i.id() + " kind=" + i.kind().name()
                    + (i.detailCode() == null ? "" : " code=" + i.detailCode())
                    + " position=" + i.streamPosition() + " event=" + i.eventId())
            .orElse("HALTED_BY_INCIDENT " + incidentId + " kind=UNKNOWN");
    List<LearningParityReport.Finding> findings = new ArrayList<>();
    add(findings, LearningParityReport.Check.STREAM_HALTED, "stream:" + cursor.userId(), detail);
    return new Outcome(
        new LearningParityReport.LearnerResult(
            cursor.userId(), LearningParityReport.LearnerStatus.INCIDENT, null, findings, null, new TreeMap<>(), 0, 0, 0),
        List.of());
  }

  private static Outcome lagging(UUID user) {
    return new Outcome(
        new LearningParityReport.LearnerResult(
            user, LearningParityReport.LearnerStatus.LAGGING, null, List.of(), null, new TreeMap<>(), 0, 0, 0),
        List.of());
  }

  /**
   * What must not move while one learner is read: the cursor's applied position and base (a consumer apply or a rebase
   * changes one of them) and the latest checkpoint's run, status and watermark (a new backfill run). Hold bookkeeping
   * ({@code holdingSince}, {@code holdPasses}) and the halt status are not part of it: they change no Learning row.
   */
  private static List<Object> readStamp(
      Optional<ShadowCursorStore.CursorRow> cursor, Optional<BackfillCheckpointStore.CheckpointRow> checkpoint) {
    List<Object> stamp = new ArrayList<>();
    stamp.add(cursor.isPresent());
    cursor.ifPresent(
        c -> stamp.addAll(
            Arrays.asList(c.baseRunKey(), c.baseWatermark(), c.appliedSequence(), c.lastEventId(), c.appliedCount(), c.rebaseCount())));
    stamp.add(checkpoint.isPresent());
    checkpoint.ifPresent(cp -> stamp.addAll(Arrays.asList(cp.runKey(), cp.status(), cp.watermark(), cp.completedAt())));
    return stamp;
  }

  private static Outcome notCompared(UUID user, LearningParityReport.NotComparedReason reason) {
    return new Outcome(
        new LearningParityReport.LearnerResult(
            user, LearningParityReport.LearnerStatus.NOT_COMPARED, reason, List.of(), null, new TreeMap<>(), 0, 0, 0),
        List.of());
  }

  private static void add(List<LearningParityReport.Finding> findings, LearningParityReport.Check check, String ref, String detail) {
    findings.add(new LearningParityReport.Finding(check, ref, detail));
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Mapping-independent checks
  // -------------------------------------------------------------------------------------------------------------------

  /**
   * Mirror checksums. The Spring side is the canonical digest RECOMPUTED from every listed row's stored columns; the stored
   * {@code row_sha256} of each row must equal it ({@code STORED_ROW_SHA256_IS_NOT_THE_COLUMNS} otherwise), and the store's
   * own checksum view ({@link LearningParityReadStore#mirrorChecksums}) must name exactly the listed rows with their stored
   * digests.
   */
  private void checkMirrors(
      UUID user,
      LegacyLearnerExpectation exp,
      Map<LearningDataset, List<LegacyMirrorStore.MirrorRow>> rows,
      List<LearningParityReport.Finding> findings) {
    Map<LearningDataset, Map<String, String>> storedView = reads.mirrorChecksums(user);
    for (LearningDataset d : LearningDataset.values()) {
      Map<String, String> legacyRows = exp.mirrorRows().get(d);
      Map<String, String> springRows = new TreeMap<>();
      Map<String, String> storedOfRows = new TreeMap<>();
      for (LegacyMirrorStore.MirrorRow row : rows.get(d)) {
        String ref = d.dbValue() + ":" + row.legacyRef();
        String recomputed = CanonicalMirrorForm.sha256(row);
        if (springRows.put(row.legacyRef(), recomputed) != null) {
          add(findings, LearningParityReport.Check.MIRROR_ROW, ref, "LISTED_TWICE");
        }
        storedOfRows.put(row.legacyRef(), row.meta().rowSha256());
        if (!recomputed.equals(row.meta().rowSha256())) {
          add(findings, LearningParityReport.Check.MIRROR_ROW, ref, "STORED_ROW_SHA256_IS_NOT_THE_COLUMNS");
        }
      }
      if (!storedOfRows.equals(new TreeMap<>(storedView.getOrDefault(d, Map.of())))) {
        add(findings, LearningParityReport.Check.MIRROR_ROW, d.dbValue(), "CHECKSUM_VIEW_DISAGREES_WITH_THE_LISTED_ROWS");
      }
      if (legacyRows.size() != springRows.size()) {
        add(findings, LearningParityReport.Check.MIRROR_COUNT, d.dbValue(), "legacy=" + legacyRows.size() + " spring=" + springRows.size());
      }
      TreeSet<String> refs = new TreeSet<>(legacyRows.keySet());
      refs.addAll(springRows.keySet());
      for (String ref : refs) {
        String l = legacyRows.get(ref);
        String s = springRows.get(ref);
        if (s == null) {
          add(findings, LearningParityReport.Check.MIRROR_ROW, d.dbValue() + ":" + ref, "MISSING_IN_SPRING");
        } else if (l == null) {
          add(findings, LearningParityReport.Check.MIRROR_ROW, d.dbValue() + ":" + ref, "EXTRA_IN_SPRING");
        } else if (!l.equals(s)) {
          add(findings, LearningParityReport.Check.MIRROR_ROW, d.dbValue() + ":" + ref, "ROW_SHA256_DIFFERS");
        }
      }
    }
  }

  private static void checkReviewSequences(
      LegacyLearnerExpectation exp, List<LegacyMirrorStore.MirrorRow> springReviews, List<LearningParityReport.Finding> findings) {
    List<ParityDigests.ReviewEntry> entries = new ArrayList<>();
    for (LegacyMirrorStore.MirrorRow row : springReviews) {
      LegacyMirrorStore.SrReview r = (LegacyMirrorStore.SrReview) row;
      // the recomputed canonical digest of the stored columns, never the stored row_sha256 (T19)
      entries.add(new ParityDigests.ReviewEntry(r.srItemId().toString(), r.reviewedAt(), r.id().toString(), CanonicalMirrorForm.sha256(r)));
    }
    SortedMap<String, String> spring = ParityDigests.reviewSequences(entries);
    TreeSet<String> items = new TreeSet<>(exp.reviewSequences().keySet());
    items.addAll(spring.keySet());
    for (String item : items) {
      if (!Objects.equals(exp.reviewSequences().get(item), spring.get(item))) {
        add(findings, LearningParityReport.Check.REVIEW_SEQUENCE, "sr_item:" + item, "REVIEW_SEQUENCE_HASH_DIFFERS");
      }
    }
  }

  private void checkEvidence(UUID user, LegacyLearnerExpectation exp, List<LearningParityReport.Finding> findings) {
    for (EvidenceKind kind : EvidenceKind.values()) {
      Map<String, LearningParityReadStore.EvidenceRevisionView> latest = reads.latestEvidenceRevisions(user, kind);
      Set<String> retracted = reads.retractedRefs(user, kind);
      Map<String, String> live = new TreeMap<>();
      for (Map.Entry<String, LearningParityReadStore.EvidenceRevisionView> e : latest.entrySet()) {
        LearningParityReadStore.EvidenceRevisionView v = e.getValue();
        boolean isLive = v.revisionKind().live();
        if (isLive != !retracted.contains(e.getKey())) {
          add(findings, LearningParityReport.Check.EVIDENCE_EXTRA, kind.dbValue() + ":" + e.getKey(), "RETRACTED_SET_DISAGREES_WITH_LATEST_REVISION");
        }
        if (isLive) live.put(e.getKey(), v.payloadSha256());
      }
      for (String ref : retracted) {
        if (!latest.containsKey(ref)) {
          add(findings, LearningParityReport.Check.EVIDENCE_EXTRA, kind.dbValue() + ":" + ref, "RETRACTED_REF_WITHOUT_LATEST_REVISION");
        }
      }
      LiveEvidenceSet.Comparison c =
          LiveEvidenceSet.ofLiveDigests(dev.kpssos.platform.learning.domain.evidence.EvidenceKind.valueOf(kind.name()), live)
              .compareWith(exp.evidence().get(kind));
      for (String ref : c.missing()) add(findings, LearningParityReport.Check.EVIDENCE_MISSING, kind.dbValue() + ":" + ref, "NO_LIVE_REF");
      for (String ref : c.extra()) add(findings, LearningParityReport.Check.EVIDENCE_EXTRA, kind.dbValue() + ":" + ref, "LIVE_REF_WITHOUT_LEGACY_ROW");
      for (LiveEvidenceSet.DigestMismatch m : c.digestMismatch()) {
        add(findings, LearningParityReport.Check.EVIDENCE_DIGEST, kind.dbValue() + ":" + m.sourceRef(), "PAYLOAD_DIGEST_DIFFERS");
      }
    }
  }

  private static void checkProvenance(
      UUID user, long applied, Map<LearningDataset, List<LegacyMirrorStore.MirrorRow>> rows, List<LearningParityReport.Finding> findings) {
    for (Map.Entry<LearningDataset, List<LegacyMirrorStore.MirrorRow>> e : rows.entrySet()) {
      for (LegacyMirrorStore.MirrorRow row : e.getValue()) {
        String ref = e.getKey().dbValue() + ":" + row.legacyRef();
        if (row.dataset() != e.getKey() || !row.userId().equals(user)) {
          add(findings, LearningParityReport.Check.PROVENANCE, ref, "ROW_OF_ANOTHER_LEARNER_OR_DATASET");
        }
        if (row.meta().sourcePosition() > applied) {
          add(findings, LearningParityReport.Check.PROVENANCE, ref, "SOURCE_POSITION_BEYOND_APPLIED_SEQUENCE");
        }
      }
    }
  }

  private void checkCompletion(UUID user, LegacyLearnerExpectation exp, List<LearningParityReport.Finding> findings) {
    Map<String, Boolean> spring = reads.topicCompletion(user);
    TreeSet<String> topics = new TreeSet<>(exp.completion().keySet());
    topics.addAll(spring.keySet());
    for (String topic : topics) {
      Boolean l = exp.completion().get(topic);
      Boolean s = spring.get(topic);
      if (!Objects.equals(l, s)) {
        add(findings, LearningParityReport.Check.COMPLETION, "topic:" + topic, "legacy=" + l + " spring=" + s);
      }
    }
  }

  /** Returns {formulaChecked, formulaNotApplicable}. */
  private int[] checkMastery(
      UUID user,
      LegacyLearnerExpectation exp,
      Map<LearningDataset, List<LegacyMirrorStore.MirrorRow>> rows,
      List<LearningParityReport.Finding> findings) {
    Map<String, LearningParityReadStore.MirroredMastery> spring = reads.mirroredMastery(user);
    TreeSet<String> topics = new TreeSet<>(exp.mastery().keySet());
    topics.addAll(spring.keySet());
    for (String topic : topics) {
      LegacyLearnerExpectation.Mastery l = exp.mastery().get(topic);
      LearningParityReadStore.MirroredMastery s = spring.get(topic);
      String ref = "topic:" + topic;
      if (l == null || s == null) {
        add(findings, LearningParityReport.Check.MASTERY_EXACT, ref, l == null ? "EXTRA_IN_SPRING" : "MISSING_IN_SPRING");
        continue;
      }
      if (l.score() != s.masteryScore()) add(findings, LearningParityReport.Check.MASTERY_EXACT, ref, "SCORE_DIFFERS");
      if (!Objects.equals(l.componentsSha256(), s.masteryComponentsSha256())) {
        add(findings, LearningParityReport.Check.MASTERY_EXACT, ref, "COMPONENTS_DIGEST_DIFFERS");
      }
      if (l.calculated() != s.masteryCalculated()) add(findings, LearningParityReport.Check.MASTERY_EXACT, ref, "CALCULATED_PRESENCE_DIFFERS");
    }

    Map<String, Long> affecting = reads.highestAffectingPositions(options.consumerName(), user);
    List<LegacyMasteryRecompute.RecomputeSession> sessions = new ArrayList<>();
    for (LegacyMirrorStore.MirrorRow row : rows.get(LearningDataset.STUDY_SESSION)) {
      LegacyMirrorStore.StudySession s = (LegacyMirrorStore.StudySession) row;
      sessions.add(new LegacyMasteryRecompute.RecomputeSession(s.topicId(), s.date(), s.createdAt(), s.questionCount(), s.correct()));
    }
    List<LegacyMasteryRecompute.RecomputeSrItem> items = new ArrayList<>();
    for (LegacyMirrorStore.MirrorRow row : rows.get(LearningDataset.SR_ITEM)) {
      LegacyMirrorStore.SrItem i = (LegacyMirrorStore.SrItem) row;
      items.add(new LegacyMasteryRecompute.RecomputeSrItem(i.refType(), i.topicId(), i.updatedAt(), i.currentStep(), i.status()));
    }
    int checked = 0;
    int notApplicable = 0;
    for (Map.Entry<String, LearningParityReadStore.MirroredMastery> e : new TreeMap<>(spring).entrySet()) {
      LearningParityReadStore.MirroredMastery m = e.getValue();
      Long highest = affecting.get(e.getKey());
      boolean cronLatest = "cron_mastery".equals(m.masteryCause()) && m.masteryPosition() != null;
      if (!cronLatest || (highest != null && highest > m.masteryPosition())) {
        notApplicable++;
        continue;
      }
      LegacyMasteryRecompute.RecomputeResult r = LegacyMasteryRecompute.recompute(e.getKey(), sessions, items);
      if (r instanceof LegacyMasteryRecompute.Recomputed rc) {
        checked++;
        if (rc.masteryScore() != m.masteryScore()) {
          add(findings, LearningParityReport.Check.MASTERY_FORMULA, "topic:" + e.getKey(), "CRON_SCORE_IS_NOT_THE_FORMULA");
        }
      } else {
        notApplicable++;
      }
    }
    return new int[] {checked, notApplicable};
  }

  private void checkAppliedSequence(
      ShadowCursorStore.CursorRow c, BackfillCheckpointStore.CheckpointRow cp, List<LearningParityReport.Finding> findings) {
    String ref = "stream:" + c.userId();
    if (c.status() == ShadowCursorStore.CursorStatus.HALTED) {
      add(findings, LearningParityReport.Check.STREAM_HALTED, ref, "HALTED_BY_INCIDENT " + c.haltedIncidentId());
    }
    if (!c.baseRunKey().equals(cp.runKey())) {
      add(findings, LearningParityReport.Check.APPLIED_SEQUENCE, ref, "CURSOR_NOT_BASED_ON_LATEST_CHECKPOINT");
    }
    List<Long> positions = receipts.receiptPositions(options.consumerName(), c.userId(), c.baseWatermark(), c.appliedSequence());
    long expectedCount = c.appliedSequence() - c.baseWatermark();
    long next = c.baseWatermark() + 1;
    for (Long p : positions) {
      if (p == null || p != next) {
        add(findings, LearningParityReport.Check.APPLIED_SEQUENCE, ref, "GAP_OR_DUPLICATE_AT " + next);
        return;
      }
      next++;
    }
    if (positions.size() != expectedCount) {
      add(findings, LearningParityReport.Check.APPLIED_SEQUENCE, ref, "RECEIPTS=" + positions.size() + " EXPECTED=" + expectedCount);
    }
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Concept section
  // -------------------------------------------------------------------------------------------------------------------

  private String checkConcepts(
      UUID user, LegacyLearnerExpectation exp, List<LearningParityReport.Finding> findings, List<HumanReviewSample.Candidate> sample) {
    Set<UUID> springConcepts = reads.conceptsWithState(user);
    List<PreparationProgressStore.ConceptProgressRow> springProgress = reads.conceptProgress(user);
    if (exp.concept() instanceof LegacyLearnerExpectation.Blocked blocked) {
      if (!springConcepts.isEmpty() || !springProgress.isEmpty()) {
        add(findings, LearningParityReport.Check.CONCEPT_ROWS_WITHOUT_READINESS, "user:" + user, blocked.reason());
      }
      return "BLOCKED_MAPPING:" + blocked.reason();
    }
    if (exp.concept() instanceof LegacyLearnerExpectation.NoMappedTopics) {
      if (!springConcepts.isEmpty() || !springProgress.isEmpty()) {
        add(findings, LearningParityReport.Check.CONCEPT_ROWS_WITHOUT_READINESS, "user:" + user, "NO_MAPPED_TOPICS");
      }
      return "NO_MAPPED_TOPICS";
    }
    LegacyLearnerExpectation.Ready ready = (LegacyLearnerExpectation.Ready) exp.concept();
    if (ready.ruleRejection() != null) {
      add(findings, LearningParityReport.Check.CONCEPT_RULE_REJECTED, "user:" + user, ready.ruleRejection());
    }

    Map<UUID, GlkBaselineRow> expectedGlk = new HashMap<>();
    for (GlkBaselineRow r : ready.glk()) expectedGlk.put(r.conceptId(), r);
    Map<UUID, GlobalSrStateDraft> expectedSr = new HashMap<>();
    for (GlobalSrStateDraft s : ready.srMerge().states()) expectedSr.put(s.key().conceptId(), s);
    Map<UUID, SrMergeAudit> expectedAudit = new HashMap<>();
    for (SrMergeAudit a : ready.srMerge().audits()) expectedAudit.put(a.conceptId(), a);

    TreeSet<UUID> all = new TreeSet<>(ConceptResolution.CONCEPT_ORDER);
    all.addAll(springConcepts);
    all.addAll(expectedGlk.keySet());
    all.addAll(expectedSr.keySet());
    all.addAll(expectedAudit.keySet());

    TreeMap<LocalDate, SortedSet<UUID>> springDue = new TreeMap<>();
    for (LocalDate d : ready.legacyDueSets().keySet()) springDue.put(d, new TreeSet<>(ConceptResolution.CONCEPT_ORDER));

    for (UUID concept : all) {
      LearningParityReadStore.ConceptPartition p = reads.conceptPartition(user, concept);
      String ref = "concept:" + concept;
      checkIdentity(user, concept, p, findings);
      GlkBaselineRow eg = expectedGlk.get(concept);
      checkGlk(ref, eg, p, ready, findings);
      GlobalSrStateDraft es = expectedSr.get(concept);
      checkSr(ref, es, p, ready, findings);
      SrMergeAudit ea = expectedAudit.get(concept);
      if (ea != null) {
        if (p.audits().isEmpty()) {
          add(findings, LearningParityReport.Check.SR_MERGE_AUDIT, ref, "NO_AUDIT_FOR_MERGED_CONCEPT");
        } else {
          SrMergeAuditStore.SrMergeAuditRow latest = p.audits().get(p.audits().size() - 1);
          if (!latest.mergePolicyId().equals(ea.mergePolicyId()) || !latest.mappingId().equals(ready.mappingId())) {
            add(findings, LearningParityReport.Check.SR_MERGE_AUDIT, ref, "LATEST_AUDIT_OF_ANOTHER_POLICY_OR_MAPPING");
          }
        }
      }
      p.sr().ifPresent(
          sr -> {
            if (sr.status() == GlobalSrStore.ScheduleStatus.ACTIVE) {
              for (Map.Entry<LocalDate, SortedSet<UUID>> d : springDue.entrySet()) {
                if (!sr.nextReviewDate().isAfter(d.getKey())) d.getValue().add(concept);
              }
            }
          });
      if (eg != null || ea != null) {
        int contributors = Math.max(eg == null ? 0 : eg.contributors().size(), ea == null ? 0 : ea.contributors().size());
        sample.add(new HumanReviewSample.Candidate(user, concept, contributors, eg, es, ea));
      }
    }

    for (Map.Entry<LocalDate, SortedSet<UUID>> d : ready.legacyDueSets().entrySet()) {
      SortedSet<UUID> s = springDue.get(d.getKey());
      if (!d.getValue().equals(s)) {
        TreeSet<UUID> missing = new TreeSet<>(ConceptResolution.CONCEPT_ORDER);
        missing.addAll(d.getValue());
        missing.removeAll(s);
        TreeSet<UUID> extra = new TreeSet<>(ConceptResolution.CONCEPT_ORDER);
        extra.addAll(s);
        extra.removeAll(d.getValue());
        add(findings, LearningParityReport.Check.GSR_DUE_SET, "due:" + d.getKey(), "missing=" + missing + " extra=" + extra);
      }
    }

    checkConceptProgress(ready, springProgress, findings);
    return "READY";
  }

  private static void checkIdentity(
      UUID user, UUID concept, LearningParityReadStore.ConceptPartition p, List<LearningParityReport.Finding> findings) {
    String ref = "concept:" + concept;
    p.glk().ifPresent(g -> {
      if (!g.userId().equals(user) || !g.conceptId().equals(concept)) {
        add(findings, LearningParityReport.Check.PARTITION_IDENTITY, ref, "GLK_ROW_OF_ANOTHER_KEY");
      }
    });
    for (GlkStore.GlkContributorRow c : p.currentContributors()) {
      if (!c.userId().equals(user) || !c.conceptId().equals(concept) || p.glk().isEmpty() || !c.derivationId().equals(p.glk().get().derivationId())) {
        add(findings, LearningParityReport.Check.PARTITION_IDENTITY, ref, "CONTRIBUTOR_OUTSIDE_THE_CURRENT_DERIVATION");
        break;
      }
    }
    p.sr().ifPresent(s -> {
      if (!s.userId().equals(user) || !s.conceptId().equals(concept)) {
        add(findings, LearningParityReport.Check.PARTITION_IDENTITY, ref, "SR_STATE_OF_ANOTHER_KEY");
      }
    });
    for (SrMergeAuditStore.SrMergeAuditRow a : p.audits()) {
      if (!a.userId().equals(user) || !a.conceptId().equals(concept)) {
        add(findings, LearningParityReport.Check.PARTITION_IDENTITY, ref, "AUDIT_OF_ANOTHER_KEY");
        break;
      }
    }
  }

  private static void checkGlk(
      String ref,
      GlkBaselineRow expected,
      LearningParityReadStore.ConceptPartition p,
      LegacyLearnerExpectation.Ready ready,
      List<LearningParityReport.Finding> findings) {
    Optional<GlkStore.GlkRow> spring = p.glk();
    if (expected == null) {
      if (spring.isPresent()) add(findings, LearningParityReport.Check.GLK, ref, "GLK_ROW_WITHOUT_COMPUTED_CONTRIBUTOR");
      return;
    }
    if (spring.isEmpty()) {
      add(findings, LearningParityReport.Check.GLK, ref, "GLK_ROW_MISSING");
      return;
    }
    GlkStore.GlkRow g = spring.get();
    if (!Objects.equals(g.masteryScore(), expected.masteryScore())) add(findings, LearningParityReport.Check.GLK, ref, "SCORE_IS_NOT_THE_RULE");
    int min = Integer.MAX_VALUE;
    int max = Integer.MIN_VALUE;
    for (GlkContributor c : expected.contributors()) {
      if (c.computed()) {
        min = Math.min(min, c.contributorMasteryScore());
        max = Math.max(max, c.contributorMasteryScore());
      }
    }
    if (g.masteryScore() == null || g.masteryScore() < min || g.masteryScore() > max) {
      add(findings, LearningParityReport.Check.GLK, ref, "SCORE_OUTSIDE_CONTRIBUTOR_BOUNDS");
    }
    if (!g.ruleId().equals(expected.ruleId()) || !g.mappingId().equals(ready.mappingId())
        || !g.curriculumVersionId().equals(ready.curriculumVersionId())) {
      add(findings, LearningParityReport.Check.GLK, ref, "RULE_MAPPING_OR_VERSION_DIFFERS");
    }
    Map<String, List<Object>> want = new TreeMap<>();
    for (GlkContributor c : expected.contributors()) {
      want.put(c.legacyTopicKey(), List.of(c.curriculumTopicId(), c.computed(), String.valueOf(c.contributorMasteryScore()), c.fanOut()));
    }
    Map<String, List<Object>> have = new TreeMap<>();
    boolean duplicate = false;
    for (GlkStore.GlkContributorRow c : p.currentContributors()) {
      duplicate |= have.put(c.legacyTopicKey(), List.of(c.curriculumTopicId(), c.computed(), String.valueOf(c.contributorMasteryScore()), c.fanOut())) != null;
      if (!c.ruleId().equals(expected.ruleId()) || !c.mappingId().equals(ready.mappingId())) {
        add(findings, LearningParityReport.Check.GLK_CONTRIBUTORS, ref + ":" + c.legacyTopicKey(), "RULE_OR_MAPPING_DIFFERS");
      }
    }
    if (duplicate) add(findings, LearningParityReport.Check.GLK_CONTRIBUTORS, ref, "TOPIC_LISTED_TWICE");
    TreeSet<String> topics = new TreeSet<>(want.keySet());
    topics.addAll(have.keySet());
    for (String t : topics) {
      List<Object> w = want.get(t);
      List<Object> h = have.get(t);
      if (w == null) {
        add(findings, LearningParityReport.Check.GLK_CONTRIBUTORS, ref + ":" + t, "NOT_A_FAN_IN_TOPIC_WITH_A_LEGACY_ROW");
      } else if (h == null) {
        add(findings, LearningParityReport.Check.GLK_CONTRIBUTORS, ref + ":" + t, "CONTRIBUTOR_MISSING");
      } else if (!w.equals(h)) {
        add(findings, LearningParityReport.Check.GLK_CONTRIBUTORS, ref + ":" + t, "TOPIC_COMPUTED_SCORE_OR_FAN_OUT_DIFFERS");
      }
    }
  }

  private static void checkSr(
      String ref,
      GlobalSrStateDraft expected,
      LearningParityReadStore.ConceptPartition p,
      LegacyLearnerExpectation.Ready ready,
      List<LearningParityReport.Finding> findings) {
    Optional<GlobalSrStore.GlobalSrRow> spring = p.sr();
    if (expected == null) {
      if (spring.isPresent()) add(findings, LearningParityReport.Check.GSR_STATE, ref, "STATE_WITHOUT_LEGACY_CONTRIBUTOR");
      return;
    }
    if (spring.isEmpty()) {
      add(findings, LearningParityReport.Check.GSR_STATE, ref, "STATE_MISSING");
      return;
    }
    GlobalSrStore.GlobalSrRow s = spring.get();
    if (!s.status().name().equals(expected.scheduleStatus().name())) add(findings, LearningParityReport.Check.GSR_STATE, ref, "STATUS_DIFFERS");
    if (!Objects.equals(s.currentStep(), expected.currentStep())) add(findings, LearningParityReport.Check.GSR_STATE, ref, "STEP_DIFFERS");
    if (!Objects.equals(s.nextReviewDate(), expected.nextReviewDate())) add(findings, LearningParityReport.Check.GSR_STATE, ref, "DUE_DATE_DIFFERS");
    if (s.lapseCount() != expected.lapseCount()) add(findings, LearningParityReport.Check.GSR_STATE, ref, "LAPSE_COUNT_DIFFERS");
    if (!s.mergePolicyId().equals(expected.mergePolicyId()) || !s.mappingId().equals(ready.mappingId())
        || !s.curriculumVersionId().equals(ready.curriculumVersionId())) {
      add(findings, LearningParityReport.Check.GSR_STATE, ref, "POLICY_MAPPING_OR_VERSION_DIFFERS");
    }
  }

  private static void checkConceptProgress(
      LegacyLearnerExpectation.Ready ready,
      List<PreparationProgressStore.ConceptProgressRow> spring,
      List<LearningParityReport.Finding> findings) {
    Set<UUID> preparations = new HashSet<>();
    Map<UUID, PreparationProgressStore.ConceptProgressRow> have = new LinkedHashMap<>();
    for (PreparationProgressStore.ConceptProgressRow r : spring) {
      preparations.add(r.preparationId());
      if (have.put(r.conceptId(), r) != null) {
        add(findings, LearningParityReport.Check.CONCEPT_PROGRESS, "concept:" + r.conceptId(), "ROW_IN_TWO_PREPARATIONS");
      }
    }
    if (preparations.size() > 1) add(findings, LearningParityReport.Check.CONCEPT_PROGRESS, "preparations", "MORE_THAN_ONE_PREPARATION");
    Map<UUID, PrepConceptProgressRow> want = new HashMap<>();
    for (PrepConceptProgressRow r : ready.conceptProgress()) want.put(r.conceptId(), r);
    TreeSet<UUID> all = new TreeSet<>(ConceptResolution.CONCEPT_ORDER);
    all.addAll(want.keySet());
    all.addAll(have.keySet());
    for (UUID concept : all) {
      String ref = "concept:" + concept;
      PrepConceptProgressRow w = want.get(concept);
      PreparationProgressStore.ConceptProgressRow h = have.get(concept);
      if (w == null) {
        add(findings, LearningParityReport.Check.CONCEPT_PROGRESS, ref, "ROW_WITHOUT_A_TOUCHED_FAN_IN_TOPIC");
      } else if (h == null) {
        add(findings, LearningParityReport.Check.CONCEPT_PROGRESS, ref, "ROW_MISSING");
      } else {
        if (w.isCompleted() != h.isCompleted()) add(findings, LearningParityReport.Check.CONCEPT_PROGRESS, ref, "COMPLETION_IS_NOT_THE_RULE");
        List<UUID> springTopics = new ArrayList<>(h.contributingTopicIds());
        springTopics.sort(ConceptResolution.CONCEPT_ORDER);
        if (!w.contributingTopicIds().equals(springTopics) || springTopics.size() != new HashSet<>(springTopics).size()) {
          add(findings, LearningParityReport.Check.CONCEPT_PROGRESS, ref, "CONTRIBUTING_TOPICS_ARE_NOT_THE_FAN_IN");
        }
        if (!w.ruleId().equals(h.ruleId()) || !w.mappingId().equals(h.mappingId())) {
          add(findings, LearningParityReport.Check.CONCEPT_PROGRESS, ref, "RULE_OR_MAPPING_DIFFERS");
        }
      }
    }
  }
}
