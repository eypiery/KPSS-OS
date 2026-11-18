package dev.kpssos.platform.learning.concept;

import dev.kpssos.platform.learning.concept.ConceptStageResult.ConceptOutcome;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineRow;
import dev.kpssos.platform.learning.domain.glk.GlkContributor;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRow;
import dev.kpssos.platform.learning.domain.sr.GlobalSrStateDraft;
import dev.kpssos.platform.learning.domain.sr.SrMergeAudit;
import dev.kpssos.platform.learning.domain.sr.SrMergeContributor;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.GlobalSrStore;
import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import dev.kpssos.platform.learning.store.SrMergeAuditStore;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * W7-E — writes one {@link ConceptStageResult} through the stores (the backfill's and W7-F's shared write step; the
 * orchestration is never re-implemented). A result that did not derive writes NOTHING (T9). For each affected concept:
 * a present GLK row is written with its contributors ({@link GlkStore#write}: an unchanged derivation writes nothing),
 * an absent one deleted; an SR state upserted or deleted; a merge audit appended only when it differs from the
 * concept's latest stored audit (policy, mapping, curriculum version, contributor set), so a re-run appends none; a
 * concept progress row upserted or deleted. Run it inside the caller's transaction on the stores' DataSource.
 */
public final class ConceptStateWriter {

  /** The rows a write changed (diagnostics / run summary). */
  public record Written(int glkRows, int srStates, int audits, int conceptProgressRows) {}

  private final GlkStore glk;
  private final GlobalSrStore sr;
  private final SrMergeAuditStore audits;
  private final PreparationProgressStore progress;

  public ConceptStateWriter(GlkStore glk, GlobalSrStore sr, SrMergeAuditStore audits, PreparationProgressStore progress) {
    this.glk = Objects.requireNonNull(glk, "glk");
    this.sr = Objects.requireNonNull(sr, "sr");
    this.audits = Objects.requireNonNull(audits, "audits");
    this.progress = Objects.requireNonNull(progress, "progress");
  }

  /**
   * @param origin {@code MIGRATION_BASELINE} for the backfill / re-baseline, {@code LIVE_TAIL} for the shadow
   * @param migratedAt the run time for a baseline write ({@code null} allowed only for {@code LIVE_TAIL})
   * @param sourceWatermarkJson the learner's watermark (baseline) or stream position (tail) as a JSON object
   */
  public Written write(
      UUID userId,
      UUID preparationId,
      ConceptStageResult result,
      LearningOrigin origin,
      Instant migratedAt,
      String sourceWatermarkJson,
      Instant now) {
    Objects.requireNonNull(result, "result");
    if (!result.derived()) {
      return new Written(0, 0, 0, 0);
    }
    int glkRows = 0;
    int states = 0;
    int auditRows = 0;
    int progressRows = 0;
    for (ConceptOutcome c : result.concepts().values()) {
      if (c.glk().isPresent()) {
        GlkStore.WriteOutcome w = writeGlk(userId, c.glk().get(), origin, migratedAt, sourceWatermarkJson, now);
        glkRows += w == GlkStore.WriteOutcome.UNCHANGED ? 0 : 1;
      } else if (glk.delete(userId, c.conceptId())) {
        glkRows++;
      }

      if (c.srState().isPresent()) {
        GlobalSrStateDraft s = c.srState().get();
        GlobalSrStore.GlobalSrRow row =
            new GlobalSrStore.GlobalSrRow(
                userId,
                c.conceptId(),
                GlobalSrStore.ScheduleStatus.valueOf(s.scheduleStatus().name()),
                s.currentStep(),
                s.nextReviewDate(),
                s.lapseCount(),
                GlobalSrStore.LADDER_V1,
                origin,
                migratedAt,
                s.mergePolicyId(),
                result.mappingId(),
                result.curriculumVersionId(),
                sourceWatermarkJson,
                now);
        GlobalSrStore.GlobalSrRow before = sr.find(userId, c.conceptId()).orElse(null);
        sr.upsert(row);
        states += sameSchedule(before, row) ? 0 : 1;
      } else if (sr.delete(userId, c.conceptId())) {
        states++;
      }

      if (c.srAudit().isPresent() && appendAuditIfChanged(userId, c.srAudit().get(), result, origin, migratedAt, sourceWatermarkJson, now)) {
        auditRows++;
      }

      if (c.progress().isPresent()) {
        PrepConceptProgressRow p = c.progress().get();
        boolean changed =
            progress.concepts(preparationId).stream()
                .filter(r -> r.conceptId().equals(c.conceptId()))
                .findFirst()
                .map(r -> r.isCompleted() != p.isCompleted()
                    || !r.contributingTopicIds().equals(p.contributingTopicIds())
                    || !r.ruleId().equals(p.ruleId())
                    || !r.mappingId().equals(p.mappingId()))
                .orElse(true);
        progress.upsertConcept(
            new PreparationProgressStore.ConceptProgressRow(
                preparationId, c.conceptId(), userId, p.isCompleted(), p.contributingTopicIds(), p.ruleId(), p.mappingId(), origin,
                migratedAt, now));
        progressRows += changed ? 1 : 0;
      } else if (progress.deleteConcept(preparationId, c.conceptId())) {
        progressRows++;
      }
    }
    return new Written(glkRows, states, auditRows, progressRows);
  }

  private GlkStore.WriteOutcome writeGlk(
      UUID userId, GlkBaselineRow r, LearningOrigin origin, Instant migratedAt, String watermark, Instant now) {
    UUID derivation = UUID.randomUUID();
    GlkStore.GlkRow row =
        new GlkStore.GlkRow(
            userId,
            r.conceptId(),
            r.masteryScore(),
            null,
            origin,
            migratedAt,
            provenance(r.provenance()),
            confidence(r.confidence()),
            r.ruleId(),
            r.mappingId(),
            r.curriculumVersionId(),
            watermark,
            derivation,
            now);
    List<GlkStore.GlkContributorRow> contributors = new ArrayList<>(r.contributors().size());
    for (GlkContributor c : r.contributors()) {
      contributors.add(
          new GlkStore.GlkContributorRow(
              derivation, userId, r.conceptId(), c.legacyTopicKey(), c.curriculumTopicId(), c.computed(), c.contributorMasteryScore(),
              c.fanOut(), r.ruleId(), r.mappingId(), origin, migratedAt, now));
    }
    return glk.write(row, contributors);
  }

  private boolean appendAuditIfChanged(
      UUID userId,
      SrMergeAudit audit,
      ConceptStageResult result,
      LearningOrigin origin,
      Instant migratedAt,
      String watermark,
      Instant now) {
    List<ContributorKey> incoming = new ArrayList<>();
    for (SrMergeContributor c : audit.contributors()) {
      incoming.add(new ContributorKey(UUID.fromString(c.reviewItemId()), c.refType(), c.disposition().name()));
    }
    incoming.sort(ContributorKey.ORDER);
    List<SrMergeAuditStore.SrMergeAuditRow> stored = audits.audits(userId, audit.conceptId());
    if (!stored.isEmpty()) {
      SrMergeAuditStore.SrMergeAuditRow latest = stored.get(stored.size() - 1);
      if (latest.mergePolicyId().equals(audit.mergePolicyId())
          && latest.mappingId().equals(result.mappingId())
          && latest.curriculumVersionId().equals(result.curriculumVersionId())) {
        List<ContributorKey> previous = new ArrayList<>();
        for (SrMergeAuditStore.SrMergeContributorRow c : audits.contributors(latest.auditId())) {
          previous.add(new ContributorKey(c.srItemId(), c.refType(), c.disposition().name()));
        }
        previous.sort(ContributorKey.ORDER);
        if (previous.equals(incoming)) {
          return false;
        }
      }
    }
    UUID auditId = UUID.randomUUID();
    List<SrMergeAuditStore.SrMergeContributorRow> rows = new ArrayList<>(incoming.size());
    for (ContributorKey k : incoming) {
      rows.add(
          new SrMergeAuditStore.SrMergeContributorRow(
              auditId, k.srItemId(), k.refType(), SrMergeAuditStore.Disposition.valueOf(k.disposition()), now));
    }
    audits.append(
        new SrMergeAuditStore.SrMergeAuditRow(
            auditId, userId, audit.conceptId(), audit.mergePolicyId(), result.mappingId(), result.curriculumVersionId(), watermark,
            origin, migratedAt, now),
        rows);
    return true;
  }

  private static boolean sameSchedule(GlobalSrStore.GlobalSrRow a, GlobalSrStore.GlobalSrRow b) {
    return a != null
        && a.status() == b.status()
        && Objects.equals(a.currentStep(), b.currentStep())
        && Objects.equals(a.nextReviewDate(), b.nextReviewDate())
        && a.lapseCount() == b.lapseCount()
        && a.mergePolicyId().equals(b.mergePolicyId())
        && a.mappingId().equals(b.mappingId())
        && a.curriculumVersionId().equals(b.curriculumVersionId());
  }

  private record ContributorKey(UUID srItemId, String refType, String disposition) {
    static final Comparator<ContributorKey> ORDER = Comparator.comparing((ContributorKey k) -> k.srItemId().toString());
  }

  private static GlkStore.Provenance provenance(String value) {
    for (GlkStore.Provenance p : GlkStore.Provenance.values()) {
      if (p.dbValue().equals(value)) {
        return p;
      }
    }
    throw new IllegalArgumentException("unknown GLK provenance: " + value);
  }

  private static GlkStore.Confidence confidence(String value) {
    for (GlkStore.Confidence c : GlkStore.Confidence.values()) {
      if (c.dbValue().equals(value)) {
        return c;
      }
    }
    throw new IllegalArgumentException("unknown GLK confidence: " + value);
  }
}
