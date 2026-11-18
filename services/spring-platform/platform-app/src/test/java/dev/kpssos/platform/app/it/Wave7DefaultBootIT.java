package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.app.learning.AccountEligibilityAdapter;
import dev.kpssos.platform.app.learning.CurriculumConceptResolutionAdapter;
import dev.kpssos.platform.app.learning.HttpProgressBaselineClient;
import dev.kpssos.platform.app.learning.LearningBackfillPrivilegeGuard;
import dev.kpssos.platform.app.learning.LearningBackfillRunner;
import dev.kpssos.platform.app.learning.LearningCompositionConfiguration;
import dev.kpssos.platform.app.learning.MigratedPreparationAdapter;
import dev.kpssos.platform.app.learning.W7hPlatformStack;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.backfill.LearningBackfillService;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.context.ConfigurableApplicationContext;

/**
 * W7-H "off by default" (WAVE7_EXECUTION_BRIEF §3.6 item 1, §4 W7-H "Wave7DefaultBootIT"):
 *
 * <ul>
 *   <li>the default boot carries NO Wave 7 composition bean and opens NO Learning pool (no learning bean touches a DB);
 *   <li>learning + preparation + curriculum datasources set but NO account datasource -> the context starts and {@link
 *       LearningCompositionConfiguration} is ABSENT (no missing {@code MaterializationEligibilityQuery} failure);
 *   <li>every composition context set and the backfill switch ON, but a production-like environment (not on the strict
 *       non-production allowlist) -> the ports exist, the backfill pool / client / service / guard / runner are ABSENT.
 * </ul>
 */
class Wave7DefaultBootIT {

  private static final Class<?>[] COMPOSITION_TYPES = {
    LearningCompositionConfiguration.class,
    MigratedPreparationAdapter.class,
    AccountEligibilityAdapter.class,
    CurriculumConceptResolutionAdapter.class
  };

  private static final Class<?>[] BACKFILL_TYPES = {
    HttpProgressBaselineClient.class, LearningBackfillService.class, LearningBackfillPrivilegeGuard.class, LearningBackfillRunner.class
  };

  private static W7hPlatformStack stack;
  private static String db;

  @BeforeAll
  static void provision() {
    stack = new W7hPlatformStack();
    db = stack.migratedDatabase("w7h_default_boot");
  }

  @AfterAll
  static void stop() {
    if (stack != null) stack.close();
  }

  private static void assertAbsent(ConfigurableApplicationContext context, Class<?>... types) {
    for (Class<?> type : types) {
      assertThat(context.getBeanNamesForType(type)).as("must carry no %s", type.getSimpleName()).isEmpty();
    }
  }

  @Test
  void the_default_boot_wires_no_wave7_composition_bean_and_no_learning_pool() {
    try (ConfigurableApplicationContext context = W7hPlatformStack.start(stack.baseProperties(db, "test"))) {
      assertAbsent(context, COMPOSITION_TYPES);
      assertAbsent(context, BACKFILL_TYPES);
      assertThat(context.getBeanNamesForType(ContextBoundDataSource.class)).as("no context pool at all").isEmpty();
      assertThat(context.containsBean("learningBackfillDataSource")).isFalse();
      assertThat(context.containsBean("learningDataSource")).isFalse();
    }
  }

  @Test
  void without_the_account_datasource_the_context_starts_and_the_composition_stays_absent() {
    Map<String, String> p = stack.baseProperties(db, "test");
    W7hPlatformStack.context(p, "learning", db, W7hPlatformStack.LEARNING_ROLE);
    W7hPlatformStack.context(p, "preparation", db, W7hPlatformStack.PREPARATION_ROLE);
    W7hPlatformStack.context(p, "curriculum", db, W7hPlatformStack.CURRICULUM_ROLE);
    p.put("kpss.platform.learning.backfill.enabled", "true");
    try (ConfigurableApplicationContext context = W7hPlatformStack.start(p)) {
      assertAbsent(context, COMPOSITION_TYPES);
      assertAbsent(context, BACKFILL_TYPES);
      assertThat(context.getBeanNamesForType(ContextBoundDataSource.class))
          .containsExactlyInAnyOrder("learningDataSource", "preparationDataSource", "curriculumRegistryDataSource");
    }
  }

  @Test
  void the_backfill_runner_is_absent_in_a_production_like_environment() {
    Map<String, String> p = stack.composition(db, "staging", "http://127.0.0.1:1", "w7h-run-production", W7hPlatformStack.LEARNING_BACKFILL_ROLE);
    p.put("kpss.platform.migration.run-on-startup", "false"); // the database is migrated up front; a production-like env refuses startup DDL on the runtime credential
    try (ConfigurableApplicationContext context = W7hPlatformStack.start(p)) {
      for (Class<?> type : COMPOSITION_TYPES) {
        assertThat(context.getBeanNamesForType(type)).as("the ports exist: %s", type.getSimpleName()).hasSize(1);
      }
      assertAbsent(context, BACKFILL_TYPES);
      assertThat(context.containsBean("learningBackfillDataSource")).isFalse();
      assertThat(stack.count(db, "SELECT count(*) FROM learning.learning_backfill_run")).isZero();
    }
  }
}
