package dev.kpssos.platform.learning.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.learning.LearningProvisioning;
import dev.kpssos.platform.learning.LearningSchema;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W7-F — the shadow consumer's privilege seam on real PostgreSQL 17 (WAVE7_EXECUTION_BRIEF §4 W7-F
 * "LearningShadowPrivilegeIT"): it runs as the runtime role {@code kpss_learning_app}, whose only write path into the
 * shadow tables is EXECUTE on the V019 SECURITY DEFINER functions (no raw INSERT / UPDATE / DELETE on cursor, receipt,
 * incident, report), reads the backbone through a SELECT-only role, and refuses any DataSource other than the
 * {@code learning} runtime pool.
 */
class LearningShadowPrivilegeIT {

  @Test
  void theConsumerWritesTheShadowTablesOnlyThroughTheV019Functions() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      JdbcClient owner = h.owner();
      String rt = LearningProvisioning.RUNTIME_ROLE;
      for (String fn : LearningSchema.RUNTIME_FUNCTIONS) {
        assertThat(owner.sql("SELECT has_function_privilege(?, ?::regprocedure, 'EXECUTE')").params(rt, fn).query(Boolean.class).single())
            .as("EXECUTE %s", fn)
            .isTrue();
      }
      for (String table : LearningSchema.SHADOW_TABLES) {
        for (String privilege : List.of("INSERT", "UPDATE", "DELETE", "TRUNCATE")) {
          assertThat(owner.sql("SELECT has_table_privilege(?, ?::regclass, ?)").params(rt, "learning." + table, privilege).query(Boolean.class).single())
              .as("%s %s", privilege, table)
              .isFalse();
        }
      }
      // the settled helper is not callable by the runtime role
      assertThat(owner.sql("SELECT has_function_privilege(?, 'learning.learning_shadow_require_settled(uuid, text)'::regprocedure, 'EXECUTE')")
              .param(rt)
              .query(Boolean.class)
              .single())
          .isFalse();

      // behaviour: a full apply under the runtime role, receipt written by the function
      UUID u = UUID.randomUUID();
      h.completeBackfill("w7f-priv", u, 0);
      h.publish(LearningFacts.studySession(u, 1, UUID.randomUUID(), "2026-11-10", "matematik", "x", 1, null));
      assertThat(h.consumer().drainToQuiescence(500, 5).applied()).isEqualTo(1);
      assertThat(h.receipts(u)).containsOnlyKeys(1L);

      // a raw receipt insert as the runtime role is refused
      JdbcClient runtime = JdbcClient.create(h.runtime.dataSource());
      assertThatThrownBy(
              () ->
                  runtime
                      .sql("INSERT INTO learning.learning_shadow_receipt (consumer_name, event_id, stream_key, user_id, stream_position,"
                          + " event_type, payload_digest, affected_topic_keys, occurred_at, consumed_at) VALUES ('learning-shadow',"
                          + " gen_random_uuid(), ?, ?::uuid, 2, 'topic.progress.changed', repeat('a', 64), '{}', now(), now())")
                      .params(u.toString(), u.toString())
                      .update())
          .satisfies(e -> assertThat(LearningProvisioning.sqlState(e)).isEqualTo("42501"));
      assertThatThrownBy(() -> runtime.sql("UPDATE learning.learning_apply_cursor SET applied_sequence = 9").update())
          .satisfies(e -> assertThat(LearningProvisioning.sqlState(e)).isEqualTo("42501"));
    }
  }

  @Test
  void theBackboneIsReadThroughASelectOnlyRoleAndOnlyTheRuntimePoolIsAccepted() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      JdbcClient bb = JdbcClient.create(h.backboneAdmin);
      for (String privilege : List.of("INSERT", "UPDATE", "DELETE", "TRUNCATE")) {
        assertThat(bb.sql("SELECT has_table_privilege(?, 'platform_event_backbone', ?)").params(LearningShadowHarness.READER_ROLE, privilege).query(Boolean.class).single())
            .isFalse();
      }
      assertThat(bb.sql("SELECT has_table_privilege(?, 'platform_event_backbone', 'SELECT')").param(LearningShadowHarness.READER_ROLE).query(Boolean.class).single())
          .isTrue();
      assertThatThrownBy(
              () ->
                  new LearningShadowConsumer(
                      h.reader(), h.backfill, h.operations(), h.cursors, LearningShadowConsumer.CONSUMER_NAME, 20))
          .isInstanceOf(IllegalArgumentException.class)
          .hasMessageContaining("learning");
      assertThatThrownBy(() -> new LearningShadowReceiptReader(h.backfill)).isInstanceOf(IllegalArgumentException.class);
    }
  }
}
