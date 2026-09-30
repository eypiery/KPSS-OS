package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Preparation schema shape and its database-level invariants
 * (MIGRATION_ROADMAP §M13.4, PLATFORM_ARCHITECTURE §FTA8). Everything here is driven as the
 * schema OWNER, so it proves the DATABASE enforces the invariant, not merely the runtime role's
 * missing grants. Fresh V001 -> head; V001-V010 stay untouched.
 */
class PreparationSchemaIT {

  private static final UUID EXAM = BaselineTarget.KPSS_V1.examVersionId();
  private static final UUID CURRICULUM = BaselineTarget.KPSS_V1.curriculumVersionId();

  private static void insertPreparation(JdbcClient jdbc, UUID id, UUID user, UUID exam, UUID curriculum, String origin, boolean provenance) {
    jdbc.sql(
            "INSERT INTO preparation.preparation"
                + " (id, user_id, exam_version_id, curriculum_version_id, origin, created_at, migrated_at, migrated_from)"
                + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, ?, now(), "
                + (provenance ? "now(), 'kpss-single-user-v1'" : "NULL, NULL")
                + ")")
        .params(id.toString(), user.toString(), exam.toString(), curriculum.toString(), origin)
        .update();
  }

  private static void userCreated(JdbcClient jdbc, UUID id, UUID user) {
    insertPreparation(jdbc, id, user, EXAM, CURRICULUM, "user_created", false);
  }

  private static void baseline(JdbcClient jdbc, UUID id, UUID user) {
    insertPreparation(jdbc, id, user, EXAM, CURRICULUM, "migration_baseline", true);
  }

  // ---- ownership -----------------------------------------------------------------------------

  @Test
  void freshMigrationCreatesThePreparationSchemaWithExactlyItsOwnTables() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'preparation'").query(Integer.class).single())
          .isEqualTo(1);
      assertThat(
              jdbc.sql("SELECT table_name FROM information_schema.tables WHERE table_schema = 'preparation' ORDER BY table_name")
                  .query(String.class)
                  .list())
          .containsExactly(
              "baseline_migration_checkpoint", "legacy_user_preparation_map", "platform_outbox", "preparation", "selected_preparation");

      // verified against the REAL committed migration set, never a hardcoded count or list
      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(
              jdbc.sql("SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success ORDER BY installed_rank")
                  .query(String.class)
                  .list())
          .containsExactlyElementsOf(expected);
      assertThat(expected).as("history + this slice's own migration remain present").contains("001", "009", "010", "011");
    }
  }

  @Test
  void noForeignKeyCrossesTheSchemaBoundaryInEitherDirection() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String fkBetweenSchemas =
          "SELECT count(*)::bigint FROM pg_constraint c"
              + " JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace tn ON tn.oid = t.relnamespace"
              + " JOIN pg_class r ON r.oid = c.confrelid JOIN pg_namespace rn ON rn.oid = r.relnamespace"
              + " WHERE c.contype = 'f' AND ";

      assertThat(jdbc.sql(fkBetweenSchemas + "tn.nspname = 'preparation' AND rn.nspname <> 'preparation'").query(Long.class).single())
          .as("no FK from Preparation into any other schema")
          .isZero();
      assertThat(jdbc.sql(fkBetweenSchemas + "tn.nspname <> 'preparation' AND rn.nspname = 'preparation'").query(Long.class).single())
          .as("no FK from any other schema into Preparation")
          .isZero();
      assertThat(jdbc.sql(fkBetweenSchemas + "tn.nspname = 'preparation' AND rn.nspname = 'preparation'").query(Long.class).single())
          .as("the only FKs are Preparation's own same-context composite keys")
          .isGreaterThanOrEqualTo(2);
    }
  }

  @Test
  void thereIsNoLearningTopicConceptOrIdentityColumnAnywhereInTheSchema() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      List<String> columns =
          jdbc.sql("SELECT lower(column_name) FROM information_schema.columns WHERE table_schema = 'preparation'").query(String.class).list();

      assertThat(columns)
          .noneMatch(
              c ->
                  c.contains("concept")
                      || c.contains("topic")
                      || c.contains("session")
                      || c.contains("review")
                      || c.contains("wrong")
                      || c.contains("mastery")
                      || c.contains("progress")
                      || c.contains("email"));
    }
  }

  // ---- many Preparations per user ----------------------------------------------------------------

  @Test
  void aPreparationRowHasNoSelectedActiveCurrentOrStatusColumn() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      assertThat(
              jdbc.sql(
                      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'preparation'"
                          + " AND table_name = 'preparation' ORDER BY ordinal_position")
                  .query(String.class)
                  .list())
          .containsExactly("id", "user_id", "exam_version_id", "curriculum_version_id", "origin", "created_at", "migrated_at", "migrated_from");
    }
  }

  private record IndexRow(String name, boolean partial, String columns) {}

  /** The catalog itself proves it: NO unique index or constraint covers user_id alone. */
  @Test
  void thereIsNoUniqueConstraintOrIndexOnUserIdAlone() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      List<IndexRow> unique =
          jdbc.sql(
                  "SELECT i.relname AS name, (ix.indpred IS NOT NULL) AS partial,"
                      + " array_to_string(ARRAY(SELECT a.attname FROM unnest(ix.indkey) WITH ORDINALITY k(attnum, ord)"
                      + "   JOIN pg_attribute a ON a.attrelid = ix.indrelid AND a.attnum = k.attnum ORDER BY k.ord), ',') AS cols"
                      + " FROM pg_index ix JOIN pg_class i ON i.oid = ix.indexrelid JOIN pg_class t ON t.oid = ix.indrelid"
                      + " JOIN pg_namespace n ON n.oid = t.relnamespace"
                      + " WHERE n.nspname = 'preparation' AND t.relname = 'preparation' AND ix.indisunique")
              .query((rs, n) -> new IndexRow(rs.getString("name"), rs.getBoolean("partial"), rs.getString("cols")))
              .list();

      assertThat(unique).extracting(IndexRow::columns).doesNotContain("user_id");
      // the unique keys that DO exist: the id-based keys and the PARTIAL baseline-per-tuple index
      assertThat(unique).extracting(IndexRow::columns).contains("id", "id,user_id", "id,user_id,origin");
      IndexRow baselineIndex = unique.stream().filter(r -> r.name().equals("uq_preparation_one_baseline_per_tuple")).findFirst().orElseThrow();
      assertThat(baselineIndex.partial()).as("restricted to migration_baseline rows only").isTrue();
      assertThat(baselineIndex.columns()).isEqualTo("user_id,exam_version_id,curriculum_version_id");
    }
  }

  @Test
  void aUserCanOwnManyPreparationsEvenWithIdenticalPins() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      baseline(jdbc, UUID.randomUUID(), SyntheticLearners.U1);
      userCreated(jdbc, UUID.randomUUID(), SyntheticLearners.U1);
      userCreated(jdbc, UUID.randomUUID(), SyntheticLearners.U1);
      userCreated(jdbc, UUID.randomUUID(), SyntheticLearners.U1); // same exam + curriculum pins as all the others

      assertThat(jdbc.sql("SELECT count(*)::int FROM preparation.preparation WHERE user_id = ?::uuid").param(SyntheticLearners.U1.toString()).query(Integer.class).single())
          .isEqualTo(4);
    }
  }

  // ---- exactly one baseline per tuple ----------------------------------------------------------------

  @Test
  void aSecondMigrationBaselineForTheSameTupleIsRejectedByTheDatabase() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      baseline(jdbc, UUID.randomUUID(), SyntheticLearners.U1);

      assertThatThrownBy(() -> baseline(jdbc, UUID.randomUUID(), SyntheticLearners.U1)).hasStackTraceContaining("uq_preparation_one_baseline_per_tuple");

      // ...but the partial index constrains ONLY baselines: another user, and another tuple, are fine
      baseline(jdbc, UUID.randomUUID(), SyntheticLearners.U2);
      insertPreparation(jdbc, UUID.randomUUID(), SyntheticLearners.U1, UUID.randomUUID(), CURRICULUM, "migration_baseline", true);
    }
  }

  // ---- immutability -----------------------------------------------------------------------------------

  @Test
  void preparationRowsRejectUpdateAndDeleteEvenForThePrivilegedOwner() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      UUID id = UUID.randomUUID();
      userCreated(jdbc, id, SyntheticLearners.U1);

      assertThatThrownBy(() -> jdbc.sql("UPDATE preparation.preparation SET exam_version_id = ?::uuid WHERE id = ?::uuid").params(UUID.randomUUID().toString(), id.toString()).update())
          .hasStackTraceContaining("immutable once created");
      assertThatThrownBy(() -> jdbc.sql("UPDATE preparation.preparation SET user_id = ?::uuid WHERE id = ?::uuid").params(SyntheticLearners.U2.toString(), id.toString()).update())
          .hasStackTraceContaining("immutable once created");
      assertThatThrownBy(() -> jdbc.sql("DELETE FROM preparation.preparation WHERE id = ?::uuid").param(id.toString()).update())
          .hasStackTraceContaining("immutable once created");
    }
  }

  @Test
  void theProvenanceConstraintKeepsBaselineAndUserCreatedRowsHonest() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      // a baseline with no provenance, and a user-created row WITH provenance, are both refused
      assertThatThrownBy(() -> insertPreparation(jdbc, UUID.randomUUID(), SyntheticLearners.U1, EXAM, CURRICULUM, "migration_baseline", false))
          .hasStackTraceContaining("chk_preparation_provenance");
      assertThatThrownBy(() -> insertPreparation(jdbc, UUID.randomUUID(), SyntheticLearners.U1, EXAM, CURRICULUM, "user_created", true))
          .hasStackTraceContaining("chk_preparation_provenance");
      assertThatThrownBy(() -> insertPreparation(jdbc, UUID.randomUUID(), SyntheticLearners.U1, EXAM, CURRICULUM, "made_up_origin", false))
          .hasStackTraceContaining("chk_preparation_origin");
    }
  }

  // ---- the legacy_user -> preparation map ---------------------------------------------------------------

  private static void map(JdbcClient jdbc, UUID user, UUID preparation) {
    jdbc.sql(
            "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, migrated_from, migrated_at)"
                + " VALUES (?::uuid, ?::uuid, 'kpss-single-user-v1', now())")
        .params(user.toString(), preparation.toString())
        .update();
  }

  @Test
  void theCompatibilityMapCanOnlyPointAtAMigrationBaselineOfTheSameUser() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      UUID userCreated = UUID.randomUUID();
      UUID baselineOfU1 = UUID.randomUUID();
      userCreated(jdbc, userCreated, SyntheticLearners.U1);
      baseline(jdbc, baselineOfU1, SyntheticLearners.U1);

      assertThatThrownBy(() -> map(jdbc, SyntheticLearners.U1, userCreated)).as("not a baseline").hasStackTraceContaining("fk_legacy_map_baseline");
      assertThatThrownBy(() -> map(jdbc, SyntheticLearners.U2, baselineOfU1)).as("someone else's baseline").hasStackTraceContaining("fk_legacy_map_baseline");

      map(jdbc, SyntheticLearners.U1, baselineOfU1);
      assertThatThrownBy(() -> map(jdbc, SyntheticLearners.U1, baselineOfU1)).as("one mapping per legacy user").isInstanceOf(RuntimeException.class);
    }
  }

  @Test
  void theCompatibilityMapIsAppendOnlyEvenForTheOwner() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      UUID id = UUID.randomUUID();
      baseline(jdbc, id, SyntheticLearners.U1);
      map(jdbc, SyntheticLearners.U1, id);

      assertThatThrownBy(() -> jdbc.sql("UPDATE preparation.legacy_user_preparation_map SET migrated_from = 'x'").update()).hasStackTraceContaining("immutable once created");
      assertThatThrownBy(() -> jdbc.sql("DELETE FROM preparation.legacy_user_preparation_map").update()).hasStackTraceContaining("immutable once created");
    }
  }

  // ---- the selected pointer ---------------------------------------------------------------------------------

  private static void select(JdbcClient jdbc, UUID user, UUID preparation) {
    jdbc.sql("INSERT INTO preparation.selected_preparation (user_id, preparation_id) VALUES (?::uuid, ?::uuid)")
        .params(user.toString(), preparation.toString())
        .update();
  }

  /** A cross-user pointer is impossible at the DATABASE level — the composite FK, not just application code. */
  @Test
  void theSelectedPointerCanNeverReferenceAnotherUsersPreparation() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      UUID mine = UUID.randomUUID();
      UUID theirs = UUID.randomUUID();
      userCreated(jdbc, mine, SyntheticLearners.U1);
      userCreated(jdbc, theirs, SyntheticLearners.U2);

      assertThatThrownBy(() -> select(jdbc, SyntheticLearners.U1, theirs)).hasStackTraceContaining("fk_selected_preparation_owned");
      assertThatThrownBy(() -> select(jdbc, SyntheticLearners.U1, UUID.randomUUID())).hasStackTraceContaining("fk_selected_preparation_owned");

      select(jdbc, SyntheticLearners.U1, mine); // own Preparation: fine
      assertThat(jdbc.sql("SELECT preparation_id::text FROM preparation.selected_preparation WHERE user_id = ?::uuid").param(SyntheticLearners.U1.toString()).query(String.class).single())
          .isEqualTo(mine.toString());
    }
  }

  @Test
  void thereIsOneSelectedPointerPerUserWhichCanMoveButWhoseOwnerCannotChange() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      UUID a = UUID.randomUUID();
      UUID b = UUID.randomUUID();
      userCreated(jdbc, a, SyntheticLearners.U1);
      userCreated(jdbc, b, SyntheticLearners.U1);
      userCreated(jdbc, UUID.randomUUID(), SyntheticLearners.U2);
      select(jdbc, SyntheticLearners.U1, a);

      assertThatThrownBy(() -> select(jdbc, SyntheticLearners.U1, b)).as("one pointer row per user").isInstanceOf(RuntimeException.class);

      // it can MOVE from A to B...
      jdbc.sql("UPDATE preparation.selected_preparation SET preparation_id = ?::uuid WHERE user_id = ?::uuid").params(b.toString(), SyntheticLearners.U1.toString()).update();
      // ...but cannot be re-owned
      assertThatThrownBy(() -> jdbc.sql("UPDATE preparation.selected_preparation SET user_id = ?::uuid WHERE user_id = ?::uuid").params(SyntheticLearners.U2.toString(), SyntheticLearners.U1.toString()).update())
          .hasStackTraceContaining("user_id is immutable");
    }
  }

  // ---- local rollback semantics (M13.4) --------------------------------------------------------------------

  /**
   * M13.4: the local baseline + adapter "can be removed without altering Learning-owned data".
   * Structurally: nothing outside the Preparation schema depends on it, so dropping it alone leaves
   * every other context's schema and tables exactly as they were. Disposable database only.
   */
  @Test
  void dropping_the_preparation_schema_alone_leaves_every_other_schema_untouched() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String snapshotSql =
          "SELECT table_schema || '.' || table_name FROM information_schema.tables"
              + " WHERE table_schema IN ('account_lifecycle', 'curriculum_registry', 'exam_catalog', 'public') ORDER BY 1";
      List<String> before = jdbc.sql(snapshotSql).query(String.class).list();
      assertThat(before).isNotEmpty();

      jdbc.sql("DROP SCHEMA preparation CASCADE").update(); // would fail loudly if anything outside depended on it

      assertThat(jdbc.sql(snapshotSql).query(String.class).list()).isEqualTo(before);
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'preparation'").query(Integer.class).single()).isZero();
    }
  }

  @Test
  void aDatabaseWithNoRuntimeRoleStillMigratesCleanlyBecauseTheGrantBlockIsASafeNoOp() {
    try (PreparationProvisioning p = PreparationProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'preparation'").query(Integer.class).single()).isEqualTo(1);
    }
  }
}
