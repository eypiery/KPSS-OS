package dev.kpssos.platform.app.examcatalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.kpssos.platform.examcatalog.scoring.BundledScoringPolicySource;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicy;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyRegistration;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/**
 * W9-K operator fence, wired: the registration runner bean exists ONLY with the Exam Catalog jdbc-url AND
 * {@code kpss.platform.examcatalog.scoring-policy-registration.enabled=true}; it is absent by default, with the switch
 * alone, and with the url alone. When present, one run registers the bundled policy exactly once.
 */
class ScoringPolicyRegistrationEnabledConditionTest {

  private static final String URL = "kpss.platform.examcatalog.datasource.jdbc-url=jdbc:postgresql://127.0.0.1:54371/kpss";
  private static final String ON = "kpss.platform.examcatalog.scoring-policy-registration.enabled=true";

  private final ExamScoringPolicyRegistration registration = mock(ExamScoringPolicyRegistration.class);
  private final StructuredLogger log = mock(StructuredLogger.class);

  private ApplicationContextRunner runner() {
    return new ApplicationContextRunner()
        .withBean(ExamScoringPolicyRegistration.class, () -> registration)
        .withBean(BundledScoringPolicySource.class, () -> BundledScoringPolicySource.kpssV1(new ObjectMapper()))
        .withBean(StructuredLogger.class, () -> log)
        .withUserConfiguration(ScoringPolicyRegistrationRunner.class);
  }

  @Test
  void absentByDefault() {
    runner().run(ctx -> assertThat(ctx).doesNotHaveBean(ScoringPolicyRegistrationRunner.class));
  }

  @Test
  void absentWithTheSwitchOnButNoExamCatalogJdbcUrl() {
    runner().withPropertyValues(ON).run(ctx -> assertThat(ctx).doesNotHaveBean(ScoringPolicyRegistrationRunner.class));
  }

  @Test
  void absentWithTheUrlButTheSwitchAbsentOrFalse() {
    runner().withPropertyValues(URL).run(ctx -> assertThat(ctx).doesNotHaveBean(ScoringPolicyRegistrationRunner.class));
    runner()
        .withPropertyValues(URL, "kpss.platform.examcatalog.scoring-policy-registration.enabled=false")
        .run(ctx -> assertThat(ctx).doesNotHaveBean(ScoringPolicyRegistrationRunner.class));
  }

  @Test
  void presentWithBothAndOneRunRegistersOnce() {
    when(registration.register(any(ExamScoringPolicy.class))).thenReturn(ExamScoringPolicyRegistration.Outcome.REGISTERED);
    runner()
        .withPropertyValues(URL, ON)
        .run(
            ctx -> {
              assertThat(ctx).hasSingleBean(ScoringPolicyRegistrationRunner.class);
              ScoringPolicyRegistrationRunner bean = ctx.getBean(ScoringPolicyRegistrationRunner.class);
              bean.run(new DefaultApplicationArguments());
              verify(registration, times(1)).register(any(ExamScoringPolicy.class));
              verify(log, times(1)).info(anyString(), anyString(), anyMap());
              assertThat(bean.lastOutcome()).isEqualTo(ExamScoringPolicyRegistration.Outcome.REGISTERED);
            });
  }
}
