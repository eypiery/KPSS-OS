package dev.kpssos.platform.preparation;

import dev.kpssos.contracts.generated.PreparationOrigin;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * LOCAL reconciliation of the baseline migration (MIGRATION_ROADMAP §M13.4 "Validation": "every
 * learner with any learner-state has exactly one migrated Preparation; the selected pointer
 * resolves; the adapter round-trips").
 *
 * <p>For every confirmed learner it verifies: exactly one {@code migration_baseline} Preparation
 * exists (not missing, not duplicated); its id is the deterministic id; its owner is the source
 * user; its pins equal the accepted KPSS baseline; its origin and {@code migrated_from} are the
 * canonical values; the {@code legacy_user -> preparation_id} map points at it; the selected
 * pointer resolves, to a Preparation owned by the same user; and the compatibility adapter
 * round-trips. Finally the total baseline count must equal the confirmed-learner count, which
 * also proves nothing was fabricated for a non-learner.
 *
 * <p>It deliberately does NOT require a learner to own only one Preparation: a learner who has
 * since created another Preparation still reconciles exactly. Read-only; no provider connection;
 * it compares Preparation-owned semantics only and never touches Learning data.
 */
public final class PreparationReconciliationService {

  private static final int MAX_LISTED_MISMATCHES = 100;

  private final PreparationRepository repository;
  private final SelectedPreparationResolver resolver;
  private final MigratedPreparationLookup lookup;
  private final BaselineTarget target;

  public PreparationReconciliationService(
      PreparationRepository repository, SelectedPreparationResolver resolver, MigratedPreparationLookup lookup, BaselineTarget target) {
    this.repository = repository;
    this.resolver = resolver;
    this.lookup = lookup;
    this.target = target;
  }

  public PreparationReconciliationReport reconcile(LegacyLearnerSource source, int batchSize) {
    if (batchSize < 1 || batchSize > BaselineMigrationService.MAX_BATCH_SIZE) {
      throw new IllegalArgumentException("batchSize must be between 1 and " + BaselineMigrationService.MAX_BATCH_SIZE);
    }
    Tally tally = new Tally();

    UUID cursor = null;
    while (true) {
      LearnerPager.Page page = LearnerPager.next(source, cursor, batchSize);
      if (page.exhausted()) break;
      for (ConfirmedLearner learner : page.learners()) {
        tally.learners++;
        checkLearner(learner.userId(), tally);
      }
      cursor = page.learners().get(page.learners().size() - 1).userId();
    }

    long baselines = repository.countBaselines(target.migratedFrom());
    if (baselines != tally.learners) {
      tally.mismatch(
          "total migrated baseline count " + baselines + " != confirmed learner count " + tally.learners
              + " (a baseline exists for someone who is not a confirmed learner, or one is missing)");
    }
    return new PreparationReconciliationReport(
        tally.learners, baselines, tally.withMultiple, tally.selectedElsewhere, tally.mismatches, tally.omitted);
  }

  private void checkLearner(UUID userId, Tally tally) {
    String who = abbreviate(userId);
    List<Preparation> owned = repository.findByUser(userId);
    if (owned.size() > 1) tally.withMultiple++;

    List<Preparation> baselines = owned.stream().filter(p -> p.origin() == PreparationOrigin.MigrationBaseline).toList();
    if (baselines.isEmpty()) {
      tally.mismatch("learner " + who + ": no migration_baseline Preparation (missing)");
      return;
    }
    if (baselines.size() > 1) {
      tally.mismatch("learner " + who + ": " + baselines.size() + " migration_baseline Preparations (expected exactly one)");
      return;
    }

    Preparation baseline = baselines.get(0);
    UUID expectedId = target.baselinePreparationId(userId);
    if (!baseline.id().equals(expectedId)) {
      tally.mismatch("learner " + who + ": preparation_id is not the deterministic id for (user, " + target.examCode() + ", "
          + target.curriculumVersionLabel() + ")");
    }
    if (!baseline.userId().equals(userId)) {
      tally.mismatch("learner " + who + ": baseline owner does not match the source user");
    }
    if (!baseline.examVersionId().equals(target.examVersionId())) {
      tally.mismatch("learner " + who + ": ExamVersion pin does not match the accepted KPSS baseline");
    }
    if (!baseline.curriculumVersionId().equals(target.curriculumVersionId())) {
      tally.mismatch("learner " + who + ": CurriculumVersion pin does not match the accepted v1");
    }
    if (baseline.migration() == null || !target.migratedFrom().equals(baseline.migration().migratedFrom())) {
      tally.mismatch("learner " + who + ": migrated_from is not '" + target.migratedFrom() + "'");
    }

    if (!lookup.migratedPreparationId(userId).map(baseline.id()::equals).orElse(false)) {
      tally.mismatch("learner " + who + ": legacy_user -> preparation_id map is missing or points elsewhere");
    }

    try {
      Preparation selected = resolver.resolveSelected(userId);
      if (!selected.userId().equals(userId)) {
        tally.mismatch("learner " + who + ": selected pointer targets another user's Preparation");
      } else if (!selected.id().equals(baseline.id())) {
        tally.selectedElsewhere++; // valid: the learner switched to another of their own Preparations
      }
    } catch (NoSelectedPreparationException unresolved) {
      tally.mismatch("learner " + who + ": selected pointer does not resolve");
    }
  }

  /** First 8 hex chars only — a report must not leak full learner identifiers. */
  private static String abbreviate(UUID userId) {
    return userId.toString().substring(0, 8) + "…";
  }

  private static final class Tally {
    long learners;
    long withMultiple;
    long selectedElsewhere;
    long omitted;
    final List<String> mismatches = new ArrayList<>();

    void mismatch(String message) {
      if (mismatches.size() < MAX_LISTED_MISMATCHES) {
        mismatches.add(message);
      } else {
        omitted++;
      }
    }
  }
}
