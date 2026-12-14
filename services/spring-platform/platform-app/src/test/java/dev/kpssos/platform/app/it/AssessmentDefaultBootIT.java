package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.assessment.AssessmentModule;
import dev.kpssos.platform.assessment.AssessmentPersistenceProbe;
import dev.kpssos.platform.assessment.AssessmentProperties;
import dev.kpssos.platform.assessment.AssessmentReadinessCheck;
import dev.kpssos.platform.assessment.AssessmentRuntimePrivilegeGuard;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.core.env.Environment;

/**
 * W9-A exit criterion "off by default" (WAVE9_EXECUTION_BRIEF §3.6, §4 W9-A, DEV_READY(9) item 1): the default
 * application (no {@code kpss.platform.assessment.datasource.jdbc-url}) carries NO Assessment bean, opens NO Assessment
 * pool and contributes NO {@code assessment} readiness key — even though application.yml declares the (inert, off)
 * pinning / backfill / baseline-client / route keys. None of the four jdbc-url keys is declared (T4).
 */
class AssessmentDefaultBootIT extends AbstractAppIT {

  @Autowired ApplicationContext context;

  @Test
  void theDefaultBootWiresNoAssessmentBeanAndNoAssessmentReadinessKey() {
    for (Class<?> type :
        new Class<?>[] {
          AssessmentModule.class,
          AssessmentProperties.class,
          AssessmentRuntimePrivilegeGuard.class,
          AssessmentPersistenceProbe.class,
          AssessmentReadinessCheck.class
        }) {
      assertThat(context.getBeanNamesForType(type)).as("default boot must carry no %s", type.getSimpleName()).isEmpty();
    }
    for (String bean : new String[] {"assessmentDataSource", "assessmentGradingDataSource", "assessmentBackfillDataSource", "assessmentOutboxStore"}) {
      assertThat(context.containsBean(bean)).as("no %s", bean).isFalse();
    }
    for (String name : context.getBeanDefinitionNames()) {
      Object bean = context.getBean(name);
      assertThat(bean.getClass().getName()).as("no Assessment class is wired by default").doesNotStartWith("dev.kpssos.platform.assessment.");
    }

    Environment env = context.getEnvironment();
    for (String switchKey :
        new String[] {
          "kpss.platform.assessment.datasource.jdbc-url",
          "kpss.platform.assessment.grading-datasource.jdbc-url",
          "kpss.platform.assessment.backfill-datasource.jdbc-url",
          "kpss.platform.assessment.pinning.backbone-reader-datasource.jdbc-url"
        }) {
      assertThat(env.getProperty(switchKey)).as("%s is never declared (T4)", switchKey).isNull();
    }
    assertThat(env.getProperty("kpss.platform.assessment.pinning.enabled")).isEqualTo("false");
    assertThat(env.getProperty("kpss.platform.assessment.backfill.enabled")).isEqualTo("false");
    assertThat(env.getProperty("kpss.platform.assessment.attempt-routes.enabled")).isEqualTo("false");
    assertThat(env.getProperty("kpss.platform.assessment.results-route.enabled")).isEqualTo("false");
    assertThat(env.getProperty("kpss.platform.assessment.baseline-client.caller-id")).isEqualTo("platform-assessment");
    assertThat(env.getProperty("kpss.platform.assessment.baseline-client.page-size")).isEqualTo("20");

    @SuppressWarnings("unchecked")
    Map<String, Object> checks = (Map<String, Object>) rest.getForEntity(url("/health/ready"), Map.class).getBody().get("checks");
    assertThat(checks).doesNotContainKey(AssessmentReadinessCheck.NAME);
  }
}
