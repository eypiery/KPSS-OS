package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationResponse;
import dev.kpssos.contracts.generated.MigratedBaselinePreparationOrigin;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery.IntegrityReason;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;

/**
 * W4-C — the owner-side migrated-baseline query against REAL PostgreSQL 17 and the REAL committed schema, as the ordinary
 * non-privileged runtime role. SYNTHETIC learner ids only; no provider connection of any kind.
 *
 * <p>States the schema's own constraints make unreachable through the application role (a map aimed at a missing or
 * user-created row, a map aimed at another owner's row) are produced only by a SUPERUSER with {@code
 * session_replication_role = replica} — modelling out-of-band corruption (a bulk restore, a manual edit) that the
 * application's defence in depth must still refuse. They are never reachable through the runtime role.
 */
class MigratedBaselinePreparationQueryIT {

  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;

  private final List<IntegrityReason> reasons = Collections.synchronizedList(new ArrayList<>());

  private MigratedBaselinePreparationQuery query(PreparationStack s) {
    return new MigratedBaselinePreparationQuery(s.repo, TARGET, reasons::add);
  }

  private static void migrate(PreparationStack s, UUID... users) {
    List<ConfirmedLearner> learners = new ArrayList<>();
    for (UUID u : users) learners.add(SyntheticLearners.learner(u));
    s.migration.run(new SyntheticLearners.FixtureSource(learners), 10);
  }

  private static void rawBaseline(PreparationStack s, UUID id, UUID user, UUID exam, UUID curriculum, String migratedFrom) {
    s.ds
        .jdbc()
        .sql(
            "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, created_at, migrated_at, migrated_from)"
                + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'migration_baseline', now(), now(), ?)")
        .params(id.toString(), user.toString(), exam.toString(), curriculum.toString(), migratedFrom)
        .update();
  }

  private static void rawMap(PreparationStack s, UUID user, UUID preparation, String migratedFrom) {
    s.ds
        .jdbc()
        .sql(
            "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, migrated_from, migrated_at)"
                + " VALUES (?::uuid, ?::uuid, ?, now())")
        .params(user.toString(), preparation.toString(), migratedFrom)
        .update();
  }

  /** Superuser SQL with foreign-key / trigger enforcement off for this session only (out-of-band corruption). */
  private static void corrupt(PreparationProvisioning p, String sql) {
    PostgresSupport.execAdminOn(p.adminUrl, "SET session_replication_role = replica; " + sql);
  }

  private static void assertFailsClosed(MigratedBaselinePreparationQuery q, UUID user, ErrorCategory category, String code) {
    assertThatThrownBy(() -> q.execute(user))
        .isInstanceOfSatisfying(
            PlatformException.class,
            e -> {
              assertThat(e.category()).isEqualTo(category);
              assertThat(e.code()).isEqualTo(code);
              assertThat(e.getMessage()).doesNotContain(user.toString());
              assertThat(e.details()).isEmpty();
            });
  }

  // ---- A. exactly one valid map + baseline → the exact preparationId ------------------------------------------------

  @Test
  void aLegacyLearnerWithExactlyOneValidMapAndBaselineGetsTheExactPersistedPreparationId() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      migrate(s, user, SyntheticLearners.U2);

      GetMigratedBaselinePreparationResponse r = query(s).execute(user);

      assertThat(r.getUserId()).isEqualTo(user.toString());
      assertThat(r.getPreparationId()).isEqualTo(s.repo.findMigratedPreparationId(user).orElseThrow().toString());
      assertThat(r.getPreparationId()).isEqualTo(TARGET.baselinePreparationId(user).toString()); // the persisted id IS the accepted one
      assertThat(r.getOrigin()).isEqualTo(MigratedBaselinePreparationOrigin.MigrationBaseline);
      // another learner resolves to THEIR OWN baseline — the query is per learner, never "the" baseline
      assertThat(query(s).execute(SyntheticLearners.U2).getPreparationId()).isEqualTo(TARGET.baselinePreparationId(SyntheticLearners.U2).toString());
      assertThat(reasons).isEmpty();
    }
  }

  // ---- B. nothing → typed not-found ---------------------------------------------------------------------------------

  @Test
  void noMapAndNoMigratedBaselineIsTypedNotFound() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      migrate(s, SyntheticLearners.U2);
      assertFailsClosed(query(s), SyntheticLearners.U1, ErrorCategory.NOT_FOUND, "NO_MIGRATED_BASELINE_PREPARATION");
      assertThat(reasons).isEmpty(); // absence is not an integrity problem
    }
  }

  // ---- C. map exists but the Preparation is missing ------------------------------------------------------------------

  @Test
  void aMapRecordWhosePreparationIsMissingIsAnIntegrityViolation() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      migrate(s, user);
      corrupt(p, "DELETE FROM preparation.preparation WHERE id = '" + TARGET.baselinePreparationId(user) + "'::uuid");

      assertFailsClosed(query(s), user, ErrorCategory.CONFLICT, "MIGRATION_BASELINE_INTEGRITY_VIOLATION");
      assertThat(reasons).containsExactly(IntegrityReason.MAP_WITHOUT_PREPARATION);
    }
  }

  // ---- D. baseline exists but the map is absent ----------------------------------------------------------------------

  @Test
  void aBaselineWithoutItsMapRecordIsAnIntegrityViolation_notNotFound() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      rawBaseline(s, TARGET.baselinePreparationId(user), user, PreparationStack.EXAM, PreparationStack.CURRICULUM, TARGET.migratedFrom());

      assertFailsClosed(query(s), user, ErrorCategory.CONFLICT, "MIGRATION_BASELINE_INTEGRITY_VIOLATION");
      assertThat(reasons).containsExactly(IntegrityReason.BASELINE_WITHOUT_MAP);
    }
  }

  // ---- E. map points at a user_created Preparation -------------------------------------------------------------------

  @Test
  void aMapRecordPointingAtAUserCreatedPreparationIsAnIntegrityViolation() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      Preparation userCreated = s.create(user);
      corrupt(
          p,
          "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, migrated_from, migrated_at) VALUES ('"
              + user + "'::uuid, '" + userCreated.id() + "'::uuid, 'kpss-single-user-v1', now())");

      assertFailsClosed(query(s), user, ErrorCategory.CONFLICT, "MIGRATION_BASELINE_INTEGRITY_VIOLATION");
      assertThat(reasons).containsExactly(IntegrityReason.MAP_TARGETS_NON_BASELINE);
    }
  }

  @Test
  void aMapRecordPointingAtAnotherLearnersBaselineIsAnIntegrityViolation() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      UUID other = SyntheticLearners.U2;
      rawBaseline(s, TARGET.baselinePreparationId(other), other, PreparationStack.EXAM, PreparationStack.CURRICULUM, TARGET.migratedFrom());
      corrupt(
          p,
          "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, migrated_from, migrated_at) VALUES ('"
              + user + "'::uuid, '" + TARGET.baselinePreparationId(other) + "'::uuid, 'kpss-single-user-v1', now())");

      assertFailsClosed(query(s), user, ErrorCategory.CONFLICT, "MIGRATION_BASELINE_INTEGRITY_VIOLATION");
      assertThat(reasons).containsExactly(IntegrityReason.MAP_TARGETS_OTHER_OWNER);
    }
  }

  // ---- F. more than one applicable baseline --------------------------------------------------------------------------

  @Test
  void moreThanOneBaselineIsAnIntegrityViolation_andNeitherIsPicked() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      migrate(s, user);
      // the schema's unique index is per (user, exam, curriculum) TUPLE, so a second baseline on another tuple is representable
      rawBaseline(s, UUID.fromString("00000000-0000-4000-8000-0000000f0002"), user, PreparationStack.EXAM, UUID.fromString("00000000-0000-4000-8000-0000000b0002"), TARGET.migratedFrom());
      assertThat(s.repo.findByUser(user)).hasSize(2);

      assertFailsClosed(query(s), user, ErrorCategory.CONFLICT, "MIGRATION_BASELINE_INTEGRITY_VIOLATION");
      assertThat(reasons).containsExactly(IntegrityReason.MULTIPLE_BASELINES);
    }
  }

  @Test
  void aBaselineWhosePinsDoNotMatchTheAcceptedDefinitionIsAnIntegrityViolation() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      UUID id = TARGET.baselinePreparationId(user);
      rawBaseline(s, id, user, UUID.fromString("00000000-0000-4000-8000-0000000a0009"), PreparationStack.CURRICULUM, TARGET.migratedFrom());
      rawMap(s, user, id, TARGET.migratedFrom());

      assertFailsClosed(query(s), user, ErrorCategory.CONFLICT, "MIGRATION_BASELINE_INTEGRITY_VIOLATION");
      assertThat(reasons).containsExactly(IntegrityReason.PROVENANCE_MISMATCH);
    }
  }

  @Test
  void aBaselineWithAForeignMigrationSourceLabelIsAnIntegrityViolation() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      UUID id = TARGET.baselinePreparationId(user);
      rawBaseline(s, id, user, PreparationStack.EXAM, PreparationStack.CURRICULUM, "some-other-source");
      rawMap(s, user, id, "some-other-source");

      assertFailsClosed(query(s), user, ErrorCategory.CONFLICT, "MIGRATION_BASELINE_INTEGRITY_VIOLATION");
      assertThat(reasons).containsExactly(IntegrityReason.PROVENANCE_MISMATCH);
    }
  }

  @Test
  void aBaselineWhoseIdIsNotTheAcceptedDeterministicIdIsAnIntegrityViolation() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      UUID stray = UUID.fromString("00000000-0000-4000-8000-0000000f0001");
      rawBaseline(s, stray, user, PreparationStack.EXAM, PreparationStack.CURRICULUM, TARGET.migratedFrom());
      rawMap(s, user, stray, TARGET.migratedFrom());

      assertFailsClosed(query(s), user, ErrorCategory.CONFLICT, "MIGRATION_BASELINE_INTEGRITY_VIOLATION");
      assertThat(reasons).containsExactly(IntegrityReason.PROVENANCE_MISMATCH);
    }
  }

  // ---- G / H. the selected pointer is irrelevant ---------------------------------------------------------------------

  @Test
  void baselineAWithSelectedPreparationBResolvesToA() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      migrate(s, user);
      Preparation b = s.create(user);
      s.service.selectPreparation(user, b.id());
      assertThat(s.repo.findSelectedPreparationId(user)).contains(b.id()); // the pointer really is on B

      assertThat(query(s).execute(user).getPreparationId()).isEqualTo(TARGET.baselinePreparationId(user).toString());
      assertThat(query(s).execute(user).getPreparationId()).isNotEqualTo(b.id().toString());
    }
  }

  @Test
  void baselineAWithNoSelectedPointerStillResolvesToA() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      migrate(s, user);
      PostgresSupport.execAdminOn(p.adminUrl, "DELETE FROM preparation.selected_preparation WHERE user_id = '" + user + "'::uuid");
      assertThat(s.repo.findSelectedPreparationId(user)).isEmpty();

      assertThat(query(s).execute(user).getPreparationId()).isEqualTo(TARGET.baselinePreparationId(user).toString());
    }
  }

  // ---- I. arbitrary user_created Preparations are never returned -----------------------------------------------------

  @Test
  void aUserWithOnlyUserCreatedPreparationsIsNotFound_andNoneIsEverReturned() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      Preparation first = s.create(user);
      s.create(user);
      s.service.selectPreparation(user, first.id());

      assertFailsClosed(query(s), user, ErrorCategory.NOT_FOUND, "NO_MIGRATED_BASELINE_PREPARATION");
      assertThat(reasons).isEmpty();
    }
  }

  @Test
  void anOlderUserCreatedPreparationDoesNotShadowTheBaseline_neitherOldestNorNewestIsChosen() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      Preparation older = s.create(user); // created BEFORE the baseline exists
      migrate(s, user);
      Preparation newer = s.create(user); // and one AFTER
      assertThat(s.repo.findByUser(user)).hasSize(3);

      String resolved = query(s).execute(user).getPreparationId();

      assertThat(resolved).isEqualTo(TARGET.baselinePreparationId(user).toString());
      assertThat(resolved).isNotIn(older.id().toString(), newer.id().toString());
    }
  }

  // ---- behaviour that must hold regardless of state ------------------------------------------------------------------

  @Test
  void theQueryIsReadOnly_idempotent_andRunsAsTheOrdinaryNonPrivilegedRuntimeRole() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      migrate(s, user);
      List<Long> before = List.of(s.count("preparation"), s.count("legacy_user_preparation_map"), s.count("selected_preparation"), s.count("platform_outbox"));

      String first = query(s).execute(user).getPreparationId();
      String second = query(s).execute(user).getPreparationId();

      assertThat(second).isEqualTo(first);
      assertThat(List.of(s.count("preparation"), s.count("legacy_user_preparation_map"), s.count("selected_preparation"), s.count("platform_outbox"))).isEqualTo(before);
      assertThat(s.ds.jdbc().sql("SELECT current_user").query(String.class).single()).isEqualTo(PreparationProvisioning.RUNTIME_ROLE);
    }
  }

  @Test
  void aConcurrentBaselineCommitNeverProducesAFalseIntegrityViolation() throws Exception {
    // The evidence is read in ONE REPEATABLE READ snapshot, so the map and the Preparation are always seen together.
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack writer = PreparationStack.of(p);
        PreparationStack reader = PreparationStack.of(p)) {
      List<UUID> users = new ArrayList<>();
      for (int i = 1; i <= 40; i++) users.add(SyntheticLearners.user(i));
      AtomicBoolean done = new AtomicBoolean(false);
      List<String> verdicts = Collections.synchronizedList(new ArrayList<>());
      MigratedBaselinePreparationQuery q = new MigratedBaselinePreparationQuery(reader.repo, TARGET);

      ExecutorService pool = Executors.newSingleThreadExecutor();
      Future<?> poller =
          pool.submit(
              () -> {
                while (!done.get()) {
                  for (UUID u : users) {
                    try {
                      q.execute(u);
                    } catch (PlatformException e) {
                      verdicts.add(e.code());
                    }
                  }
                }
              });
      try {
        for (UUID u : users) migrate(writer, u); // one committed baseline at a time while the poller hammers the reads
      } finally {
        done.set(true);
        poller.get();
        pool.shutdown();
      }

      assertThat(verdicts).as("only 'not migrated yet' may ever be observed — never a torn-read violation").containsOnly("NO_MIGRATED_BASELINE_PREPARATION");
      for (UUID u : users) assertThat(q.execute(u).getPreparationId()).isEqualTo(TARGET.baselinePreparationId(u).toString());
    }
  }

  @Test
  void theOldCompatibilitySeamIsUnchanged_stillAnOptionalFromTheMapAlone() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      migrate(s, user);
      assertThat(s.adapter.migratedPreparationId(user)).contains(TARGET.baselinePreparationId(user));
      assertThat(s.adapter.migratedPreparationId(SyntheticLearners.U2)).isEmpty();
      // …and it still cannot see a corrupt extra baseline — which is exactly why the new query exists
      rawBaseline(s, UUID.fromString("00000000-0000-4000-8000-0000000f0002"), user, PreparationStack.EXAM, UUID.fromString("00000000-0000-4000-8000-0000000b0002"), TARGET.migratedFrom());
      assertThat(s.adapter.migratedPreparationId(user)).contains(TARGET.baselinePreparationId(user));
    }
  }
}
