package dev.kpssos.platform.curriculum;

import static dev.kpssos.platform.curriculum.SyntheticConcepts.actor;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.concept;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the seal gate under CONCURRENCY. Under READ COMMITTED a gate that merely reads the
 * artifact could validate it while another transaction is still appending to it, then seal a state that no
 * longer matches what it validated. V012 serialises every mapping write of one curriculum version with a
 * transaction-level advisory lock.
 *
 * <p>These tests are DETERMINISTIC (no sleep-and-hope races): one connection holds an uncommitted write, the
 * other is shown to be genuinely BLOCKED on the advisory lock through {@code pg_stat_activity}, and only then
 * does the first commit. Without the lock the second connection would simply not block — the test would fail.
 */
class TopicConceptMappingConcurrencyIT {

  private static final String SEAL_SQL =
      "INSERT INTO curriculum_registry.topic_concept_mapping_seal (mapping_id, curriculum_version_id, sealed_at, sealed_by, catalog_label,"
          + " total_topic_count, mapped_topic_count, needs_concept_topic_count, link_count) VALUES (?::uuid, ?::uuid, now(), ?::uuid, 'concurrency-it', 3, 2, 1, 3)";

  private static final String REVIEW_SQL =
      "INSERT INTO curriculum_registry.topic_concept_mapping_review (id, mapping_id, curriculum_topic_id, decision, reviewer_id, reviewed_at)"
          + " VALUES (?::uuid, ?::uuid, NULL, ?, ?::uuid, now())";

  private record Fixture(CurriculumRegistryProvisioning p, JdbcClient owner, CurriculumVersion version, List<UUID> topics, UUID mapping) implements AutoCloseable {
    @Override
    public void close() {
      p.close();
    }
  }

  private static Fixture fixture() {
    CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
    try (MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion version = stack.publishVersion("concurrency-it");
      List<UUID> topics = MappingStack.topicsOf(version);
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      UUID m = UUID.randomUUID();
      owner.sql("INSERT INTO curriculum_registry.topic_concept_mapping (id, curriculum_version_id, producer_label, generated_at) VALUES (?::uuid, ?::uuid, 'concurrency-it', now())").params(m.toString(), version.id().toString()).update();
      String[] dispositions = {"mapped", "mapped", "needs_concept"};
      for (int i = 0; i < 3; i++) {
        owner.sql("INSERT INTO curriculum_registry.topic_concept_mapping_entry (mapping_id, curriculum_topic_id, disposition, human_resolved) VALUES (?::uuid, ?::uuid, ?, false)").params(m.toString(), topics.get(i).toString(), dispositions[i]).update();
      }
      for (Object[] link : new Object[][] {{0, 1}, {0, 2}, {1, 1}}) {
        owner.sql("INSERT INTO curriculum_registry.topic_concept_mapping_link (mapping_id, curriculum_topic_id, concept_id) VALUES (?::uuid, ?::uuid, ?::uuid)").params(m.toString(), topics.get((Integer) link[0]).toString(), concept((Integer) link[1]).toString()).update();
      }
      owner.sql(REVIEW_SQL).params(UUID.randomUUID().toString(), m.toString(), "approved", actor(1).toString()).update();
      return new Fixture(p, owner, version, topics, m);
    }
  }

  private static void exec(Connection c, String sql, Object... params) throws SQLException {
    try (PreparedStatement ps = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) ps.setObject(i + 1, params[i]);
      ps.executeUpdate();
    }
  }

  /** Waits until some backend of this database is blocked on an advisory lock — i.e. the serialisation is REAL. */
  private static void awaitBlockedOnAdvisoryLock(JdbcClient admin) throws InterruptedException {
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);
    while (System.nanoTime() < deadline) {
      Integer blocked =
          admin.sql("SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND wait_event = 'advisory'").query(Integer.class).single();
      if (blocked > 0) return;
      Thread.sleep(25);
    }
    throw new AssertionError("no backend became blocked on the advisory lock within 15s — the writes are NOT serialised");
  }

  private static Throwable rootOf(ExecutionException e) {
    Throwable t = e;
    while (t.getCause() != null) t = t.getCause();
    return t;
  }

  private static void await(CompletableFuture<Void> f) throws Exception {
    try {
      f.get(20, TimeUnit.SECONDS);
    } catch (TimeoutException e) {
      throw new AssertionError("the blocked write never completed after the lock holder committed", e);
    }
  }

  // ---- a seal that is in flight keeps later appends out --------------------------------------------------------

  @Test
  void an_append_that_starts_while_a_seal_is_uncommitted_waits_and_is_then_refused_as_sealed() throws Exception {
    try (Fixture f = fixture();
        Connection sealer = f.p().ownerConnection().getConnection();
        Connection appender = f.p().ownerConnection().getConnection()) {
      sealer.setAutoCommit(false);
      appender.setAutoCommit(true);
      exec(sealer, SEAL_SQL, f.mapping().toString(), f.version().id().toString(), actor(2).toString()); // gate passed; lock held; NOT committed

      CompletableFuture<Void> lateRejection =
          CompletableFuture.runAsync(
              () -> {
                try {
                  exec(appender, REVIEW_SQL, UUID.randomUUID().toString(), f.mapping().toString(), "rejected", actor(3).toString());
                } catch (SQLException e) {
                  throw new RuntimeException(e);
                }
              });
      awaitBlockedOnAdvisoryLock(f.owner());
      assertThat(lateRejection).as("the late rejection is held back while the seal is in flight").isNotDone();

      sealer.commit();

      assertThatThrownBy(() -> await(lateRejection)).isInstanceOfSatisfying(ExecutionException.class, e -> assertThat(rootOf(e)).hasMessageContaining("sealed (effective) and immutable"));
      assertThat(f.owner().sql("SELECT count(*)::int FROM curriculum_registry.topic_concept_mapping_review WHERE decision = 'rejected'").query(Integer.class).single()).as("no rejection slipped in after the seal").isZero();
    }
  }

  @Test
  void a_link_appended_while_a_seal_is_uncommitted_cannot_change_a_sealed_artifact() throws Exception {
    try (Fixture f = fixture();
        Connection sealer = f.p().ownerConnection().getConnection();
        Connection appender = f.p().ownerConnection().getConnection()) {
      sealer.setAutoCommit(false);
      exec(sealer, SEAL_SQL, f.mapping().toString(), f.version().id().toString(), actor(2).toString());

      CompletableFuture<Void> lateLink =
          CompletableFuture.runAsync(
              () -> {
                try {
                  exec(appender, "INSERT INTO curriculum_registry.topic_concept_mapping_link (mapping_id, curriculum_topic_id, concept_id) VALUES (?::uuid, ?::uuid, ?::uuid)", f.mapping().toString(), f.topics().get(1).toString(), concept(7).toString());
                } catch (SQLException e) {
                  throw new RuntimeException(e);
                }
              });
      awaitBlockedOnAdvisoryLock(f.owner());
      sealer.commit();

      assertThatThrownBy(() -> await(lateLink)).isInstanceOfSatisfying(ExecutionException.class, e -> assertThat(rootOf(e)).hasMessageContaining("sealed (effective) and immutable"));
      assertThat(f.owner().sql("SELECT count(*)::int FROM curriculum_registry.topic_concept_mapping_link WHERE mapping_id = ?::uuid").param(f.mapping().toString()).query(Integer.class).single())
          .as("the sealed artifact still has exactly the links it was validated with")
          .isEqualTo(3);
    }
  }

  @Test
  void a_second_artifact_for_the_version_started_while_a_seal_is_uncommitted_is_refused() throws Exception {
    try (Fixture f = fixture();
        Connection sealer = f.p().ownerConnection().getConnection();
        Connection rival = f.p().ownerConnection().getConnection()) {
      sealer.setAutoCommit(false);
      exec(sealer, SEAL_SQL, f.mapping().toString(), f.version().id().toString(), actor(2).toString());

      CompletableFuture<Void> rivalHeader =
          CompletableFuture.runAsync(
              () -> {
                try {
                  exec(rival, "INSERT INTO curriculum_registry.topic_concept_mapping (id, curriculum_version_id, producer_label, generated_at) VALUES (?::uuid, ?::uuid, 'rival', now())", UUID.randomUUID().toString(), f.version().id().toString());
                } catch (SQLException e) {
                  throw new RuntimeException(e);
                }
              });
      awaitBlockedOnAdvisoryLock(f.owner());
      sealer.commit();

      assertThatThrownBy(() -> await(rivalHeader)).isInstanceOfSatisfying(ExecutionException.class, e -> assertThat(rootOf(e)).hasMessageContaining("already has an effective mapping"));
      assertThat(f.owner().sql("SELECT count(*)::int FROM curriculum_registry.topic_concept_mapping WHERE curriculum_version_id = ?::uuid").param(f.version().id().toString()).query(Integer.class).single()).isEqualTo(1);
    }
  }

  // ---- an append that is in flight makes the seal validate what is REALLY there --------------------------------

  @Test
  void a_seal_started_while_a_rejection_is_uncommitted_waits_and_then_sees_the_rejection() throws Exception {
    try (Fixture f = fixture();
        Connection reviewer = f.p().ownerConnection().getConnection();
        Connection sealer = f.p().ownerConnection().getConnection()) {
      reviewer.setAutoCommit(false);
      sealer.setAutoCommit(true);
      exec(reviewer, REVIEW_SQL, UUID.randomUUID().toString(), f.mapping().toString(), "rejected", actor(3).toString()); // in flight, NOT committed

      CompletableFuture<Void> seal =
          CompletableFuture.runAsync(
              () -> {
                try {
                  exec(sealer, SEAL_SQL, f.mapping().toString(), f.version().id().toString(), actor(2).toString());
                } catch (SQLException e) {
                  throw new RuntimeException(e);
                }
              });
      awaitBlockedOnAdvisoryLock(f.owner());
      assertThat(seal).as("the seal waits for the in-flight review instead of validating a stale view").isNotDone();

      reviewer.commit();

      assertThatThrownBy(() -> await(seal)).isInstanceOfSatisfying(ExecutionException.class, e -> assertThat(rootOf(e)).hasMessageContaining("was rejected by review"));
      assertThat(f.owner().sql("SELECT count(*)::int FROM curriculum_registry.topic_concept_mapping_seal").query(Integer.class).single()).isZero();
    }
  }

  @Test
  void a_seal_started_while_a_link_is_uncommitted_validates_the_final_link_count_not_a_stale_one() throws Exception {
    try (Fixture f = fixture();
        Connection linker = f.p().ownerConnection().getConnection();
        Connection sealer = f.p().ownerConnection().getConnection()) {
      linker.setAutoCommit(false);
      exec(linker, "INSERT INTO curriculum_registry.topic_concept_mapping_link (mapping_id, curriculum_topic_id, concept_id) VALUES (?::uuid, ?::uuid, ?::uuid)", f.mapping().toString(), f.topics().get(1).toString(), concept(8).toString());

      // the seal was prepared against 3 links; the in-flight 4th makes that recorded count wrong
      CompletableFuture<Void> seal =
          CompletableFuture.runAsync(
              () -> {
                try {
                  exec(sealer, SEAL_SQL, f.mapping().toString(), f.version().id().toString(), actor(2).toString());
                } catch (SQLException e) {
                  throw new RuntimeException(e);
                }
              });
      awaitBlockedOnAdvisoryLock(f.owner());
      linker.commit();

      assertThatThrownBy(() -> await(seal)).isInstanceOfSatisfying(ExecutionException.class, e -> assertThat(rootOf(e)).hasMessageContaining("recorded validation counts do not match"));
      assertThat(f.owner().sql("SELECT count(*)::int FROM curriculum_registry.topic_concept_mapping_seal").query(Integer.class).single()).isZero();
    }
  }

  // ---- different versions never wait for each other ----------------------------------------------------------------

  @Test
  void writes_for_two_different_curriculum_versions_do_not_block_each_other() throws Exception {
    try (Fixture f = fixture();
        MappingStack stack = MappingStack.of(f.p());
        Connection holder = f.p().ownerConnection().getConnection()) {
      CurriculumVersion other = stack.publishVersion("concurrency-it-other");
      holder.setAutoCommit(false);
      exec(holder, SEAL_SQL, f.mapping().toString(), f.version().id().toString(), actor(2).toString()); // holds version A's lock

      // version B is free to get its own artifact while A's seal is still uncommitted
      try (Connection free = f.p().ownerConnection().getConnection()) {
        free.setAutoCommit(true);
        exec(free, "SET lock_timeout = '2s'");
        exec(free, "INSERT INTO curriculum_registry.topic_concept_mapping (id, curriculum_version_id, producer_label, generated_at) VALUES (?::uuid, ?::uuid, 'other-version', now())", UUID.randomUUID().toString(), other.id().toString());
      }
      holder.commit();
      assertThat(f.owner().sql("SELECT count(*)::int FROM curriculum_registry.topic_concept_mapping").query(Integer.class).single()).isEqualTo(2);
    }
  }
}
