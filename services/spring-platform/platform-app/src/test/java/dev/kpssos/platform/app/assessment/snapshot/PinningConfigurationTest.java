package dev.kpssos.platform.app.assessment.snapshot;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.mock.env.MockEnvironment;

/**
 * W9-S (WAVE9_EXECUTION_BRIEF §2.1 T4 / T5, §4 W9-S "PinningConfigurationTest"), no database: pinning is off by default;
 * {@code pinning.enabled=true} without a backbone-reader jdbc-url (or username) REFUSES startup; the reader identity is
 * never the runtime pool, the backbone writer pool or an Assessment pool; a URL identity/timeout override is refused. Every
 * refusal names the key and never echoes a URL or a credential.
 */
class PinningConfigurationTest {

  private static final String URL = "jdbc:postgresql://127.0.0.1:1/w9s_never_connected";
  private static final String SECRET = "syn_w9s_never_echoed_pw";

  @Configuration(proxyBeanMethods = false)
  static class Base {
    @Bean
    FoundationProperties foundationProperties() {
      return new FoundationProperties("t", "0", "test", "api", "platform", null, null, null, null, null, null, null, null);
    }

    @Bean
    ObjectMapper objectMapper() {
      return new ObjectMapper();
    }
  }

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner().withUserConfiguration(Base.class, AssessmentPinningConfiguration.class);

  @Test
  void offByDefaultNoBeanNoPoolNoThread() {
    runner.run(ctx -> {
      assertThat(ctx).hasNotFailed();
      assertThat(ctx).doesNotHaveBean(AssessmentPinningConfiguration.READER_POOL);
      assertThat(ctx).doesNotHaveBean(AssessmentPinningLifecycle.class);
      assertThat(ctx).doesNotHaveBean(QuestionArtifactSupplier.class);
    });
    runner.withPropertyValues("kpss.platform.assessment.pinning.enabled=false", BackboneReaderSettings.JDBC_URL + "=" + URL)
        .run(ctx -> assertThat(ctx).doesNotHaveBean(AssessmentPinningLifecycle.class));
  }

  @Test
  void enabledWithoutAReaderJdbcUrlRefusesStartup() {
    runner.withPropertyValues("kpss.platform.assessment.pinning.enabled=true")
        .run(ctx -> {
          assertThat(ctx).hasFailed();
          assertThat(rootMessage(ctx.getStartupFailure()))
              .contains(BackboneReaderSettings.JDBC_URL)
              .contains("refuses to start");
        });
  }

  @Test
  void enabledWithoutAReaderUsernameRefusesStartup() {
    runner.withPropertyValues("kpss.platform.assessment.pinning.enabled=true", BackboneReaderSettings.JDBC_URL + "=" + URL)
        .run(ctx -> {
          assertThat(ctx).hasFailed();
          assertThat(rootMessage(ctx.getStartupFailure())).contains(BackboneReaderSettings.USERNAME).doesNotContain(URL);
        });
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "spring.datasource.username",
        "kpss.platform.backbone.username",
        "kpss.platform.assessment.datasource.username",
        "kpss.platform.assessment.grading-datasource.username",
        "kpss.platform.assessment.backfill-datasource.username"
      })
  void theReaderIdentityIsNeverTheRuntimeBackboneWriterOrAnAssessmentPool(String otherKey) {
    MockEnvironment env =
        new MockEnvironment()
            .withProperty(BackboneReaderSettings.JDBC_URL, URL)
            .withProperty(BackboneReaderSettings.USERNAME, "kpss_shared_role")
            .withProperty(BackboneReaderSettings.PASSWORD, SECRET)
            .withProperty(otherKey, "KPSS_SHARED_ROLE");
    try {
      BackboneReaderSettings.require(env);
      throw new AssertionError("a reader identity shared with " + otherKey + " must be refused");
    } catch (IllegalStateException refused) {
      assertThat(refused.getMessage()).contains(otherKey).contains("refuses to start").doesNotContain(SECRET).doesNotContain(URL);
    }
    // and through the real configuration class (startup refused before any connection)
    runner.withPropertyValues(
            "kpss.platform.assessment.pinning.enabled=true",
            BackboneReaderSettings.JDBC_URL + "=" + URL,
            BackboneReaderSettings.USERNAME + "=kpss_shared_role",
            otherKey + "=kpss_shared_role")
        .run(ctx -> {
          assertThat(ctx).hasFailed();
          assertThat(rootMessage(ctx.getStartupFailure())).contains(otherKey);
        });
  }

  @Test
  void aDistinctReaderIdentityResolves() {
    MockEnvironment env =
        new MockEnvironment()
            .withProperty(BackboneReaderSettings.JDBC_URL, " " + URL + " ")
            .withProperty(BackboneReaderSettings.USERNAME, "kpss_assessment_bb_reader")
            .withProperty(BackboneReaderSettings.PASSWORD, SECRET)
            .withProperty("spring.datasource.username", "postgres")
            .withProperty("kpss.platform.assessment.datasource.username", "kpss_assessment_app");
    BackboneReaderSettings s = BackboneReaderSettings.require(env);
    assertThat(s.jdbcUrl()).isEqualTo(URL);
    assertThat(s.username()).isEqualTo("kpss_assessment_bb_reader");
    assertThat(s.toString()).doesNotContain(URL).doesNotContain(SECRET);
  }

  @ParameterizedTest
  @ValueSource(strings = {"?user=postgres", "?password=x", "?socketTimeout=0", "?options=-csearch_path%3Dassessment"})
  void aUrlIdentityOrTimeoutOverrideIsRefused(String query) {
    MockEnvironment env =
        new MockEnvironment()
            .withProperty(BackboneReaderSettings.JDBC_URL, URL + query)
            .withProperty(BackboneReaderSettings.USERNAME, "kpss_assessment_bb_reader");
    try {
      BackboneReaderSettings.require(env);
      throw new AssertionError("a URL override " + query + " must be refused");
    } catch (PlatformConfigurationException refused) {
      assertThat(refused.getMessage()).contains(BackboneReaderSettings.JDBC_URL);
    }
  }

  @Test
  void enabledWithAReaderButNoReachableBackboneRefusesStartupInsteadOfRunningWithoutTheGuard() {
    runner.withPropertyValues(
            "kpss.platform.assessment.pinning.enabled=true",
            BackboneReaderSettings.JDBC_URL + "=" + URL,
            BackboneReaderSettings.USERNAME + "=kpss_assessment_bb_reader",
            BackboneReaderSettings.PASSWORD + "=" + SECRET)
        .run(ctx -> {
          assertThat(ctx).hasFailed();
          assertThat(String.valueOf(ctx.getStartupFailure())).doesNotContain(SECRET);
        });
  }

  @Test
  void theConditionReadsOnlyTheExactTrueValue() {
    for (Map.Entry<String, Boolean> c : Map.of("true", true, "TRUE", true, " true ", true, "false", false, "yes", false, "1", false).entrySet()) {
      runner.withPropertyValues("kpss.platform.assessment.pinning.enabled=" + c.getKey())
          .run(ctx -> assertThat(ctx.getStartupFailure() != null || ctx.containsBean(AssessmentPinningConfiguration.READER_POOL))
              .as("enabled=" + c.getKey())
              .isEqualTo(c.getValue()));
    }
  }

  private static String rootMessage(Throwable t) {
    StringBuilder all = new StringBuilder();
    for (Throwable c = t; c != null; c = c.getCause()) {
      all.append(c.getMessage()).append(" | ");
    }
    return all.toString();
  }
}
