package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.app.planner.AccountEligibilityPlannerAdapter;
import dev.kpssos.platform.app.planner.CurriculumTopicResolutionAdapter;
import dev.kpssos.platform.app.planner.HttpPlannerBaselineClient;
import dev.kpssos.platform.app.planner.MigratedPreparationPlannerAdapter;
import dev.kpssos.platform.app.planner.PlannerBackfillPrivilegeGuard;
import dev.kpssos.platform.app.planner.PlannerBackfillRunner;
import dev.kpssos.platform.app.planner.PlannerCompositionConfiguration;
import dev.kpssos.platform.app.planner.W8hPlatformStack;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.planner.backfill.PlannerBackfill;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.context.ConfigurableApplicationContext;

/**
 * W8-H "off by default" (WAVE8_EXECUTION_BRIEF §3.6 item 1, §4 W8-H "Wave8DefaultBootIT"): no bean and no runner without
 * the flags.
 *
 * <ul>
 *   <li>the default boot carries NO Wave 8 composition bean and opens NO Planner pool;
 *   <li>planner + preparation + curriculum datasources set but NO account datasource -> the context starts and {@link
 *       PlannerCompositionConfiguration} is ABSENT (no missing {@code MaterializationEligibilityQuery} failure);
 *   <li>every composition context set but the backfill switch OFF -> the ports exist, every backfill bean is ABSENT and no
 *       backfill pool is opened, even with a full backfill configuration present;
 *   <li>every composition context set and the backfill switch ON, but a production-like environment (not on the strict
 *       non-production allowlist) -> the ports exist, the backfill pool / client / backfill / guard / runner are ABSENT.
 * </ul>
 */
class Wave8DefaultBootIT {

  private static final Class<?>[] COMPOSITION_TYPES = {
    PlannerCompositionConfiguration.class,
    MigratedPreparationPlannerAdapter.class,
    AccountEligibilityPlannerAdapter.class,
    CurriculumTopicResolutionAdapter.class
  };

  private static final Class<?>[] BACKFILL_TYPES = {
    HttpPlannerBaselineClient.class, PlannerBackfill.class, PlannerBackfillPrivilegeGuard.class, PlannerBackfillRunner.class
  };

  private static W8hPlatformStack stack;
  private static String db;

  @BeforeAll
  static void provision() {
    stack = new W8hPlatformStack();
    db = stack.migratedDatabase("w8h_default_boot");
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

  private static void assertPresent(ConfigurableApplicationContext context, Class<?>... types) {
    for (Class<?> type : types) {
      assertThat(context.getBeanNamesForType(type)).as("the port exists: %s", type.getSimpleName()).hasSize(1);
    }
  }

  @Test
  void the_default_boot_wires_no_wave8_composition_bean_and_no_planner_pool() {
    try (ConfigurableApplicationContext context = W8hPlatformStack.start(stack.baseProperties(db, "test"))) {
      assertAbsent(context, COMPOSITION_TYPES);
      assertAbsent(context, BACKFILL_TYPES);
      assertThat(context.getBeanNamesForType(ContextBoundDataSource.class)).as("no context pool at all").isEmpty();
      assertThat(context.containsBean("plannerBackfillDataSource")).isFalse();
      assertThat(context.containsBean("plannerDataSource")).isFalse();
      for (String name : context.getBeanDefinitionNames()) {
        Class<?> type = context.getType(name);
        if (type == null || type == W8hPlatformStack.TestBeans.class) continue; // the harness's own explicit test source
        assertThat(type.getName()).as("no Planner composition bean: %s", name).doesNotStartWith("dev.kpssos.platform.app.planner.");
      }
    }
  }

  @Test
  void without_the_account_datasource_the_context_starts_and_the_composition_stays_absent() {
    Map<String, String> p = stack.baseProperties(db, "test");
    W8hPlatformStack.context(p, "planner", db, W8hPlatformStack.PLANNER_ROLE);
    W8hPlatformStack.context(p, "preparation", db, W8hPlatformStack.PREPARATION_ROLE);
    W8hPlatformStack.context(p, "curriculum", db, W8hPlatformStack.CURRICULUM_ROLE);
    p.put("kpss.platform.planner.backfill.enabled", "true");
    try (ConfigurableApplicationContext context = W8hPlatformStack.start(p)) {
      assertAbsent(context, COMPOSITION_TYPES);
      assertAbsent(context, BACKFILL_TYPES);
      assertThat(context.getBeanNamesForType(ContextBoundDataSource.class))
          .containsExactlyInAnyOrder("plannerDataSource", "preparationDataSource", "curriculumRegistryDataSource");
    }
  }

  @Test
  void with_the_backfill_switch_off_the_ports_exist_and_no_backfill_bean_or_pool() {
    Map<String, String> p = stack.composition(db, "test", "http://127.0.0.1:1", "w8h-run-switch-off", W8hPlatformStack.PLANNER_BACKFILL_ROLE);
    p.put("kpss.platform.planner.backfill.enabled", "false");
    try (ConfigurableApplicationContext context = W8hPlatformStack.start(p)) {
      assertPresent(context, COMPOSITION_TYPES);
      assertAbsent(context, BACKFILL_TYPES);
      assertThat(context.containsBean("plannerBackfillDataSource")).isFalse();
      assertThat(stack.count(db, "SELECT count(*) FROM planner.planner_backfill_run")).isZero();
    }
  }

  @Test
  void the_backfill_runner_is_absent_in_a_production_like_environment() {
    Map<String, String> p = stack.composition(db, "staging", "http://127.0.0.1:1", "w8h-run-production", W8hPlatformStack.PLANNER_BACKFILL_ROLE);
    p.put("kpss.platform.migration.run-on-startup", "false"); // the database is migrated up front; a production-like env refuses startup DDL on the runtime credential
    try (ConfigurableApplicationContext context = W8hPlatformStack.start(p)) {
      assertPresent(context, COMPOSITION_TYPES);
      assertAbsent(context, BACKFILL_TYPES);
      assertThat(context.containsBean("plannerBackfillDataSource")).isFalse();
      assertThat(stack.count(db, "SELECT count(*) FROM planner.planner_backfill_run")).isZero();
    }
  }
}
