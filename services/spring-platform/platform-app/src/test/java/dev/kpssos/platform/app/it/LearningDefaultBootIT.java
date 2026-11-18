package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.learning.LearningModule;
import dev.kpssos.platform.learning.LearningPersistenceProbe;
import dev.kpssos.platform.learning.LearningProperties;
import dev.kpssos.platform.learning.LearningReadinessCheck;
import dev.kpssos.platform.learning.LearningRuntimePrivilegeGuard;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;

/**
 * W7-A exit criterion "off by default" (WAVE7_EXECUTION_BRIEF §3.6 item 1, §4 W7-A): the default application (no {@code
 * kpss.platform.learning.datasource.jdbc-url}) carries NO Learning bean, opens NO Learning pool and contributes NO {@code
 * learning} readiness key — even though application.yml declares the (inert, off) backfill / baseline-client / shadow keys.
 */
class LearningDefaultBootIT extends AbstractAppIT {

  @Autowired ApplicationContext context;

  @Test
  void theDefaultBootWiresNoLearningBeanAndNoLearningReadinessKey() {
    for (Class<?> type :
        new Class<?>[] {
          LearningModule.class,
          LearningProperties.class,
          LearningRuntimePrivilegeGuard.class,
          LearningPersistenceProbe.class,
          LearningReadinessCheck.class
        }) {
      assertThat(context.getBeanNamesForType(type)).as("default boot must carry no %s", type.getSimpleName()).isEmpty();
    }
    assertThat(context.containsBean("learningDataSource")).isFalse();
    assertThat(context.getEnvironment().getProperty("kpss.platform.learning.datasource.jdbc-url")).as("the switch key is never declared").isNull();
    assertThat(context.getEnvironment().getProperty("kpss.platform.learning.backfill.enabled")).isEqualTo("false");
    assertThat(context.getEnvironment().getProperty("kpss.platform.learning.baseline-client.caller-id")).isEqualTo("platform-learning");
    assertThat(context.getEnvironment().getProperty("kpss.platform.learning.baseline-client.page-size")).isEqualTo("20");
    assertThat(context.getEnvironment().getProperty("kpss.platform.learning.shadow.max-hold-passes")).isEqualTo("20");

    @SuppressWarnings("unchecked")
    Map<String, Object> checks = (Map<String, Object>) rest.getForEntity(url("/health/ready"), Map.class).getBody().get("checks");
    assertThat(checks).doesNotContainKey(LearningReadinessCheck.NAME);
  }
}
