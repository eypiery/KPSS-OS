package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.planner.PlannerModule;
import dev.kpssos.platform.planner.PlannerPersistenceProbe;
import dev.kpssos.platform.planner.PlannerProperties;
import dev.kpssos.platform.planner.PlannerReadinessCheck;
import dev.kpssos.platform.planner.PlannerRuntimePrivilegeGuard;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;

/**
 * W8-A exit criterion "off by default" (WAVE8_EXECUTION_BRIEF §3.6 item 1, §4 W8-A): the default application (no {@code
 * kpss.platform.planner.datasource.jdbc-url}) carries NO Planner bean, opens NO Planner pool and contributes NO {@code
 * planner} readiness key — even though application.yml declares the (inert, off) backfill / baseline-client / shadow keys
 * with their final defaults.
 */
class PlannerDefaultBootIT extends AbstractAppIT {

  @Autowired ApplicationContext context;

  @Test
  void theDefaultBootWiresNoPlannerBeanAndNoPlannerReadinessKey() {
    for (Class<?> type :
        new Class<?>[] {
          PlannerModule.class,
          PlannerProperties.class,
          PlannerRuntimePrivilegeGuard.class,
          PlannerPersistenceProbe.class,
          PlannerReadinessCheck.class
        }) {
      assertThat(context.getBeanNamesForType(type)).as("default boot must carry no %s", type.getSimpleName()).isEmpty();
    }
    assertThat(context.containsBean("plannerDataSource")).isFalse();
    for (String name : context.getBeanDefinitionNames()) {
      assertThat(context.getType(name) == null ? "" : context.getType(name).getName())
          .as("no bean of the Planner context in the default boot: %s", name)
          .doesNotStartWith("dev.kpssos.platform.planner.");
    }
    var env = context.getEnvironment();
    assertThat(env.getProperty("kpss.platform.planner.datasource.jdbc-url")).as("the switch key is never declared").isNull();
    assertThat(env.getProperty("kpss.platform.planner.backfill.enabled")).isEqualTo("false");
    assertThat(env.getProperty("kpss.platform.planner.backfill.run-key")).isEmpty();
    assertThat(env.getProperty("kpss.platform.planner.baseline-client.base-url")).isEmpty();
    assertThat(env.getProperty("kpss.platform.planner.baseline-client.page-size")).isEqualTo("10");
    assertThat(env.getProperty("kpss.platform.planner.baseline-client.caller-id")).isEqualTo("platform-planner");
    assertThat(env.getProperty("kpss.platform.planner.baseline-client.credential")).as("environment only, empty by default").isEmpty();
    assertThat(env.getProperty("kpss.platform.planner.shadow.max-hold-passes")).isEqualTo("20");

    @SuppressWarnings("unchecked")
    Map<String, Object> checks = (Map<String, Object>) rest.getForEntity(url("/health/ready"), Map.class).getBody().get("checks");
    assertThat(checks).doesNotContainKey(PlannerReadinessCheck.NAME);
  }
}
