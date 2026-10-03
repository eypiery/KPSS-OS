package dev.kpssos.platform.preparation;

import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationFailureCode;
import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationResponse;
import dev.kpssos.contracts.generated.MigratedBaselinePreparationOrigin;
import dev.kpssos.contracts.generated.PreparationOrigin;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.error.ValidationException;
import dev.kpssos.platform.preparation.PreparationRepository.BaselineEvidence;
import dev.kpssos.platform.preparation.PreparationRepository.MapRecord;
import dev.kpssos.platform.preparation.PreparationRepository.PreparationRecord;
import java.util.Map;
import java.util.UUID;

/**
 * The owner-side {@code preparation.getMigratedBaselinePreparation} query (W4-C;
 * {@code contracts/schema/queries/preparation.get-migrated-baseline-preparation.v1.json}): "which Preparation was this
 * legacy learner MIGRATED into".
 *
 * <p><b>Authority.</b> Preparation is the only authority. The answer is the persisted {@code legacy_user_preparation_map}
 * record, cross-checked against the Preparation-owned {@code migration_baseline} row it points at. It is NEVER taken from
 * the selected pointer, creation time, row order, exam/curriculum values, an event, or a deterministic-id calculation
 * used to <em>choose</em> a row. (The accepted deterministic id is used only to <em>verify</em> a persisted row's
 * identity — an owner-internal consistency check that never leaves this module.)
 *
 * <p><b>Not {@link MigratedPreparationLookup}.</b> That accepted seam answers {@code Optional<UUID>} from the map alone, so
 * it cannot express a contradictory state. This query validates the persisted invariant and distinguishes three outcomes,
 * and deliberately does NOT change the old seam's behaviour:
 *
 * <ul>
 *   <li><b>absent</b> — no map record AND no {@code migration_baseline} Preparation for the learner
 *       ({@code NO_MIGRATED_BASELINE_PREPARATION}, NOT_FOUND). It says exactly "Preparation holds no migrated baseline for
 *       this user", nothing about the learner's Progress state;
 *   <li><b>valid</b> — exactly one map record, exactly one {@code migration_baseline} Preparation owned by the learner, the map
 *       pointing at it, and the persisted identity / provenance matching the accepted {@link BaselineTarget};
 *   <li><b>contradictory</b> — anything else ({@code MIGRATION_BASELINE_INTEGRITY_VIOLATION}, CONFLICT). The query fails closed,
 *       never picks a candidate and never repairs.
 * </ul>
 *
 * <p>Pure domain logic: no controller, route, client or authentication lives here (the platform-app transport adapter owns
 * those), and no error message ever carries an id or database detail.
 */
public final class MigratedBaselinePreparationQuery {

  /** The contract's typed failure codes, as the stable {@code code} of the canonical error taxonomy. */
  public static final String NO_MIGRATED_BASELINE_PREPARATION =
      GetMigratedBaselinePreparationFailureCode.NOMIGRATEDBASELINEPREPARATION.wireValue();

  public static final String MIGRATION_BASELINE_INTEGRITY_VIOLATION =
      GetMigratedBaselinePreparationFailureCode.MIGRATIONBASELINEINTEGRITYVIOLATION.wireValue();

  /** The verdict over the persisted evidence. */
  sealed interface Resolution permits Resolution.Resolved, Resolution.Absent, Resolution.Violation {

    record Resolved(UUID userId, UUID preparationId) implements Resolution {}

    record Absent() implements Resolution {}

    record Violation(IntegrityReason reason) implements Resolution {}
  }

  /** Low-cardinality, operator-facing classification of a contradictory state. Never put on the wire. */
  enum IntegrityReason {
    /** a map record exists but the Preparation it names does not */
    MAP_WITHOUT_PREPARATION,
    /** the map names a Preparation owned by someone else */
    MAP_TARGETS_OTHER_OWNER,
    /** the map (or its target) is not a {@code migration_baseline} */
    MAP_TARGETS_NON_BASELINE,
    /** a {@code migration_baseline} Preparation exists but the compatibility record is missing */
    BASELINE_WITHOUT_MAP,
    /** more than one {@code migration_baseline} Preparation for the learner */
    MULTIPLE_BASELINES,
    /** the map and the learner's baseline Preparation are not the same row */
    MAP_BASELINE_DISAGREE,
    /** the identity / provenance does not match the accepted baseline definition */
    PROVENANCE_MISMATCH
  }

  /** Server-side only hook (logging); receives the bounded reason, never an identifier. */
  @FunctionalInterface
  interface IntegrityObserver {
    IntegrityObserver NONE = reason -> {};

    void onViolation(IntegrityReason reason);
  }

  private static final String BASELINE_ORIGIN = PreparationOrigin.MigrationBaseline.wireValue();

  private final PreparationRepository repository;
  private final BaselineTarget target;
  private final IntegrityObserver observer;

  public MigratedBaselinePreparationQuery(PreparationRepository repository, BaselineTarget target) {
    this(repository, target, IntegrityObserver.NONE);
  }

  MigratedBaselinePreparationQuery(PreparationRepository repository, BaselineTarget target, IntegrityObserver observer) {
    if (repository == null) throw new IllegalArgumentException("a PreparationRepository is required");
    if (target == null) throw new IllegalArgumentException("a BaselineTarget is required");
    this.repository = repository;
    this.target = target;
    this.observer = observer == null ? IntegrityObserver.NONE : observer;
  }

  /**
   * @param userId the learner — accepted by the transport ONLY from an authenticated, allowlisted internal workload
   * @throws ValidationException if {@code userId} is absent
   * @throws PlatformException {@code NOT_FOUND / NO_MIGRATED_BASELINE_PREPARATION} when the authoritative migration state
   *     proves there is no baseline, or {@code CONFLICT / MIGRATION_BASELINE_INTEGRITY_VIOLATION} when it contradicts itself
   */
  public GetMigratedBaselinePreparationResponse execute(UUID userId) {
    if (userId == null) throw new ValidationException("userId is required");
    Resolution resolution = resolve(userId);
    if (resolution instanceof Resolution.Resolved resolved) {
      return toResponse(resolved.userId(), resolved.preparationId());
    }
    if (resolution instanceof Resolution.Violation violation) {
      observer.onViolation(violation.reason());
      throw new PlatformException(
          ErrorCategory.CONFLICT,
          MIGRATION_BASELINE_INTEGRITY_VIOLATION,
          "the migrated baseline Preparation records are inconsistent",
          Map.of(),
          null);
    }
    throw new PlatformException(
        ErrorCategory.NOT_FOUND, NO_MIGRATED_BASELINE_PREPARATION, "no migrated baseline Preparation", Map.of(), null);
  }

  /** The persisted evidence → a verdict. Reads only; chooses nothing; repairs nothing. */
  Resolution resolve(UUID userId) {
    BaselineEvidence evidence = repository.findBaselineEvidence(userId);

    if (evidence.map().isEmpty()) {
      // no compatibility record: legitimately absent ONLY if there is no baseline Preparation either
      return evidence.baselinePreparations().isEmpty()
          ? new Resolution.Absent()
          : new Resolution.Violation(IntegrityReason.BASELINE_WITHOUT_MAP);
    }

    MapRecord map = evidence.map().get();
    if (evidence.mappedPreparation().isEmpty()) {
      return new Resolution.Violation(IntegrityReason.MAP_WITHOUT_PREPARATION);
    }
    PreparationRecord mapped = evidence.mappedPreparation().get();
    if (!mapped.userId().equals(userId) || !map.userId().equals(userId)) {
      return new Resolution.Violation(IntegrityReason.MAP_TARGETS_OTHER_OWNER);
    }
    if (!BASELINE_ORIGIN.equals(mapped.origin()) || !BASELINE_ORIGIN.equals(map.origin())) {
      return new Resolution.Violation(IntegrityReason.MAP_TARGETS_NON_BASELINE);
    }
    if (evidence.baselinePreparations().size() > 1) {
      return new Resolution.Violation(IntegrityReason.MULTIPLE_BASELINES);
    }
    if (evidence.baselinePreparations().size() != 1
        || !evidence.baselinePreparations().get(0).id().equals(map.preparationId())
        || !mapped.id().equals(map.preparationId())) {
      return new Resolution.Violation(IntegrityReason.MAP_BASELINE_DISAGREE);
    }
    if (!matchesAcceptedBaseline(userId, map, mapped)) {
      return new Resolution.Violation(IntegrityReason.PROVENANCE_MISMATCH);
    }
    return new Resolution.Resolved(userId, map.preparationId());
  }

  /**
   * The persisted baseline must satisfy the accepted M13.4 definition: the pinned ExamVersion / CurriculumVersion, the
   * canonical {@code migrated_from} on BOTH the map and the Preparation, recorded migration time, and the accepted
   * deterministic identity. Verification only — it never selects a row.
   */
  private boolean matchesAcceptedBaseline(UUID userId, MapRecord map, PreparationRecord preparation) {
    return preparation.examVersionId().equals(target.examVersionId())
        && preparation.curriculumVersionId().equals(target.curriculumVersionId())
        && target.migratedFrom().equals(map.migratedFrom())
        && target.migratedFrom().equals(preparation.migratedFrom())
        && preparation.migratedAt() != null
        && preparation.id().equals(target.baselinePreparationId(userId));
  }

  /**
   * The resolved identity → the neutral contract's minimal wire shape: learner, persisted preparation id and the constant
   * {@code migration_baseline} origin — nothing else. A pure mapping (no transport, no authority).
   */
  public static GetMigratedBaselinePreparationResponse toResponse(UUID userId, UUID preparationId) {
    GetMigratedBaselinePreparationResponse response = new GetMigratedBaselinePreparationResponse();
    response.setUserId(userId.toString());
    response.setPreparationId(preparationId.toString());
    response.setOrigin(MigratedBaselinePreparationOrigin.MigrationBaseline);
    return response;
  }
}
