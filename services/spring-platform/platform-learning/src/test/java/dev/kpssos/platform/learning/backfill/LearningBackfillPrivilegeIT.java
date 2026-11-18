package dev.kpssos.platform.learning.backfill;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.LearningProvisioning;
import dev.kpssos.platform.learning.LearningSchema;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FakeEligibility;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FakePreparations;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FixtureConceptPort;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.MappingState;
import dev.kpssos.platform.learning.concept.ConceptStage;
import dev.kpssos.platform.learning.persistence.JdbcShadowCursorStore;
import dev.kpssos.platform.learning.persistence.LearningStoreException;
import dev.kpssos.platform.learning.persistence.LearningStores;
import java.time.Clock;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W7-E — {@code LearningBackfillPrivilegeIT} (WAVE7_EXECUTION_BRIEF §4 W7-E): the whole READY backfill runs under {@code
 * kpss_learning_backfill} ONLY (V019 §10 import grants suffice), and that role can neither reach the shadow's write
 * paths (the cursor is the shadow's, opened under the runtime role) nor rewrite append-only evidence.
 */
class LearningBackfillPrivilegeIT {

  @Test
  void the_backfill_runs_under_the_backfill_role_only() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient asBackfill = JdbcClient.create(pool.dataSource());
      assertThat(asBackfill.sql("SELECT current_user").query(String.class).single()).isEqualTo(LearningSchema.BACKFILL_ROLE);
      assertThat(asBackfill.sql("SELECT rolsuper OR rolcreaterole OR rolbypassrls FROM pg_roles WHERE rolname = current_user")
          .query(Boolean.class).single()).isFalse();

      FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
      LearningBackfillIT.Picks picks = LearningBackfillIT.Picks.of(port);
      LearningStores stores = LearningStores.over(pool.dataSource());
      BackfillSummary summary =
          new LearningBackfillService(LearningBackfillIT.baseline(picks), new FakeEligibility(), new FakePreparations(), port, stores,
              ConceptStage.v1(), Clock.systemUTC(), 20)
              .run("priv-run");
      assertThat(summary.imported()).isEqualTo(6);
      assertThat(asBackfill.sql("SELECT count(*) FROM learning.global_learner_knowledge").query(Integer.class).single()).isPositive();
      assertThat(asBackfill.sql("SELECT count(*) FROM learning.learning_evidence").query(Integer.class).single()).isPositive();

      // no shadow write path: the backfill role cannot open (or rebase) a learner cursor
      JdbcShadowCursorStore cursors = new JdbcShadowCursorStore(pool.dataSource());
      assertThatThrownBy(() -> cursors.open("learning-shadow", LearningBackfillIT.U_MAIN))
          .isInstanceOf(LearningStoreException.class)
          .satisfies(e -> assertThat(((LearningStoreException) e).sqlState()).isEqualTo("42501"));
      assertThatThrownBy(() -> asBackfill.sql("SELECT count(*) FROM learning.learning_apply_cursor").query(Integer.class).single())
          .satisfies(e -> assertThat(LearningProvisioning.sqlState(e)).isEqualTo("42501"));
      // evidence stays append-only for the backfill role too
      assertThatThrownBy(() -> asBackfill.sql("UPDATE learning.learning_evidence SET recorded_at = now()").update())
          .satisfies(e -> assertThat(LearningProvisioning.sqlState(e)).isEqualTo("42501"));
      assertThatThrownBy(() -> asBackfill.sql("DELETE FROM learning.glk_contributor").update())
          .satisfies(e -> assertThat(LearningProvisioning.sqlState(e)).isEqualTo("42501"));
    }
  }
}
