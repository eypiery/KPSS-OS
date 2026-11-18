package dev.kpssos.platform.learning.parity;

import dev.kpssos.platform.learning.domain.glk.GlkBaselineRow;
import dev.kpssos.platform.learning.domain.glk.GlkContributor;
import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRow;
import dev.kpssos.platform.learning.domain.sr.GlobalSrStateDraft;
import dev.kpssos.platform.learning.domain.sr.SrMergeAudit;
import dev.kpssos.platform.learning.persistence.CanonicalMirrorForm;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.LearnerBaselinePage;
import dev.kpssos.platform.learning.port.ProgressBaselinePort;
import dev.kpssos.platform.learning.port.StreamWatermark;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.GlobalSrStore;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.LearningParityReadStore;
import dev.kpssos.platform.learning.store.LegacyMirrorStore;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import dev.kpssos.platform.learning.store.RevisionKind;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import dev.kpssos.platform.learning.store.SrMergeAuditStore;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Test support for W7-K: a legacy side (fake {@link ProgressBaselinePort} pages) and an in-memory Spring side (fakes of
 * every read the reconciler makes) that {@link #backfill} fills FAITHFULLY from the legacy rows — through W7-E's
 * canonical mirror form and the D1 / D2 rules, as the real backfill does — so each test starts CLEAN and seeds exactly one
 * drift.
 */
final class ParityTestWorld {

  static final String CONSUMER = "w7k-test-shadow";
  static final String RUN_KEY = "w7k-run-1";
  static final LocalDate TODAY = LocalDate.of(2026, 11, 1);
  static final Clock CLOCK = Clock.fixed(Instant.parse("2026-11-01T12:00:00Z"), ZoneOffset.UTC);
  static final Instant NOW = Instant.parse("2026-11-01T10:00:00Z");
  static final String WATERMARK_JSON = "{\"studySessionStream\":0,\"reviewItemStream\":0,\"learningFactStream\":0}";

  final SyntheticConceptResolutionPort port;
  final TreeMap<String, LearnerBaseline> legacy = new TreeMap<>();
  final Spring spring = new Spring();
  final Map<UUID, List<Long>> receiptPositions = new HashMap<>();
  int fetches;

  ParityTestWorld(SyntheticMappingFixture.Variant variant) {
    this.port = new SyntheticConceptResolutionPort(variant);
  }

  // ------------------------------------------------------------------------------------------------- the legacy side

  void putLegacy(LearnerBaseline b) {
    legacy.put(b.userId().toString(), b);
  }

  ProgressBaselinePort baselinePort() {
    return (afterUserId, limit) -> {
      fetches++;
      List<LearnerBaseline> page = new ArrayList<>();
      String nextAfter = null;
      for (Map.Entry<String, LearnerBaseline> e : (afterUserId == null ? legacy : legacy.tailMap(afterUserId.toString(), false)).entrySet()) {
        if (page.size() == limit) {
          nextAfter = page.get(page.size() - 1).userId().toString();
          break;
        }
        page.add(e.getValue());
      }
      return new LearnerBaselinePage(page, nextAfter == null ? null : UUID.fromString(nextAfter));
    };
  }

  // ------------------------------------------------------------------------------------------------- reconciler

  LearningParityReconciler reconciler(int lagRetries) {
    return new LearningParityReconciler(
        baselinePort(),
        port,
        spring,
        spring.mirrors,
        (consumer, user, after, upTo) -> {
          List<Long> out = new ArrayList<>();
          for (Long p : receiptPositions.getOrDefault(user, List.of())) if (p > after && p <= upTo) out.add(p);
          return out;
        },
        new LearningParityReconciler.Options(
            CONSUMER, SyntheticConceptResolutionPort.CURRICULUM_VERSION_ID, 2, lagRetries, Duration.ZERO, CLOCK, 7L, 200,
            LearningParityReport.Profile.TEST_PROFILE),
        d -> {});
  }

  LearningParityReconciler.RunResult run() throws InterruptedException {
    return reconciler(0).run();
  }

  // ------------------------------------------------------------------------------------------------- faithful backfill

  /** Fills the Spring side of one learner exactly as a correct backfill at the legacy watermark would. */
  void backfill(UUID user) {
    LearnerBaseline b = legacy.get(user.toString());
    long w = b.watermark().learningFactStream();
    spring.checkpoints.put(
        user,
        new BackfillCheckpointStore.CheckpointRow(
            RUN_KEY, user, BackfillCheckpointStore.CheckpointStatus.COMPLETED, null, b.watermark(), NOW, NOW, NOW));
    spring.cursors.put(user, cursor(user, w, w));

    for (LearningDataset d : LearningDataset.values()) spring.mirrors.rows(user, d).clear();
    for (LegacyMirrorStore.MirrorRow row : CanonicalMirrorForm.mirrorRows(b, NOW)) spring.mirrors.put(row);
    for (EvidenceKind k : EvidenceKind.values()) spring.evidence(user, k).clear();
    for (LegacyMirrorStore.MirrorRow row : CanonicalMirrorForm.mirrorRows(b, NOW)) {
      EvidenceKind kind =
          switch (row.dataset()) {
            case STUDY_SESSION -> EvidenceKind.STUDY_SESSION;
            case SR_REVIEW -> EvidenceKind.SR_REVIEW;
            case WRONG_ANSWER -> EvidenceKind.WRONG_ANSWER;
            default -> null;
          };
      if (kind != null) {
        spring.evidence(user, kind).put(row.legacyRef(), new LearningParityReadStore.EvidenceRevisionView(row.legacyRef(), 1, RevisionKind.RECORDED, row.meta().rowSha256()));
      }
    }

    Map<String, Boolean> completion = new TreeMap<>();
    Map<String, LearningParityReadStore.MirroredMastery> mastery = new TreeMap<>();
    for (LearnerBaseline.TopicProgressRow r : b.topicProgress()) {
      if (port.curriculumTopicId(SyntheticConceptResolutionPort.CURRICULUM_VERSION_ID, r.topicKey()).outcome().resolved()) {
        completion.put(r.topicKey(), r.isCompleted());
      }
      LegacyMirrorStore.DigestedText c = CanonicalMirrorForm.text(r.masteryComponentsText());
      mastery.put(r.topicKey(), new LearningParityReadStore.MirroredMastery(r.topicKey(), r.masteryScore(), c == null ? null : c.sha256(), r.masteryCalculatedAt() != null, null, null));
    }
    spring.completion.put(user, completion);
    spring.mastery.put(user, mastery);
    spring.affecting.put(user, new HashMap<>());

    spring.glk.keySet().removeIf(k -> k.user.equals(user));
    spring.contributors.keySet().removeIf(k -> k.user.equals(user));
    spring.sr.keySet().removeIf(k -> k.user.equals(user));
    spring.audits.keySet().removeIf(k -> k.user.equals(user));
    spring.conceptProgress.put(user, new ArrayList<>());
    LegacyLearnerExpectation exp = ExpectedLearningState.compute(b, port, SyntheticConceptResolutionPort.CURRICULUM_VERSION_ID, TODAY);
    if (exp.concept() instanceof LegacyLearnerExpectation.Ready ready) {
      for (GlkBaselineRow g : ready.glk()) putGlk(user, g, ready.mappingId());
      for (GlobalSrStateDraft s : ready.srMerge().states()) {
        spring.sr.put(new Key(user, s.key().conceptId()), srRow(user, s.key().conceptId(), GlobalSrStore.ScheduleStatus.valueOf(s.scheduleStatus().name()), s.currentStep(), s.nextReviewDate(), s.lapseCount(), ready.mappingId()));
      }
      for (SrMergeAudit a : ready.srMerge().audits()) {
        spring.audits.put(new Key(user, a.conceptId()), new ArrayList<>(List.of(new SrMergeAuditStore.SrMergeAuditRow(UUID.randomUUID(), user, a.conceptId(), a.mergePolicyId(), ready.mappingId(), SyntheticConceptResolutionPort.CURRICULUM_VERSION_ID, WATERMARK_JSON, LearningOrigin.MIGRATION_BASELINE, NOW, NOW))));
      }
      for (PrepConceptProgressRow p : ready.conceptProgress()) {
        spring.conceptProgress.get(user).add(new PreparationProgressStore.ConceptProgressRow(prepId(user), p.conceptId(), user, p.isCompleted(), p.contributingTopicIds(), p.ruleId(), p.mappingId(), LearningOrigin.MIGRATION_BASELINE, NOW, NOW));
      }
    }
  }

  static UUID prepId(UUID user) {
    return UUID.nameUUIDFromBytes(("prep:" + user).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  }

  void putGlk(UUID user, GlkBaselineRow g, UUID mappingId) {
    UUID derivation = UUID.randomUUID();
    spring.glk.put(new Key(user, g.conceptId()), new GlkStore.GlkRow(user, g.conceptId(), g.masteryScore(), "{}", LearningOrigin.MIGRATION_BASELINE, NOW, GlkStore.Provenance.IMPORTED_AGGREGATE, GlkStore.Confidence.MIGRATION_ESTIMATE, g.ruleId(), mappingId, SyntheticConceptResolutionPort.CURRICULUM_VERSION_ID, WATERMARK_JSON, derivation, NOW));
    List<GlkStore.GlkContributorRow> cs = new ArrayList<>();
    for (GlkContributor c : g.contributors()) {
      cs.add(new GlkStore.GlkContributorRow(derivation, user, g.conceptId(), c.legacyTopicKey(), c.curriculumTopicId(), c.computed(), c.contributorMasteryScore(), c.fanOut(), g.ruleId(), mappingId, LearningOrigin.MIGRATION_BASELINE, NOW, NOW));
    }
    spring.contributors.put(new Key(user, g.conceptId()), cs);
  }

  static GlobalSrStore.GlobalSrRow srRow(UUID user, UUID concept, GlobalSrStore.ScheduleStatus status, Integer step, LocalDate next, int lapse, UUID mappingId) {
    return new GlobalSrStore.GlobalSrRow(user, concept, status, step, next, lapse, GlobalSrStore.LADDER_V1, LearningOrigin.MIGRATION_BASELINE, NOW, "sr-merge-v1-earliest-due-anchor", mappingId, SyntheticConceptResolutionPort.CURRICULUM_VERSION_ID, WATERMARK_JSON, NOW);
  }

  static ShadowCursorStore.CursorRow cursor(UUID user, long base, long applied) {
    return new ShadowCursorStore.CursorRow(CONSUMER, user, RUN_KEY, base, applied, null, ShadowCursorStore.CursorStatus.OPEN, null, 0, null, applied - base, 0);
  }

  /** Stores a mirror row as given (callers re-hash it for a buggy writer with a consistent hash, or not for a column drift). */
  void putMirror(LegacyMirrorStore.MirrorRow row) {
    spring.mirrors.put(row);
  }

  static LegacyMirrorStore.MirrorMeta meta(String sha) {
    return new LegacyMirrorStore.MirrorMeta(sha, 0, LearningOrigin.MIGRATION_BASELINE, NOW, NOW);
  }

  // ------------------------------------------------------------------------------------------------- the Spring side

  record Key(UUID user, UUID concept) {}

  static final class Spring implements LearningParityReadStore {
    final FakeMirrors mirrors = new FakeMirrors();
    final Map<UUID, Map<EvidenceKind, Map<String, EvidenceRevisionView>>> evidence = new HashMap<>();
    final Map<UUID, ShadowCursorStore.CursorRow> cursors = new HashMap<>();
    final Map<UUID, BackfillCheckpointStore.CheckpointRow> checkpoints = new HashMap<>();
    final Map<UUID, Map<String, Boolean>> completion = new HashMap<>();
    final Map<UUID, Map<String, MirroredMastery>> mastery = new HashMap<>();
    final Map<UUID, Map<String, Long>> affecting = new HashMap<>();
    final Map<Key, GlkStore.GlkRow> glk = new HashMap<>();
    final Map<Key, List<GlkStore.GlkContributorRow>> contributors = new HashMap<>();
    final Map<Key, GlobalSrStore.GlobalSrRow> sr = new HashMap<>();
    final Map<Key, List<SrMergeAuditStore.SrMergeAuditRow>> audits = new HashMap<>();
    final Map<UUID, List<PreparationProgressStore.ConceptProgressRow>> conceptProgress = new HashMap<>();
    /** Per-learner incidents by id (a HALTED cursor's {@code haltedIncidentId}). */
    final Map<UUID, IncidentView> incidents = new HashMap<>();
    /** Consumer-level incidents (D-W7-F-incident-2), in backbone order. */
    final List<ConsumerIncidentView> consumerIncidents = new ArrayList<>();
    /** Runs once, right after the first {@link #mirrorChecksums} read: a shadow apply landing mid-reconcile. */
    Runnable afterFirstMirrorChecksums;

    Map<String, EvidenceRevisionView> evidence(UUID user, EvidenceKind kind) {
      return evidence.computeIfAbsent(user, u -> new EnumMap<>(EvidenceKind.class)).computeIfAbsent(kind, k -> new TreeMap<>());
    }

    @Override
    public Map<LearningDataset, Map<String, String>> mirrorChecksums(UUID userId) {
      Runnable hook = afterFirstMirrorChecksums;
      afterFirstMirrorChecksums = null;
      try {
        return checksumsOf(userId);
      } finally {
        if (hook != null) hook.run();
      }
    }

    private Map<LearningDataset, Map<String, String>> checksumsOf(UUID userId) {
      Map<LearningDataset, Map<String, String>> out = new EnumMap<>(LearningDataset.class);
      for (LearningDataset d : LearningDataset.values()) {
        Map<String, String> m = new TreeMap<>();
        for (LegacyMirrorStore.MirrorRow r : mirrors.rows(userId, d).values()) m.put(r.legacyRef(), r.meta().rowSha256());
        out.put(d, m);
      }
      return out;
    }

    @Override
    public Map<String, EvidenceRevisionView> latestEvidenceRevisions(UUID userId, EvidenceKind kind) {
      return new TreeMap<>(evidence(userId, kind));
    }

    @Override
    public Set<String> retractedRefs(UUID userId, EvidenceKind kind) {
      Set<String> out = new HashSet<>();
      evidence(userId, kind).forEach((ref, v) -> {
        if (v.revisionKind() == RevisionKind.RETRACTED) out.add(ref);
      });
      return out;
    }

    @Override
    public Optional<ShadowCursorStore.CursorRow> learnerCursor(String consumerName, UUID userId) {
      return Optional.ofNullable(cursors.get(userId));
    }

    @Override
    public Optional<BackfillCheckpointStore.CheckpointRow> latestCheckpoint(UUID userId) {
      return Optional.ofNullable(checkpoints.get(userId));
    }

    @Override
    public Optional<IncidentView> incident(UUID incidentId) {
      return Optional.ofNullable(incidents.get(incidentId));
    }

    @Override
    public long consumerIncidentCount(String consumerName) {
      return consumerIncidents.size();
    }

    @Override
    public List<ConsumerIncidentView> consumerIncidents(String consumerName, int limit) {
      if (limit < 1 || limit > 1000) throw new IllegalArgumentException("limit must be 1..1000");
      return List.copyOf(consumerIncidents.subList(0, Math.min(limit, consumerIncidents.size())));
    }

    @Override
    public Map<String, Boolean> topicCompletion(UUID userId) {
      return completion.getOrDefault(userId, Map.of());
    }

    @Override
    public Map<String, MirroredMastery> mirroredMastery(UUID userId) {
      return mastery.getOrDefault(userId, Map.of());
    }

    @Override
    public Map<String, Long> highestAffectingPositions(String consumerName, UUID userId) {
      return affecting.getOrDefault(userId, Map.of());
    }

    @Override
    public Set<UUID> conceptsWithState(UUID userId) {
      Set<UUID> out = new HashSet<>();
      for (Key k : glk.keySet()) if (k.user.equals(userId)) out.add(k.concept);
      for (Key k : sr.keySet()) if (k.user.equals(userId)) out.add(k.concept);
      for (Key k : audits.keySet()) if (k.user.equals(userId)) out.add(k.concept);
      return out;
    }

    @Override
    public ConceptPartition conceptPartition(UUID userId, UUID conceptId) {
      Key k = new Key(userId, conceptId);
      return new ConceptPartition(
          Optional.ofNullable(glk.get(k)), contributors.getOrDefault(k, List.of()), Optional.ofNullable(sr.get(k)), audits.getOrDefault(k, List.of()));
    }

    @Override
    public List<PreparationProgressStore.ConceptProgressRow> conceptProgress(UUID userId) {
      return conceptProgress.getOrDefault(userId, List.of());
    }
  }

  /** Only {@link #listForUser} is read by the reconciler; every write method is refused. */
  static final class FakeMirrors implements LegacyMirrorStore {
    private final Map<UUID, Map<LearningDataset, TreeMap<String, MirrorRow>>> rows = new HashMap<>();

    TreeMap<String, MirrorRow> rows(UUID user, LearningDataset d) {
      return rows.computeIfAbsent(user, u -> new EnumMap<>(LearningDataset.class)).computeIfAbsent(d, x -> new TreeMap<>());
    }

    void put(MirrorRow row) {
      rows(row.userId(), row.dataset()).put(row.legacyRef(), row);
    }

    @Override
    public void upsert(MirrorRow row) {
      throw new UnsupportedOperationException("the reconciliation never writes a mirror");
    }

    @Override
    public boolean delete(LearningDataset dataset, UUID userId, String legacyRef) {
      throw new UnsupportedOperationException("the reconciliation never writes a mirror");
    }

    @Override
    public Optional<MirrorRow> find(LearningDataset dataset, UUID userId, String legacyRef) {
      return Optional.ofNullable(rows(userId, dataset).get(legacyRef));
    }

    @Override
    public List<MirrorRow> listForUser(LearningDataset dataset, UUID userId) {
      return new ArrayList<>(rows(userId, dataset).values());
    }

    @Override
    public int deleteAllForUser(UUID userId) {
      throw new UnsupportedOperationException("the reconciliation never writes a mirror");
    }
  }

  // ------------------------------------------------------------------------------------------------- builders

  static StreamWatermark watermark(long lfs) {
    return new StreamWatermark(3, 4, lfs);
  }

  static String ts(String date, int second) {
    return date + "T08:00:" + String.format("%02d", second) + ".123456Z";
  }
}
